import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOP_NAME,
  LEGAL_NAME,
  isLegacyShopName,
  normalizeShopName,
  formatDisplayName,
  replaceLegacyShopName,
  getShopName,
  resolveInvoiceBusiness,
} from '../src/utils/branding.js';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_FINANCIAL_DETAILS,
  normalizeBusinessSettings,
  sanitizeBusinessSettingsForFirestore,
  createBusinessSnapshot,
} from '../src/firebase/services/businessSettingsService.js';
import { DEFAULT_BUSINESS } from '../src/utils/defaults.js';
import { checkBillForRole } from '../src/utils/invoiceGuards.js';
import {
  ROLES,
  getPermissionsForRole,
  canUserEditIssuedInvoice,
} from '../src/utils/permissions.js';
import {
  diffFields,
  describeChange,
  buildAuditEntry,
  PermissionDeniedError,
} from '../src/firebase/services/auditService.js';
import { actionLabel } from '../src/utils/auditLabels.js';
import { calculateInvoiceTotals } from '../src/utils/gstCalculations.js';

describe('Branding', () => {
  it('uses TPS Power House as the shop name and keeps the old legal name', () => {
    assert.equal(SHOP_NAME, 'TPS Power House');
    assert.equal(LEGAL_NAME, 'TPS BATTERYS HOUSE');
  });

  it('defaults show the new name; legal name and bank holder keep the old one', () => {
    assert.equal(DEFAULT_BUSINESS_SETTINGS.businessName, SHOP_NAME);
    assert.equal(DEFAULT_BUSINESS.businessName, SHOP_NAME);
    assert.equal(DEFAULT_BUSINESS_SETTINGS.upi.merchantName, SHOP_NAME);
    assert.match(DEFAULT_BUSINESS_SETTINGS.invoiceSettings.footerText, /TPS Power House/);
    assert.equal(DEFAULT_BUSINESS_SETTINGS.legalName, LEGAL_NAME);
    assert.equal(DEFAULT_BUSINESS_SETTINGS.bank.accountHolder, LEGAL_NAME);
    assert.equal(DEFAULT_BUSINESS_SETTINGS.accountName, LEGAL_NAME);
    assert.equal(DEFAULT_FINANCIAL_DETAILS.accountHolder, LEGAL_NAME);
    assert.equal(DEFAULT_BUSINESS.accountName, LEGAL_NAME);
  });

  it('keeps the current email unchanged', () => {
    assert.equal(DEFAULT_BUSINESS_SETTINGS.email, 'tpsbatterys@gmail.com');
    assert.equal(DEFAULT_BUSINESS.email, 'tpsbatterys@gmail.com');
  });

  it('maps legacy spellings on read (including spaced T P S) but leaves custom names alone', () => {
    const legacySpellings = [
      'TPS BATTERYS HOUSE',
      'tps batteries house',
      ' TPS Battery House ',
      'T P S Battery House',
      't  p  s   batterys  house',
      'T P S BATTERIES HOUSE',
    ];
    for (const legacy of legacySpellings) {
      assert.equal(isLegacyShopName(legacy), true, `expected legacy match for "${legacy}"`);
      assert.equal(normalizeShopName(legacy), SHOP_NAME);
      assert.equal(formatDisplayName(legacy), SHOP_NAME);
    }
    assert.equal(isLegacyShopName('TPS Power House'), false);
    assert.equal(isLegacyShopName(''), false);
    assert.equal(normalizeShopName('Acme Traders'), 'Acme Traders');
    assert.equal(formatDisplayName('Arjun Kumar'), 'Arjun Kumar');
    assert.equal(formatDisplayName('  '), 'Staff Member');
    assert.equal(formatDisplayName('', 'Google User'), 'Google User');
    assert.equal(
      replaceLegacyShopName('Thank you for choosing T P S Battery House.'),
      `Thank you for choosing ${SHOP_NAME}.`
    );
    assert.equal(
      replaceLegacyShopName('Thank you for choosing TPS BATTERYS HOUSE.'),
      `Thank you for choosing ${SHOP_NAME}.`
    );
    assert.equal(
      replaceLegacyShopName('Thank you for choosing tps  batteries  house!'),
      `Thank you for choosing ${SHOP_NAME}!`
    );
  });

  it('a stored legacy profile shows the new shop name but keeps legalName and bank holder', () => {
    const stored = normalizeBusinessSettings({
      businessName: 'T P S Battery House',
      legalName: 'TPS BATTERYS HOUSE',
      stateCode: '32',
      email: 'owner@example.com',
      bank: { accountHolder: 'TPS BATTERYS HOUSE' },
      upi: { merchantName: 'TPS BATTERYS HOUSE' },
      invoiceSettings: { footerText: 'Thank you for choosing TPS BATTERYS HOUSE.' },
    });
    assert.equal(stored.businessName, SHOP_NAME);
    assert.equal(stored.upi.merchantName, SHOP_NAME);
    assert.equal(stored.invoiceSettings.footerText, `Thank you for choosing ${SHOP_NAME}.`);
    assert.equal(stored.legalName, LEGAL_NAME);
    assert.equal(stored.bank.accountHolder, LEGAL_NAME);
    assert.equal(stored.email, 'owner@example.com');
  });

  it('blank legalName or bank accountHolder falls back to LEGAL_NAME, never SHOP_NAME', () => {
    const normalized = normalizeBusinessSettings({
      businessName: SHOP_NAME,
      legalName: '   ',
      bank: { accountHolder: '' },
    });
    assert.equal(normalized.legalName, LEGAL_NAME);
    assert.equal(normalized.bank.accountHolder, LEGAL_NAME);

    const sanitized = sanitizeBusinessSettingsForFirestore({
      businessName: SHOP_NAME,
      legalName: '',
      bank: { accountHolder: '   ' },
    });
    assert.equal(sanitized.legalName, LEGAL_NAME);
    assert.equal(sanitized.bank.accountHolder, LEGAL_NAME);

    const snap = createBusinessSnapshot({
      ...DEFAULT_BUSINESS_SETTINGS,
      legalName: '',
      bank: { ...DEFAULT_BUSINESS_SETTINGS.bank, accountHolder: '' },
    });
    assert.equal(snap.legalName, LEGAL_NAME);
    assert.equal(snap.accountName, LEGAL_NAME);
  });

  it('new snapshots carry the new name; the email is a separate setting', () => {
    const snap = createBusinessSnapshot({ ...DEFAULT_BUSINESS_SETTINGS, email: 'later@example.com' });
    assert.equal(snap.businessName, SHOP_NAME);
    assert.equal(snap.legalName, LEGAL_NAME);
    assert.equal(snap.email, 'later@example.com');
  });

  it('resolveInvoiceBusiness shows SHOP_NAME for saved bills, drafts, and old bills without mutating the snapshot', () => {
    const live = { ...DEFAULT_BUSINESS_SETTINGS };

    // Saved bill with a legacy businessSnapshot (including UPI merchantName, footerText, notes)
    const oldSnapshot = {
      businessName: 'T P S Battery House',
      legalName: LEGAL_NAME,
      merchantName: 'TPS BATTERIES HOUSE',
      upi: { upiId: '9846830532@okaxis', merchantName: 'TPS BATTERYS HOUSE' },
      footerText: 'Thank you for choosing T P S Battery House.',
      invoiceSettings: { footerText: 'Thank you for choosing TPS BATTERYS HOUSE.' },
      notes: 'Thank you for choosing tps batteries house.',
    };
    const resolvedSaved = resolveInvoiceBusiness({ businessSnapshot: oldSnapshot }, live);
    assert.equal(resolvedSaved.businessName, SHOP_NAME);
    assert.equal(resolvedSaved.legalName, LEGAL_NAME);
    assert.equal(resolvedSaved.merchantName, SHOP_NAME);
    assert.equal(resolvedSaved.upi.merchantName, SHOP_NAME);
    assert.equal(resolvedSaved.footerText, `Thank you for choosing ${SHOP_NAME}.`);
    assert.equal(resolvedSaved.invoiceSettings.footerText, `Thank you for choosing ${SHOP_NAME}.`);
    assert.equal(resolvedSaved.notes, `Thank you for choosing ${SHOP_NAME}.`);

    // Original snapshot must NOT be mutated
    assert.equal(resolvedSaved === oldSnapshot, false);
    assert.equal(oldSnapshot.businessName, 'T P S Battery House');
    assert.equal(oldSnapshot.upi.merchantName, 'TPS BATTERYS HOUSE');
    assert.equal(oldSnapshot.invoiceSettings.footerText, 'Thank you for choosing TPS BATTERYS HOUSE.');

    // Old bill saved before snapshots existed (no businessSnapshot)
    const resolvedOldNoSnap = resolveInvoiceBusiness({ savedAt: '2026-01-01T00:00:00Z' }, live);
    assert.equal(resolvedOldNoSnap.businessName, SHOP_NAME);
    assert.equal(resolvedOldNoSnap.legalName, LEGAL_NAME);

    // Draft / unsaved bill
    const resolvedDraft = resolveInvoiceBusiness({}, live);
    assert.equal(resolvedDraft.businessName, SHOP_NAME);
    assert.equal(resolvedDraft === live, false);
  });

  it('saved bills, new bills and the UPI label show the store name from Settings, whatever it is', () => {
    for (const businessName of ['TPS POWER HOUSE', 'Some New Shop']) {
      const live = normalizeBusinessSettings({
        ...DEFAULT_BUSINESS_SETTINGS,
        businessName,
        gstin: '32EUKPP7596E1Z3',
        upi: { upiId: 'a@upi', merchantName: 'TPS BATTERYS HOUSE' },
      });
      const savedBill = {
        businessSnapshot: {
          businessName: SHOP_NAME,
          legalName: LEGAL_NAME,
          accountName: LEGAL_NAME,
          gstin: '32DIUPP1211B2ZN',
          email: 'old@example.com',
          upiId: 'old@upi',
        },
      };
      const saved = resolveInvoiceBusiness(savedBill, live);
      assert.equal(saved.businessName, businessName);
      assert.equal(savedBill.businessSnapshot.businessName, SHOP_NAME);
      for (const key of ['legalName', 'accountName', 'gstin', 'email', 'upiId']) {
        assert.equal(saved[key], savedBill.businessSnapshot[key]);
      }

      const fresh = resolveInvoiceBusiness({}, live);
      assert.equal(fresh.businessName, businessName);
      assert.equal(fresh.upi.merchantName, businessName);
      assert.equal(getShopName(live), businessName);
    }
  });

  it('falls back to the bill name, then SHOP_NAME, while Settings are not loaded', () => {
    assert.equal(resolveInvoiceBusiness({ businessSnapshot: { businessName: 'Bill Name' } }, null).businessName, 'Bill Name');
    assert.equal(getShopName(null), SHOP_NAME);
    assert.equal(getShopName({ businessName: '  ' }), SHOP_NAME);
  });
});

