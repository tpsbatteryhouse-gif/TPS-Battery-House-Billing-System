/**
 * Single source of truth for the shop's public brand name.
 *
 * SHOP_NAME     - the default shop name. Screens and bills show the Trade Name / Store
 *                 Name from Settings (see getShopName) and use this until one is saved.
 * LEGAL_NAME    - the registered legal name / bank account holder. This is NOT the
 *                 shop brand and must not be renamed (bank and GST records use it).
 * LEGACY_SHOP_NAMES - canonical spellings the old brand was stored or typed with.
 *
 * Display helpers map legacy names to SHOP_NAME on read without mutating
 * stored Firestore documents or saved invoice snapshots.
 */
export const SHOP_NAME = 'TPS Power House';
export const LEGAL_NAME = 'TPS BATTERYS HOUSE';

export const LEGACY_SHOP_NAMES = Object.freeze([
  'TPS BATTERYS HOUSE',
  'TPS BATTERIES HOUSE',
  'TPS BATTERY HOUSE',
]);

// Matches legacy shop names regardless of case, extra whitespace, or spaces inside "T P S"
const LEGACY_NAME_EXACT_RE = /^t\s*p\s*s\s+batter(?:y|ys|ies)\s+house$/i;
const LEGACY_NAME_GLOBAL_RE = /\bt\s*p\s*s\s+batter(?:y|ys|ies)\s+house\b/gi;

export function isLegacyShopName(value) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return false;
  return LEGACY_NAME_EXACT_RE.test(trimmed);
}

/**
 * Maps a stored legacy brand name to the current one on read, so existing
 * Firestore profiles show the new name before the admin re-saves them.
 * Any other (custom) name is returned untouched.
 */
export function normalizeShopName(value) {
  return isLegacyShopName(value) ? SHOP_NAME : value;
}

/**
 * Shared helper for displayed account/staff names in UI (header, greeting,
 * profile, staff list, audit log). Maps legacy shop names to SHOP_NAME while
 * leaving real staff names untouched.
 */
export function formatDisplayName(name, fallback = 'Staff Member') {
  const raw = String(name ?? '').trim();
  if (!raw) return fallback;
  return normalizeShopName(raw);
}

/** Replaces any legacy spelling of the shop name inside free text (e.g. a footer or note). */
export function replaceLegacyShopName(text, shopName = SHOP_NAME) {
  if (typeof text !== 'string') return text;
  return text.replace(LEGACY_NAME_GLOBAL_RE, () => shopName);
}

/** The shop name to show: Trade Name / Store Name from Settings, or SHOP_NAME while it is not set. */
export function getShopName(business) {
  return normalizeShopName(String(business?.businessName ?? '').trim()) || SHOP_NAME;
}

/**
 * Picks the business block to render on a bill (preview, print, PDF).
 *
 * The shop name always follows Settings, on saved bills too. Everything else on a
 * saved bill (GSTIN, address, phone, bank, legal name) stays as it was when the
 * bill was made. Returns a copy: the saved `businessSnapshot` is never changed.
 */
export function resolveInvoiceBusiness(invoice, liveBusiness) {
  const source = invoice?.businessSnapshot || liveBusiness;
  if (!source || typeof source !== 'object') return source;

  const shopName = getShopName(liveBusiness?.businessName ? liveBusiness : source);
  const resolved = { ...source, businessName: shopName };

  if ('merchantName' in resolved) resolved.merchantName = shopName;
  if (resolved.upi && typeof resolved.upi === 'object') {
    resolved.upi = { ...resolved.upi, merchantName: shopName };
  }

  for (const key of ['footerText', 'notes']) {
    if (key in resolved) resolved[key] = replaceLegacyShopName(resolved[key], shopName);
  }
  if (resolved.invoiceSettings && typeof resolved.invoiceSettings === 'object') {
    resolved.invoiceSettings = { ...resolved.invoiceSettings };
    if ('footerText' in resolved.invoiceSettings) {
      resolved.invoiceSettings.footerText = replaceLegacyShopName(resolved.invoiceSettings.footerText, shopName);
    }
  }

  return resolved;
}
