/**
 * TPS Power House — Audit Log Service
 *
 * Collection: businesses/{businessId}/audit_logs/{autoId}
 *
 * Each entry records: user ID, role, SERVER timestamp, the attempted change, and
 * whether it was allowed or denied.
 *
 * - ADMIN changes: the entry is committed in the SAME writeBatch as the change
 *   (commitAdminChange). firestore.rules verifies, with existsAfter/getAfter, that the
 *   entry's target document really is created/changed/deleted by that batch, so an
 *   admin entry cannot be fabricated on its own.
 * - DENIED attempts: security rules cannot write documents, so the app records them
 *   (logDeniedAttempt). A denied entry may only be written as yourself, with your real
 *   role, and cannot be edited or deleted afterwards.
 * - Only admin can read. Nobody can update or delete an entry.
 *
 * Sensitive values (bank account numbers, UPI IDs, phone numbers) are NEVER copied into
 * a log entry: settings changes list field NAMES only.
 */
import {
  collection,
  doc,
  getDocs,
  limit as fsLimit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  addDoc,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { DEFAULT_BUSINESS_ID } from '../../context/authConstants.js';

export const AUDIT_COLLECTION = 'audit_logs';
export const AUDIT_OUTCOME = Object.freeze({ ALLOWED: 'allowed', DENIED: 'denied' });
export const AUDIT_TARGETS = Object.freeze(['invoices', 'products', 'settings']);

const MAX_SUMMARY = 500;
const MAX_FIELDS = 40;

/** Error thrown for an action the user's role may not perform. Matches Firestore's code. */
export class PermissionDeniedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PermissionDeniedError';
    this.code = 'permission-denied';
  }
}

function clip(text, max) {
  return String(text ?? '').slice(0, max);
}

const ITEM_KEYS = ['name', 'productId', 'qty', 'rate', 'discount', 'gstRate', 'isTaxInclusive', 'hsn'];

/** Missing, null, 0, false and '' all mean "nothing set": filling a default is not a change. */
const isBlank = (v) => v === undefined || v === null || v === 0 || v === false || v === '';

/** Only the fields that change what the customer pays, so normalising an item is not logged. */
function comparable(key, value) {
  if (key === 'items' && Array.isArray(value)) {
    return value.map((it) => Object.fromEntries(ITEM_KEYS.map((k) => [k, isBlank(it?.[k]) ? null : it[k]])));
  }
  return value ?? null;
}

/** Keys whose value really differs between two plain objects (shallow, JSON comparison). */
export function diffFields(before = {}, after = {}, { ignore = [] } = {}) {
  const skip = new Set(['updatedAt', 'updatedBy', 'savedAt', ...ignore]);
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys]
    .filter((k) => !skip.has(k))
    .filter((k) => {
      const a = before?.[k];
      const b = after?.[k];
      if (isBlank(a) && isBlank(b)) return false;
      return JSON.stringify(comparable(k, a)) !== JSON.stringify(comparable(k, b));
    })
    .sort();
}

/**
 * Human summary such as "paymentStatus: Pending → Paid; netPayable: 12000 → 11000".
 * Only keys listed in valueKeys show values; every other changed key shows its name only.
 */
export function describeChange(before, after, { valueKeys = [], ignore = [] } = {}) {
  const fields = diffFields(before, after, { ignore });
  const show = new Set(valueKeys);
  const parts = fields.map((k) => {
    if (!show.has(k)) return k;
    const fmt = (v) => (v === undefined || v === null ? '—' : typeof v === 'object' ? '…' : String(v));
    return `${k}: ${fmt(before?.[k])} → ${fmt(after?.[k])}`;
  });
  return { fields, summary: clip(parts.join('; '), MAX_SUMMARY) };
}

/**
 * Builds a validated, plain entry (no timestamp yet). `actor` needs { uid, role }.
 */