describe('Role permissions', () => {
  it('only admin can edit issued bills, mark Paid, change prices, discount, round off, or read the log', () => {
    const keys = ['canEditInvoice', 'canMarkInvoicePaid', 'canChangePrices', 'canGiveDiscount', 'canSetManualRoundOff', 'canViewAuditLog', 'canManageSettings'];
    for (const k of keys) {
      assert.equal(getPermissionsForRole(ROLES.ADMIN)[k], true, `admin ${k}`);
      assert.equal(getPermissionsForRole(ROLES.MANAGER)[k], false, `manager ${k}`);
      assert.equal(getPermissionsForRole(ROLES.CASHIER)[k], false, `cashier ${k}`);
      assert.equal(getPermissionsForRole(null)[k], false, `signed-out ${k}`);
    }
  });

  it('staff can still create bills', () => {
    for (const role of [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER]) {
      assert.equal(getPermissionsForRole(role).canCreateInvoice, true);
    }
    assert.equal(getPermissionsForRole(undefined).canCreateInvoice, false);
  });

  it('issued-bill edits: admin yes, manager/cashier no (with a "contact the admin" reason)', () => {
    const active = (role) => ({ uid: 'u', role, status: 'active' });
    assert.equal(canUserEditIssuedInvoice(active('admin'), { paymentStatus: 'Paid' }).allowed, true);
    for (const role of ['manager', 'cashier']) {
      const res = canUserEditIssuedInvoice(active(role), { paymentStatus: 'Pending', createdBy: 'u' });
      assert.equal(res.allowed, false);
      assert.match(res.reason, /contact the admin/i);
    }
    assert.equal(canUserEditIssuedInvoice({ role: 'admin', status: 'disabled' }, {}).allowed, false);
  });
});

