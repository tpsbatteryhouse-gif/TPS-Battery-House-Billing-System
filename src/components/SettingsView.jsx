import React, { useState } from 'react';
import {
  Building2,
  CreditCard,
  QrCode,
  FileText,
  RotateCcw,
  Check,
  AlertCircle,
  Lock,
  Plus,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/useAuth.js';
import { DEFAULT_BUSINESS_SETTINGS } from '../firebase/services/businessSettingsService.js';
import { buildUpiUri } from '../utils/gstCalculations.js';
import { CANONICAL_PAYMENT_MODES } from '../utils/draftState.js';
import UpiQrCode from './UpiQrCode.jsx';
import AuditLogTab from './AuditLogTab.jsx';
import { SHOP_NAME, LEGAL_NAME, normalizeShopName } from '../utils/branding.js';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_REGEX = /^[\w.-]+@[\w.-]+$/;

export default function SettingsView({
  business,
  setBusiness,
  onSave,
  onBackToDashboard,
  _syncStatus = 'synced',
}) {
  const { permissions, member } = useAuth();
  const canEdit = Boolean(permissions?.canManageSettings || member?.role === 'admin');

  // Active Tab: 'business' | 'bank' | 'upi' | 'invoice'
  const [activeTab, setActiveTab] = useState('business');

  // Form State
  const [formData, setFormData] = useState(() => ({
    ...DEFAULT_BUSINESS_SETTINGS,
    ...(business || {}),
    bank: {
      ...DEFAULT_BUSINESS_SETTINGS.bank,
      ...(business?.bank || {}),
    },
    upi: {
      ...DEFAULT_BUSINESS_SETTINGS.upi,
      ...(business?.upi || {}),
    },
    invoiceSettings: {
      ...DEFAULT_BUSINESS_SETTINGS.invoiceSettings,
      ...(business?.invoiceSettings || {}),
    },
    config: {
      ...DEFAULT_BUSINESS_SETTINGS.config,
      ...(business?.config || {}),
    },
  }));

  const [confirmAccNumber, setConfirmAccNumber] = useState(
    business?.bank?.accountNumber || DEFAULT_BUSINESS_SETTINGS.bank.accountNumber
  );

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Adjust state during render when business prop changes (only when not dirty)
  const [prevBusiness, setPrevBusiness] = useState(business);
  if (business !== prevBusiness) {
    setPrevBusiness(business);
    if (business && !isDirty) {
      setFormData((prev) => ({
        ...prev,
        ...business,
        bank: {
          ...(prev.bank || {}),
          ...(business.bank || {}),
        },
        upi: {
          ...(prev.upi || {}),
          ...(business.upi || {}),
        },
        invoiceSettings: {
          ...(prev.invoiceSettings || {}),
          ...(business.invoiceSettings || {}),
        },
      }));
      setConfirmAccNumber(business.bank?.accountNumber || '');
    }
  }

  // Field change handlers
  const handleRootChange = (field, value) => {
    setIsDirty(true);
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleBankChange = (field, value) => {
    setIsDirty(true);
    setFormData((prev) => ({
      ...prev,
      bank: {
        ...(prev.bank || {}),
        [field]: value,
      },
    }));
  };

  const handleUpiChange = (field, value) => {
    setIsDirty(true);
    setFormData((prev) => ({
      ...prev,
      upi: {
        ...(prev.upi || {}),
        [field]: value,
      },
    }));
  };

  const handleInvoiceSettingsChange = (field, value) => {
    setIsDirty(true);
    setFormData((prev) => ({
      ...prev,
      invoiceSettings: {
        ...(prev.invoiceSettings || {}),
        [field]: value,
      },
    }));
  };

  // Terms and conditions array management
  const termsList = Array.isArray(formData.invoiceSettings?.defaultTerms)
    ? formData.invoiceSettings.defaultTerms
    : Array.isArray(formData.terms)
    ? formData.terms
    : DEFAULT_BUSINESS_SETTINGS.invoiceSettings.defaultTerms;

  const handleTermUpdate = (index, value) => {
    const updated = [...termsList];
    updated[index] = value;
    handleInvoiceSettingsChange('defaultTerms', updated);
  };

  const handleAddTerm = () => {
    if (termsList.length >= 20) return;
    const updated = [...termsList, ''];
    handleInvoiceSettingsChange('defaultTerms', updated);
  };

  const handleRemoveTerm = (index) => {
    const updated = termsList.filter((_, i) => i !== index);
    handleInvoiceSettingsChange('defaultTerms', updated);
  };

  // Validations
  const gstinValue = (formData.gstin || '').trim().toUpperCase();
  const isGstinValid = !gstinValue || GSTIN_REGEX.test(gstinValue);

  const ifscValue = (formData.bank?.ifsc || formData.ifsc || '').trim().toUpperCase();
  const isIfscValid = !ifscValue || IFSC_REGEX.test(ifscValue);

  const upiIdValue = (formData.upi?.upiId || formData.upiId || '').trim();
  const isUpiValid = !upiIdValue || UPI_REGEX.test(upiIdValue);

  // Live UPI URI for QR Preview
  const previewMerchant = normalizeShopName(
    formData.upi?.merchantName || formData.businessName || SHOP_NAME
  );
  const liveUpiUri =
    upiIdValue && isUpiValid
      ? buildUpiUri(upiIdValue, previewMerchant, 1000, 'PREVIEW-SAMPLE')
      : null;

  // Save Settings Handler
  const handleSave = async (e) => {
    e?.preventDefault();
    if (!canEdit) return;

    if (!formData.businessName?.trim()) {
      setErrorMessage('Business name is required.');
      setActiveTab('business');
      return;
    }

    if (gstinValue && !GSTIN_REGEX.test(gstinValue)) {
      setErrorMessage('Invalid GSTIN format. Expected standard 15-character Indian GSTIN.');
      setActiveTab('business');
      return;
    }

    if (ifscValue && !IFSC_REGEX.test(ifscValue)) {
      setErrorMessage('Invalid IFSC code format. Expected 11 characters (e.g. FDRL0001524).');
      setActiveTab('bank');
      return;
    }

    if (formData.bank?.accountNumber && confirmAccNumber !== (formData.bank?.accountNumber || '')) {
      setErrorMessage('Bank account numbers do not match. Please verify.');
      setActiveTab('bank');
      return;
    }

    if (upiIdValue && !UPI_REGEX.test(upiIdValue)) {
      setErrorMessage('Invalid UPI ID format. Expected standard VPA (e.g. username@bank).');
      setActiveTab('upi');
      return;
    }

    setIsSaving(true);
    setErrorMessage('');
    try {
      const payload = {
        ...formData,
        legalName: formData.legalName?.trim() || LEGAL_NAME,
        gstin: gstinValue,
        bank: {
          ...(formData.bank || {}),
          ifsc: ifscValue,
          accountHolder: formData.bank?.accountHolder?.trim() || LEGAL_NAME,
        },
        upi: {
          ...(formData.upi || {}),
          upiId: upiIdValue,
          merchantName: previewMerchant,
        },
      };

      if (onSave) {
        await onSave(payload);
      } else if (setBusiness) {
        setBusiness(payload);
        localStorage.setItem('tps_business_profile', JSON.stringify(payload));
      }

      setIsDirty(false);
      setSaveSuccess(true);
      showToast('Store settings saved successfully to Cloud Firestore!');
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('[SettingsView] Save error:', err);
      setErrorMessage(err.message || 'Failed to save business settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (!canEdit) return;
    if (window.confirm('Reset all business information to official ' + SHOP_NAME + ' defaults?')) {
      setFormData({ ...DEFAULT_BUSINESS_SETTINGS });
      setConfirmAccNumber(DEFAULT_BUSINESS_SETTINGS.bank.accountNumber);
      setIsDirty(true);
      setErrorMessage('');
      showToast('Restored official defaults. Tap "Save Changes" to apply.');
    }
  };

  const handleUndo = () => {
    if (business) {
      setFormData({
        ...DEFAULT_BUSINESS_SETTINGS,
        ...business,
        bank: { ...DEFAULT_BUSINESS_SETTINGS.bank, ...(business?.bank || {}) },
        upi: { ...DEFAULT_BUSINESS_SETTINGS.upi, ...(business?.upi || {}) },
        invoiceSettings: {
          ...DEFAULT_BUSINESS_SETTINGS.invoiceSettings,
          ...(business?.invoiceSettings || {}),
        },
      });
      setConfirmAccNumber(business?.bank?.accountNumber || '');
    }
    setIsDirty(false);
    setErrorMessage('');
    showToast('Reverted uncommitted changes.');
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
        {/* Top Header / Breadcrumb & Title */}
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
                Store Settings
              </span>
            )}
            <h1 className="m-0 text-3xl sm:text-4xl font-extrabold text-[#F2EFE9] tracking-tight leading-tight">
              Settings
            </h1>
            <div className="mt-1.5 text-base sm:text-lg text-[#A8A294]">
              Centralized store profile, bank accounts, UPI payment QR, & invoice configuration.
            </div>
          </div>

          {!canEdit && (
            <div className="px-4 py-2.5 rounded-xl bg-[#181C22] border border-[#2A3039] text-[#A8A294] text-sm font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#F2A516]" />
              <span>View-Only Mode</span>
            </div>
          )}
        </div>

        {/* View-Only Alert for Staff */}
        {!canEdit && (
          <div className="bg-[#3A2D0C] border border-[#5C4513] rounded-xl px-4 py-3 text-amber-200 text-sm flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 shrink-0 text-[#FFC857]" />
            <span>
              You have read-only access. Modifying business profile, bank accounts, and invoice templates requires Administrator privileges.
            </span>
          </div>
        )}

        {/* Global Error Alert */}
        {errorMessage && (
          <div className="bg-[#3A1714] border border-[#6B2B26] rounded-xl px-4 py-3 text-[17px] font-semibold text-[#FF8A80] flex items-center gap-2.5 animate-fadeIn">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success Alert */}
        {saveSuccess && (
          <div className="bg-[#123221] border border-[#1E5C3A] rounded-xl px-4 py-3 text-[#6EE7A0] font-semibold text-[17px] flex items-center gap-2.5 animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>Store settings saved successfully to Cloud Firestore!</span>
          </div>
        )}

        {/* Main Settings Card */}
        <div className="bg-[#181C22] border border-[#2A3039] rounded-[20px] shadow-2xl flex flex-col overflow-hidden">
          {/* Card Header */}
          <div className="p-5 sm:p-6 border-b border-[#2A3039] flex flex-wrap items-center justify-between gap-4 bg-[#12161B]/60">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-[#2A2210] border border-[#5C4513] text-[#FFC857] flex items-center justify-center shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-[#F2EFE9] m-0">
                  Store Profile & Settings
                </h2>
                <p className="text-sm text-[#A8A294] m-0">
                  Centralized store profile, bank accounts, UPI payment QR, & invoice configuration
                </p>
              </div>
            </div>
          </div>

          {/* Tab Navigation Row */}
          <div
            role="tablist"
            aria-label="Settings configuration tabs"
            className="flex border-b border-[#2A3039] bg-[#0F1216]/60 px-4 sm:px-6 gap-2 overflow-x-auto scrollbar-none"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'business'}
              onClick={() => setActiveTab('business')}
              className={`flex items-center gap-2 py-3.5 px-4 text-[16px] font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                activeTab === 'business'
                  ? 'border-[#F2A516] text-[#FFC857] bg-[#3A2D0C]/40'
                  : 'border-transparent text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E]/40'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>1. Business Info</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'bank'}
              onClick={() => setActiveTab('bank')}
              className={`flex items-center gap-2 py-3.5 px-4 text-[16px] font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                activeTab === 'bank'
                  ? 'border-[#F2A516] text-[#FFC857] bg-[#3A2D0C]/40'
                  : 'border-transparent text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E]/40'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              <span>2. Bank Details</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'upi'}
              onClick={() => setActiveTab('upi')}
              className={`flex items-center gap-2 py-3.5 px-4 text-[16px] font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                activeTab === 'upi'
                  ? 'border-[#F2A516] text-[#FFC857] bg-[#3A2D0C]/40'
                  : 'border-transparent text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E]/40'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>3. UPI Configuration</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'invoice'}
              onClick={() => setActiveTab('invoice')}
              className={`flex items-center gap-2 py-3.5 px-4 text-[16px] font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                activeTab === 'invoice'
                  ? 'border-[#F2A516] text-[#FFC857] bg-[#3A2D0C]/40'
                  : 'border-transparent text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E]/40'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>4. Invoice Settings</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audit'}
              onClick={() => setActiveTab('audit')}
              className={`flex items-center gap-2 py-3.5 px-4 text-[16px] font-semibold border-b-2 transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
                activeTab === 'audit'
                  ? 'border-[#F2A516] text-[#FFC857] bg-[#3A2D0C]/40'
                  : 'border-transparent text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E]/40'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Audit Log</span>
            </button>
          </div>

          {/* Form Body Container */}
          {activeTab === 'audit' ? (
            <AuditLogTab />
          ) : (
          <form onSubmit={handleSave} className="p-6 sm:p-8 flex flex-col gap-6">
            {/* ========================================================= */}
            {/* TAB 1: BUSINESS INFO */}
            {/* ========================================================= */}
            {activeTab === 'business' && (
              <div className="flex flex-col gap-6 animate-fadeIn">
                {/* Section A: Primary Business Profile */}
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC857] mb-3">
                    <Building2 className="w-4 h-4" />
                    <span>Primary Business Profile</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Trade Name / Store Name *
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        required
                        value={formData.businessName || ''}
                        onChange={(e) => handleRootChange('businessName', e.target.value)}
                        placeholder={`e.g. ${SHOP_NAME}`}
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Legal Name
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.legalName || ''}
                        onChange={(e) => handleRootChange('legalName', e.target.value)}
                        placeholder="Official registered company / proprietorship name"
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[15px] font-semibold text-[#F2EFE9]">
                          GSTIN
                        </label>
                        {gstinValue && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-mono font-bold ${
                              isGstinValid
                                ? 'bg-[#123221] text-[#6EE7A0]'
                                : 'bg-[#3A1714] text-[#FF8A80]'
                            }`}
                          >
                            {isGstinValid ? 'Valid Format' : 'Invalid GSTIN'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        disabled={!canEdit}
                        maxLength={15}
                        value={formData.gstin || ''}
                        onChange={(e) => handleRootChange('gstin', e.target.value.toUpperCase())}
                        placeholder="e.g. 32DIUPP1211B2ZN"
                        className="w-full h-[52px] px-4 text-[17px] uppercase font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        PAN
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        maxLength={10}
                        value={formData.pan || ''}
                        onChange={(e) => handleRootChange('pan', e.target.value.toUpperCase())}
                        placeholder="e.g. DIUPP1211B"
                        className="w-full h-[52px] px-4 text-[17px] uppercase font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Store Tagline / Description
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.tagline || ''}
                        onChange={(e) => handleRootChange('tagline', e.target.value)}
                        placeholder="e.g. Sales & Service of Inverter, Tubular, Automotive Batteries & Solar UPS"
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>
                  </div>
                </div>

                {/* Section B: Store Address & Contact */}
                <div className="pt-2 border-t border-[#2A3039]">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC857] mb-3">
                    <Building2 className="w-4 h-4" />
                    <span>Store Address & Contact Information</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Building / Shop No. & Area
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.addressLine1 || formData.address || ''}
                        onChange={(e) => {
                          handleRootChange('addressLine1', e.target.value);
                          handleRootChange('address', e.target.value);
                        }}
                        placeholder="e.g. Building No. 16/207, 208, Padinarangadi"
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Road / Landmark
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.roadStreet || ''}
                        onChange={(e) => handleRootChange('roadStreet', e.target.value)}
                        placeholder="e.g. Koottanad Road"
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                          Town / City
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.city || ''}
                          onChange={(e) => handleRootChange('city', e.target.value)}
                          placeholder="Thrithala"
                          className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                        />
                      </div>

                      <div>
                        <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                          District
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.district || ''}
                          onChange={(e) => handleRootChange('district', e.target.value)}
                          placeholder="Palakkad"
                          className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                          State (Code)
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={`${formData.state || 'Kerala'} (${formData.stateCode || '32'})`}
                          onChange={(e) => {
                            const val = e.target.value;
                            handleRootChange('state', val.split('(')[0]?.trim() || 'Kerala');
                          }}
                          placeholder="Kerala (32)"
                          className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                        />
                      </div>

                      <div>
                        <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                          PIN Code
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          maxLength={6}
                          value={formData.pincode || formData.pinCode || ''}
                          onChange={(e) => {
                            handleRootChange('pincode', e.target.value);
                            handleRootChange('pinCode', e.target.value);
                          }}
                          placeholder="679552"
                          className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Primary Phone
                      </label>
                      <input
                        type="tel"
                        disabled={!canEdit}
                        value={formData.phone || ''}
                        onChange={(e) => handleRootChange('phone', e.target.value)}
                        placeholder="e.g. +91 9846830532"
                        className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Store Email
                      </label>
                      <input
                        type="email"
                        disabled={!canEdit}
                        value={formData.email || ''}
                        onChange={(e) => handleRootChange('email', e.target.value)}
                        placeholder="tpsbatteryhouse@gmail.com"
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB 2: BANK DETAILS */}
            {/* ========================================================= */}
            {activeTab === 'bank' && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC857]">
                  <CreditCard className="w-4 h-4" />
                  <span>Primary Bank Account For Invoices</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Account Name / Beneficiary Name *
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={formData.bank?.accountHolder || formData.accountName || ''}
                      onChange={(e) => {
                        handleBankChange('accountHolder', e.target.value);
                        handleRootChange('accountName', e.target.value);
                      }}
                      placeholder={`e.g. ${LEGAL_NAME}`}
                      className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Bank Account Number *
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={formData.bank?.accountNumber || formData.accountNo || ''}
                      onChange={(e) => {
                        handleBankChange('accountNumber', e.target.value);
                        handleRootChange('accountNo', e.target.value);
                      }}
                      placeholder="e.g. 15240200008892"
                      className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Confirm Account Number
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={confirmAccNumber}
                      onChange={(e) => setConfirmAccNumber(e.target.value)}
                      placeholder="Re-enter bank account number"
                      className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[15px] font-semibold text-[#F2EFE9]">
                        IFSC Code *
                      </label>
                      {ifscValue && (
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-mono font-bold ${
                            isIfscValid
                              ? 'bg-[#123221] text-[#6EE7A0]'
                              : 'bg-[#3A1714] text-[#FF8A80]'
                          }`}
                        >
                          {isIfscValid ? 'Valid IFSC' : 'Invalid IFSC'}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      disabled={!canEdit}
                      maxLength={11}
                      value={formData.bank?.ifsc || formData.ifsc || ''}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        handleBankChange('ifsc', val);
                        handleRootChange('ifsc', val);
                      }}
                      placeholder="e.g. FDRL0001524"
                      className="w-full h-[52px] px-4 text-[17px] uppercase font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={formData.bank?.bankName || formData.bankName || ''}
                      onChange={(e) => {
                        handleBankChange('bankName', e.target.value);
                        handleRootChange('bankName', e.target.value);
                      }}
                      placeholder="e.g. Federal Bank"
                      className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Branch Name
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={formData.bank?.branch || formData.branch || ''}
                      onChange={(e) => {
                        handleBankChange('branch', e.target.value);
                        handleRootChange('branch', e.target.value);
                      }}
                      placeholder="e.g. Thrithala / Koottanad Branch"
                      className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="bg-[#12161B] border border-[#2A3039] rounded-xl p-4 text-[15px] text-[#A8A294]">
                  This bank account is automatically formatted and printed on all GST tax invoices for customer direct transfers.
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB 3: UPI CONFIGURATION */}
            {/* ========================================================= */}
            {activeTab === 'upi' && (
              <div className="flex flex-col gap-5 animate-fadeIn">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC857]">
                  <QrCode className="w-4 h-4" />
                  <span>Digital Payments & Instant QR Code</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="flex flex-col gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[15px] font-semibold text-[#F2EFE9]">
                          Virtual Payment Address (UPI ID) *
                        </label>
                        {upiIdValue && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-mono font-bold ${
                              isUpiValid
                                ? 'bg-[#123221] text-[#6EE7A0]'
                                : 'bg-[#3A1714] text-[#FF8A80]'
                            }`}
                          >
                            {isUpiValid ? 'Valid VPA' : 'Invalid UPI ID'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.upi?.upiId || formData.upiId || ''}
                        onChange={(e) => {
                          const val = e.target.value.trim();
                          handleUpiChange('upiId', val);
                          handleRootChange('upiId', val);
                        }}
                        placeholder="e.g. 9846830532@okaxis"
                        className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                        Merchant Display Name
                      </label>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={formData.upi?.merchantName || formData.businessName || ''}
                        onChange={(e) => handleUpiChange('merchantName', e.target.value)}
                        placeholder={SHOP_NAME}
                        className="w-full h-[52px] px-4 text-[17px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                      />
                    </div>

                    <div className="pt-2">
                      <label className="flex items-center gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={Boolean(formData.upi?.showQrOnInvoice ?? true)}
                          onChange={(e) => handleUpiChange('showQrOnInvoice', e.target.checked)}
                          className="w-5 h-5 rounded border-[#7A7568] bg-[#0F1216] accent-[#F2A516]"
                        />
                        <span className="text-[16px] font-semibold text-[#F2EFE9]">
                          Automatically print dynamic UPI QR Code on invoices
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* QR Code Live Preview */}
                  <div className="bg-[#12161B] border border-[#2A3039] rounded-2xl p-5 flex flex-col items-center justify-center text-center">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#A8A294] mb-3">
                      Dynamic Invoice QR Preview
                    </div>
                    {liveUpiUri ? (
                      <div className="flex flex-col items-center gap-2">
                        <UpiQrCode upiUri={liveUpiUri} size={150} />
                        <div className="text-xs font-mono text-[#6EE7A0] mt-1">
                          Scan to pay {previewMerchant}
                        </div>
                      </div>
                    ) : (
                      <div className="w-[150px] h-[150px] rounded-xl border border-dashed border-[#7A7568] flex items-center justify-center text-xs text-[#A8A294] p-3 text-center">
                        Enter a valid UPI ID to preview live QR
                      </div>
                    )}
                    <p className="text-xs text-[#A8A294] mt-3">
                      Customers can scan this code to pay directly to your linked business bank account with zero gateway fees.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* TAB 4: INVOICE SETTINGS */}
            {/* ========================================================= */}
            {activeTab === 'invoice' && (
              <div className="flex flex-col gap-6 animate-fadeIn">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC857]">
                  <FileText className="w-4 h-4" />
                  <span>Invoice Sequencing & Legal Policies</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Bill Number Starts With (Invoice Prefix)
                    </label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={formData.invoiceSettings?.invoicePrefix || formData.invoicePrefix || 'TPS/2026-27/'}
                      onChange={(e) => {
                        handleInvoiceSettingsChange('invoicePrefix', e.target.value);
                        handleRootChange('invoicePrefix', e.target.value);
                      }}
                      placeholder="e.g. TPS/2026-27/"
                      className="w-full h-[52px] px-4 text-[17px] font-mono text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                      Default Payment Mode
                    </label>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {CANONICAL_PAYMENT_MODES.map(({ value, label }) => {
                        const currentDefault = formData.invoiceSettings?.defaultPaymentMode || 'Cash';
                        const isSelected =
                          currentDefault.toLowerCase() === value.toLowerCase() ||
                          currentDefault.toLowerCase() === label.toLowerCase();
                        return (
                          <button
                            key={value}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => handleInvoiceSettingsChange('defaultPaymentMode', value)}
                            className={`min-h-[42px] px-4 rounded-xl text-sm font-bold transition-all ${
                              isSelected
                                ? 'bg-[#3A2D0C] border-2 border-[#F2A516] text-[#FFC857]'
                                : 'bg-[#20262E] border border-[#7A7568]/60 text-[#F2EFE9] hover:border-[#7A7568]'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Terms and Conditions List */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-[15px] font-semibold text-[#F2EFE9]">
                      Default Terms & Conditions (Printed on Tax Invoices)
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={handleAddTerm}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F2A516] hover:text-[#e09813] transition-colors"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Add Term Line</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {termsList.map((term, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <span className="text-xs font-mono text-[#A8A294] w-6 text-right">
                          {index + 1}.
                        </span>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={term}
                          onChange={(e) => handleTermUpdate(index, e.target.value)}
                          aria-label={`Term line ${index + 1}`}
                          placeholder="Type term line..."
                          className="flex-1 h-[46px] px-3.5 text-[15px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors disabled:opacity-60"
                        />
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleRemoveTerm(index)}
                            aria-label={`Remove term line ${index + 1}`}
                            className="p-2 text-[#FF8A80] hover:text-white hover:bg-[#3A1714] rounded-lg transition-colors"
                            title="Remove term line"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Invoice Footer Greeting Message */}
                <div>
                  <label htmlFor="settings-footer-text" className="block text-[15px] font-semibold text-[#F2EFE9] mb-1.5">
                    Invoice Footer Greeting / Note
                  </label>
                  <textarea
                    id="settings-footer-text"
                    rows={3}
                    disabled={!canEdit}
                    value={formData.invoiceSettings?.footerText || ''}
                    onChange={(e) => handleInvoiceSettingsChange('footerText', e.target.value)}
                    placeholder={`e.g. Thank you for choosing ${SHOP_NAME}. Goods once sold will not be taken back without warranty card.`}
                    className="w-full p-4 text-[16px] text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568]/60 focus:border-[#F2A516] rounded-xl outline-none placeholder-[#9A9486] transition-colors resize-none disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            {/* Bottom Action Buttons Bar */}
            <div className="pt-6 border-t border-[#2A3039] flex flex-wrap items-center justify-between gap-4">
              {/* Restore Defaults (Left) */}
              <div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    disabled={isSaving}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#7A7568]/60 text-[#A8A294] hover:text-[#F2EFE9] hover:border-[#7A7568] transition-colors text-sm font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restore Defaults</span>
                  </button>
                )}
              </div>

              {/* Cancel / Undo & Save Changes (Right) */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={isSaving}
                  className="min-h-[50px] sm:min-h-[52px] px-6 rounded-xl bg-[#20262E] hover:bg-[#2A3039] text-[#F2EFE9] font-semibold border border-[#7A7568]/70 text-[17px] transition-colors"
                >
                  Undo my changes
                </button>

                {canEdit && (
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="min-h-[50px] sm:min-h-[52px] px-8 rounded-xl bg-[#F2A516] hover:bg-[#e09813] text-[#1F1A14] font-extrabold text-[17px] sm:text-[18px] shadow-lg transition-all active:scale-[0.98] disabled:opacity-60"
                  >
                    {isSaving ? 'Saving...' : 'Save Changes'}
                  </button>
                )}
              </div>
            </div>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}

