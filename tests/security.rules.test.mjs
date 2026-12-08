import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  setLogLevel,
} from 'firebase/firestore';

const PROJECT_ID = 'tps-battery-house';
const BUSINESS_ID = 'tps-battery-house';

const USERS = {
  admin: { uid: 'admin-uid', email: 'admin@tps.test', role: 'admin' },
  manager: { uid: 'manager-uid', email: 'manager@tps.test', role: 'manager' },
  userA: { uid: 'user-a-uid', email: 'usera@tps.test', role: 'cashier' },
  userB: { uid: 'user-b-uid', email: 'userb@tps.test', role: 'cashier' },
};

function getEmulatorHostPort() {
  const raw = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8980';
  const [host, portStr] = raw.split(':');
  return { host, port: Number(portStr) || 8980 };
}

function makeInvoicePayload(id, overrides = {}) {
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
    createdBy: USERS.userA.uid,
    ...overrides,
  };
}

function makeProductPayload(id, overrides = {}) {
  return {
    id,
    sku: `SKU-${id}`,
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

function makeCustomerPayload(overrides = {}) {
  return {
    name: 'Acme Motors',
    stateCode: '29',
    phone: '9876543210',
    ...overrides,
  };
}

function bizDoc(db, ...segments) {
  return doc(db, 'businesses', BUSINESS_ID, ...segments);
}

async function seedDatabase(testEnv) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, 'businesses', BUSINESS_ID), {
      businessName: 'TPS Batterys House',
    });

    for (const user of Object.values(USERS)) {
      await setDoc(bizDoc(db, 'members', user.uid), {
        uid: user.uid,
        email: user.email,
        displayName: user.role.toUpperCase(),
        role: user.role,
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        createdBy: USERS.admin.uid,
      });
    }

    await setDoc(bizDoc(db, 'counters', 'invoices_2026-27'), {
      lastSeq: 2,
      prefix: 'TPS/26-27/',
      lastInvoiceId: 'inv-user-b-pending',
      lastInvoiceNumber: 'TPS/26-27/0002',
    });

    await setDoc(bizDoc(db, 'customers', 'cust-1'), makeCustomerPayload({
      id: 'cust-1',
      name: 'Seeded Customer',
    }));

    await setDoc(bizDoc(db, 'products', 'prod-1'), makeProductPayload('prod-1'));

    await setDoc(
      bizDoc(db, 'invoices', 'inv-seed-paid'),
      makeInvoicePayload('inv-seed-paid', {
        invoiceNumber: 'TPS/26-27/0001',
        paymentStatus: 'Paid',
        financialYear: '2026-27',
        createdBy: USERS.userB.uid,
      }),
    );

    await setDoc(
      bizDoc(db, 'invoices', 'inv-user-b-pending'),
      makeInvoicePayload('inv-user-b-pending', {
        invoiceNumber: 'TPS/26-27/0002',
        paymentStatus: 'Pending',
        financialYear: '2026-27',
        createdBy: USERS.userB.uid,
      }),
    );

    await setDoc(bizDoc(db, 'staff_audit_logs', 'log-seed-1'), {
      id: 'log-seed-1',
      targetUid: USERS.userA.uid,
      targetEmail: USERS.userA.email,
      action: 'STAFF_APPROVED',
      newValue: { role: 'cashier' },
      actorUid: USERS.admin.uid,
      actorEmail: USERS.admin.email,
      timestamp: '2026-12-08T00:00:00.000Z',
      businessId: BUSINESS_ID,
    });
  });
}