export function buildAuditEntry({
  actor,
  action,
  outcome,
  targetCollection,
  targetId,
  summary = '',
  changedFields = [],
}) {
  if (!actor?.uid || !actor?.role) {
    throw new Error('Audit entry needs the acting user (uid and role).');
  }
  if (!action) throw new Error('Audit entry needs an action.');
  if (outcome !== AUDIT_OUTCOME.ALLOWED && outcome !== AUDIT_OUTCOME.DENIED) {
    throw new Error('Audit outcome must be "allowed" or "denied".');
  }
  const entry = {
    actorUid: String(actor.uid),
    actorRole: String(actor.role),
    action: clip(action, 64),
    outcome,
  };
  if (targetCollection) entry.targetCollection = clip(targetCollection, 40);
  if (targetId) entry.targetId = clip(targetId, 128);
  if (summary) entry.summary = clip(summary, MAX_SUMMARY);
  if (changedFields?.length) entry.changedFields = changedFields.slice(0, MAX_FIELDS).map((f) => clip(f, 60));
  return entry;
}

const auditCol = (businessId, dbInstance) => collection(dbInstance, 'businesses', businessId, AUDIT_COLLECTION);

/**
 * Adds an entry to a batch with the SERVER timestamp (rules force createdAt == request.time).
 */
export function addAuditToBatch(batch, entry, { businessId = DEFAULT_BUSINESS_ID, dbInstance = db } = {}) {
  const ref = doc(auditCol(businessId, dbInstance));
  batch.set(ref, { ...entry, createdAt: serverTimestamp() });
  return ref;
}

/**
 * Commits an admin change and its audit entry atomically in ONE batch.
 *   apply(batch) queues the actual write(s); `entries` are the matching log entries.
 * If the user is not an admin the call is refused and logged as denied.
 */
export async function commitAdminChange({
  actor,
  entries,
  apply,
  businessId = DEFAULT_BUSINESS_ID,
  dbInstance = db,
}) {
  if (actor?.role !== 'admin') {
    const first = Array.isArray(entries) ? entries[0] : entries;
    await denyAndLog({
      actor,
      action: `${first?.action || 'change'}.denied`,
      targetCollection: first?.targetCollection,
      targetId: first?.targetId,
      summary: `Blocked: only the admin can do this. ${first?.summary || ''}`,
      changedFields: first?.changedFields,
      businessId,
      dbInstance,
    });
  }
  const batch = writeBatch(dbInstance);
  apply(batch);
  (Array.isArray(entries) ? entries : [entries]).forEach((e) =>
    addAuditToBatch(batch, buildAuditEntry({ ...e, actor, outcome: AUDIT_OUTCOME.ALLOWED }), { businessId, dbInstance })
  );
  await batch.commit();
}

/**
 * Records a denied attempt. Best-effort: a logging failure never hides the original denial.
 */
export async function logDeniedAttempt({
  actor,
  action,
  targetCollection,
  targetId,
  summary,
  changedFields,
  businessId = DEFAULT_BUSINESS_ID,
  dbInstance = db,
}) {
  try {
    if (!actor?.uid || !actor?.role) return false;
    const entry = buildAuditEntry({
      actor,
      action,
      outcome: AUDIT_OUTCOME.DENIED,
      targetCollection,
      targetId,
      summary,
      changedFields,
    });
    await addDoc(auditCol(businessId, dbInstance), { ...entry, createdAt: serverTimestamp() });
    return true;
  } catch (err) {
    console.warn('[AuditService] Could not record denied attempt:', err?.code || err?.message);
    return false;
  }
}

/** Logs the denial, then throws PermissionDeniedError so callers stop. */
export async function denyAndLog(args) {
  await logDeniedAttempt(args);
  throw new PermissionDeniedError(args?.message || 'Only the admin can do this. Please contact the admin.');
}

/** Newest-first audit entries (admin only; rules reject everyone else). */
export async function fetchAuditLogs(businessId = DEFAULT_BUSINESS_ID, { max = 200, dbInstance = db } = {}) {
  const q = query(auditCol(businessId, dbInstance), orderBy('createdAt', 'desc'), fsLimit(max));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    const ts = data.createdAt;
    return {
      id: d.id,
      ...data,
      createdAtMs: ts?.toMillis ? ts.toMillis() : ts ? new Date(ts).getTime() : 0,
    };
  });
}
