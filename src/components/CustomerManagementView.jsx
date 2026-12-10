import React, { useState, useMemo, useRef } from 'react';
import {
  Plus,
  Search,
  Lock,
  Check,
  AlertCircle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/useAuth.js';

export default function CustomerManagementView({
  customers = [],
  onSelectCustomerForBill,
  onSaveCustomer,
  onDeleteCustomer,
  onBackToDashboard,
  loading = false,
  syncError = null,
  onRefresh,
}) {
  const { permissions } = useAuth();
  const canManage = Boolean(permissions?.canManageCustomers);

  // Search & Filter State
  const [filter, setFilter] = useState('all'); // 'all' | 'regular' | 'business'
  const [q, setQ] = useState('');

  // Expandable Details & Inline Delete Confirmations
  const [openId, setOpenId] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  // Form State (Add / Edit)
  const [formOpen, setFormOpen] = useState(false);
  const [editCustomer, setEditCustomer] = useState(null);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const formTopRef = useRef(null);

  const [form, setForm] = useState({
    type: 'regular', // 'regular' | 'business'
    name: '',
    phone: '',
    address: '',
    gst: '',
    pan: '',
  });

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  // Helper to determine customer type consistently
  const isCustomerBusiness = (c) => {
    if (!c) return false;
    const gstVal = String(c.gstin || c.gst || '').trim();
    if (gstVal.length >= 10) return true;
    if (c.type === 'business' || c.customerType === 'b2b') return true;
    return false;
  };

  // Live filter counts
  const allCount = customers.length;
  const regularCount = useMemo(() => {
    return customers.filter((c) => !isCustomerBusiness(c)).length;
  }, [customers]);

  const businessCount = useMemo(() => {
    return customers.filter((c) => isCustomerBusiness(c)).length;
  }, [customers]);

  // Filtered customers list
  const filteredCustomers = useMemo(() => {
    const query = q.trim().toLowerCase();
    return customers
      .filter((c) => {
        const isBiz = isCustomerBusiness(c);
        if (filter === 'regular' && isBiz) return false;
        if (filter === 'business' && !isBiz) return false;
        return true;
      })
      .filter((c) => {
        if (!query) return true;
        const searchCorpus = [
          c.name,
          c.phone,
          c.address,
          c.city,
          c.district,
          c.gstin,
          c.gst,
          c.pan,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return searchCorpus.includes(query);
      });
  }, [customers, filter, q]);

  // Open Form for Adding
  const handleOpenAdd = () => {
    if (!canManage) return;
    setEditCustomer(null);
    setForm({
      type: 'regular',
      name: '',
      phone: '',
      address: '',
      gst: '',
      pan: '',
    });
    setFormError('');
    setFormOpen(true);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // Open Form for Editing
  const handleOpenEdit = (cust) => {
    if (!canManage) return;
    const isBiz = isCustomerBusiness(cust);
    const gstVal = cust.gstin || cust.gst || '';
    const panVal = cust.pan || (gstVal && gstVal.length >= 12 ? gstVal.slice(2, 12) : '');

    // Construct unified address string if detailed fields exist
    let addrStr = cust.address || '';
    if (!addrStr && (cust.city || cust.district)) {
      addrStr = [cust.city, cust.district, cust.pincode].filter(Boolean).join(', ');
    }

    setEditCustomer(cust);
    setForm({
      type: isBiz ? 'business' : 'regular',
      name: cust.name || '',
      phone: cust.phone || '',
      address: addrStr,
      gst: gstVal,
      pan: panVal,
    });
    setFormError('');
    setFormOpen(true);
    setTimeout(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleCloseForm = () => {
    setFormOpen(false);
    setEditCustomer(null);
    setFormError('');
  };

  // Form Field Updaters
  const handleTypeChange = (newType) => {
    setForm((prev) => ({
      ...prev,
      type: newType,
    }));
    setFormError('');
  };

  const handleGstChange = (val) => {
    const uppercaseGst = val.toUpperCase();
    setForm((prev) => {
      let updatedPan = prev.pan;
      // Auto-extract PAN from 15-char GSTIN if PAN is not custom edited
      if ((!prev.pan || prev.pan.length === 10) && uppercaseGst.length >= 12) {
        updatedPan = uppercaseGst.slice(2, 12);
      }
      return {
        ...prev,
        gst: uppercaseGst,
        pan: updatedPan,
      };
    });
    setFormError('');
  };

  // Save Customer (Create or Update)
  const handleSaveCustomer = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!canManage || isSubmitting) return;

    if (!form.name.trim()) {
      setFormError('Please type the name.');
      return;
    }

    if (form.type === 'business' && !form.gst.trim()) {
      setFormError('Please type the GST number for a business customer.');
      return;
    }

    if (form.type === 'business' && form.gst.trim().length > 0 && form.gst.trim().length < 15) {
      setFormError('GST number must be 15 characters (e.g., 32AABCU9603R1ZX).');
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError('');

      const cleanName = form.name.trim();
      const cleanPhone = form.phone.trim();
      const cleanAddress = form.address.trim();
      const isBiz = form.type === 'business';
      const cleanGst = isBiz ? form.gst.trim().toUpperCase() : '';
      const cleanPan = isBiz
        ? form.pan.trim().toUpperCase() || (cleanGst.length >= 12 ? cleanGst.slice(2, 12) : '')
        : '';

      const customerPayload = {
        ...(editCustomer?.id ? { id: editCustomer.id } : {}),
        name: cleanName,
        phone: cleanPhone,
        address: cleanAddress,
        gstin: cleanGst,
        pan: cleanPan,
        // Preserve or set standard default state metadata
        state: editCustomer?.state || 'Kerala',
        stateCode: editCustomer?.stateCode || '32',
        city: editCustomer?.city || (cleanAddress ? cleanAddress.split(',')[1]?.trim() || '' : 'Thrithala'),
        district: editCustomer?.district || 'Palakkad',
        pincode: editCustomer?.pincode || (cleanAddress.match(/\b\d{6}\b/) ? cleanAddress.match(/\b\d{6}\b/)[0] : '679552'),
        shippingAddress: editCustomer?.shippingAddress || '',
      };

      if (onSaveCustomer) {
        await onSaveCustomer(customerPayload);
      }

      showToast(editCustomer?.id ? `Saved changes for "${cleanName}"` : `Added "${cleanName}"`);
      handleCloseForm();
    } catch (err) {
      setFormError(err.message || 'Failed to save customer. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Customer
  const handleConfirmDelete = async (cust) => {
    if (!canManage || deletingId) return;
    setDeletingId(cust.id);
    try {
      if (onDeleteCustomer) {
        await onDeleteCustomer(cust.id);
      }
      if (editCustomer?.id === cust.id) {
        handleCloseForm();
      }
      showToast(`Customer "${cust.name}" deleted.`);
    } catch (err) {
      alert(`Failed to delete customer: ${err.message}`);
    } finally {
      setDeletingId('');
      setConfirmId('');
    }
  };

  return (
    <div className="w-full min-h-[900px] bg-[#0F1216] text-[#F2EFE9] font-sans antialiased text-[17px] leading-relaxed pb-24">
      {/* Toast Notification */}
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
                Customers Management
              </span>
            )}
            <h1 className="m-0 text-3xl sm:text-4xl font-extrabold text-[#F2EFE9] tracking-tight leading-tight">
              Customers
            </h1>
            <div className="mt-1.5 text-base sm:text-lg text-[#A8A294]">
              You have {allCount} customers so far. Tap "Make a Bill" to sell to one.
            </div>
          </div>

          <div>
            {!canManage ? (
              <div className="px-4 py-3 bg-[#181C22] border border-[#2A3039] rounded-2xl text-sm font-semibold text-[#A8A294] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#F2A516]" />
                <span>Read-Only Directory</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-3 h-[56px] sm:h-[60px] px-6 sm:px-7 rounded-2xl bg-[#F2A516] hover:bg-[#F5C451] active:bg-[#E8A317] text-[#1F1A14] text-lg sm:text-xl font-extrabold transition-all shadow-lg shadow-[#F2A516]/10"
              >
                <Plus className="w-6 h-6 stroke-[2.8]" />
                <span>Add a New Customer</span>
              </button>
            )}
          </div>
        </div>

        {/* Add / Edit Form Panel */}
        {formOpen && (
          <section
            ref={formTopRef}
            aria-label="Customer details"
            className="bg-[#181C22] border-2 border-[#F2A516] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5 shadow-2xl animate-fadeIn"
          >
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-2xl sm:text-[26px] font-bold text-[#F2EFE9]">
                {editCustomer?.id ? 'Change this customer' : 'Add a new customer'}
              </h2>
            </div>

            {/* Type selector */}
            <div>
              <div className="text-[16px] font-semibold text-[#F2EFE9] mb-2.5">
                What kind of customer is this?
              </div>
              <div className="flex flex-wrap gap-3.5">
                <button
                  type="button"
                  onClick={() => handleTypeChange('regular')}
                  className={`flex-1 min-w-[240px] flex flex-col items-start gap-0.5 py-3 px-5 rounded-xl text-left transition-all ${
                    form.type === 'regular'
                      ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516]'
                      : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#A8A294]'
                  }`}
                >
                  <span className="text-[20px] font-bold text-[#F2EFE9]">Regular customer</span>
                  <span className="text-[15px] font-normal text-[#A8A294]">
                    Buying for themselves or for home use
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTypeChange('business')}
                  className={`flex-1 min-w-[240px] flex flex-col items-start gap-0.5 py-3 px-5 rounded-xl text-left transition-all ${
                    form.type === 'business'
                      ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516]'
                      : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#A8A294]'
                  }`}
                >
                  <span className="text-[20px] font-bold text-[#F2EFE9]">Business customer</span>
                  <span className="text-[15px] font-normal text-[#A8A294]">
                    A shop or company with its own GST number
                  </span>
                </button>
              </div>
            </div>

            {/* Name & Phone inputs */}
            <div className="flex flex-wrap gap-4 sm:gap-4.5">
              <div className="flex-[2_1_320px]">
                <label
                  htmlFor="c-name"
                  className="block text-[16px] font-semibold text-[#F2EFE9] mb-1.5"
                >
                  {form.type === 'business' ? 'Business name' : 'Customer name'} *
                </label>
                <input
                  id="c-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setFormError('');
                  }}
                  placeholder={
                    form.type === 'business'
                      ? 'Example: Kerala Solar & Power Solutions'
                      : 'Example: Rajesh K. / Sureji'
                  }
                  className="w-full h-[52px] px-4 text-[18px] text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors"
                />
              </div>

              <div className="flex-[1_1_220px]">
                <label
                  htmlFor="c-phone"
                  className="block text-[16px] font-semibold text-[#F2EFE9] mb-1.5"
                >
                  Phone number
                </label>
                <input
                  id="c-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(e) => {
                    setForm({
                      ...form,
                      phone: e.target.value.replace(/[^\d+ -]/g, ''),
                    });
                    setFormError('');
                  }}
                  placeholder="Example: 9847012345"
                  className="w-full h-[52px] px-4 text-[18px] text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors font-mono"
                />
              </div>
            </div>

            {/* Address */}
            <div>
              <label
                htmlFor="c-addr"
                className="block text-[16px] font-semibold text-[#F2EFE9] mb-0.5"
              >
                Address
              </label>
              <div className="text-[14px] text-[#A8A294] mb-1.5">
                House or shop, town, district and PIN code
              </div>
              <input
                id="c-addr"
                type="text"
                value={form.address}
                onChange={(e) => {
                  setForm({ ...form, address: e.target.value });
                  setFormError('');
                }}
                placeholder="Example: Temple Road, Padinarangadi, Palakkad - 679552"
                className="w-full h-[52px] px-4 text-[18px] text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors"
              />
            </div>

            {/* Business-only fields: GST and PAN */}
            {form.type === 'business' && (
              <div className="flex flex-wrap gap-4 sm:gap-4.5 animate-fadeIn">
                <div className="flex-[1_1_280px]">
                  <label
                    htmlFor="c-gst"
                    className="block text-[16px] font-semibold text-[#F2EFE9] mb-0.5"
                  >
                    GST number *
                  </label>
                  <div className="text-[14px] text-[#A8A294] mb-1.5">
                    15 letters and numbers. Printed on the bill.
                  </div>
                  <input
                    id="c-gst"
                    type="text"
                    required
                    maxLength={15}
                    value={form.gst}
                    onChange={(e) => handleGstChange(e.target.value)}
                    placeholder="Example: 32AABCU9603R1ZX"
                    className="w-full h-[52px] px-4 text-[18px] uppercase font-mono text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors"
                  />
                </div>

                <div className="flex-[1_1_220px]">
                  <label
                    htmlFor="c-pan"
                    className="block text-[16px] font-semibold text-[#F2EFE9] mb-0.5"
                  >
                    PAN number
                  </label>
                  <div className="text-[14px] text-[#A8A294] mb-1.5">Optional</div>
                  <input
                    id="c-pan"
                    type="text"
                    maxLength={10}
                    value={form.pan}
                    onChange={(e) => {
                      setForm({ ...form, pan: e.target.value.toUpperCase() });
                      setFormError('');
                    }}
                    placeholder="Example: AABCU9603R"
                    className="w-full h-[52px] px-4 text-[18px] uppercase font-mono text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors"
                  />
                </div>
              </div>
            )}

            {/* Error Message Alert */}
            {formError && (
              <div
                role="alert"
                className="bg-[#3A1714] border border-[#6B2B26] rounded-xl p-3 sm:px-4 text-[17px] font-semibold text-[#FF8A80] flex items-center gap-2 animate-fadeIn"
              >
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Form Actions */}
            <div className="flex flex-wrap gap-3.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveCustomer}
                className="h-[56px] px-8 rounded-xl bg-[#F2A516] hover:bg-[#F5C451] active:bg-[#E8A317] text-[#1F1A14] text-[19px] font-extrabold transition-all disabled:opacity-60 disabled:cursor-not-allowed shadow-md"
              >
                {isSubmitting
                  ? 'Saving...'
                  : editCustomer?.id
                  ? 'Save changes'
                  : 'Save this customer'}
              </button>

              <button
                type="button"
                onClick={handleCloseForm}
                className="min-h-[56px] px-6 text-[18px] font-semibold text-[#F2EFE9] bg-[#20262E] hover:bg-[#2A3039] border-[1.5px] border-[#7A7568] rounded-xl transition-colors"
              >
                Cancel
              </button>
            </div>
          </section>
        )}

        {/* Sync Error Banner */}
        {syncError && (
          <div className="bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 text-[#FF8A80] font-semibold text-base flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{syncError}</span>
            </div>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#20262E] hover:bg-[#2A3039] text-[#F2EFE9] text-sm font-bold border border-[#7A7568] disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Find a customer & Filter Controls */}
        <section
          aria-label="Find a customer"
          className="bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5 shadow-lg"
        >
          <div>
            <label
              htmlFor="f-search"
              className="block text-[16px] font-semibold text-[#F2EFE9] mb-1.5"
            >
              Find a customer
            </label>
            <div className="relative max-w-[640px]">
              <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-[#9A9486]" />
              <input
                id="f-search"
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Type a name, phone number or town"
                className="w-full h-[52px] pl-12 pr-4 text-[18px] text-[#F2EFE9] placeholder-[#9A9486] bg-[#0F1216] border-[1.5px] border-[#7A7568] rounded-xl focus:outline-none focus:border-[#F2A516] transition-colors"
                autoComplete="off"
              />
            </div>
          </div>

          <div>
            <div className="text-[16px] font-semibold text-[#F2EFE9] mb-2.5">Show</div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`min-h-[48px] px-5 rounded-xl text-[17px] font-semibold transition-all ${
                  filter === 'all'
                    ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] px-[18px]'
                    : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#A8A294]'
                }`}
              >
                All ({allCount})
              </button>

              <button
                type="button"
                onClick={() => setFilter('regular')}
                className={`min-h-[48px] px-5 rounded-xl text-[17px] font-semibold transition-all ${
                  filter === 'regular'
                    ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] px-[18px]'
                    : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#A8A294]'
                }`}
              >
                Regular ({regularCount})
              </button>

              <button
                type="button"
                onClick={() => setFilter('business')}
                className={`min-h-[48px] px-5 rounded-xl text-[17px] font-semibold transition-all ${
                  filter === 'business'
                    ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] px-[18px]'
                    : 'bg-[#20262E] border-[1.5px] border-[#7A7568] hover:border-[#A8A294]'
                }`}
              >
                Business ({businessCount})
              </button>
            </div>
            <div className="mt-2.5 text-[15px] text-[#A8A294]">
              Business customers have their own GST number. Regular customers do not.
            </div>
          </div>
        </section>

        {/* Customer List / Cards Grid */}
        <section aria-label="Customer list" className="flex flex-col gap-4">
          <div className="text-[17px] text-[#A8A294]">
            {filteredCustomers.length === 0
              ? ''
              : `Showing ${filteredCustomers.length} of ${allCount} customers`}
          </div>

          {loading && customers.length === 0 ? (
            <div className="border border-[#2A3039] bg-[#181C22] rounded-[14px] p-10 text-center text-[#A8A294] text-[18px] flex flex-col items-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#F2A516]" />
              <span>Loading customers...</span>
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="border-2 border-dashed border-[#7A7568] rounded-[14px] p-8 sm:p-12 text-center text-[#A8A294] text-[18px]">
              No customers found. Try a different word, or pick All.
            </div>
          ) : (
            <div
              className="w-full"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
                gap: '20px',
                alignItems: 'stretch',
              }}
            >
              {filteredCustomers.map((cust) => {
                const isBiz = isCustomerBusiness(cust);
                const gstVal = cust.gstin || cust.gst || '';
                const panVal = cust.pan || (gstVal && gstVal.length >= 12 ? gstVal.slice(2, 12) : '');
                const phoneDisplay = cust.phone ? `+91 ${cust.phone}` : 'No phone number';
                const addressDisplay = cust.address || (cust.city ? [cust.city, cust.district].filter(Boolean).join(', ') : 'No address added');
                const isDetailsOpen = openId === cust.id;
                const isConfirmingDelete = confirmId === cust.id;

                return (
                  <article
                    key={cust.id}
                    className="bg-[#181C22] border border-[#2A3039] hover:border-[#3E4652] rounded-[18px] p-5 sm:p-6 flex flex-col gap-3 transition-colors h-full"
                  >
                    {/* Badge */}
                    <div>
                      <span
                        className={`inline-block py-1 px-3.5 rounded-full text-[15px] font-bold ${
                          isBiz
                            ? 'text-[#5BC0FF] bg-[#10263A]'
                            : 'text-[#6EE7A0] bg-[#123221]'
                        }`}
                      >
                        {isBiz ? 'Business customer' : 'Regular customer'}
                      </span>
                    </div>

                    {/* Customer Name (min-height 52px for row alignment) */}
                    <h3 className="m-0 min-h-[52px] text-[20px] leading-[1.3] font-bold text-[#F2EFE9] flex items-start">
                      {cust.name}
                    </h3>

                    {/* Phone Number */}
                    <div className="text-[18px] font-semibold text-[#F2EFE9] font-mono">
                      {phoneDisplay}
                    </div>

                    {/* Address (min-height 48px for row alignment) */}
                    <div className="min-h-[48px] text-[16px] text-[#A8A294] line-clamp-2">
                      {addressDisplay}
                    </div>

                    {/* GST Section (min-height 52px reserved for perfect grid row alignment) */}
                    <div className="min-h-[52px]">
                      {isBiz && (
                        <div>
                          <div className="text-[14px] text-[#A8A294]">GST number</div>
                          <div className="text-[17px] font-semibold tracking-wide text-[#F2EFE9] font-mono">
                            {gstVal || 'Not added'}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Collapsible Details Drawer */}
                    {isDetailsOpen && (
                      <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-3.5 px-4 text-[15px] text-[#A8A294] leading-[1.7] animate-fadeIn">
                        <div>
                          PAN number:{' '}
                          <span className="text-[#F2EFE9] font-mono font-semibold">
                            {panVal || 'Not added'}
                          </span>
                        </div>
                        <div>
                          State:{' '}
                          <span className="text-[#F2EFE9] font-medium">
                            {cust.state || 'Kerala'} ({cust.stateCode || '32'})
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Footer Actions (Anchored to card bottom) */}
                    <div className="mt-auto pt-2">
                      {!isConfirmingDelete ? (
                        <div className="flex flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-3">
                            {onSelectCustomerForBill && (
                              <button
                                type="button"
                                onClick={() => onSelectCustomerForBill(cust)}
                                className="flex-1 min-w-[150px] h-[52px] inline-flex items-center justify-center rounded-xl bg-[#F2A516] hover:bg-[#F5C451] active:bg-[#E8A317] text-[#1F1A14] text-[18px] font-extrabold transition-all shadow-md"
                              >
                                Make a Bill
                              </button>
                            )}

                            {canManage && (
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(cust)}
                                className="min-h-[52px] px-5 text-[18px] font-semibold text-[#F2EFE9] bg-[#20262E] hover:bg-[#2A3039] border-[1.5px] border-[#7A7568] rounded-xl transition-colors"
                              >
                                Edit
                              </button>
                            )}
                          </div>

                          <div className="flex justify-between items-center gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => setOpenId(openId === cust.id ? '' : cust.id)}
                              className="bg-transparent border-none py-1 text-[16px] font-semibold text-[#F2EFE9] underline underline-offset-4 hover:text-white transition-colors"
                            >
                              {isDetailsOpen ? 'Hide details' : 'More details'}
                            </button>

                            {canManage && (
                              <button
                                type="button"
                                onClick={() => setConfirmId(cust.id)}
                                className="bg-transparent border-none py-1 text-[16px] font-semibold text-[#FF8A80] hover:text-[#ff9d95] underline underline-offset-4 transition-colors"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3 bg-[#3A1714] border border-[#6B2B26] rounded-xl p-4 animate-fadeIn">
                          <div className="text-[17px] font-semibold text-[#F2EFE9]">
                            Delete this customer? You cannot get it back.
                          </div>
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              disabled={deletingId === cust.id}
                              onClick={() => handleConfirmDelete(cust)}
                              className="min-h-[46px] px-5 rounded-xl text-[16px] font-semibold text-[#F2EFE9] bg-[#7A1F18] hover:bg-[#8F251D] border-[1.5px] border-[#FF8A80] transition-colors disabled:opacity-60"
                            >
                              {deletingId === cust.id ? 'Deleting...' : 'Yes, delete'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === cust.id}
                              onClick={() => setConfirmId('')}
                              className="min-h-[46px] px-5 rounded-xl text-[16px] font-semibold text-[#F2EFE9] bg-[#20262E] hover:bg-[#2A3039] border-[1.5px] border-[#7A7568] transition-colors disabled:opacity-60"
                            >
                              No, keep
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
