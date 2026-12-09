import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  getInvoiceLifecycle,
  CANONICAL_PAYMENT_MODES,
  VALID_PAYMENT_MODES,
} from '../src/utils/draftState.js';
import {
  canDeleteInvoice,
  canUserEditIssuedInvoice,
  ROLES,
  ACCOUNT_STATUS,
} from '../src/utils/permissions.js';

describe('State-Machine Unit Tests', () => {
  describe('getInvoiceLifecycle', () => {
    const persistedInvoices = [
      { id: 'inv_draft_1', invoiceNumber: 'DRAFT-100001', paymentStatus: 'Draft' },
      { id: 'inv_pending_1', invoiceNumber: 'TPS/2026-27/001', paymentStatus: 'Pending' },
      { id: 'inv_overdue_1', invoiceNumber: 'TPS/2026-27/002', paymentStatus: 'Overdue' },
      { id: 'inv_paid_1', invoiceNumber: 'TPS/2026-27/003', paymentStatus: 'Paid' },
      { id: 'inv_cancelled_1', invoiceNumber: 'TPS/2026-27/004', paymentStatus: 'Cancelled' },
    ];

    it('returns "new" for brand-new invoice with peeked sequential number not in persistedInvoices', () => {
      const brandNewWithPeek = {
        id: 'inv-999999',
        invoiceNumber: 'TPS/2026-27/010',
        paymentStatus: 'Pending',
      };
      assert.equal(getInvoiceLifecycle(brandNewWithPeek, persistedInvoices), 'new');
    });

    it('does not treat a brand-new Paid invoice with a peeked sequential number as issued (allows saving as Draft)', () => {
      const brandNewPaidWithPeek = {
        id: 'inv-1000001',
        invoiceNumber: 'TPS/2026-27/010',
        paymentStatus: 'Paid',
      };
      const lifecycle = getInvoiceLifecycle(brandNewPaidWithPeek, persistedInvoices);
      assert.equal(lifecycle, 'new');
      assert.equal(lifecycle === 'issued_pending' || lifecycle === 'issued_final', false);
    });

    it('returns "new" when invoice is null or has no matching persisted id', () => {
      assert.equal(getInvoiceLifecycle(null, persistedInvoices), 'new');
      assert.equal(getInvoiceLifecycle({ invoiceNumber: 'TPS/2026-27/001' }, persistedInvoices), 'new');
    });

    it('returns "draft" for persisted Draft invoices even if edited toward Pending', () => {
      const editedDraft = {
        id: 'inv_draft_1',
        invoiceNumber: 'DRAFT-100001',
        paymentStatus: 'Pending',
      };
      assert.equal(getInvoiceLifecycle(editedDraft, persistedInvoices), 'draft');
    });

    it('returns "issued_pending" for persisted Pending and Overdue invoices', () => {
      assert.equal(getInvoiceLifecycle({ id: 'inv_pending_1', paymentStatus: 'Pending' }, persistedInvoices), 'issued_pending');
      assert.equal(getInvoiceLifecycle({ id: 'inv_overdue_1', paymentStatus: 'Overdue' }, persistedInvoices), 'issued_pending');
    });

    it('returns "issued_final" for persisted Paid and Cancelled invoices', () => {
      assert.equal(getInvoiceLifecycle({ id: 'inv_paid_1', paymentStatus: 'Paid' }, persistedInvoices), 'issued_final');
      assert.equal(getInvoiceLifecycle({ id: 'inv_cancelled_1', paymentStatus: 'Cancelled' }, persistedInvoices), 'issued_final');
    });
  });

  describe('canUserEditIssuedInvoice across roles', () => {
    const activeAdmin = { role: ROLES.ADMIN, status: ACCOUNT_STATUS.ACTIVE };
    const activeManager = { role: ROLES.MANAGER, status: ACCOUNT_STATUS.ACTIVE };
    const activeCashier = { role: ROLES.CASHIER, status: ACCOUNT_STATUS.ACTIVE };
    const disabledAdmin = { role: ROLES.ADMIN, status: ACCOUNT_STATUS.DISABLED };

    it('denies inactive, disabled, or missing members', () => {
      assert.equal(canUserEditIssuedInvoice(null, { paymentStatus: 'Pending' }).allowed, false);
      assert.equal(canUserEditIssuedInvoice(disabledAdmin, { paymentStatus: 'Pending' }).allowed, false);
    });

    it('allows active admin to edit any issued invoice', () => {
      for (const paymentStatus of ['Pending', 'Overdue', 'Paid', 'Cancelled']) {
        assert.equal(canUserEditIssuedInvoice(activeAdmin, { paymentStatus }).allowed, true);
      }
    });

    it('allows active manager to edit Pending/Overdue but denies Paid/Cancelled', () => {
      assert.equal(canUserEditIssuedInvoice(activeManager, { paymentStatus: 'Pending' }).allowed, true);
      assert.equal(canUserEditIssuedInvoice(activeManager, { paymentStatus: 'Overdue' }).allowed, true);
      assert.equal(canUserEditIssuedInvoice(activeManager, { paymentStatus: 'Paid' }).allowed, false);
      assert.equal(canUserEditIssuedInvoice(activeManager, { paymentStatus: 'Cancelled' }).allowed, false);
    });

    it('denies active cashier from editing any issued invoice', () => {
      for (const paymentStatus of ['Pending', 'Overdue', 'Paid', 'Cancelled']) {
        assert.equal(canUserEditIssuedInvoice(activeCashier, { paymentStatus }).allowed, false);
      }
    });
  });

  describe('Canonical Payment Modes', () => {
    it('maps every UI payment mode option to a canonical VALID_PAYMENT_MODES value', () => {
      assert.equal(CANONICAL_PAYMENT_MODES.length, 4);
      for (const option of CANONICAL_PAYMENT_MODES) {
        assert.equal(
          VALID_PAYMENT_MODES.has(option.value),
          true,
          `Expected "${option.value}" to be in VALID_PAYMENT_MODES`
        );
      }

      assert.deepEqual(
        CANONICAL_PAYMENT_MODES.map((m) => m.value),
        ['Cash', 'UPI / QR Code', 'Debit/Credit Card', 'Bank Transfer']
      );
      assert.deepEqual(
        CANONICAL_PAYMENT_MODES.map((m) => m.label),
        ['Cash', 'UPI', 'Card', 'Bank Transfer']
      );
    });
  });

  describe('canDeleteInvoice & Manager Ownership Checks (Red-Team)', () => {
    it('allows admin to delete only Draft invoices and denies Paid/Pending/Cancelled/Overdue', () => {
      assert.equal(canDeleteInvoice(ROLES.ADMIN, { paymentStatus: 'Draft' }), true);
      for (const status of ['Paid', 'Pending', 'Cancelled', 'Overdue']) {
        assert.equal(canDeleteInvoice(ROLES.ADMIN, { paymentStatus: status }), false);
      }
      for (const role of [ROLES.MANAGER, ROLES.CASHIER, null, undefined, 'visitor']) {
        assert.equal(canDeleteInvoice(role, { paymentStatus: 'Draft' }), false);
        assert.equal(canDeleteInvoice(role), false);
      }
    });

    it('denies manager from editing another user issued invoice when uid and createdBy are present', () => {
      const managerA = { uid: 'mgr-a', role: ROLES.MANAGER, status: ACCOUNT_STATUS.ACTIVE };
      const ownPending = { paymentStatus: 'Pending', createdBy: 'mgr-a' };
      const otherPending = { paymentStatus: 'Pending', createdBy: 'mgr-b' };

      assert.equal(canUserEditIssuedInvoice(managerA, ownPending).allowed, true);
      assert.equal(canUserEditIssuedInvoice(managerA, otherPending).allowed, false);
    });

    it('handles empty-string or missing ids in getInvoiceLifecycle safely', () => {
      const persisted = [{ id: '', invoiceNumber: 'BAD', paymentStatus: 'Paid' }];
      assert.equal(getInvoiceLifecycle({ id: '', paymentStatus: 'Draft' }, persisted), 'new');
      assert.equal(getInvoiceLifecycle({ id: undefined, paymentStatus: 'Draft' }, persisted), 'new');
    });
  });
});
