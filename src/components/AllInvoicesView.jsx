import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  Plus,
  ArrowLeft,
  RefreshCw,
  CloudOff,
  AlertCircle,
} from 'lucide-react';
import { formatINR } from '../utils/numberToWords';
import { useAuth } from '../context/useAuth';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatNiceDate(isoString) {
  if (!isoString) return '—';
  try {
    const raw = typeof isoString === 'string' ? isoString.slice(0, 10) : '';
    const parts = raw.split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      if (!isNaN(day) && monthIdx >= 0 && monthIdx < 12) {
        return `${day} ${MONTHS[monthIdx]} ${year}`;
      }
    }
    const d = new Date(isoString);
    if (!isNaN(d.getTime())) {
      return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    }
  } catch {
    // fallback
  }
  return String(isoString);
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

const STATUS_CONFIG = {
  paid: { label: 'Paid', fg: '#6EE7A0', bg: '#123221' },
  pending: { label: 'Waiting', fg: '#FFC857', bg: '#2A2210' },
  overdue: { label: 'Late', fg: '#FF8A80', bg: '#3A1714' },
  draft: { label: 'Unfinished', fg: '#D8D2C4', bg: '#262B33' },
  cancelled: { label: 'Cancelled', fg: '#94A3B8', bg: '#1E293B' },
};

function getStatusStyle(rawStatus) {
  const normalized = (rawStatus || '').toLowerCase();
  return STATUS_CONFIG[normalized] || STATUS_CONFIG.pending;
}

