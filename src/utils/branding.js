/**
 * Single source of truth for the shop's public brand name.
 *
 * SHOP_NAME     - what staff and customers see: logo text, page title, header,
 *                 login, invoice, PDF, UPI QR label, WhatsApp messages, defaults.
 * LEGAL_NAME    - the registered legal name / bank account holder. This is NOT the
 *                 shop brand and must not be renamed (bank and GST records use it).
 * LEGACY_SHOP_NAMES - every spelling the old brand was stored or typed with.
 *
 * Invoices already saved keep the name in their own `businessSnapshot`; nothing
 * here rewrites them.
 */
export const SHOP_NAME = 'TPS Power House';
export const LEGAL_NAME = 'TPS BATTERYS HOUSE';

export const LEGACY_SHOP_NAMES = Object.freeze([
  'TPS BATTERYS HOUSE',
  'TPS BATTERIES HOUSE',
  'TPS BATTERY HOUSE',
]);

const LEGACY_KEYS = new Set(LEGACY_SHOP_NAMES.map((n) => n.toLowerCase()));

export function isLegacyShopName(value) {
  return LEGACY_KEYS.has(String(value ?? '').trim().toLowerCase());
}

/**
 * Maps a stored legacy brand name to the current one on read, so existing
 * Firestore profiles show the new name before the admin re-saves them.
 * Any other (custom) name is returned untouched.
 */
export function normalizeShopName(value) {
  return isLegacyShopName(value) ? SHOP_NAME : value;
}

/** Replaces any legacy spelling of the shop name inside free text (e.g. a footer). */
export function replaceLegacyShopName(text) {
  if (typeof text !== 'string') return text;
  return LEGACY_SHOP_NAMES.reduce(
    (out, name) => out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), SHOP_NAME),
    text
  );
}

/**
 * Picks the business block to render on a bill.
 * - A bill carrying a `businessSnapshot` always uses it (name frozen at save time).
 * - A bill saved before snapshots existed (has `savedAt`, no snapshot) keeps the
 *   old brand name instead of silently picking up the new one.
 * - Anything unsaved uses the live business settings.
 */
export function resolveInvoiceBusiness(invoice, liveBusiness) {
  if (invoice?.businessSnapshot) return invoice.businessSnapshot;
  if (invoice?.savedAt && liveBusiness) {
    return { ...liveBusiness, businessName: LEGAL_NAME };
  }
  return liveBusiness;
}
