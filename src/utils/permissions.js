/**
 * TPS Battery House — Centralized Role-Based Access Control (RBAC) Permissions
 *
 * Enforces role definitions and granular capability checks across:
 * - Admin: Full operational & financial authority, settings & member management
 * - Manager: Creates new bills at saved catalog prices. Cannot edit issued bills,
 *            mark bills Paid, give discounts, set manual round-off, or change prices/settings.
 * - Cashier: Same billing limits as Manager.
 *
 * Staff who need an issued bill corrected, a discount, or a price change contact the admin
 * directly. There is deliberately no OTP, SMS, approval queue, or Cloud Function.
 */

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  MANAGER: 'manager',
  CASHIER: 'cashier',
});

export const ACCOUNT_STATUS = Object.freeze({
  ACTIVE: 'active',
  DISABLED: 'disabled',
});

export const ROLE_CONFIG = Object.freeze({
  [ROLES.ADMIN]: {
    id: ROLES.ADMIN,
    label: 'Administrator',
    badgeColor: 'bg-red-500/10 text-red-400 border-red-500/20',
    description: 'Full administrative access to all stores, financial records, settings, and staff.',
  },
  [ROLES.MANAGER]: {
    id: ROLES.MANAGER,
    label: 'Store Manager',
    badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    description: 'Operational store manager with billing and issued-invoice correction authority.',
  },
  [ROLES.CASHIER]: {
    id: ROLES.CASHIER,
    label: 'Billing Cashier',
    badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    description: 'Front-desk point-of-sale cashier for GST bill generation and payment receipt.',
  },
});

/**
 * Detailed permission matrix mapped to roles
 */
export const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: {
    canViewDashboard: true,
    dashboardLevel: 'full',
    canCreateInvoice: true,
    canViewInvoices: true,
    canEditInvoice: true,
    canDeleteInvoice: true,
    canManageCatalog: true,
    canViewCatalog: true,
    canManageCustomers: true,
    canViewCustomers: true,
    canManageStaff: true,
    canManageSettings: true,
    canMarkInvoicePaid: true,
    canChangePrices: true,
    canGiveDiscount: true,
    canSetManualRoundOff: true,
    canViewAuditLog: true,
  },
  [ROLES.MANAGER]: {
    canViewDashboard: true,
    dashboardLevel: 'view',
    canCreateInvoice: true,
    canViewInvoices: true,
    canEditInvoice: false, // Admin-only: issued bills are corrected by the admin
    canDeleteInvoice: false,
    canManageCatalog: false,
    canViewCatalog: true,
    canManageCustomers: false,
    canViewCustomers: true,
    canManageStaff: false,
    canManageSettings: false,
    canMarkInvoicePaid: false,
    canChangePrices: false,
    canGiveDiscount: false,
    canSetManualRoundOff: false,
    canViewAuditLog: false,
  },
  [ROLES.CASHIER]: {
    canViewDashboard: true,
    dashboardLevel: 'limited',
    canCreateInvoice: true,
    canViewInvoices: true,
    canEditInvoice: false, // Restricted: cashiers can create fresh bills, but cannot alter issued invoices
    canDeleteInvoice: false,
    canManageCatalog: false,
    canViewCatalog: true,
    canManageCustomers: false,
    canViewCustomers: true,
    canManageStaff: false,
    canManageSettings: false,
    canMarkInvoicePaid: false,
    canChangePrices: false,
    canGiveDiscount: false,
    canSetManualRoundOff: false,
    canViewAuditLog: false,
  },
});

/**
 * Returns permissions object for a given role (defaults to no permissions if invalid/missing)
 */
export function getPermissionsForRole(role) {
  if (!role || !ROLE_PERMISSIONS[role]) {
    return Object.freeze({
      canViewDashboard: false,
      dashboardLevel: 'none',
      canCreateInvoice: false,
      canViewInvoices: false,
      canEditInvoice: false,
      canDeleteInvoice: false,
      canManageCatalog: false,
      canViewCatalog: false,
      canManageCustomers: false,
      canViewCustomers: false,
      canManageStaff: false,
      canManageSettings: false,
      canMarkInvoicePaid: false,
      canChangePrices: false,
      canGiveDiscount: false,
      canSetManualRoundOff: false,
      canViewAuditLog: false,
    });
  }
  return ROLE_PERMISSIONS[role];
}

/**
 * Individual granular helper predicates
 */
export function hasPermission(role, permissionKey) {
  const perms = getPermissionsForRole(role);
  return Boolean(perms[permissionKey]);
}

export function canDeleteInvoice(role, invoice = null) {
  if (!hasPermission(role, 'canDeleteInvoice')) {
    return false;
  }
  if (invoice) {
    return invoice.paymentStatus === 'Draft';
  }
  return true;
}

export function canEditInvoice(role) {
  return hasPermission(role, 'canEditInvoice');
}

export function canManageStaff(role) {
  return hasPermission(role, 'canManageStaff');
}

export function canManageSettings(role) {
  return hasPermission(role, 'canManageSettings');
}

export function canManageCatalog(role) {
  return hasPermission(role, 'canManageCatalog');
}

export function canCreateInvoice(role) {
  return hasPermission(role, 'canCreateInvoice');
}

/**
 * Evaluates whether a user/member has permission to edit an already-issued invoice
 * (any non-Draft bill: corrections, marking Pending as Paid, cancelling).
 * Admin only. Managers and cashiers must contact the admin directly.
 */
export function canUserEditIssuedInvoice(member, _existingInvoice) {
  if (!member || member.status !== ACCOUNT_STATUS.ACTIVE) {
    return {
      allowed: false,
      reason: 'Access Denied: Only active staff members can update invoices.',
    };
  }

  if (member.role === ROLES.ADMIN) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Access Denied: Only the admin can change a bill after it is issued. Please contact the admin.',
  };
}