export default function AllInvoicesView({
  invoices = [],
  onBackToDashboard,
  onNewInvoice,
  onOpenInvoice,
  onDeleteInvoice,
  onChangeStatus: _onChangeStatus,
  syncStatus = 'synced',
  syncError = null,
  onRefresh,
  loading = false,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all'); // 'all', 'paid', 'pending', 'overdue', 'draft'
  const [sortBy, setSortBy] = useState('new'); // 'new', 'old', 'high', 'low'
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const handleConfirmDelete = async (invId) => {
    if (deletingId) return;
    setDeletingId(invId);
    try {
      if (onDeleteInvoice) {
        await onDeleteInvoice(invId);
      }
    } finally {
      setDeletingId('');
      setConfirmDeleteId('');
    }
  };

  const authContext = useAuth();
  const canDelete = Boolean(authContext?.permissions?.canDeleteInvoice);

  // Dynamic filter pill counts
  const filterCounts = useMemo(() => {
    return {
      all: invoices.length,
      paid: invoices.filter((i) => (i.paymentStatus || '').toLowerCase() === 'paid').length,
      pending: invoices.filter((i) => (i.paymentStatus || '').toLowerCase() === 'pending').length,
      overdue: invoices.filter((i) => (i.paymentStatus || '').toLowerCase() === 'overdue').length,
      draft: invoices.filter((i) => (i.paymentStatus || '').toLowerCase() === 'draft').length,
    };
  }, [invoices]);

  // Filtered & Sorted Invoices
  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return invoices
      .filter((inv) => {
        // Status filter
        if (selectedFilter !== 'all') {
          const status = (inv.paymentStatus || '').toLowerCase();
          if (status !== selectedFilter) return false;
        }

        // Search filter
        if (q !== '') {
          const invNo = (inv.invoiceNumber || '').toLowerCase();
          const clientName = (inv.customer?.name || '').toLowerCase();
          const phone = (inv.customer?.phone || '').toLowerCase();
          const itemsMatch = (inv.items || []).some((it) =>
            (it.name || '').toLowerCase().includes(q)
          );
          if (
            !invNo.includes(q) &&
            !clientName.includes(q) &&
            !phone.includes(q) &&
            !itemsMatch
          ) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        const rawDateA = new Date(a.createdAt || a.invoiceDate).getTime();
        const rawDateB = new Date(b.createdAt || b.invoiceDate).getTime();
        const timeA = !isNaN(rawDateA) ? rawDateA : 0;
        const timeB = !isNaN(rawDateB) ? rawDateB : 0;

        const amtA = Number(a.netPayable) || 0;
        const amtB = Number(b.netPayable) || 0;

        if (sortBy === 'new') {
          return timeB - timeA || (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '');
        }
        if (sortBy === 'old') {
          return timeA - timeB || (a.invoiceNumber || '').localeCompare(b.invoiceNumber || '');
        }
        if (sortBy === 'high') {
          return amtB - amtA;
        }
        if (sortBy === 'low') {
          return amtA - amtB;
        }
        return 0;
      });
  }, [invoices, searchQuery, selectedFilter, sortBy]);

  const shownTotal = useMemo(() => {
    return filteredInvoices.reduce((acc, inv) => acc + (Number(inv.netPayable) || 0), 0);
  }, [filteredInvoices]);

  const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'paid', label: 'Paid' },
    { id: 'pending', label: 'Waiting' },
    { id: 'overdue', label: 'Late' },
    { id: 'draft', label: 'Unfinished' },
  ];

  return (
    <div className="w-full min-h-[calc(100vh-80px)] bg-[#0F1216] text-[#F2EFE9] font-sans antialiased">
      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6 sm:gap-7">
        
        {/* Top Header Row with Navigation & Primary Action */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="inline-flex items-center gap-1.5 text-sm sm:text-base font-semibold text-[#A8A294] hover:text-[#F2A516] transition-colors mb-1.5 w-fit group"
            >
              <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
              <span>Back to Home</span>
            </button>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
                Past Bills
              </h1>

              {/* Sync Status Badge & Refresh */}
              <div className="flex items-center gap-2">
                {syncStatus === 'synced' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Cloud Synced
                  </span>
                )}
                {syncStatus === 'syncing' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Syncing...
                  </span>
                )}
                {syncStatus === 'offline' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                    <CloudOff className="w-3 h-3 text-slate-400" />
                    Offline Cache
                  </span>
                )}
                {syncStatus === 'error' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20" title={syncError || 'Sync error'}>
                    <AlertCircle className="w-3 h-3" />
                    Sync Error
                  </span>
                )}

                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={loading}
                    className="p-1.5 bg-[#181C22] hover:bg-[#20262E] text-[#A8A294] hover:text-white rounded-lg border border-[#2A3039] transition-colors disabled:opacity-50"
                    title="Refresh invoices from database"
                    aria-label="Refresh invoices"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#F2A516]' : ''}`} />
                  </button>
                )}
              </div>
            </div>
            <div className="mt-1 text-base sm:text-lg text-[#A8A294]">
              You have made {plural(invoices.length, 'bill', 'bills')} so far.
            </div>
          </div>

          {/* Golden Primary CTA */}
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center justify-center gap-2.5 h-12 sm:h-14 px-6 sm:px-7 rounded-2xl bg-[#F2A516] hover:bg-[#F5C451] active:scale-[0.98] text-[#1F1A14] text-base sm:text-lg font-extrabold shadow-lg shadow-[#F2A516]/10 transition-all cursor-pointer"
          >
            <Plus className="w-5 h-5 stroke-[3]" />
            <span>Make a New Bill</span>
          </button>
        </div>

        {/* Find a Bill / Filter Toolbar Section */}
        <section
          aria-label="Find a bill"
          className="bg-[#181C22] border border-[#2A3039] rounded-[20px] p-5 sm:p-7 flex flex-col gap-5 sm:gap-6 shadow-xl"
        >
          {/* Row 1: Search & Sort Inputs */}
          <div className="flex flex-wrap items-end gap-4 sm:gap-6">
            {/* Search Input */}
            <div className="flex-[2_1_320px]">
              <label htmlFor="f-search" className="block text-sm sm:text-base font-semibold mb-1.5 text-[#F2EFE9]">
                Find a bill
              </label>
              <div className="relative">
                <Search className="w-5 h-5 text-[#9A9486] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="f-search"
                  type="text"
                  placeholder="Type a customer name, phone number or bill number"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoComplete="off"
                  className="w-full h-[52px] pl-11 pr-10 text-base sm:text-lg text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568] focus:border-[#F2A516] rounded-xl placeholder-[#9A9486] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#9A9486] hover:text-white p-1 rounded transition-colors"
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Sort Dropdown */}
            <div className="flex-[1_1_200px]">
              <label htmlFor="f-sort" className="block text-sm sm:text-base font-semibold mb-1.5 text-[#F2EFE9]">
                Show first
              </label>
              <div className="relative">
                <select
                  id="f-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full h-[52px] px-4 text-base sm:text-lg text-[#F2EFE9] bg-[#0F1216] border border-[#7A7568] focus:border-[#F2A516] rounded-xl focus:outline-none transition-colors cursor-pointer appearance-none"
                >
                  <option value="new">Newest bills</option>
                  <option value="old">Oldest bills</option>
                  <option value="high">Biggest amount</option>
                  <option value="low">Smallest amount</option>
                </select>
                <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-[#9A9486]">
                  ▼
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Status Filter Pills */}
          <div>
            <div className="text-sm sm:text-base font-semibold mb-2.5 text-[#F2EFE9]">
              Show bills that are
            </div>
            <div className="flex flex-wrap gap-2.5 sm:gap-3">
              {FILTERS.map((f) => {
                const isSelected = selectedFilter === f.id;
                const count = filterCounts[f.id] ?? 0;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedFilter(f.id)}
                    className={`min-h-[48px] px-5 text-base sm:text-lg font-semibold rounded-xl inline-flex items-center justify-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#3A2D0C] border-2 border-[#F2A516] text-[#F2EFE9] shadow-sm'
                        : 'bg-[#20262E] border border-[#7A7568] hover:border-slate-400 text-[#F2EFE9]'
                    }`}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bills List Section */}
        <section
          aria-label="Bills"
          className="bg-[#181C22] border border-[#2A3039] rounded-[20px] p-5 sm:p-7 shadow-xl"
        >
          {filteredInvoices.length > 0 && (
            <div className="text-sm sm:text-base text-[#A8A294] mb-4 font-medium">
              Showing {plural(filteredInvoices.length, 'bill', 'bills')} · together {formatINR(shownTotal)}
            </div>
          )}

          {loading && filteredInvoices.length === 0 ? (
            <div className="border border-[#2A3039] bg-[#12161B] rounded-xl p-8 sm:p-12 text-center text-[#A8A294] text-base sm:text-lg flex flex-col items-center gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-[#F2A516]" />
              <span>Loading bills...</span>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="border-2 border-dashed border-[#7A7568] rounded-xl p-8 sm:p-12 text-center text-[#A8A294] text-base sm:text-lg space-y-2">
              <p>No bills found. Try a different word, or pick All.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredInvoices.map((inv) => {
                const invId = inv.id || inv.invoiceNumber;
                const canDeleteThisInvoice = canDelete && inv.paymentStatus === 'Draft';
                const isConfirming = canDeleteThisInvoice && confirmDeleteId === invId;
                const statusStyle = getStatusStyle(inv.paymentStatus);
                const displayNo = (inv.invoiceNumber || '').replace(/^TPS\//, '');
                const clientName = inv.customer?.name || 'Walk-in Customer';
                const phone = inv.customer?.phone ? `+91 ${inv.customer.phone}` : 'No phone number';
                const dateStr = formatNiceDate(inv.invoiceDate || inv.createdAt);
                const paymentMode = inv.paymentMode || 'Cash';

                return (
                  <div
                    key={invId}
                    className="bg-[#12161B] border border-[#2A3039] hover:border-slate-700 rounded-xl p-4 sm:p-5 flex flex-wrap items-center gap-3.5 sm:gap-6 transition-colors"
                  >
                    {/* Customer Info */}
                    <div className="flex-[1_1_240px] min-w-0">
                      <div className="text-lg sm:text-xl font-bold text-white leading-snug truncate">
                        {clientName}
                      </div>
                      <div className="text-xs sm:text-sm text-[#A8A294]">
                        {phone}
                      </div>
                    </div>

                    {/* Metadata: Date, Bill No, Mode */}
                    <div className="flex-[0_1_200px] text-xs sm:text-sm text-[#A8A294] leading-relaxed">
                      <div>{dateStr}</div>
                      <div>Bill {displayNo || inv.invoiceNumber}</div>
                      <div>Paid by {paymentMode}</div>
                    </div>

                    {/* Amount */}
                    <div className="min-w-[110px] text-right text-xl sm:text-2xl font-extrabold text-white">
                      {formatINR(inv.netPayable || 0)}
                    </div>

                    {/* Status Badge */}
                    <span
                      style={{ color: statusStyle.fg, backgroundColor: statusStyle.bg }}
                      className="min-w-[104px] text-center px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold shrink-0"
                    >
                      {statusStyle.label}
                    </span>

                    {/* Action Buttons: Open & Delete (when not confirming) */}
                    {!isConfirming && (
                      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv)}
                          className="min-h-[46px] px-5 sm:px-6 rounded-xl font-bold text-sm sm:text-base text-[#F2EFE9] bg-[#20262E] hover:bg-[#F2A516] hover:text-[#1F1A14] border border-[#7A7568] hover:border-[#F2A516] transition-all cursor-pointer active:scale-95"
                        >
                          Open
                        </button>
                        {canDeleteThisInvoice && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(invId)}
                            className="text-sm sm:text-base font-semibold text-[#FF8A80] hover:text-red-300 underline underline-offset-4 py-2 px-1 transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}

                    {/* Inline Delete Confirmation Banner */}
                    {isConfirming && (
                      <div className="w-full flex flex-wrap items-center justify-between gap-3 bg-[#3A1714] border border-[#6B2B26] rounded-xl p-3.5 sm:p-4 animate-in fade-in duration-200">
                        <div className="text-white font-semibold text-sm sm:text-base">
                          Delete this bill? You cannot get it back.
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            disabled={deletingId === invId}
                            onClick={() => handleConfirmDelete(invId)}
                            className="min-h-[42px] px-4 sm:px-5 rounded-xl font-bold text-sm sm:text-base text-white bg-[#7A1F18] hover:bg-red-700 border border-[#FF8A80] transition-colors shadow-md cursor-pointer active:scale-95 disabled:opacity-60"
                          >
                            {deletingId === invId ? 'Deleting...' : 'Yes, delete it'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === invId}
                            onClick={() => setConfirmDeleteId('')}
                            className="min-h-[42px] px-4 sm:px-5 rounded-xl font-semibold text-sm sm:text-base text-[#F2EFE9] bg-[#20262E] hover:bg-slate-700 border border-[#7A7568] transition-colors cursor-pointer active:scale-95 disabled:opacity-60"
                          >
                            No, keep it
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

      </main>
    </div>
  );
}
