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

    await setDoc(
      bizDoc(db, 'invoices', 'inv-seed-draft'),
      makeInvoicePayload('inv-seed-draft', {
        invoiceNumber: 'DRAFT-SEED-1',
        paymentStatus: 'Draft',
        createdBy: USERS.userA.uid,
      }),
    );

    await setDoc(
      bizDoc(db, 'invoices', 'inv-seed-cancelled'),
      makeInvoicePayload('inv-seed-cancelled', {
        invoiceNumber: 'TPS/26-27/0003',
        paymentStatus: 'Cancelled',
        financialYear: '2026-27',
        createdBy: USERS.userB.uid,
      }),
    );

    await setDoc(
      bizDoc(db, 'invoices', 'inv-manager-pending'),
      makeInvoicePayload('inv-manager-pending', {
        invoiceNumber: 'TPS/26-27/0004',
        paymentStatus: 'Pending',
        financialYear: '2026-27',
        createdBy: USERS.manager.uid,
      }),
    );

    await setDoc(
      bizDoc(db, 'invoices', 'inv-manager-overdue'),
      makeInvoicePayload('inv-manager-overdue', {
        invoiceNumber: 'TPS/26-27/0005',
        paymentStatus: 'Overdue',
        financialYear: '2026-27',
        createdBy: USERS.manager.uid,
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

    await setDoc(bizDoc(db, 'settings', 'business_profile'), {
      businessName: 'TPS Batterys House',
      stateCode: '32',
      createdBy: USERS.admin.uid,
    });

    await setDoc(bizDoc(db, 'settings', 'financial_details'), {
      bankName: 'State Bank of India',
      ifsc: 'SBIN0001234',
      accountNumber: '12345678901',
      createdBy: USERS.admin.uid,
    });

    await setDoc(bizDoc(db, 'settings', 'admin_config'), {
      primaryAdminUid: USERS.admin.uid,
    });

    await setDoc(bizDoc(db, 'settings', 'admin_guard'), {
      id: 'admin_guard',
      activeAdminCount: 1,
      lastSequence: 1,
    });

    await setDoc(bizDoc(db, 'invoice_numbers', 'TPS_26-27_0001'), {
      invoiceId: 'inv-seed-paid',
      invoiceNumber: 'TPS/26-27/0001',
      financialYear: '2026-27',
      createdAt: '2026-12-08T00:00:00.000Z',
      createdBy: USERS.userB.uid,
    });

    await setDoc(bizDoc(db, 'pending_registrations', USERS.userA.uid), {
      uid: USERS.userA.uid,
      email: USERS.userA.email,
      displayName: 'User A',
      status: 'pending',
      requestedAt: '2026-12-08T00:00:00.000Z',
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

    it('allows admin to manage settings, staff, customers, products, and create audit logs', async () => {
      const db = dbFor(USERS.admin);

      await assertSucceeds(
        setDoc(bizDoc(db, 'settings', 'business_profile'), {
          businessName: 'TPS Batterys House',
          stateCode: '29',
          createdBy: USERS.admin.uid,
        }),
      );

      await assertSucceeds(
        setDoc(bizDoc(db, 'customers', 'cust-admin-1'), makeCustomerPayload({
          id: 'cust-admin-1',
          name: 'Admin Managed Customer',
          createdBy: USERS.admin.uid,
        })),
      );
      await assertSucceeds(
        updateDoc(bizDoc(db, 'customers', 'cust-admin-1'), {
          phone: '9999999999',
          updatedBy: USERS.admin.uid,
        }),
      );

      await assertSucceeds(
        setDoc(bizDoc(db, 'products', 'prod-admin-1'), makeProductPayload('prod-admin-1', {
          createdBy: USERS.admin.uid,
        })),
      );
      await assertSucceeds(
        updateDoc(bizDoc(db, 'products', 'prod-admin-1'), {
          sellingPrice: 13000,
          updatedBy: USERS.admin.uid,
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

    it('allows admin to cancel a Paid invoice via update and delete a Draft invoice', async () => {
      const db = dbFor(USERS.admin);

      const paidRef = bizDoc(db, 'invoices', 'inv-seed-paid');
      await assertSucceeds(
        updateDoc(paidRef, {
          paymentStatus: 'Cancelled',
          updatedBy: USERS.admin.uid,
        }),
      );
      const paidSnap = await getDoc(paidRef);
      assert.equal(paidSnap.data().paymentStatus, 'Cancelled');

      const draftRef = bizDoc(db, 'invoices', 'inv-seed-draft');
      await assertSucceeds(deleteDoc(draftRef));
      const draftSnap = await getDoc(draftRef);
      assert.equal(draftSnap.exists(), false);
    });
  });

  describe('Hardened RBAC Attack Proofs (All Denied)', () => {
    it('a) Admin deleting a finalized (Paid), Pending, or Cancelled invoice is DENIED', async () => {
      const db = dbFor(USERS.admin);

      const paidErr = await assertFails(deleteDoc(bizDoc(db, 'invoices', 'inv-seed-paid')));
      const pendingErr = await assertFails(deleteDoc(bizDoc(db, 'invoices', 'inv-user-b-pending')));
      const cancelledErr = await assertFails(deleteDoc(bizDoc(db, 'invoices', 'inv-seed-cancelled')));

      for (const err of [paidErr, pendingErr, cancelledErr]) {
        assert.equal(err.code, 'permission-denied');
      }
    });

    it('b) User A (cashier) creating an invoice with spoofed createdBy: userB_uid is DENIED', async () => {
      const db = dbFor(USERS.userA);
      const spoofRef = bizDoc(db, 'invoices', 'inv-spoofed-a1');
      const err = await assertFails(
        setDoc(spoofRef, makeInvoicePayload('inv-spoofed-a1', { createdBy: USERS.userB.uid })),
      );
      assert.equal(err.code, 'permission-denied');
    });

    it('c) User A (manager) updating User B invoice is DENIED', async () => {
      const db = dbFor(USERS.manager);
      const err = await assertFails(
        updateDoc(bizDoc(db, 'invoices', 'inv-user-b-pending'), {
          netPayable: 99999,
          updatedBy: USERS.manager.uid,
        }),
      );
      assert.equal(err.code, 'permission-denied');
    });

    it('d) User A (manager) creating, updating, or deleting a customer or product is DENIED', async () => {
      const db = dbFor(USERS.manager);

      const custCreateErr = await assertFails(
        setDoc(bizDoc(db, 'customers', 'cust-mgr-1'), makeCustomerPayload({ id: 'cust-mgr-1' })),
      );
      const custUpdateErr = await assertFails(
        updateDoc(bizDoc(db, 'customers', 'cust-1'), { name: 'Tampered Customer' }),
      );
      const custDeleteErr = await assertFails(deleteDoc(bizDoc(db, 'customers', 'cust-1')));

      const prodCreateErr = await assertFails(
        setDoc(bizDoc(db, 'products', 'prod-mgr-1'), makeProductPayload('prod-mgr-1')),
      );
      const prodUpdateErr = await assertFails(
        updateDoc(bizDoc(db, 'products', 'prod-1'), { sellingPrice: 1 }),
      );
      const prodDeleteErr = await assertFails(deleteDoc(bizDoc(db, 'products', 'prod-1')));

      for (const err of [
        custCreateErr,
        custUpdateErr,
        custDeleteErr,
        prodCreateErr,
        prodUpdateErr,
        prodDeleteErr,
      ]) {
        assert.equal(err.code, 'permission-denied');
      }
    });

    it('e) User A (cashier or manager) injecting an unwhitelisted field on invoice update is DENIED', async () => {
      const cashierDb = dbFor(USERS.userA);
      const cashierErr = await assertFails(
        updateDoc(bizDoc(cashierDb, 'invoices', 'inv-seed-draft'), {
          notes: 'legit note',
          unwhitelistedField: 'injected',
        }),
      );
      assert.equal(cashierErr.code, 'permission-denied');

      const managerDb = dbFor(USERS.manager);
      const managerErr = await assertFails(
        updateDoc(bizDoc(managerDb, 'invoices', 'inv-manager-pending'), {
          notes: 'legit note',
          adminOverride: true,
        }),
      );
      assert.equal(managerErr.code, 'permission-denied');
    });

    it('f) Admin updating/deleting staff_audit_logs is DENIED (log immutability)', async () => {
      const db = dbFor(USERS.admin);
      const logRef = bizDoc(db, 'staff_audit_logs', 'log-seed-1');

      const updateErr = await assertFails(updateDoc(logRef, { notes: 'tampered' }));
      const deleteErr = await assertFails(deleteDoc(logRef));

      assert.equal(updateErr.code, 'permission-denied');
      assert.equal(deleteErr.code, 'permission-denied');
    });

    it('g) User A (cashier) writing settings, members, staff_audit_logs, customers, products is DENIED', async () => {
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
    });

    it('h) Staff (cashier & manager) cannot tamper with pending_registrations to self-approve or change assignedRole', async () => {
      for (const actor of [USERS.userA, USERS.manager]) {
        const db = dbFor(actor);
        const selfApproveErr = await assertFails(
          updateDoc(bizDoc(db, 'pending_registrations', USERS.userA.uid), {
            status: 'approved',
            assignedRole: 'admin',
          }),
        );
        const createApprovedErr = await assertFails(
          setDoc(bizDoc(db, 'pending_registrations', actor.uid), {
            uid: actor.uid,
            email: actor.email,
            displayName: 'Self Approved',
            status: 'approved',
            assignedRole: 'admin',
            requestedAt: '2026-12-08T10:00:00.000Z',
          }),
        );
        const deletePendingErr = await assertFails(
          deleteDoc(bizDoc(db, 'pending_registrations', USERS.userA.uid)),
        );
        for (const err of [selfApproveErr, createApprovedErr, deletePendingErr]) {
          assert.equal(err.code, 'permission-denied');
        }
      }
    });

    it('i) Staff cannot tamper with counters (decrement/skip) or overwrite/delete invoice_numbers', async () => {
      for (const actor of [USERS.userA, USERS.manager]) {
        const db = dbFor(actor);
        const decrementErr = await assertFails(
          updateDoc(bizDoc(db, 'counters', 'invoices_2026-27'), {
            lastSeq: 1,
            updatedBy: actor.uid,
          }),
        );
        const skipSeqErr = await assertFails(
          updateDoc(bizDoc(db, 'counters', 'invoices_2026-27'), {
            lastSeq: 99,
            updatedBy: actor.uid,
          }),
        );
        const overwriteReservationErr = await assertFails(
          setDoc(bizDoc(db, 'invoice_numbers', 'TPS_26-27_0001'), {
            invoiceId: 'inv-hijack',
            invoiceNumber: 'TPS/26-27/0001',
            financialYear: '2026-27',
            createdAt: '2026-12-08T10:00:00.000Z',
            createdBy: actor.uid,
          }),
        );
        const deleteReservationErr = await assertFails(
          deleteDoc(bizDoc(db, 'invoice_numbers', 'TPS_26-27_0001')),
        );
        for (const err of [decrementErr, skipSeqErr, overwriteReservationErr, deleteReservationErr]) {
          assert.equal(err.code, 'permission-denied');
        }
      }
    });

    it('j) Staff cannot update/delete protected settings or read financial_details/admin_config; Admin can read business_profile & financial_details', async () => {
      for (const actor of [USERS.userA, USERS.manager]) {
        const db = dbFor(actor);
        const readFinErr = await assertFails(getDoc(bizDoc(db, 'settings', 'financial_details')));
        const readAdminCfgErr = await assertFails(getDoc(bizDoc(db, 'settings', 'admin_config')));
        const updateProfileErr = await assertFails(
          updateDoc(bizDoc(db, 'settings', 'business_profile'), { businessName: 'Hijacked' }),
        );
        const updateFinErr = await assertFails(
          updateDoc(bizDoc(db, 'settings', 'financial_details'), { accountNumber: '999999' }),
        );
        const updateAdminCfgErr = await assertFails(
          updateDoc(bizDoc(db, 'settings', 'admin_config'), { primaryAdminUid: actor.uid }),
        );
        const updateGuardErr = await assertFails(
          updateDoc(bizDoc(db, 'settings', 'admin_guard'), { activeAdminCount: 0 }),
        );
        const deleteProfileErr = await assertFails(deleteDoc(bizDoc(db, 'settings', 'business_profile')));
        for (const err of [
          readFinErr,
          readAdminCfgErr,
          updateProfileErr,
          updateFinErr,
          updateAdminCfgErr,
          updateGuardErr,
          deleteProfileErr,
        ]) {
          assert.equal(err.code, 'permission-denied');
        }
      }

      const adminDb = dbFor(USERS.admin);
      const profileSnap = await assertSucceeds(getDoc(bizDoc(adminDb, 'settings', 'business_profile')));
      const finSnap = await assertSucceeds(getDoc(bizDoc(adminDb, 'settings', 'financial_details')));
      assert.equal(profileSnap.exists(), true);
      assert.equal(finSnap.exists(), true);

      // Even Admin cannot mutate admin_config directly
      const adminCfgWriteErr = await assertFails(
        updateDoc(bizDoc(adminDb, 'settings', 'admin_config'), { primaryAdminUid: 'other' }),
      );
      assert.equal(adminCfgWriteErr.code, 'permission-denied');
    });

    it('k) Staff cannot mutate createdBy on update or promote Draft to Paid without counter + invoice_numbers reservation', async () => {
      const cashierDb = dbFor(USERS.userA);
      const mutateCreatedByErr = await assertFails(
        updateDoc(bizDoc(cashierDb, 'invoices', 'inv-seed-draft'), {
          createdBy: USERS.userB.uid,
        }),
      );
      const promoteWithoutReservationErr = await assertFails(
        updateDoc(bizDoc(cashierDb, 'invoices', 'inv-seed-draft'), {
          paymentStatus: 'Paid',
          invoiceNumber: 'TPS/26-27/0099',
          financialYear: '2026-27',
        }),
      );
      assert.equal(mutateCreatedByErr.code, 'permission-denied');
      assert.equal(promoteWithoutReservationErr.code, 'permission-denied');
    });

    it('l) Staff batch-creating a Draft invoice paired with /invoice_numbers/{safeNumber} squatting is DENIED', async () => {
      for (const actor of [USERS.userA, USERS.manager]) {
        const db = dbFor(actor);
        const batch = writeBatch(db);
        const invoiceId = `inv-draft-squat-${actor.role}`;
        const invoiceNumber = 'TPS/26-27/0099';

        batch.set(
          bizDoc(db, 'invoices', invoiceId),
          makeInvoicePayload(invoiceId, {
            invoiceNumber,
            paymentStatus: 'Draft',
            financialYear: '2026-27',
            createdBy: actor.uid,
          }),
        );
        batch.set(bizDoc(db, 'invoice_numbers', 'TPS_26-27_0099'), {
          invoiceId,
          invoiceNumber,
          financialYear: '2026-27',
          createdAt: '2026-12-08T10:15:00.000Z',
          createdBy: actor.uid,
        });

        const err = await assertFails(batch.commit());
        assert.equal(err.code, 'permission-denied');
      }
    });

    it('m) Manager finalizing an Overdue invoice to Paid while altering netPayable/items is DENIED', async () => {
      const db = dbFor(USERS.manager);
      const overdueRef = bizDoc(db, 'invoices', 'inv-manager-overdue');

      const alterNetPayableErr = await assertFails(
        updateDoc(overdueRef, {
          paymentStatus: 'Paid',
          netPayable: 1,
          updatedBy: USERS.manager.uid,
        }),
      );
      const alterItemsErr = await assertFails(
        updateDoc(overdueRef, {
          paymentStatus: 'Paid',
          items: [{ name: 'Tampered Battery', qty: 1, rate: 12000 }],
          updatedBy: USERS.manager.uid,
        }),
      );

      assert.equal(alterNetPayableErr.code, 'permission-denied');
      assert.equal(alterItemsErr.code, 'permission-denied');
    });
  });
});
