import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Check,
  Copy,
  AlertTriangle,
  RefreshCw,
  Plus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth.js';
import { DEFAULT_BUSINESS_ID } from '../context/authConstants.js';
import { ROLES, ACCOUNT_STATUS } from '../utils/permissions.js';
import { formatDisplayName, replaceLegacyShopName } from '../utils/branding.js';
import {
  listStaffMembers,
  listPendingRegistrations,
  approveStaffMember,
  rejectStaffRegistration,
  updateStaffRole,
  updateStaffStatus,
  registerStaffMemberDirectly,
  listStaffAuditLogs,
  removeStaffMember,
  getPrimaryAdminConfig,
  normalizeEmail,
} from '../firebase/services/staffService.js';

const ROLE_OPTIONS = [
  {
    id: ROLES.CASHIER,
    label: 'Cashier',
    description: 'Billing & counter work. Cannot edit past bills or open Staff.',
  },
  {
    id: ROLES.MANAGER,
    label: 'Manager',
    description: 'Everyday shop work. Cannot open the Staff page.',
  },
  {
    id: ROLES.ADMIN,
    label: 'Administrator',
    description: 'Full access, including this Staff page.',
  },
];

export default function StaffManagementView({ business, onBackToDashboard }) {
  const { user } = useAuth();
  const businessId = business?.id || DEFAULT_BUSINESS_ID;

  // Active section tab: 'team' | 'requests' | 'log'
  const [activeTab, setActiveTab] = useState('team');

  // Datasets
  const [staffList, setStaffList] = useState([]);
  const [pendingList, setPendingList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [primaryAdminUid, setPrimaryAdminUid] = useState(null);

  // Loading & Action States
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // Interactive Card Expansion / Inline Confirmation States
  const [openId, setOpenId] = useState(''); // UID with details expanded
  const [confirmId, setConfirmId] = useState(''); // UID with inline remove confirmation
  const [roleEditId, setRoleEditId] = useState(''); // UID with inline role editor
  const [roleDraft, setRoleDraft] = useState(ROLES.CASHIER);
  const [pendingRoles, setPendingRoles] = useState({});
  const [copiedUid, setCopiedUid] = useState(null);

  // Add Staff Member Form State
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    email: '',
    role: ROLES.CASHIER,
  });

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const handleCopy = (uid) => {
    if (!uid) return;
    navigator.clipboard.writeText(uid);
    setCopiedUid(uid);
    setTimeout(() => setCopiedUid(null), 2000);
  };

  /**
   * Load all staff administration datasets
   */
  const loadData = useCallback(async () => {
    try {
      const [members, pending, logs, adminCfg] = await Promise.all([
        listStaffMembers(businessId),
        listPendingRegistrations(businessId),
        listStaffAuditLogs(businessId, 100),
        getPrimaryAdminConfig(businessId),
      ]);
      setStaffList(members || []);
      setPendingList(pending || []);
      setAuditLogs(logs || []);
      if (adminCfg?.primaryAdminUid) {
        setPrimaryAdminUid(adminCfg.primaryAdminUid);
      }
      setError(null);
    } catch (err) {
      console.error('[StaffManagementView] Failed to load staff data:', err);
      setError(err.message || 'Failed to load staff administration records.');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [businessId]);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve().then(() => {
      if (isMounted) {
        loadData();
      }
    });
    return () => {
      isMounted = false;
    };
  }, [loadData]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadData();
  };

  // Helper date formatters matching template: "7 Nov 2026" / "10 Nov 2026, 10:35 pm"
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const formatDate = (isoOrTs) => {
    if (!isoOrTs) return 'a date we do not know';
    try {
      const d = isoOrTs.toDate ? isoOrTs.toDate() : new Date(isoOrTs);
      if (isNaN(d.getTime())) return 'a date we do not know';
      return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    } catch {
      return 'a date we do not know';
    }
  };

  const formatDateTime = (isoOrTs) => {
    if (!isoOrTs) return 'Just now';
    try {
      const d = isoOrTs.toDate ? isoOrTs.toDate() : new Date(isoOrTs);
      if (isNaN(d.getTime())) return 'Just now';
      const h = d.getHours();
      const mm = ('0' + d.getMinutes()).slice(-2);
      const ampm = h < 12 ? 'am' : 'pm';
      const displayHours = (h % 12) || 12;
      return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${displayHours}:${mm} ${ampm}`;
    } catch {
      return 'Just now';
    }
  };

  const getInitials = (name) => {
    if (!name) return '?';
    return (
      name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w.charAt(0).toUpperCase())
        .join('') || '?'
    );
  };

  // Roles styling metadata
  const ROLE_CONFIGS = {
    admin: { label: 'Administrator', fg: '#FFC857', bg: '#2A2210', note: 'Full access' },
    manager: { label: 'Manager', fg: '#5BC0FF', bg: '#10263A', note: 'Everyday shop work' },
    cashier: { label: 'Cashier', fg: '#D8D2C4', bg: '#262B33', note: 'Billing & counter work' },
  };

  // Pending count for tab badge
  const pendingCount = useMemo(() => {
    return pendingList.filter((r) => r.status === 'pending').length;
  }, [pendingList]);

  // Pluralization helper
  const pluralize = (count, singular, plural) => {
    return `${count} ${count === 1 ? singular : plural}`;
  };

  // -------------------------------------------------------------
  // Add Staff Member Handler
  // -------------------------------------------------------------
  const handleSaveNewStaff = async () => {
    const name = form.name.trim();
    const email = normalizeEmail(form.email);

    if (!name) {
      setFormError('Please type the name.');
      return;
    }
    if (!email || email.indexOf('@') < 1 || email.indexOf('.') < 0) {
      setFormError('Please type a correct email. Example: ravi@gmail.com');
      return;
    }
    if (staffList.some((m) => normalizeEmail(m.email) === email)) {
      setFormError('This email is already in your team.');
      return;
    }

    try {
      setActionLoading(true);
      setFormError('');

      // Check if this email already submitted a pending registration request
      const existingPending = pendingList.find(
        (p) => normalizeEmail(p.email) === email && p.status === 'pending'
      );

      if (existingPending) {
        // Approve their existing pending registration with the chosen role
        await approveStaffMember(businessId, existingPending.uid, form.role, user);
        showToast(`Approved and added "${name}" as ${ROLE_CONFIGS[form.role]?.label || form.role}.`);
      } else {
        // Direct member provisioning
        const newUid = `staff_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
        await registerStaffMemberDirectly(
          businessId,
          {
            uid: newUid,
            email,
            displayName: name,
            role: form.role,
          },
          user
        );
        showToast(`Added "${name}" to the team.`);
      }

      setFormOpen(false);
      setForm({ name: '', email: '', role: ROLES.CASHIER });
      setActiveTab('team');
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Add staff member failed:', err);
      setFormError(err.message || 'Failed to add staff member. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Change Role Handler
  // -------------------------------------------------------------
  const handleSaveRole = async (targetMember) => {
    if (!targetMember) return;
    try {
      setActionLoading(true);
      await updateStaffRole(businessId, targetMember.uid, roleDraft, user);
      showToast(`Changed role for "${formatDisplayName(targetMember.displayName, targetMember.email)}" to ${ROLE_CONFIGS[roleDraft]?.label || roleDraft}.`);
      setRoleEditId('');
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Role update failed:', err);
      alert(`Could not change role: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Toggle Status Handler (Active <-> Disabled)
  // -------------------------------------------------------------
  const handleToggleStatus = async (targetMember) => {
    if (!targetMember) return;
    const isCurrentlyActive = targetMember.status === ACCOUNT_STATUS.ACTIVE;
    const newStatus = isCurrentlyActive ? ACCOUNT_STATUS.DISABLED : ACCOUNT_STATUS.ACTIVE;

    try {
      setActionLoading(true);
      await updateStaffStatus(businessId, targetMember.uid, newStatus, user);
      showToast(
        isCurrentlyActive
          ? `Switched off access for "${formatDisplayName(targetMember.displayName, targetMember.email)}".`
          : `Switched on access for "${formatDisplayName(targetMember.displayName, targetMember.email)}".`
      );
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Status toggle failed:', err);
      alert(`Could not update status: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Remove Member Handler
  // -------------------------------------------------------------
  const handleConfirmRemove = async (targetMember) => {
    if (!targetMember) return;
    try {
      setActionLoading(true);
      await removeStaffMember(
        businessId,
        targetMember.uid,
        user,
        undefined,
        'Staff member removed by administrator'
      );
      showToast(`Removed "${formatDisplayName(targetMember.displayName, targetMember.email)}" from the team.`);
      setConfirmId('');
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Removal failed:', err);
      alert(`Could not remove staff member: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Approve Pending Request Handler
  // -------------------------------------------------------------
  const handleApproveRequest = async (req, selectedRole = ROLES.CASHIER) => {
    if (!req) return;
    const assignedRole = [ROLES.CASHIER, ROLES.MANAGER, ROLES.ADMIN].includes(selectedRole)
      ? selectedRole
      : ROLES.CASHIER;
    try {
      setActionLoading(true);
      await approveStaffMember(businessId, req.uid, assignedRole, user);
      const roleLabel = ROLE_CONFIGS[assignedRole]?.label || assignedRole;
      showToast(`Approved request for "${formatDisplayName(req.displayName, req.email)}". Assigned ${roleLabel} role.`);
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Approve request failed:', err);
      alert(`Failed to approve: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Reject Pending Request Handler
  // -------------------------------------------------------------
  const handleRejectRequest = async (req) => {
    if (!req) return;
    try {
      setActionLoading(true);
      await rejectStaffRegistration(
        businessId,
        req.uid,
        'Access request rejected by administrator.',
        user
      );
      showToast(`Rejected access request for "${formatDisplayName(req.displayName, req.email)}".`);
      await loadData();
    } catch (err) {
      console.error('[StaffManagementView] Reject request failed:', err);
      alert(`Failed to reject: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  // Format activity log description
  const formatAuditLogText = (log) => {
    if (log.notes && log.notes.trim()) return replaceLegacyShopName(log.notes);
    switch (log.action) {
      case 'ROLE_CHANGED': {
        const prev = log.previousValue || 'previous role';
        const next = log.newValue || 'new role';
        return `Role changed from ${prev} to ${next}.`;
      }
      case 'STATUS_CHANGED': {
        return log.newValue === 'active'
          ? 'Access was switched on.'
          : 'Access was switched off.';
      }
      case 'STAFF_APPROVED':
        return `Request approved. Given the role: ${log.newValue?.role || 'Manager'}.`;
      case 'STAFF_REJECTED':
        return 'The request to use the app was rejected.';
      case 'STAFF_REMOVED':
        return 'Removed from the team.';
      case 'STAFF_REGISTERED':
        return `Added to the team as ${log.newValue?.role || 'Staff'}.`;
      default:
        return 'Staff access record updated.';
    }
  };

  // Audit log action badge configs
  const AUDIT_KIND_CONFIGS = {
    ROLE_CHANGED: { label: 'Role changed', fg: '#5BC0FF', bg: '#10263A' },
    STATUS_CHANGED: { label: 'Access changed', fg: '#FFC857', bg: '#2A2210' },
    STAFF_APPROVED: { label: 'Request approved', fg: '#6EE7A0', bg: '#123221' },
    STAFF_REJECTED: { label: 'Request rejected', fg: '#FF8A80', bg: '#3A1714' },
    STAFF_REMOVED: { label: 'Person removed', fg: '#FF8A80', bg: '#3A1714' },
    STAFF_REGISTERED: { label: 'Person added', fg: '#6EE7A0', bg: '#123221' },
  };

  return (
    <div className="w-full min-h-[900px] bg-[#0F1216] text-[#F2EFE9] font-sans antialiased text-[17px] leading-relaxed pb-24">
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#F2A516] text-[#1F1A14] px-5 py-3 rounded-xl font-extrabold text-sm shadow-2xl flex items-center gap-2 border border-[#FFD479] animate-fadeIn">
          <Check className="w-5 h-5 stroke-[3]" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-7">
        {/* Top Header / Breadcrumbs & Title */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {onBackToDashboard ? (
              <button
                type="button"
                onClick={onBackToDashboard}
                className="inline-block text-[16px] font-semibold text-[#A8A294] hover:text-[#F2EFE9] transition-colors mb-1 text-left"
              >
                ← Back to Home
              </button>
            ) : (
              <span className="inline-block text-[16px] font-semibold text-[#A8A294] mb-1">
                Staff Administration
              </span>
            )}
            <h1 className="m-0 text-3xl sm:text-4xl font-extrabold text-[#F2EFE9] tracking-tight leading-tight">
              Staff
            </h1>
            <div className="mt-1.5 text-base sm:text-lg text-[#A8A294]">
              The people who can use this billing app. Only an Administrator can see this page.
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#20262E] border border-[#7A7568]/60 hover:border-[#7A7568] text-[#F2EFE9] transition-colors"
              title="Refresh staff records"
              aria-label="Refresh staff records"
            >
              <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin text-[#F2A516]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setFormOpen(!formOpen);
                setFormError('');
              }}
              className="inline-flex items-center gap-2.5 h-[56px] sm:h-[60px] px-6 sm:px-7 rounded-2xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-[18px] sm:text-[20px] font-extrabold shadow-lg transition-all active:scale-[0.98]"
            >
              <Plus className="w-6 h-6 stroke-[2.8]" />
              <span>Add a Staff Member</span>
            </button>
          </div>
        </div>

        {/* Global Error Alert Banner */}
        {error && (
          <div className="bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 text-[#FF8A80] font-semibold text-[17px] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 flex-shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              className="px-3 py-1 rounded-lg bg-[#20262E] text-[#F2EFE9] text-sm font-bold border border-[#7A7568]"
            >
              Retry
            </button>
          </div>
        )}

        {/* Add Staff Member Interactive Form */}
        {formOpen && (
          <section
            aria-label="New staff member"
            className="bg-[#181C22] border-2 border-[#F2A516] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5 shadow-2xl animate-fadeIn"
          >
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-2xl sm:text-[26px] font-bold text-[#F2EFE9]">
                Add a staff member
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[#A8A294] hover:text-[#F2EFE9] p-1.5 rounded-lg transition-colors"
                aria-label="Close add staff form"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="flex flex-wrap gap-4 sm:gap-5">
              <div className="flex-1 min-w-0 sm:min-w-[260px]">
                <label
                  htmlFor="s-name"
                  className="block text-[16px] font-semibold text-[#F2EFE9] mb-1.5"
                >
                  Name
                </label>
                <input
                  id="s-name"
                  type="text"
                  placeholder="Example: Ravi Kumar"
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setFormError('');
                  }}
                  autoComplete="off"
                  className="w-full h-[52px] px-4 text-[18px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors"
                />
              </div>

              <div className="flex-1 min-w-0 sm:min-w-[320px]">
                <label
                  htmlFor="s-email"
                  className="block text-[16px] font-semibold text-[#F2EFE9] mb-0.5"
                >
                  Google email
                </label>
                <div className="text-[14px] text-[#A8A294] mb-1.5">
                  They will sign in with this email
                </div>
                <input
                  id="s-email"
                  type="email"
                  inputMode="email"
                  placeholder="Example: ravi@gmail.com"
                  value={form.email}
                  onChange={(e) => {
                    setForm({ ...form, email: e.target.value });
                    setFormError('');
                  }}
                  autoComplete="off"
                  className="w-full h-[52px] px-4 text-[18px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="text-[16px] font-semibold text-[#F2EFE9] mb-2.5">
                What should they be able to do?
              </div>
              <div className="flex flex-wrap gap-3.5">
                {ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setForm({ ...form, role: opt.id })}
                    className={`flex-1 min-w-[220px] flex flex-col items-start gap-0.5 py-3 px-5 text-left rounded-xl transition-all ${
                      form.role === opt.id
                        ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516]'
                        : 'bg-[#20262E] border border-[#7A7568]/50 hover:border-[#7A7568]'
                    }`}
                  >
                    <span className="text-[19px] sm:text-[20px] font-bold text-[#F2EFE9]">{opt.label}</span>
                    <span className="text-[15px] font-normal text-[#A8A294]">
                      {opt.description}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="bg-[#3A1714] border border-[#6B2B26] rounded-xl px-4 py-3 text-[17px] font-semibold text-[#FF8A80]"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-wrap gap-3.5 pt-1">
              <button
                type="button"
                onClick={handleSaveNewStaff}
                disabled={actionLoading}
                className="h-[54px] sm:h-[56px] px-8 rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-[18px] sm:text-[19px] font-extrabold transition-all disabled:opacity-60"
              >
                {actionLoading ? 'Adding...' : 'Add this person'}
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => {
                  setFormOpen(false);
                  setFormError('');
                }}
                className="min-h-[54px] sm:min-h-[56px] px-6 rounded-xl bg-[#20262E] hover:bg-[#2b333e] text-[#F2EFE9] font-semibold border border-[#7A7568]/70 text-[18px] transition-colors disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="Staff sections"
          className="flex flex-wrap gap-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'team'}
            onClick={() => setActiveTab('team')}
            className={`min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-xl text-[17px] sm:text-[18px] font-semibold transition-all inline-flex items-center justify-center ${
              activeTab === 'team'
                ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9] font-bold'
                : 'bg-[#20262E] border border-[#7A7568]/60 text-[#F2EFE9] hover:border-[#7A7568]'
            }`}
          >
            Team ({staffList.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'requests'}
            onClick={() => setActiveTab('requests')}
            className={`min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-xl text-[17px] sm:text-[18px] font-semibold transition-all inline-flex items-center justify-center ${
              activeTab === 'requests'
                ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9] font-bold'
                : 'bg-[#20262E] border border-[#7A7568]/60 text-[#F2EFE9] hover:border-[#7A7568]'
            }`}
          >
            New requests ({pendingCount})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'log'}
            onClick={() => setActiveTab('log')}
            className={`min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-xl text-[17px] sm:text-[18px] font-semibold transition-all inline-flex items-center justify-center ${
              activeTab === 'log'
                ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9] font-bold'
                : 'bg-[#20262E] border border-[#7A7568]/60 text-[#F2EFE9] hover:border-[#7A7568]'
            }`}
          >
            Activity log ({auditLogs.length})
          </button>
        </div>

        {/* ========================================================= */}
        {/* TAB 1: TEAM */}
        {/* ========================================================= */}
        {activeTab === 'team' && (
          <section aria-label="Team" className="flex flex-col gap-4">
            {loading && staffList.length === 0 ? (
              <div className="border border-[#2A3039] bg-[#181C22] rounded-2xl p-8 text-center text-[#A8A294] text-[18px] flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-[#F2A516]" />
                <span>Loading staff records...</span>
              </div>
            ) : (
              <>
                <div className="text-[17px] text-[#A8A294]">
                  {pluralize(staffList.length, 'person', 'people')} can use this app.
                </div>

                {staffList.length === 0 && (
                  <div className="border-2 border-dashed border-[#7A7568]/60 rounded-2xl p-8 text-center text-[#A8A294] text-[18px]">
                    No staff yet. Tap "Add a Staff Member".
                  </div>
                )}
              </>
            )}

            {staffList.map((p) => {
              const isMe =
                user && (user.uid === p.uid || normalizeEmail(user.email) === normalizeEmail(p.email));
              const isPrimaryAdmin = p.uid === primaryAdminUid;
              const roleMeta = ROLE_CONFIGS[p.role] || {
                label: p.role,
                fg: '#D8D2C4',
                bg: '#262B33',
                note: 'Staff work',
              };
              const isActive = p.status === ACCOUNT_STATUS.ACTIVE;
              const isEditingRole = roleEditId === p.id;
              const isConfirming = confirmId === p.id;
              const isDetailsOpen = openId === p.id;

              return (
                <article
                  key={p.id || p.uid}
                  className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-6 flex flex-col gap-4 shadow-sm"
                >
                  {/* Top Row: Avatar, Member Info, Role & Status Pills */}
                  <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                    <div
                      aria-hidden="true"
                      className="w-14 h-14 rounded-full bg-[#3A2D0C] border border-[#5C4513] text-[#FFC857] text-[20px] font-extrabold flex items-center justify-center flex-none"
                    >
                      {getInitials(formatDisplayName(p.displayName || p.name, p.email))}
                    </div>

                    <div className="flex-1 min-w-0 sm:min-w-[260px]">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-[21px] font-bold leading-tight text-[#F2EFE9]">
                          {formatDisplayName(p.displayName || p.name, 'Staff Member')}
                        </span>
                        {isMe && (
                          <span className="px-3 py-0.5 rounded-full text-xs sm:text-sm font-bold text-[#FFC857] bg-[#2A2210]">
                            This is you
                          </span>
                        )}
                      </div>
                      <div className="text-[16px] text-[#A8A294] break-all">
                        {p.email}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      <span
                        style={{ color: roleMeta.fg, backgroundColor: roleMeta.bg }}
                        className="px-3.5 py-1 rounded-full text-[15px] font-bold"
                      >
                        {roleMeta.label}
                      </span>
                      <span
                        style={{
                          color: isActive ? '#6EE7A0' : '#D8D2C4',
                          backgroundColor: isActive ? '#123221' : '#262B33',
                        }}
                        className="px-3.5 py-1 rounded-full text-[15px] font-bold"
                      >
                        {isActive ? 'Active' : 'Access off'}
                      </span>
                    </div>
                  </div>

                  {/* Subtext line & More Details Toggle */}
                  <div className="flex flex-wrap justify-between items-center gap-2 sm:gap-4 text-[15px] text-[#A8A294]">
                    <div>
                      {roleMeta.note} · Joined {formatDate(p.createdAt)} · Last changed{' '}
                      {formatDate(p.updatedAt || p.createdAt)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenId(isDetailsOpen ? '' : p.id)}
                      className="bg-transparent border-none p-0 text-[15px] font-semibold text-[#F2EFE9] underline underline-offset-4 hover:text-[#F2A516] transition-colors"
                    >
                      {isDetailsOpen ? 'Hide details' : 'More details'}
                    </button>
                  </div>

                  {/* Collapsible Details Box (UID) */}
                  {isDetailsOpen && (
                    <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-3.5 sm:p-4 text-[15px] text-[#A8A294] leading-relaxed flex flex-col gap-1.5 animate-fadeIn">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>Sign-in ID:</span>
                        <span className="text-[#F2EFE9] font-mono break-all">{p.uid}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(p.uid)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#20262E] text-xs font-semibold text-[#F2EFE9] hover:bg-[#2b333e] border border-[#7A7568]/50 transition-colors ml-1"
                        >
                          {copiedUid === p.uid ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#6EE7A0]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy ID</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="text-xs text-[#A8A294]">
                        Only needed if you ever have to find this person in the system.
                      </div>
                    </div>
                  )}

                  {/* Self-account warning */}
                  {isMe && (
                    <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-3.5 sm:p-4 text-[16px] text-[#A8A294]">
                      This is your own account, so you cannot change or remove your own access.
                    </div>
                  )}

                  {/* Primary admin note */}
                  {!isMe && isPrimaryAdmin && (
                    <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-3.5 sm:p-4 text-[16px] text-[#A8A294]">
                      This is the primary system administrator account.
                    </div>
                  )}

                  {/* Inline Role Changer */}
                  {isEditingRole && (
                    <div className="bg-[#12161B] border border-[#5C4513] rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 animate-fadeIn">
                      <div className="text-[17px] font-bold text-[#F2EFE9]">
                        Choose a new role for {formatDisplayName(p.displayName || p.name, 'this member')}
                      </div>
                      <div className="flex flex-wrap gap-3.5">
                        {ROLE_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRoleDraft(opt.id)}
                            className={`flex-1 min-w-[200px] flex flex-col items-start gap-0.5 py-3 px-4 text-left rounded-xl transition-all ${
                              roleDraft === opt.id
                                ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516]'
                                : 'bg-[#20262E] border border-[#7A7568]/50 hover:border-[#7A7568]'
                            }`}
                          >
                            <span className="text-[19px] font-bold text-[#F2EFE9]">{opt.label}</span>
                            <span className="text-[15px] font-normal text-[#A8A294]">
                              {opt.description}
                            </span>
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => handleSaveRole(p)}
                          disabled={actionLoading}
                          className="h-[50px] sm:h-[52px] px-7 rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-[18px] font-extrabold transition-all disabled:opacity-60"
                        >
                          {actionLoading ? 'Saving...' : 'Save role'}
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => setRoleEditId('')}
                          className="min-h-[50px] sm:min-h-[52px] px-5 rounded-xl bg-[#20262E] hover:bg-[#2b333e] text-[#F2EFE9] font-semibold border border-[#7A7568]/70 text-[17px] transition-colors disabled:opacity-60"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Action Controls for Other Staff Members */}
                  {!isMe && !isPrimaryAdmin && !isEditingRole && !isConfirming && (
                    <div className="flex flex-wrap items-center gap-3 sm:gap-3.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRoleDraft(
                            [ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER].includes(p.role)
                              ? p.role
                              : ROLES.CASHIER
                          );
                          setRoleEditId(p.id);
                          setConfirmId('');
                        }}
                        className="min-h-[48px] px-5 rounded-xl bg-[#20262E] hover:bg-[#2b333e] border border-[#7A7568]/60 hover:border-[#7A7568] text-[#F2EFE9] font-semibold text-[17px] transition-colors inline-flex items-center justify-center"
                      >
                        Change role
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleStatus(p)}
                        disabled={actionLoading}
                        style={{ color: isActive ? '#FF8A80' : '#6EE7A0' }}
                        className="min-h-[48px] px-5 rounded-xl bg-[#20262E] hover:bg-[#2b333e] border border-[#7A7568]/60 hover:border-[#7A7568] font-semibold text-[17px] transition-colors inline-flex items-center justify-center disabled:opacity-60"
                      >
                        {isActive ? 'Switch off access' : 'Switch on access'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setConfirmId(p.id);
                          setRoleEditId('');
                        }}
                        className="ml-auto bg-transparent border-none p-2 text-[#FF8A80] underline underline-offset-4 font-semibold text-[16px] hover:text-[#ff9e96] transition-colors"
                      >
                        Remove from team
                      </button>
                    </div>
                  )}

                  {/* Inline Crimson Remove Confirmation Banner */}
                  {isConfirming && (
                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 sm:p-4.5 animate-fadeIn">
                      <div className="flex-1 min-w-0 sm:min-w-[280px] text-[17px] font-semibold text-[#F2EFE9]">
                        Remove {formatDisplayName(p.displayName || p.name, 'this member')}? They will no longer be able to open the app.
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmRemove(p)}
                          disabled={actionLoading}
                          className="min-h-[46px] px-5 rounded-xl font-bold text-[16px] bg-[#7A1F18] border border-[#FF8A80] text-[#FF8A80] hover:bg-[#8f241c] hover:text-white transition-colors disabled:opacity-60"
                        >
                          {actionLoading ? 'Removing...' : 'Yes, remove'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId('')}
                          className="min-h-[46px] px-5 rounded-xl font-semibold text-[16px] bg-[#20262E] hover:bg-[#2b333e] border border-[#7A7568]/70 text-[#F2EFE9] transition-colors"
                        >
                          No, keep
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}

        {/* ========================================================= */}
        {/* TAB 2: NEW REQUESTS */}
        {/* ========================================================= */}
        {activeTab === 'requests' && (
          <section aria-label="New requests" className="flex flex-col gap-4">
            <div className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-6">
              <h2 className="m-0 mb-1 text-[22px] font-bold text-[#F2EFE9]">New requests</h2>
              <div className="text-[17px] text-[#A8A294]">
                When a new person signs in with Google, they appear here. You decide if they can use the app.
              </div>
            </div>

            {pendingCount === 0 && (
              <div className="bg-[#123221] border border-[#1E5C3A] rounded-xl px-5 py-4 text-[18px] font-bold text-[#6EE7A0]">
                No one is waiting for your answer.
              </div>
            )}

            <div className="text-[17px] font-semibold text-[#A8A294] mt-1">
              All requests ({pendingList.length})
            </div>

            {pendingList.length === 0 && (
              <div className="border border-dashed border-[#2A3039] rounded-xl p-8 text-center text-[#A8A294]">
                No sign-in access requests recorded yet.
              </div>
            )}

            {pendingList.map((r) => {
              const isPending = r.status === 'pending';
              const isApproved = r.status === 'approved';
              const isRejected = r.status === 'rejected';

              const statusFg = isPending ? '#FFC857' : isApproved ? '#6EE7A0' : '#FF8A80';
              const statusBg = isPending ? '#2A2210' : isApproved ? '#123221' : '#3A1714';
              const statusLabel = isPending
                ? 'Waiting for you'
                : isApproved
                ? 'Approved'
                : 'Rejected';

              return (
                <article
                  key={r.id || r.uid}
                  className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-6 flex flex-wrap items-center gap-4 sm:gap-6 shadow-sm"
                >
                  <div
                    aria-hidden="true"
                    className="w-14 h-14 rounded-full bg-[#262B33] text-[#D8D2C4] text-[19px] font-bold flex items-center justify-center flex-none"
                  >
                    {getInitials(formatDisplayName(r.displayName, r.email))}
                  </div>

                  <div className="flex-1 min-w-0 sm:min-w-[280px]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[20px] font-bold text-[#F2EFE9]">
                        {formatDisplayName(r.displayName, 'Google User')}
                      </span>
                      <span
                        style={{ color: statusFg, backgroundColor: statusBg }}
                        className="px-3 py-0.5 rounded-full text-[14px] font-bold"
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <div className="text-[16px] text-[#A8A294] break-all">
                      {r.email}
                    </div>
                    <div className="text-[15px] text-[#A8A294]">
                      Asked on {formatDateTime(r.requestedAt)}
                    </div>
                    {r.rejectionReason && (
                      <div className="text-sm text-[#FF8A80] mt-0.5">
                        Note: {r.rejectionReason}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {!isApproved && (
                      <>
                        <select
                          aria-label={`Role for ${formatDisplayName(r.displayName, r.email)}`}
                          value={pendingRoles[r.uid] || ROLES.CASHIER}
                          onChange={(e) =>
                            setPendingRoles((prev) => ({ ...prev, [r.uid]: e.target.value }))
                          }
                          disabled={actionLoading}
                          className="h-[48px] px-3 rounded-xl bg-[#20262E] border border-[#7A7568]/60 text-[#F2EFE9] text-[15px] font-semibold focus:border-[#F2A516] focus:outline-none"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handleApproveRequest(r, pendingRoles[r.uid] || ROLES.CASHIER)
                          }
                          disabled={actionLoading}
                          className="h-[48px] px-6 rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] text-[17px] font-extrabold transition-all disabled:opacity-60"
                        >
                          {isRejected ? 'Approve now' : 'Approve'}
                        </button>
                      </>
                    )}
                    {isPending && (
                      <button
                        type="button"
                        onClick={() => handleRejectRequest(r)}
                        disabled={actionLoading}
                        className="min-h-[48px] px-5 rounded-xl bg-[#20262E] hover:bg-[#2b333e] border border-[#7A7568]/60 hover:border-[#7A7568] text-[#FF8A80] font-semibold text-[17px] transition-colors"
                      >
                        Say no
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* ========================================================= */}
        {/* TAB 3: ACTIVITY LOG */}
        {/* ========================================================= */}
        {activeTab === 'log' && (
          <section aria-label="Activity log" className="flex flex-col gap-4">
            <div className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-6">
              <h2 className="m-0 mb-1 text-[22px] font-bold text-[#F2EFE9]">Activity log</h2>
              <div className="text-[17px] text-[#A8A294]">
                A record of every change made to staff access. It cannot be edited or deleted.
              </div>
            </div>

            {auditLogs.length === 0 && (
              <div className="border border-dashed border-[#2A3039] rounded-xl p-8 text-center text-[#A8A294]">
                No administrative activity recorded yet.
              </div>
            )}

            {auditLogs.map((l) => {
              const kind = AUDIT_KIND_CONFIGS[l.action] || {
                label: l.action || 'Activity',
                fg: '#D8D2C4',
                bg: '#262B33',
              };

              return (
                <article
                  key={l.id}
                  className="bg-[#181C22] border border-[#2A3039] rounded-[18px] p-5 sm:p-6 flex flex-wrap items-start gap-4 sm:gap-6 shadow-sm"
                >
                  <div className="flex-none w-[190px] min-w-[150px]">
                    <span
                      style={{ color: kind.fg, backgroundColor: kind.bg }}
                      className="inline-block px-3.5 py-1 rounded-full text-[15px] font-bold"
                    >
                      {kind.label}
                    </span>
                    <div className="mt-2 text-[15px] text-[#A8A294]">
                      {formatDateTime(l.timestamp)}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 sm:min-w-[280px]">
                    <div className="text-[18px] font-bold text-[#F2EFE9]">
                      {formatDisplayName(l.targetName, l.targetEmail || 'Staff Member')}
                    </div>
                    <div className="text-[15px] text-[#A8A294] break-all">
                      {l.targetEmail}
                    </div>
                    <div className="mt-1.5 text-[17px] text-[#F2EFE9]">
                      {formatAuditLogText(l)}
                    </div>
                  </div>

                  <div className="flex-none w-[260px] text-[15px] text-[#A8A294] break-all">
                    <div>Done by</div>
                    <div className="text-[#F2EFE9] font-medium">
                      {l.actorEmail || l.actorUid || 'System Administrator'}
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
}
