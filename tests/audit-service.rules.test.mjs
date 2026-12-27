/**
 * Service-layer tests against the Firestore emulator (never live data).
 * Proves the app code, not just the rules: admin changes and their audit entry land together,
 * non-admin attempts are refused BEFORE any write and are recorded as denied.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, setLogLevel } from 'firebase/firestore';
import {
  commitAdminChange,
  logDeniedAttempt,
  PermissionDeniedError,
} from '../src/firebase/services/auditService.js';
import { updateInvoice, createInvoiceWithCounter } from '../src/firebase/services/invoiceService.js';
import { calculateInvoiceTotals } from '../src/utils/gstCalculations.js';

const BIZ = 'tps-battery-house';
const ADMIN = { uid: 'admin-uid', email: 'admin@tps.test', role: 'admin' };
const CASHIER = { uid: 'cashier-uid', email: 'cashier@tps.test', role: 'cashier' };

const item = { id: 'i1', name: 'Battery', category: 'battery', qty: 1, rate: 10000, gstRate: 28, isTaxInclusive: false, unit: 'Nos', hsn: '8507', discount: 0 };
const baseInvoice = () => ({
  id: 'inv-1',
  invoiceNumber: 'TPS/2026-27/001',
  invoiceDate: '2026-12-08',
  dueDate: '2026-12-15',
  paymentStatus: 'Pending',
  paymentMode: 'Cash',
  customer: { name: 'Walk-in', stateCode: '32' },
  items: [item],
  netPayable: calculateInvoiceTotals({ customer: { stateCode: '32' }, items: [item] }, '32').netPayable,
  financialYear: '2026-27',
  createdAt: '2026-12-08T10:00:00.000Z',
  createdBy: CASHIER.uid,
  businessSnapshot: { businessName: 'TPS Power House', stateCode: '32' },
});

describe('Audit service against the emulator', () => {
  let testEnv;
  before(async () => {
    setLogLevel('error');
    const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8980';
    const [host, port] = raw.split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'tps-battery-house',
      firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'), host, port: Number(port) },
    });
  });
  after(async () => { if (testEnv) await testEnv.cleanup(); });
  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const u of [ADMIN, CASHIER]) {
        await setDoc(doc(db, 'businesses', BIZ, 'members', u.uid), {
          uid: u.uid, email: u.email, displayName: u.role, role: u.role, status: 'active',
          createdAt: '2026-01-01T00:00:00.000Z', createdBy: ADMIN.uid,
        });
      }
      await setDoc(doc(db, 'businesses', BIZ, 'invoices', 'inv-1'), baseInvoice());
    });
  });

  const dbAs = (u) => testEnv.authenticatedContext(u.uid, { email: u.email }).firestore();
  const logs = async (db) => (await getDocs(collection(db, 'businesses', BIZ, 'audit_logs'))).docs.map((d) => d.data());
  const readLogsAsAdmin = async () => {
    let out;
    await testEnv.withSecurityRulesDisabled(async (ctx) => { out = await logs(ctx.firestore()); });
    return out;
  };

  it('admin: updateInvoice (Pending -> Paid) writes the change and one allowed audit entry together', async () => {
    const db = dbAs(ADMIN);
    await updateInvoice(BIZ, 'inv-1', { ...baseInvoice(), paymentStatus: 'Paid' }, ADMIN, db);
    const inv = (await getDoc(doc(db, 'businesses', BIZ, 'invoices', 'inv-1'))).data();
    assert.equal(inv.paymentStatus, 'Paid');
    const entries = await logs(db);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].action, 'invoice.markPaid');
    assert.equal(entries[0].outcome, 'allowed');
    assert.equal(entries[0].actorUid, ADMIN.uid);
    assert.equal(entries[0].actorRole, 'admin');
    assert.equal(entries[0].targetId, 'inv-1');
    assert.ok(entries[0].createdAt?.toMillis, 'createdAt is a server Timestamp');
  });

  it('cashier: updateInvoice is refused before any write and logged as denied', async () => {
    const db = dbAs(CASHIER);
    await assert.rejects(
      updateInvoice(BIZ, 'inv-1', { ...baseInvoice(), paymentStatus: 'Paid' }, CASHIER, db),
      (err) => err instanceof PermissionDeniedError && err.code === 'permission-denied'
    );
    let inv;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      inv = (await getDoc(doc(ctx.firestore(), 'businesses', BIZ, 'invoices', 'inv-1'))).data();
    });
    assert.equal(inv.paymentStatus, 'Pending', 'bill must be untouched');
    const entries = await readLogsAsAdmin();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].outcome, 'denied');
    assert.equal(entries[0].actorUid, CASHIER.uid);
    assert.equal(entries[0].actorRole, 'cashier');
    assert.match(entries[0].action, /denied$/);
  });

  it('cashier: a bill with a discount is refused by the service and logged as denied', async () => {
    const db = dbAs(CASHIER);
    await assert.rejects(
      createInvoiceWithCounter(BIZ, { ...baseInvoice(), id: 'inv-2', paymentStatus: 'Pending', additionalDiscount: 100 }, CASHIER, { prefix: 'TPS', dbInstance: db }),
      (err) => err.code === 'permission-denied'
    );
    const entries = await readLogsAsAdmin();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].action, 'invoice.create.denied');
    assert.deepEqual(entries[0].changedFields, ['additionalDiscount']);
  });

  it('commitAdminChange: a failed write leaves no log entry (single batch)', async () => {
    const db = dbAs(ADMIN);
    await assert.rejects(
      commitAdminChange({
        actor: ADMIN,
        dbInstance: db,
        businessId: BIZ,
        entries: [{ action: 'product.update', targetCollection: 'products', targetId: 'ghost', summary: 'x' }],
        // Writes a product that violates the schema, so the whole batch is rejected
        apply: (batch) => batch.set(doc(db, 'businesses', BIZ, 'products', 'ghost'), { id: 'ghost' }),
      })
    );
    assert.equal((await readLogsAsAdmin()).length, 0);
  });

  it('logDeniedAttempt never throws, even without an actor', async () => {
    assert.equal(await logDeniedAttempt({ actor: null, action: 'x.denied', dbInstance: dbAs(CASHIER), businessId: BIZ }), false);
    assert.equal(await logDeniedAttempt({ actor: CASHIER, action: 'x.denied', dbInstance: dbAs(CASHIER), businessId: BIZ }), true);
  });
});