describe('Staff billing guard (checkBillForRole)', () => {
  const catalog = [
    { id: 'p1', name: 'Exide 150Ah', sellingPrice: 14800, gstRate: 28, isTaxInclusive: false },
    { id: 'p2', name: 'Fitting', sellingPrice: 500, gstRate: 18, isTaxInclusive: true },
  ];
  const bill = (over = {}, itemOver = {}) => ({
    items: [{ name: 'Exide 150Ah', productId: 'p1', qty: 2, rate: 14800, gstRate: 28, isTaxInclusive: false, discount: 0, ...itemOver }],
    additionalDiscount: 0,
    roundOffManual: null,
    ...over,
  });

  it('allows a bill at saved prices, any quantity, with old battery value', () => {
    const res = checkBillForRole('cashier', bill({ scrapExchange: { enabled: true, amount: 2500 } }, { qty: 7 }), catalog);
    assert.equal(res.allowed, true);
    assert.deepEqual(res.violations, []);
  });

  it('denies a changed price for manager and cashier', () => {
    for (const role of ['manager', 'cashier']) {
      const res = checkBillForRole(role, bill({}, { rate: 14000 }), catalog);
      assert.equal(res.allowed, false);
      assert.match(res.violations[0], /saved price/);
    }
  });

  it('denies invoice discount, line discount and manual round-off', () => {
    assert.equal(checkBillForRole('cashier', bill({ additionalDiscount: 1 }), catalog).allowed, false);
    assert.equal(checkBillForRole('cashier', bill({}, { discount: 100 }), catalog).allowed, false);
    assert.equal(checkBillForRole('manager', bill({ roundOffManual: 0.5 }), catalog).allowed, false);
    assert.equal(checkBillForRole('manager', bill({ roundOffManual: -2 }), catalog).allowed, false);
  });

  it('allows an explicit zero round-off and zero discount', () => {
    assert.equal(checkBillForRole('cashier', bill({ roundOffManual: 0, additionalDiscount: 0 }), catalog).allowed, true);
  });

  it('denies a changed GST rate or tax mode, and items that are not in the catalog', () => {
    assert.equal(checkBillForRole('cashier', bill({}, { gstRate: 5 }), catalog).allowed, false);
    assert.equal(checkBillForRole('cashier', bill({}, { isTaxInclusive: true }), catalog).allowed, false);
    assert.equal(checkBillForRole('cashier', bill({}, { productId: 'ghost', name: 'Mystery' }), catalog).allowed, false);
    assert.equal(checkBillForRole('cashier', bill({}, { productId: undefined, name: 'Unknown item' }), catalog).allowed, false);
  });

  it('matches a catalog item by exact name when there is no productId', () => {
    assert.equal(checkBillForRole('cashier', bill({}, { productId: undefined }), catalog).allowed, true);
  });

  it('a productId pointing at another product cannot reuse its lower price', () => {
    // Rate 500 is the price of p2, but the line claims p1
    assert.equal(checkBillForRole('cashier', bill({}, { rate: 500 }), catalog).allowed, false);
  });

  it('admin is never blocked', () => {
    const res = checkBillForRole('admin', bill({ additionalDiscount: 900, roundOffManual: 3 }, { rate: 1, productId: 'nope' }), catalog);
    assert.equal(res.allowed, true);
  });

  it('signed-out / unknown roles are treated as staff, not admin', () => {
    assert.equal(checkBillForRole(null, bill({ additionalDiscount: 5 }), catalog).allowed, false);
    assert.equal(checkBillForRole(undefined, bill({}, { rate: 1 }), catalog).allowed, false);
  });
});

