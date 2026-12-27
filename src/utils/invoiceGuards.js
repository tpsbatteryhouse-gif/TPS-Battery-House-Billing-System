/**
 * Billing guards for non-admin staff (manager, cashier).
 *
 * Staff can create NEW bills at the saved catalog price with:
 *   - no line discount, no invoice discount,
 *   - no manual round-off,
 *   - the old battery value allowed.
 *
 * LIMIT: this is a client-side check. firestore.rules cannot compare each bill line
 * with the catalog price (rules have no loops and cannot read a product per line),
 * so a staff member who bypasses the app and writes to Firestore directly can still
 * save a custom line price. Rules DO block invoice-level discount and manual
 * round-off for non-admin. See docs/SECURITY_AND_LIMITATIONS.md.
 */
import { ROLES } from './permissions.js';

const MONEY_EPSILON = 0.005;

function sameMoney(a, b) {
  return Math.abs((Number(a) || 0) - (Number(b) || 0)) < MONEY_EPSILON;
}

function findCatalogProduct(item, catalog) {
  if (!Array.isArray(catalog)) return null;
  if (item?.productId) {
    return catalog.find((p) => p && p.id === item.productId) || null;
  }
  const name = String(item?.name || '').trim().toLowerCase();
  if (!name) return null;
  const matches = catalog.filter((p) => String(p?.name || '').trim().toLowerCase() === name);
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Returns { allowed, violations: string[], reason } for a bill about to be saved.
 * Admin always passes. Items are checked against catalog selling price, GST rate
 * and tax-inclusive flag; quantity is free.
 */
export function checkBillForRole(role, invoice, catalog) {
  if (role === ROLES.ADMIN) {
    return { allowed: true, violations: [], reason: '' };
  }

  const violations = [];

  if (Number(invoice?.additionalDiscount) > 0) {
    violations.push('Discount can only be given by the admin.');
  }

  const manual = invoice?.roundOffManual;
  if (manual !== undefined && manual !== null && manual !== '' && Number(manual) !== 0) {
    violations.push('Manual round-off can only be set by the admin.');
  }

  (invoice?.items || []).forEach((item, idx) => {
    const label = item?.name ? `"${item.name}"` : `Item ${idx + 1}`;
    if (Number(item?.discount) > 0) {
      violations.push(`${label}: item discount can only be given by the admin.`);
    }
    const product = findCatalogProduct(item, catalog);
    if (!product) {
      violations.push(`${label}: not in the product list. Pick it from the list, or ask the admin to add it.`);
      return;
    }
    if (!sameMoney(item.rate, product.sellingPrice)) {
      violations.push(`${label}: price must stay at the saved price (₹${Number(product.sellingPrice) || 0}). Contact the admin to change it.`);
    }
    if (
      product.gstRate !== undefined && product.gstRate !== null &&
      !sameMoney(item.gstRate, product.gstRate)
    ) {
      violations.push(`${label}: GST rate must match the saved item (${product.gstRate}%).`);
    }
    if (
      product.isTaxInclusive !== undefined &&
      Boolean(item.isTaxInclusive) !== Boolean(product.isTaxInclusive)
    ) {
      violations.push(`${label}: tax-inclusive setting must match the saved item.`);
    }
  });

  return {
    allowed: violations.length === 0,
    violations,
    reason: violations.length ? `Not allowed: ${violations[0]}${violations.length > 1 ? ` (+${violations.length - 1} more)` : ''}` : '',
  };
}

/**
 * Strips discount and manual round-off so a non-admin bill can never carry them.
 * Used on the way out as a safety net; checkBillForRole is the user-facing gate.
 */
export function stripAdminOnlyAdjustments(invoice) {
  return {
    ...invoice,
    additionalDiscount: 0,
    roundOffManual: null,
  };
}