describe('Firestore RBAC Security Rules (Emulator)', () => {
  let testEnv;

  before(async () => {
    setLogLevel('error');
    const { host, port } = getEmulatorHostPort();
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host, port },
    });
  });

  after(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedDatabase(testEnv);
  });

  function dbFor(user) {
    return testEnv
      .authenticatedContext(user.uid, { email: user.email })
      .firestore();
  }

  describe('Legitimate Flows', () => {
    it('allows staff (cashier) to create own draft invoice', async () => {
      const db = dbFor(USERS.userA);
      const draftRef = bizDoc(db, 'invoices', 'inv-draft-a1');
      await assertSucceeds(
        setDoc(draftRef, makeInvoicePayload('inv-draft-a1', { createdBy: USERS.userA.uid })),
      );
    });

    it('allows staff (cashier) to issue own sequential Pending invoice atomically', async () => {
      const db = dbFor(USERS.userA);
      const batch = writeBatch(db);
      const invoiceId = 'inv-issued-a1';
      const invoiceNumber = 'TPS/26-27/0003';

      batch.set(
        bizDoc(db, 'invoices', invoiceId),
        makeInvoicePayload(invoiceId, {
          invoiceNumber,
          paymentStatus: 'Pending',
          financialYear: '2026-27',
          createdBy: USERS.userA.uid,
        }),
      );
      batch.update(bizDoc(db, 'counters', 'invoices_2026-27'), {
        lastSeq: 3,
        prefix: 'TPS/26-27/',
        lastInvoiceId: invoiceId,
        lastInvoiceNumber: invoiceNumber,
        updatedBy: USERS.userA.uid,
      });
      batch.set(bizDoc(db, 'invoice_numbers', 'TPS_26-27_0003'), {
        invoiceId,
        invoiceNumber,
        financialYear: '2026-27',
        createdAt: '2026-12-08T10:05:00.000Z',
        createdBy: USERS.userA.uid,
      });

      await assertSucceeds(batch.commit());
    });

    it('allows staff (cashier) to read customers and products', async () => {
      const db = dbFor(USERS.userA);
      const custSnap = await assertSucceeds(getDoc(bizDoc(db, 'customers', 'cust-1')));
      const prodSnap = await assertSucceeds(getDoc(bizDoc(db, 'products', 'prod-1')));
      assert.equal(custSnap.exists(), true);
      assert.equal(prodSnap.exists(), true);
    });

    it('allows admin to manage settings, staff, and create audit logs', async () => {
      const db = dbFor(USERS.admin);

      await assertSucceeds(
        setDoc(bizDoc(db, 'settings', 'business_profile'), {
          businessName: 'TPS Batterys House',
          stateCode: '29',
          createdBy: USERS.admin.uid,
        }),
      );

      const batch = writeBatch(db);
      const newStaffUid = 'new-staff-uid';
      batch.set(bizDoc(db, 'members', newStaffUid), {
        uid: newStaffUid,
        email: 'newstaff@tps.test',
        displayName: 'New Staff',
        role: 'cashier',
        status: 'active',
        createdAt: '2026-12-08T10:10:00.000Z',
        createdBy: USERS.admin.uid,
      });
      batch.set(bizDoc(db, 'staff_audit_logs', 'log-approve-1'), {
        id: 'log-approve-1',
        targetUid: newStaffUid,
        targetEmail: 'newstaff@tps.test',
        action: 'STAFF_APPROVED',
        newValue: { role: 'cashier' },
        actorUid: USERS.admin.uid,
        actorEmail: USERS.admin.email,
        timestamp: '2026-12-08T10:10:00.000Z',
        businessId: BUSINESS_ID,
      });

      await assertSucceeds(batch.commit());
    });
  });

  describe('Security Trio Attack Proofs (Current Rules)', () => {
    it('a) [CRITICAL-1] Admin deleting a finalized (Paid) invoice currently SUCCEEDS', async () => {
      const db = dbFor(USERS.admin);
      await assertSucceeds(deleteDoc(bizDoc(db, 'invoices', 'inv-seed-paid')));
      const afterSnap = await getDoc(bizDoc(db, 'invoices', 'inv-seed-paid'));
      assert.equal(afterSnap.exists(), false);
      console.log('[PoC CRITICAL-1] Admin delete Paid invoice -> ALLOWED (document deleted)');
    });

    it('b) [CRITICAL-2] User A (cashier) creating an invoice with spoofed createdBy: userB_uid currently SUCCEEDS', async () => {
      const db = dbFor(USERS.userA);
      const spoofRef = bizDoc(db, 'invoices', 'inv-spoofed-a1');
      await assertSucceeds(
        setDoc(spoofRef, makeInvoicePayload('inv-spoofed-a1', { createdBy: USERS.userB.uid })),
      );
      const snap = await getDoc(spoofRef);
      assert.equal(snap.data().createdBy, USERS.userB.uid);
      console.log(`[PoC CRITICAL-2a] Cashier User A created invoice with spoofed createdBy=${snap.data().createdBy} -> ALLOWED`);
    });

    it('c) [CRITICAL-2] Manager updating User B invoice and creating/deleting customer & product currently SUCCEEDS', async () => {
      const db = dbFor(USERS.manager);

      await assertSucceeds(
        updateDoc(bizDoc(db, 'invoices', 'inv-user-b-pending'), {
          netPayable: 99999,
          updatedBy: USERS.manager.uid,
        }),
      );

      const custRef = bizDoc(db, 'customers', 'cust-mgr-1');
      await assertSucceeds(setDoc(custRef, makeCustomerPayload({ id: 'cust-mgr-1' })));
      await assertSucceeds(deleteDoc(custRef));

      const prodRef = bizDoc(db, 'products', 'prod-mgr-1');
      await assertSucceeds(setDoc(prodRef, makeProductPayload('prod-mgr-1')));
      await assertSucceeds(deleteDoc(prodRef));

      console.log('[PoC CRITICAL-2b] Manager updated User B invoice + created/deleted customer & product -> ALLOWED');
    });

    it('d) Admin updating/deleting staff_audit_logs is DENIED (log immutability)', async () => {
      const db = dbFor(USERS.admin);
      const logRef = bizDoc(db, 'staff_audit_logs', 'log-seed-1');

      const updateErr = await assertFails(updateDoc(logRef, { notes: 'tampered' }));
      const deleteErr = await assertFails(deleteDoc(logRef));

      assert.equal(updateErr.code, 'permission-denied');
      assert.equal(deleteErr.code, 'permission-denied');
      console.log(`[PoC Audit Immutability] Admin update/delete staff_audit_logs -> DENIED (${updateErr.code}, ${deleteErr.code})`);
    });

    it('e) User A (cashier) writing settings, members, staff_audit_logs, customers, products is DENIED', async () => {
      const db = dbFor(USERS.userA);

      const settingsErr = await assertFails(
        setDoc(bizDoc(db, 'settings', 'business_profile'), {
          businessName: 'Hacked',
          stateCode: '29',
        }),
      );
      const membersErr = await assertFails(
        setDoc(bizDoc(db, 'members', 'fake-uid'), {
          uid: 'fake-uid',
          email: 'fake@tps.test',
          displayName: 'Fake',
          role: 'admin',
          status: 'active',
          createdAt: '2026-12-08T10:00:00.000Z',
          createdBy: USERS.userA.uid,
        }),
      );
      const auditErr = await assertFails(
        setDoc(bizDoc(db, 'staff_audit_logs', 'log-fake-1'), {
          id: 'log-fake-1',
          targetUid: USERS.userB.uid,
          targetEmail: USERS.userB.email,
          action: 'STAFF_REMOVED',
          actorUid: USERS.userA.uid,
          actorEmail: USERS.userA.email,
          timestamp: '2026-12-08T10:00:00.000Z',
          businessId: BUSINESS_ID,
        }),
      );
      const custErr = await assertFails(
        setDoc(bizDoc(db, 'customers', 'cust-unauthorized'), makeCustomerPayload()),
      );
      const prodErr = await assertFails(
        setDoc(bizDoc(db, 'products', 'prod-unauthorized'), makeProductPayload('prod-unauthorized')),
      );

      for (const err of [settingsErr, membersErr, auditErr, custErr, prodErr]) {
        assert.equal(err.code, 'permission-denied');
      }
      console.log('[PoC Cashier Deny] Cashier writes to settings/members/staff_audit_logs/customers/products -> DENIED (permission-denied)');
    });
  });
});