describe('GST totals: old battery value still deducts, discount/round-off off for staff', () => {
  it('scrap exchange lowers the payable total and the total stays a whole rupee', () => {
    const inv = {
      customer: { stateCode: '32' },
      items: [{ name: 'Battery', qty: 1, rate: 14800, gstRate: 28, isTaxInclusive: false, category: 'battery' }],
      scrapExchange: { enabled: true, amount: 2000 },
      additionalDiscount: 0,
      roundOffManual: null,
    };
    const withScrap = calculateInvoiceTotals(inv, '32');
    const without = calculateInvoiceTotals({ ...inv, scrapExchange: { enabled: false, amount: 0 } }, '32');
    assert.ok(withScrap.netPayable < without.netPayable);
    assert.equal(Number.isInteger(withScrap.netPayable), true);
  });
});

describe('Audit helpers', () => {
  it('diffFields ignores bookkeeping and sorts', () => {
    const before = { a: 1, b: 2, updatedAt: 'x', updatedBy: 'u' };
    const after = { a: 1, b: 3, c: 1, updatedAt: 'y', updatedBy: 'v' };
    assert.deepEqual(diffFields(before, after), ['b', 'c']);
  });

  it('diffFields ignores defaults being filled in and item normalisation', () => {
    const before = { paymentStatus: 'Pending', items: [{ name: 'A', qty: 1, rate: 10 }] };
    const after = {
      paymentStatus: 'Pending', additionalDiscount: 0, roundOffManual: null, note: '',
      items: [{ name: 'A', qty: 1, rate: 10, discount: 0, specs: {}, id: 'item-xyz', category: 'battery' }],
    };
    assert.deepEqual(diffFields(before, after), []);
    const priced = { ...after, items: [{ ...after.items[0], rate: 9 }] };
    assert.deepEqual(diffFields(before, priced), ['items']);
  });

  it('describeChange shows values only for allow-listed keys', () => {
    const { fields, summary } = describeChange(
      { paymentStatus: 'Pending', accountNumber: '12345678901', netPayable: 100 },
      { paymentStatus: 'Paid', accountNumber: '99999999999', netPayable: 100 },
      { valueKeys: ['paymentStatus'] }
    );
    assert.deepEqual(fields, ['accountNumber', 'paymentStatus']);
    assert.match(summary, /paymentStatus: Pending → Paid/);
    assert.doesNotMatch(summary, /12345678901|99999999999/);
  });

  it('buildAuditEntry carries uid, role, action and outcome, and rejects bad input', () => {
    const e = buildAuditEntry({
      actor: { uid: 'u1', role: 'cashier' },
      action: 'invoice.update.denied',
      outcome: 'denied',
      targetCollection: 'invoices',
      targetId: 'inv1',
      summary: 'x'.repeat(900),
      changedFields: Array.from({ length: 80 }, (_, i) => `f${i}`),
    });
    assert.equal(e.actorUid, 'u1');
    assert.equal(e.actorRole, 'cashier');
    assert.equal(e.outcome, 'denied');
    assert.equal(e.summary.length, 500);
    assert.equal(e.changedFields.length, 40);
    assert.equal('createdAt' in e, false, 'timestamp is added by the server, never the client');
    assert.throws(() => buildAuditEntry({ actor: null, action: 'a', outcome: 'denied' }));
    assert.throws(() => buildAuditEntry({ actor: { uid: 'u', role: 'admin' }, action: 'a', outcome: 'maybe' }));
    assert.throws(() => buildAuditEntry({ actor: { uid: 'u', role: 'admin' }, outcome: 'allowed' }));
  });

  it('PermissionDeniedError uses the Firestore code', () => {
    const err = new PermissionDeniedError('no');
    assert.equal(err.code, 'permission-denied');
    assert.equal(err.name, 'PermissionDeniedError');
  });

  it('actionLabel gives plain-language names, including denied tries', () => {
    assert.equal(actionLabel('invoice.markPaid'), 'Marked bill Paid');
    assert.equal(actionLabel('invoice.update.denied'), 'Tried: edited issued bill');
    assert.equal(actionLabel('something.new'), 'something.new');
  });
});
