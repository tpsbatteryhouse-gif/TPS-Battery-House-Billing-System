/**
 * Rules tests for admin-only billing controls and the audit log.
 *
 * Covers admin, manager, cashier and signed-out users, allowed and denied.
 * Run via: npm run test:rules (Firestore emulator only; never live data).
 *
 * NOT covered (cannot be expressed in rules): per-line catalog price checks.
 * That limit is enforced by the app and tested in tests/invoiceGuards.unit.test.mjs.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  writeBatch,
  serverTimestamp,
  setLogLevel,
} from 'firebase/firestore';

const PROJECT_ID = 'tps-battery-house';
const BUSINESS_ID = 'tps-battery-house';

const USERS = {
  admin: { uid: 'admin-uid', email: 'admin@tps.test', role: 'admin' },
  manager: { uid: 'manager-uid', email: 'manager@tps.test', role: 'manager' },
  cashier: { uid: 'cashier-uid', email: 'cashier@tps.test', role: 'cashier' },
};

function emulatorHostPort() {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8980';
  const [host, portStr] = raw.split(':');
  return { host, port: Number(portStr) || 8980 };
}

const biz = (db, ...segments) => doc(db, 'businesses', BUSINESS_ID, ...segments);
const bizCol = (db, name) => collection(db, 'businesses', BUSINESS_ID, name);

function invoice(id, overrides = {}) {
  return {
    id,
    invoiceNumber: 'DRAFT-001',
    invoiceDate: '2026-12-08',
    dueDate: '2026-12-15',
    paymentStatus: 'Draft',
    paymentMode: 'Cash',
    customer: { name: 'Walk-in Customer' },
    items: [{ name: '150Ah Battery', qty: 1, rate: 12000 }],
    netPayable: 12000,
    createdAt: '2026-12-08T10:00:00.000Z',
    createdBy: USERS.cashier.uid,
    ...overrides,
  };
}

function product(overrides = {}) {
  return {
    id: 'prod-1',
    sku: 'SKU-prod-1',
    name: 'Exide 150Ah Tubular',
    category: 'battery',
    specs: { capacity: '150Ah' },
    unit: 'pcs',
    hsn: '85072000',
    sellingPrice: 12500,
    gstRate: 28,
    isTaxInclusive: true,
    status: 'active',
    ...overrides,
  };
}

function auditEntry(user, overrides = {}) {
  return {
    actorUid: user.uid,
    actorRole: user.role,
    action: 'invoice.update',
    outcome: 'allowed',
    targetCollection: 'invoices',
    targetId: 'inv-pending',
    summary: 'Marked Pending as Paid',
    changedFields: ['paymentStatus'],
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

async function seed(testEnv) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'businesses', BUSINESS_ID), { businessName: 'TPS Power House' });
    for (const u of Object.values(USERS)) {
      await setDoc(biz(db, 'members', u.uid), {
        uid: u.uid,
        email: u.email,
        displayName: u.role.toUpperCase(),
        role: u.role,
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: USERS.admin.uid,
      });
    }
    await setDoc(biz(db, 'counters', 'invoices_2026-27'), {
      lastSeq: 2,
      prefix: 'TPS/26-27/',
      lastInvoiceId: 'inv-pending',
      lastInvoiceNumber: 'TPS/26-27/0002',
    });
    await setDoc(biz(db, 'products', 'prod-1'), product());
    await setDoc(
      biz(db, 'invoices', 'inv-pending'),
      invoice('inv-pending', {
        invoiceNumber: 'TPS/26-27/0002',
        paymentStatus: 'Pending',
        financialYear: '2026-27',
        createdBy: USERS.cashier.uid,
      }),
    );
    await setDoc(
      biz(db, 'invoices', 'inv-manager-pending'),
      invoice('inv-manager-pending', {
        invoiceNumber: 'TPS/26-27/0001',
        paymentStatus: 'Pending',
        financialYear: '2026-27',
        createdBy: USERS.manager.uid,
      }),
    );
    await setDoc(
      biz(db, 'invoices', 'inv-cashier-draft'),
      invoice('inv-cashier-draft', { invoiceNumber: 'DRAFT-SEED', createdBy: USERS.cashier.uid }),
    );
    await setDoc(biz(db, 'settings', 'business_profile'), {
      businessName: 'TPS Power House',
      stateCode: '32',
      email: 'tpsbatterys@gmail.com',
      createdBy: USERS.admin.uid,
    });
    await setDoc(biz(db, 'settings', 'admin_config'), { primaryAdminUid: USERS.admin.uid });
    await setDoc(biz(db, 'audit_logs', 'seed-log'), {
      actorUid: USERS.admin.uid,
      actorRole: 'admin',
      action: 'seed',
      outcome: 'allowed',
      createdAt: new Date('2026-12-01T00:00:00Z'),
    });
  });
}

// Issues a brand-new invoice (counter + reservation + invoice) in one batch as `user`.
function issueNewInvoice(db, user, id, overrides = {}) {
  const invoiceNumber = 'TPS/26-27/0003';
  const batch = writeBatch(db);
  batch.set(
    biz(db, 'invoices', id),
    invoice(id, {
      invoiceNumber,
      paymentStatus: 'Pending',
      financialYear: '2026-27',
      createdBy: user.uid,
      ...overrides,
    }),
  );
  batch.update(biz(db, 'counters', 'invoices_2026-27'), {
    lastSeq: 3,
    prefix: 'TPS/26-27/',
    lastInvoiceId: id,
    lastInvoiceNumber: invoiceNumber,
    updatedBy: user.uid,
  });
  batch.set(biz(db, 'invoice_numbers', 'TPS_26-27_0003'), {
    invoiceId: id,
    invoiceNumber,
    financialYear: '2026-27',
    createdAt: '2026-12-08T10:05:00.000Z',
    createdBy: user.uid,
  });
  return batch.commit();
}

describe('Admin-only billing controls and audit log (rules, emulator)', () => {
  let testEnv;

  before(async () => {
    setLogLevel('error');
    const { host, port } = emulatorHostPort();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'), host, port },
    });
  });
  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });
  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seed(testEnv);
  });

  const as = (user) => testEnv.authenticatedContext(user.uid, { email: user.email }).firestore();
  const signedOut = () => testEnv.unauthenticatedContext().firestore();

  describe('New bills by staff: no discount, no manual round-off', () => {
    for (const who of ['cashier', 'manager']) {
      const user = USERS[who];

      it(`${who}: creating a draft with an invoice discount is DENIED`, async () => {
        await assertFails(
          setDoc(biz(as(user), 'invoices', 'd1'), invoice('d1', { createdBy: user.uid, additionalDiscount: 50 })),
        );
      });

      it(`${who}: creating a draft with a manual round-off is DENIED`, async () => {
        await assertFails(
          setDoc(biz(as(user), 'invoices', 'd2'), invoice('d2', { createdBy: user.uid, roundOffManual: 0.4 })),
        );
      });

      it(`${who}: issuing a new bill with a discount is DENIED`, async () => {
        await assertFails(issueNewInvoice(as(user), user, 'n1', { additionalDiscount: 100 }));
      });

      it(`${who}: issuing a new bill with a manual round-off is DENIED`, async () => {
        await assertFails(issueNewInvoice(as(user), user, 'n2', { roundOffManual: -3 }));
      });

      it(`${who}: issuing a new bill at normal price with old battery value is ALLOWED`, async () => {
        await assertSucceeds(
          issueNewInvoice(as(user), user, 'n3', {
            additionalDiscount: 0,
            roundOffManual: null,
            scrapExchange: { enabled: true, amount: 2000, description: 'Old 150Ah battery' },
          }),
        );
      });

      it(`${who}: a bill with no discount fields at all is ALLOWED`, async () => {
        await assertSucceeds(issueNewInvoice(as(user), user, 'n4'));
      });
    }

    it('cashier: adding a discount to their own draft is DENIED', async () => {
      await assertFails(
        updateDoc(biz(as(USERS.cashier), 'invoices', 'inv-cashier-draft'), { additionalDiscount: 25 }),
      );
    });

    it('cashier: editing their own draft without a discount is ALLOWED', async () => {
      await assertSucceeds(
        updateDoc(biz(as(USERS.cashier), 'invoices', 'inv-cashier-draft'), { notes: 'call customer' }),
      );
    });

    it('admin: creating a bill with a discount and manual round-off is ALLOWED', async () => {
      await assertSucceeds(
        issueNewInvoice(as(USERS.admin), USERS.admin, 'a1', { additionalDiscount: 200, roundOffManual: 0.5 }),
      );
    });

    it('signed-out: creating any invoice is DENIED', async () => {
      await assertFails(setDoc(biz(signedOut(), 'invoices', 'x1'), invoice('x1')));
    });
  });

  describe('Issued bills: admin only', () => {
    const markPaid = { paymentStatus: 'Paid', updatedBy: 'x', updatedAt: '2026-12-09T00:00:00.000Z' };

    it('admin: Pending -> Paid on an issued bill is ALLOWED', async () => {
      await assertSucceeds(updateDoc(biz(as(USERS.admin), 'invoices', 'inv-pending'), markPaid));
    });

    it('admin: editing an issued bill amount is ALLOWED', async () => {
      await assertSucceeds(
        updateDoc(biz(as(USERS.admin), 'invoices', 'inv-pending'), { netPayable: 11000 }),
      );
    });

    for (const who of ['cashier', 'manager']) {
      const user = USERS[who];
      it(`${who}: marking their own Pending bill as Paid is DENIED`, async () => {
        const id = who === 'manager' ? 'inv-manager-pending' : 'inv-pending';
        await assertFails(updateDoc(biz(as(user), 'invoices', id), markPaid));
      });

      it(`${who}: editing an issued bill (notes) is DENIED`, async () => {
        const id = who === 'manager' ? 'inv-manager-pending' : 'inv-pending';
        await assertFails(updateDoc(biz(as(user), 'invoices', id), { notes: 'sneaky' }));
      });

      it(`${who}: cancelling an issued bill is DENIED`, async () => {
        const id = who === 'manager' ? 'inv-manager-pending' : 'inv-pending';
        await assertFails(updateDoc(biz(as(user), 'invoices', id), { paymentStatus: 'Cancelled' }));
      });

      it(`${who}: changing the amount of an issued bill is DENIED`, async () => {
        const id = who === 'manager' ? 'inv-manager-pending' : 'inv-pending';
        await assertFails(updateDoc(biz(as(user), 'invoices', id), { netPayable: 1 }));
      });
    }

    it('signed-out: updating an issued bill is DENIED', async () => {
      await assertFails(updateDoc(biz(signedOut(), 'invoices', 'inv-pending'), markPaid));
    });
  });

  describe('Prices and settings: admin only', () => {
    it('admin: changing a product price is ALLOWED', async () => {
      await assertSucceeds(updateDoc(biz(as(USERS.admin), 'products', 'prod-1'), { sellingPrice: 13000 }));
    });

    for (const who of ['cashier', 'manager']) {
      it(`${who}: changing a product price is DENIED`, async () => {
        await assertFails(updateDoc(biz(as(USERS[who]), 'products', 'prod-1'), { sellingPrice: 1 }));
      });
      it(`${who}: changing business settings is DENIED`, async () => {
        await assertFails(updateDoc(biz(as(USERS[who]), 'settings', 'business_profile'), { businessName: 'Hacked' }));
      });
    }

    it('admin: changing business settings is ALLOWED; email stays a separate editable field', async () => {
      await assertSucceeds(
        updateDoc(biz(as(USERS.admin), 'settings', 'business_profile'), { email: 'new@example.com' }),
      );
    });

    it('signed-out: reading or changing prices/settings is DENIED', async () => {
      await assertFails(getDoc(biz(signedOut(), 'products', 'prod-1')));
      await assertFails(updateDoc(biz(signedOut(), 'products', 'prod-1'), { sellingPrice: 1 }));
      await assertFails(updateDoc(biz(signedOut(), 'settings', 'business_profile'), { businessName: 'x' }));
    });
  });

  describe('Audit log: admin batch entries', () => {
    it('admin: invoice change + log entry in ONE batch is ALLOWED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'invoices', 'inv-pending'), { paymentStatus: 'Paid', updatedBy: USERS.admin.uid });
      batch.set(doc(bizCol(db, 'audit_logs')), auditEntry(USERS.admin));
      await assertSucceeds(batch.commit());
    });

    it('admin: product price change + log entry in ONE batch is ALLOWED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'products', 'prod-1'), { sellingPrice: 13000 });
      batch.set(
        doc(bizCol(db, 'audit_logs')),
        auditEntry(USERS.admin, { action: 'product.update', targetCollection: 'products', targetId: 'prod-1', changedFields: ['sellingPrice'] }),
      );
      await assertSucceeds(batch.commit());
    });

    it('admin: settings change + log entry in ONE batch is ALLOWED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'settings', 'business_profile'), { phone: '+91 9000000000' });
      batch.set(
        doc(bizCol(db, 'audit_logs')),
        auditEntry(USERS.admin, { action: 'settings.update', targetCollection: 'settings', targetId: 'business_profile', changedFields: ['phone'] }),
      );
      await assertSucceeds(batch.commit());
    });

    it('admin: a standalone log entry with NO matching change is DENIED (forgery)', async () => {
      await assertFails(addDoc(bizCol(as(USERS.admin), 'audit_logs'), auditEntry(USERS.admin)));
    });

    it('admin: a log entry pointing at a document the batch did not change is DENIED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'products', 'prod-1'), { sellingPrice: 13000 });
      batch.set(doc(bizCol(db, 'audit_logs')), auditEntry(USERS.admin)); // points at inv-pending
      await assertFails(batch.commit());
    });

    it('admin: a client-chosen timestamp (backdating) is DENIED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'invoices', 'inv-pending'), { paymentStatus: 'Paid' });
      batch.set(doc(bizCol(db, 'audit_logs')), auditEntry(USERS.admin, { createdAt: new Date('2020-01-01T00:00:00Z') }));
      await assertFails(batch.commit());
    });

    it("admin: forging another user's uid or a different role is DENIED", async () => {
      const db = as(USERS.admin);
      const mk = (over) => {
        const b = writeBatch(db);
        b.update(biz(db, 'invoices', 'inv-pending'), { paymentStatus: 'Paid' });
        b.set(doc(bizCol(db, 'audit_logs')), auditEntry(USERS.admin, over));
        return b.commit();
      };
      await assertFails(mk({ actorUid: USERS.cashier.uid }));
      await assertFails(mk({ actorRole: 'cashier' }));
    });

    it('admin: an action name that does not belong to the target collection is DENIED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'products', 'prod-1'), { sellingPrice: 13000 });
      batch.set(
        doc(bizCol(db, 'audit_logs')),
        auditEntry(USERS.admin, { action: 'invoice.markPaid', targetCollection: 'products', targetId: 'prod-1' }),
      );
      await assertFails(batch.commit());
    });

    it('admin: extra unknown fields in a log entry are DENIED', async () => {
      const db = as(USERS.admin);
      const batch = writeBatch(db);
      batch.update(biz(db, 'invoices', 'inv-pending'), { paymentStatus: 'Paid' });
      batch.set(doc(bizCol(db, 'audit_logs')), auditEntry(USERS.admin, { extra: 'x' }));
      await assertFails(batch.commit());
    });

    it('admin: reading the log is ALLOWED', async () => {
      const snap = await assertSucceeds(getDocs(bizCol(as(USERS.admin), 'audit_logs')));
      if (snap.size !== 1) throw new Error(`expected 1 seeded entry, got ${snap.size}`);
    });

    it('admin: updating or deleting a log entry is DENIED (immutable)', async () => {
      const db = as(USERS.admin);
      await assertFails(updateDoc(biz(db, 'audit_logs', 'seed-log'), { summary: 'edited' }));
      await assertFails(deleteDoc(biz(db, 'audit_logs', 'seed-log')));
    });
  });

  describe('Audit log: denied attempts logged by the app', () => {
    for (const who of ['cashier', 'manager']) {
      const user = USERS[who];

      it(`${who}: logging their own denied attempt is ALLOWED`, async () => {
        await assertSucceeds(
          addDoc(
            bizCol(as(user), 'audit_logs'),
            auditEntry(user, { outcome: 'denied', action: 'invoice.markPaid.denied', summary: 'Tried to mark Pending as Paid' }),
          ),
        );
      });

      it(`${who}: logging a denied entry as someone else is DENIED`, async () => {
        await assertFails(
          addDoc(bizCol(as(user), 'audit_logs'), auditEntry(user, { outcome: 'denied', actorUid: USERS.admin.uid })),
        );
      });

      it(`${who}: logging a denied entry claiming the admin role is DENIED`, async () => {
        await assertFails(
          addDoc(bizCol(as(user), 'audit_logs'), auditEntry(user, { outcome: 'denied', actorRole: 'admin' })),
        );
      });

      it(`${who}: writing an 'allowed' entry is DENIED`, async () => {
        await assertFails(addDoc(bizCol(as(user), 'audit_logs'), auditEntry(user, { outcome: 'allowed' })));
      });

      it(`${who}: a backdated denied entry is DENIED`, async () => {
        await assertFails(
          addDoc(bizCol(as(user), 'audit_logs'), auditEntry(user, { outcome: 'denied', createdAt: new Date('2020-01-01') })),
        );
      });

      it(`${who}: reading the log is DENIED`, async () => {
        await assertFails(getDocs(bizCol(as(user), 'audit_logs')));
        await assertFails(getDoc(biz(as(user), 'audit_logs', 'seed-log')));
      });

      it(`${who}: updating or deleting any log entry is DENIED`, async () => {
        await assertFails(updateDoc(biz(as(user), 'audit_logs', 'seed-log'), { summary: 'x' }));
        await assertFails(deleteDoc(biz(as(user), 'audit_logs', 'seed-log')));
      });
    }

    it('signed-out: reading, creating, updating or deleting the log is DENIED', async () => {
      const db = signedOut();
      await assertFails(getDocs(bizCol(db, 'audit_logs')));
      await assertFails(addDoc(bizCol(db, 'audit_logs'), auditEntry(USERS.cashier, { outcome: 'denied' })));
      await assertFails(updateDoc(biz(db, 'audit_logs', 'seed-log'), { summary: 'x' }));
      await assertFails(deleteDoc(biz(db, 'audit_logs', 'seed-log')));
    });
  });
});
