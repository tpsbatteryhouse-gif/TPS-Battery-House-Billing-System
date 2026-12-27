import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  X,
  FileText,
  User,
  Package,
  Clock,
  Calendar,
  ArrowRight,
  Eye,
  MessageSquare,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { MOCK_USER } from '../data/mockData';
import { useAuth } from '../context/useAuth';
import { getTimeBasedGreeting } from '../utils/idGenerator';
import { PRODUCT_CATEGORIES } from '../utils/categories';
import {
  calculateDashboardMetrics,
  DASHBOARD_PERIODS,
  PERIOD_LABELS,
  getIndianFinancialYear,
} from '../utils/dashboardFinancialMetrics';
import { SHOP_NAME, formatDisplayName } from '../utils/branding.js';

// Format currency in Indian numbering format
const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Status visual mapping (matching Home.dc.html specifications)
const STAT_CONFIG = {
  Paid: { label: 'Paid', fg: '#6EE7A0', bg: '#123221' },
  Pending: { label: 'Waiting', fg: '#FFC857', bg: '#2A2210' },
  Overdue: { label: 'Late', fg: '#FF8A80', bg: '#3A1714' },
  Draft: { label: 'Unfinished', fg: '#D8D2C4', bg: '#262B33' },
};

export default function Dashboard({
  shopName = SHOP_NAME,
  invoices = [],
  onNewInvoice,
  onOpenInvoice,
  onViewAllInvoices,
  onNavigateToCatalog,
  onNavigateToCustomers,
}) {
  const [selectedPeriod, setSelectedPeriod] = useState(DASHBOARD_PERIODS.ALL);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isPendingModalOpen, setIsPendingModalOpen] = useState(false);
  const [greeting] = useState(() => getTimeBasedGreeting());
  const [todayFormatted] = useState(() =>
    new Date().toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  );

  const authContext = useAuth();
  const userName = formatDisplayName(
    authContext?.member?.displayName || authContext?.user?.displayName,
    MOCK_USER.name
  );

  // Current Fiscal Year label
  const [currentFyLabel] = useState(
    () => `FY ${getIndianFinancialYear(new Date())}`
  );

  // Compute Authoritative Financial & Operational Metrics
  const metrics = useMemo(() => {
    return calculateDashboardMetrics(invoices, { period: selectedPeriod });
  }, [invoices, selectedPeriod]);

  // Handle Escape key to close the pending breakdown modal
  useEffect(() => {
    if (!isPendingModalOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsPendingModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPendingModalOpen]);

  // Financial summary numbers
  const received = metrics.financials.collectedRevenue || 0;
  const waiting = metrics.financials.pendingAmount || 0;
  const late = metrics.financials.overdueAmount || 0;
  const toCollect = waiting + late;
  const made = metrics.counts.issuedCount || 0;

  // Filter pending invoices specifically for the drill-down view
  const pendingInvoices = useMemo(() => {
    return metrics.invoices.all.filter((inv) => inv.paymentStatus === 'Pending');
  }, [metrics.invoices.all]);

  const pendingCustomersCount = useMemo(() => {
    const set = new Set(
      pendingInvoices
        .map((inv) => (inv.customer?.name || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return set.size || pendingInvoices.length;
  }, [pendingInvoices]);

  // Compute unique customers with outstanding debt
  const uncollectedInvoices = useMemo(() => {
    return metrics.invoices.all.filter(
      (inv) => inv.paymentStatus === 'Pending' || inv.paymentStatus === 'Overdue'
    );
  }, [metrics.invoices.all]);

  const uncollectedCustomersCount = useMemo(() => {
    const set = new Set(
      uncollectedInvoices
        .map((inv) => (inv.customer?.name || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return set.size || uncollectedInvoices.length;
  }, [uncollectedInvoices]);

  // "Needs your attention" list (Overdue > Pending > Draft)
  const attentionList = useMemo(() => {
    const priority = { Overdue: 0, Pending: 1, Draft: 2 };
    return metrics.invoices.all
      .filter((b) => b.paymentStatus === 'Overdue' || b.paymentStatus === 'Pending' || b.paymentStatus === 'Draft')
      .sort((a, b) => (priority[a.paymentStatus] ?? 9) - (priority[b.paymentStatus] ?? 9))
      .slice(0, 6)
      .map((b) => {
        const isDraft = b.paymentStatus === 'Draft';
        const isOverdue = b.paymentStatus === 'Overdue';
        const note = isOverdue
          ? 'Payment is late'
          : b.paymentStatus === 'Pending'
          ? 'Waiting for payment'
          : 'Bill not finished yet';
        const cfg = STAT_CONFIG[b.paymentStatus] || STAT_CONFIG.Draft;
        return {
          invoice: b,
          name: b.customer?.name || (isDraft ? 'Unsaved Draft' : 'Customer'),
          amountText: money(b.netPayable),
          isDraft,
          note,
          color: cfg.fg,
        };
      });
  }, [metrics.invoices.all]);

  // Category sales distribution
  const categoriesList = useMemo(() => {
    const totalSold = metrics.financials.totalBilled || 0;
    const cats = [
      {
        label: 'Inverters',
        value: metrics.categories.net[PRODUCT_CATEGORIES.INVERTER] || 0,
        color: '#5BC0FF',
      },
      {
        label: 'Batteries',
        value: metrics.categories.net[PRODUCT_CATEGORIES.BATTERY] || 0,
        color: '#F2A516',
      },
      {
        label: 'Services',
        value: metrics.categories.net[PRODUCT_CATEGORIES.SERVICES] || 0,
        color: '#C4A1FF',
      },
      {
        label: 'Solar panels',
        value: metrics.categories.net[PRODUCT_CATEGORIES.SOLAR] || 0,
        color: '#6EE7A0',
      },
    ];

    return cats.map((c) => {
      const pct = totalSold > 0 ? Math.round((c.value / totalSold) * 100) : 0;
      return {
        ...c,
        amountText: money(c.value),
        pctText: `${pct}%`,
        width: `${pct}%`,
      };
    });
  }, [metrics]);

  // Filter definitions for "Your bills" section
  const filters = useMemo(() => {
    return [
      { id: 'all', label: 'All', count: metrics.invoices.all.length },
      { id: 'paid', label: 'Paid', count: metrics.counts.paidCount },
      { id: 'pending', label: 'Waiting', count: metrics.counts.pendingCount },
      { id: 'overdue', label: 'Late', count: metrics.counts.overdueCount },
      { id: 'draft', label: 'Unfinished', count: metrics.counts.draftCount },
    ];
  }, [metrics]);

  // Filtered & searched bills list
  const filteredBills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return metrics.invoices.all
      .filter((b) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'paid') return b.paymentStatus === 'Paid';
        if (statusFilter === 'pending') return b.paymentStatus === 'Pending';
        if (statusFilter === 'overdue') return b.paymentStatus === 'Overdue';
        if (statusFilter === 'draft') return b.paymentStatus === 'Draft';
        return true;
      })
      .filter((b) => {
        if (!q) return true;
        const name = (b.customer?.name || '').toLowerCase();
        const no = (b.invoiceNumber || '').toLowerCase();
        const items = (b.items || [])
          .map((i) => i.name || '')
          .join(' ')
          .toLowerCase();
        return name.includes(q) || no.includes(q) || items.includes(q);
      })
      .sort((a, b) => {
        const tA = new Date(a.createdAt || a.invoiceDate || 0).getTime() || 0;
        const tB = new Date(b.createdAt || b.invoiceDate || 0).getTime() || 0;
        return tB - tA;
      });
  }, [metrics.invoices.all, statusFilter, searchQuery]);

  // Handle WhatsApp reminder trigger for overdue/pending customers
  const handleSendReminder = (e, inv) => {
    e.stopPropagation();
    if (!inv) return;
    const phone = (inv.customer?.phone || '').replace(/\D/g, '');
    const custName = inv.customer?.name || 'Valued Customer';
    const billNo = inv.invoiceNumber || 'Bill';
    const amt = money(inv.netPayable);
    const msg = `Dear ${custName}, this is a friendly payment reminder from ${shopName} regarding ${billNo} for the amount of ${amt}. Please arrange for settlement at your convenience. Thank you!`;
    const url =
      phone.length >= 10
        ? `https://wa.me/91${phone.slice(-10)}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="w-full text-[#F2EFE9] space-y-8 sm:space-y-10"
      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      {/* ============================================================== */}
      {/* 1. GREETING & OVERVIEW BANNER                                   */}
      {/* ============================================================== */}
      <section
        aria-label="Greeting and Quick Creation"
        className="flex flex-wrap items-center justify-between gap-6 bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-8 shadow-xl"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#F2A516] uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              {shopName.toUpperCase()} • SHOP PORTAL
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-xs sm:text-sm text-[#A8A294]">
              {todayFormatted}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#F2EFE9] tracking-tight leading-tight">
            {greeting}, {userName}!
          </h1>
          <p className="text-sm sm:text-base text-[#A8A294]">
            Here is how your shop is doing today.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center gap-3 h-14 sm:h-16 px-6 sm:px-8 rounded-2xl bg-[#F2A516] hover:bg-[#F5C451] text-[#1F1A14] text-lg sm:text-xl font-extrabold transition-all shadow-lg shadow-[#F2A516]/20 active:scale-95 group"
          >
            <Plus className="w-6 h-6 stroke-[3] group-hover:rotate-90 transition-transform" />
            <span>Make a New Bill</span>
          </button>
        </div>
      </section>

      {/* ============================================================== */}
      {/* 2. WHAT DO YOU WANT TO DO? (QUICK ACTION TILES)                */}
      {/* ============================================================== */}
      <section aria-labelledby="h-do">
        <h2
          id="h-do"
          className="text-xl sm:text-2xl font-bold text-[#F2EFE9] mb-4 tracking-tight"
        >
          What do you want to do?
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Tile 1: Make a new bill */}
          <button
            type="button"
            onClick={onNewInvoice}
            className="flex flex-col justify-between gap-3 p-5 sm:p-6 rounded-[18px] bg-[#F2A516] hover:bg-[#F5C451] border border-[#F2A516] text-[#1F1A14] min-h-[148px] text-left transition-all active:scale-[0.98] shadow-md group"
          >
            <div className="w-10 h-10 rounded-xl bg-[#1F1A14]/10 flex items-center justify-center">
              <FileText className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <span className="block text-xl font-extrabold leading-snug">
                Make a new bill
              </span>
              <span className="block text-sm text-[#1F1A14]/80 mt-0.5 font-medium">
                Sell something to a customer
              </span>
            </div>
          </button>

          {/* Tile 2: Add a customer */}
          <button
            type="button"
            onClick={onNavigateToCustomers}
            className="flex flex-col justify-between gap-3 p-5 sm:p-6 rounded-[18px] bg-[#181C22] hover:bg-[#20262E] border border-[#2A3039] text-[#F2EFE9] min-h-[148px] text-left transition-all active:scale-[0.98] shadow-md group"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center group-hover:bg-blue-500/20 transition-colors">
              <User className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-xl font-bold leading-snug">
                Add a customer
              </span>
              <span className="block text-sm text-[#A8A294] mt-0.5">
                Save their name and phone number
              </span>
            </div>
          </button>

          {/* Tile 3: Add an item */}
          <button
            type="button"
            onClick={onNavigateToCatalog}
            className="flex flex-col justify-between gap-3 p-5 sm:p-6 rounded-[18px] bg-[#181C22] hover:bg-[#20262E] border border-[#2A3039] text-[#F2EFE9] min-h-[148px] text-left transition-all active:scale-[0.98] shadow-md group"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center group-hover:bg-purple-500/20 transition-colors">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-xl font-bold leading-snug">
                Add an item
              </span>
              <span className="block text-sm text-[#A8A294] mt-0.5">
                A new battery, inverter or service
              </span>
            </div>
          </button>

          {/* Tile 4: See past bills */}
          <button
            type="button"
            onClick={onViewAllInvoices}
            className="flex flex-col justify-between gap-3 p-5 sm:p-6 rounded-[18px] bg-[#181C22] hover:bg-[#20262E] border border-[#2A3039] text-[#F2EFE9] min-h-[148px] text-left transition-all active:scale-[0.98] shadow-md group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center group-hover:bg-amber-500/20 transition-colors">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <span className="block text-xl font-bold leading-snug">
                See past bills
              </span>
              <span className="block text-sm text-[#A8A294] mt-0.5">
                Look up any bill you made
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* ============================================================== */}
      {/* 3. YOUR MONEY (FINANCIAL SUMMARY & DEBT RECONCILIATION)        */}
      {/* ============================================================== */}
      <section aria-labelledby="h-money">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2
            id="h-money"
            className="text-xl sm:text-2xl font-bold text-[#F2EFE9] tracking-tight"
          >
            Your money
          </h2>

          {/* Reporting Period Switcher */}
          <div
            role="radiogroup"
            aria-label="Select reporting period"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs no-scrollbar"
          >
            <span className="text-xs font-semibold text-[#A8A294] flex items-center gap-1 mr-1 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[#F2A516]" />
              Period:
            </span>
            {[
              { id: DASHBOARD_PERIODS.ALL, label: 'All Time' },
              { id: DASHBOARD_PERIODS.THIS_FY, label: currentFyLabel },
              { id: DASHBOARD_PERIODS.THIS_MONTH, label: 'This Month' },
              { id: DASHBOARD_PERIODS.THIS_WEEK, label: 'This Week' },
              { id: DASHBOARD_PERIODS.TODAY, label: 'Today' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selectedPeriod === item.id}
                onClick={() => setSelectedPeriod(item.id)}
                className={`px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all ${
                  selectedPeriod === item.id
                    ? 'bg-[#3A2D0C] text-[#F2EFE9] border-2 border-[#F2A516] shadow-sm'
                    : 'bg-[#181C22] text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E] border border-[#2A3039]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Financial Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Money received */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setStatusFilter('paid')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setStatusFilter('paid');
              }
            }}
            className={`bg-[#181C22] border rounded-[18px] p-5 sm:p-6 transition-all shadow-md cursor-pointer group flex flex-col justify-between ${
              statusFilter === 'paid'
                ? 'border-[#6EE7A0]'
                : 'border-[#2A3039] hover:border-emerald-500/50 hover:bg-[#20262E]'
            }`}
          >
            <div className="text-sm font-semibold text-[#A8A294] group-hover:text-emerald-400 transition-colors">
              Money received
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono text-[#6EE7A0] leading-tight my-2.5 truncate">
              {money(received)}
            </div>
            <div className="text-sm text-[#A8A294]">
              From {plural(metrics.counts.paidCount, 'paid bill', 'paid bills')}
            </div>
          </div>

          {/* Card 2: Waiting to be paid (Interactive Drill-Down Card) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsPendingModalOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsPendingModalOpen(true);
              }
            }}
            className="bg-[#181C22] border border-[#2A3039] hover:border-[#FFC857] hover:bg-[#20262E] rounded-[18px] p-5 sm:p-6 transition-all shadow-md cursor-pointer group flex flex-col justify-between relative overflow-hidden"
            title="Click to view detailed breakdown of pending customer balances"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#A8A294] group-hover:text-amber-400 transition-colors">
                Waiting to be paid
              </span>
              <span className="text-[11px] font-bold text-[#FFC857] bg-[#2A2210] border border-[#5C4513] px-2 py-0.5 rounded-full flex items-center gap-1 group-hover:bg-[#3A2D0C] transition-colors">
                <span>View bills</span>
                <ChevronRight className="w-3 h-3" />
              </span>
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono text-[#FFC857] leading-tight my-2.5 truncate">
              {money(waiting)}
            </div>
            <div className="flex items-center justify-between text-sm text-[#A8A294]">
              <span>{plural(metrics.counts.pendingCount, 'bill', 'bills')}, not late yet</span>
              <span className="text-xs text-[#FFC857] font-semibold underline underline-offset-2 opacity-90 group-hover:opacity-100">
                Breakdown →
              </span>
            </div>
          </div>

          {/* Card 3: Late payments */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setStatusFilter('overdue')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setStatusFilter('overdue');
              }
            }}
            className={`bg-[#181C22] border rounded-[18px] p-5 sm:p-6 transition-all shadow-md cursor-pointer group flex flex-col justify-between ${
              statusFilter === 'overdue'
                ? 'border-[#FF8A80]'
                : 'border-[#6B2B26] hover:border-rose-500/50 hover:bg-[#20262E]'
            }`}
          >
            <div className="text-sm font-semibold text-[#A8A294] group-hover:text-rose-400 transition-colors">
              Late payments
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono text-[#FF8A80] leading-tight my-2.5 truncate">
              {money(late)}
            </div>
            <div className="text-sm text-[#A8A294]">
              {plural(metrics.counts.overdueCount, 'bill is', 'bills are')} past the due date
            </div>
          </div>

          {/* Card 4: Bills made */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setStatusFilter('all')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setStatusFilter('all');
              }
            }}
            className={`bg-[#181C22] border rounded-[18px] p-5 sm:p-6 transition-all shadow-md cursor-pointer group flex flex-col justify-between ${
              statusFilter === 'all'
                ? 'border-[#F2A516]'
                : 'border-[#2A3039] hover:border-slate-500 hover:bg-[#20262E]'
            }`}
          >
            <div className="text-sm font-semibold text-[#A8A294] group-hover:text-white transition-colors">
              Bills made
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold font-mono text-[#F2EFE9] leading-tight my-2.5">
              {made}
            </div>
            <div className="text-sm text-[#A8A294]">
              {metrics.counts.draftCount === 0
                ? 'All finished'
                : `${plural(metrics.counts.draftCount, 'more bill', 'more bills')} not finished`}
            </div>
          </div>
        </div>

        {/* Debt Collection Line */}
        <div className="mt-4 bg-[#2A2210] border border-[#5C4513] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-base sm:text-lg">
          <div className="text-[#FFC857] font-medium">
            {toCollect > 0 ? (
              <>
                You still have <strong className="font-bold text-[#F2EFE9] font-mono">{money(toCollect)}</strong> to collect from{' '}
                <strong className="font-bold text-[#F2EFE9]">{plural(uncollectedCustomersCount, 'customer', 'customers')}</strong>.
              </>
            ) : (
              <span className="text-[#6EE7A0]">
                All payments are settled! There is zero outstanding debt.
              </span>
            )}
          </div>
          <div className="text-xs sm:text-sm font-mono text-[#A8A294]">
            Total Authoritative Billed: <span className="text-white font-bold">{money(metrics.financials.totalBilled)}</span>
          </div>
        </div>
      </section>

      {/* ============================================================== */}
      {/* 4. TWO-COLUMN SPLIT: NEEDS ATTENTION & WHAT YOU SOLD           */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 4A. Needs your attention (col-span-7) */}
        <section
          aria-labelledby="h-attn"
          className="lg:col-span-7 bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-7 shadow-xl space-y-4"
        >
          <div>
            <h2
              id="h-attn"
              className="text-xl sm:text-2xl font-bold text-[#F2EFE9] tracking-tight"
            >
              Needs your attention
            </h2>
            <p className="text-sm text-[#A8A294] mt-1">
              Customers who still have to pay you, and bills you have not finished.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            {attentionList.length === 0 ? (
              <div className="p-8 border border-dashed border-[#2A3039] rounded-2xl text-center text-[#A8A294] space-y-2">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto">
                  ✓
                </div>
                <div className="text-base font-semibold text-white">
                  Everything looks clean!
                </div>
                <p className="text-xs">
                  No overdue payments, pending balances, or unfinished drafts require action right now.
                </p>
              </div>
            ) : (
              attentionList.map(({ invoice: inv, name, amountText, isDraft, note, color }) => (
                <div
                  key={inv.id || inv.invoiceNumber}
                  className="bg-[#12161B] border border-[#2A3039] hover:border-[#7A7568] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 transition-colors"
                >
                  <div className="flex-1 min-w-[200px]">
                    <div className="text-base sm:text-lg font-bold text-[#F2EFE9] truncate">
                      {name}
                    </div>
                    <div
                      className="text-xs sm:text-sm font-semibold tracking-wide"
                      style={{ color }}
                    >
                      {note} {inv.invoiceNumber && `• ${inv.invoiceNumber}`}
                    </div>
                  </div>

                  <div className="text-right text-lg sm:text-xl font-bold font-mono text-[#F2EFE9] min-w-[90px]">
                    {amountText}
                  </div>

                  <div>
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(inv)}
                        className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-[#20262E] hover:bg-[#3A2D0C] border border-[#7A7568] hover:border-[#F2A516] text-[#F2EFE9] text-sm font-semibold transition-all"
                      >
                        <span>Finish this bill</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => handleSendReminder(e, inv)}
                        className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl bg-[#20262E] hover:bg-[#3A1714] border border-[#7A7568] hover:border-[#FF8A80] text-[#F2EFE9] text-sm font-semibold transition-all"
                        title="Send reminder on WhatsApp"
                      >
                        <MessageSquare className="w-4 h-4 text-emerald-400" />
                        <span>Send reminder</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 4B. What you sold (col-span-5) */}
        <section
          aria-labelledby="h-sold"
          className="lg:col-span-5 bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-7 shadow-xl space-y-4"
        >
          <div>
            <h2
              id="h-sold"
              className="text-xl sm:text-2xl font-bold text-[#F2EFE9] tracking-tight"
            >
              What you sold
            </h2>
            <p className="text-sm text-[#A8A294] mt-1">
              Total sold: <strong className="text-white font-mono">{money(metrics.financials.totalBilled)}</strong> (after discounts)
            </p>
          </div>

          <div className="space-y-5 pt-2">
            {categoriesList.map((c) => (
              <div key={c.label} className="space-y-2">
                <div className="flex justify-between items-baseline gap-2 text-sm sm:text-base">
                  <span className="font-semibold text-[#F2EFE9]">{c.label}</span>
                  <span className="font-mono">
                    <b className="text-white font-bold">{c.amountText}</b>{' '}
                    <span className="text-[#A8A294] text-xs">· {c.pctText}</span>
                  </span>
                </div>
                <div
                  className="h-3.5 rounded-full bg-[#12161B] border border-[#2A3039] overflow-hidden"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ backgroundColor: c.color, width: c.width }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ============================================================== */}
      {/* 5. YOUR BILLS (FILTERABLE INVOICES TABLE & SEARCH)             */}
      {/* ============================================================== */}
      <section
        aria-labelledby="h-bills"
        className="bg-[#181C22] border border-[#2A3039] rounded-[20px] p-6 sm:p-8 shadow-xl space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2
              id="h-bills"
              className="text-xl sm:text-2xl font-bold text-[#F2EFE9] tracking-tight"
            >
              Your bills
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#20262E] text-[#A8A294] border border-[#2A3039] font-mono">
              {filteredBills.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onViewAllInvoices}
            className="text-sm sm:text-base font-semibold text-[#F2A516] hover:text-[#F5C451] underline underline-offset-4 transition-colors"
          >
            See all past bills →
          </button>
        </div>

        {/* Filter Pills with Counts */}
        <div className="flex flex-wrap gap-2.5">
          {filters.map((f) => {
            const isActive = statusFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`h-11 sm:h-12 px-5 sm:px-6 rounded-xl font-semibold text-sm sm:text-base transition-all flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[#3A2D0C] border-[3px] border-[#F2A516] text-[#F2EFE9] shadow-sm'
                    : 'bg-[#20262E] hover:bg-[#2A3039] text-[#F2EFE9] border border-[#7A7568]'
                }`}
              >
                <span>{f.label}</span>
                <span className="text-xs font-mono opacity-80">({f.count})</span>
              </button>
            );
          })}
        </div>

        {/* Search Field */}
        <div className="space-y-1.5 max-w-lg">
          <label
            htmlFor="f-search"
            className="block text-sm sm:text-base font-semibold text-[#F2EFE9]"
          >
            Find a bill
          </label>
          <div className="relative">
            <Search className="w-5 h-5 text-[#9A9486] absolute left-3.5 top-3.5" />
            <input
              id="f-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type a customer name or item"
              autoComplete="off"
              className="w-full h-12 bg-[#0F1216] text-[#F2EFE9] placeholder-[#9A9486] border-[1.5px] border-[#7A7568] focus:border-[#FFD479] rounded-xl pl-11 pr-10 text-sm sm:text-base focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 top-3.5 text-[#9A9486] hover:text-[#F2EFE9] p-0.5"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Bills List / Table */}
        <div className="space-y-3">
          {filteredBills.length === 0 ? (
            <div className="border-2 border-dashed border-[#7A7568] rounded-2xl p-8 text-center text-[#A8A294] text-base space-y-2">
              <p>No bills found. Try a different word, or pick All.</p>
              {(searchQuery || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#20262E] text-white text-sm font-semibold hover:bg-[#2A3039]"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            filteredBills.slice(0, 10).map((b) => {
              const cfg = STAT_CONFIG[b.paymentStatus] || STAT_CONFIG.Draft;
              const itemsSummary =
                (b.items || [])
                  .map((it) => it.name)
                  .filter(Boolean)
                  .join(' + ') || 'General sales items';

              return (
                <div
                  key={b.id || b.invoiceNumber}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenInvoice(b)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenInvoice(b);
                    }
                  }}
                  className="bg-[#12161B] border border-[#2A3039] hover:border-[#7A7568] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 sm:gap-6 cursor-pointer transition-all hover:bg-[#181C22] group"
                >
                  {/* Customer & Item details */}
                  <div className="flex-1 min-w-[240px]">
                    <div className="text-base sm:text-lg font-bold text-[#F2EFE9] group-hover:text-[#F2A516] transition-colors leading-snug">
                      {b.customer?.name || 'Walk-in Customer'}
                    </div>
                    <div className="text-xs sm:text-sm text-[#A8A294] truncate max-w-md mt-0.5">
                      {itemsSummary}
                    </div>
                  </div>

                  {/* Date & Bill Number */}
                  <div className="text-xs sm:text-sm text-[#A8A294] font-mono min-w-[140px]">
                    <div>{b.invoiceDate || 'Recent'}</div>
                    <div className="text-slate-300 font-semibold">
                      {b.invoiceNumber?.replace('TPS/', '') || b.invoiceNumber}
                    </div>
                  </div>

                  {/* Total Net Payable */}
                  <div className="text-right text-lg sm:text-xl font-bold font-mono text-[#F2EFE9] min-w-[110px]">
                    {money(b.netPayable)}
                  </div>

                  {/* Status Pill Badge */}
                  <div className="min-w-[100px] text-center">
                    <span
                      className="inline-block px-3.5 py-1 rounded-full text-xs sm:text-sm font-bold"
                      style={{ color: cfg.fg, backgroundColor: cfg.bg }}
                    >
                      {cfg.label}
                    </span>
                  </div>

                  {/* Action Pill Button */}
                  <div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInvoice(b);
                      }}
                      className="h-10 sm:h-11 px-5 rounded-xl bg-[#20262E] hover:bg-[#F2A516] hover:text-[#1F1A14] text-[#F2EFE9] text-sm font-semibold border border-[#7A7568] flex items-center gap-1.5 transition-all"
                    >
                      <Eye className="w-4 h-4" />
                      <span>View</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ============================================================== */}
      {/* 6. MODAL: WAITING TO BE PAID DRILL-DOWN BREAKDOWN              */}
      {/* ============================================================== */}
      {isPendingModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pending-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-fadeIn"
          onClick={() => setIsPendingModalOpen(false)}
        >
          <div
            className="bg-[#181C22] border border-[#2A3039] rounded-[24px] max-w-4xl w-full p-6 sm:p-8 space-y-6 shadow-2xl relative my-8 max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#2A3039] pb-5 shrink-0">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-[#2A2210] border border-[#5C4513] text-[#FFC857] flex items-center justify-center shrink-0">
                  <Clock className="w-6 h-6 stroke-[2.2]" />
                </div>
                <div>
                  <h3
                    id="pending-modal-title"
                    className="text-xl sm:text-2xl font-bold text-[#F2EFE9] tracking-tight flex items-center gap-2"
                  >
                    <span>Waiting to be paid</span>
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-[#2A2210] text-[#FFC857] border border-[#5C4513]">
                      {pendingInvoices.length} {pendingInvoices.length === 1 ? 'bill' : 'bills'}
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-[#A8A294] mt-0.5">
                    Detailed breakdown of invoices awaiting settlement for{' '}
                    <span className="text-white font-medium">
                      {selectedPeriod === DASHBOARD_PERIODS.THIS_FY ? currentFyLabel : (PERIOD_LABELS[selectedPeriod] || metrics.periodLabel)}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsPendingModalOpen(false)}
                aria-label="Close"
                className="p-2 rounded-xl text-[#A8A294] hover:text-[#F2EFE9] hover:bg-[#20262E] border border-transparent hover:border-[#2A3039] transition-all"
                title="Close breakdown (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#12161B] border border-[#2A3039] rounded-2xl p-4 shrink-0 text-sm">
              <div>
                <div className="text-xs text-[#A8A294]">Total Outstanding Balance</div>
                <div className="text-2xl font-extrabold font-mono text-[#FFC857] mt-0.5">
                  {money(waiting)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#A8A294]">Pending Customers</div>
                <div className="text-2xl font-extrabold font-mono text-[#F2EFE9] mt-0.5">
                  {pendingCustomersCount} {pendingCustomersCount === 1 ? 'Customer' : 'Customers'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#A8A294]">Active Reporting Period</div>
                <div className="text-base font-bold text-white mt-1">
                  {selectedPeriod === DASHBOARD_PERIODS.THIS_FY ? currentFyLabel : (PERIOD_LABELS[selectedPeriod] || metrics.periodLabel)}
                </div>
              </div>
            </div>

            {/* Invoices List / Table */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {pendingInvoices.length === 0 ? (
                <div className="border-2 border-dashed border-[#2A3039] rounded-2xl p-10 text-center text-[#A8A294] space-y-2">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-[#6EE7A0] flex items-center justify-center mx-auto text-xl font-bold">
                    ✓
                  </div>
                  <div className="text-base font-bold text-white">
                    No pending bills waiting for payment
                  </div>
                  <p className="text-xs max-w-md mx-auto">
                    All customer accounts are settled for {selectedPeriod === DASHBOARD_PERIODS.THIS_FY ? currentFyLabel : (PERIOD_LABELS[selectedPeriod] || metrics.periodLabel)}.
                  </p>
                </div>
              ) : (
                pendingInvoices.map((inv) => {
                  const itemsSummary = (inv.items || [])
                    .map((it) => it.name)
                    .filter(Boolean)
                    .join(' + ') || 'General sales items';

                  return (
                    <div
                      key={inv.id || inv.invoiceNumber}
                      className="bg-[#12161B] border border-[#2A3039] hover:border-[#7A7568] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 transition-colors"
                    >
                      {/* Customer & Items */}
                      <div className="flex-1 min-w-[220px]">
                        <div className="flex items-center gap-2">
                          <span className="text-base sm:text-lg font-bold text-[#F2EFE9]">
                            {inv.customer?.name || 'Walk-in Customer'}
                          </span>
                          {inv.customer?.phone && (
                            <span className="text-xs text-[#A8A294] font-mono">
                              ({inv.customer.phone})
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm text-[#A8A294] truncate max-w-md mt-0.5">
                          {itemsSummary}
                        </div>
                      </div>

                      {/* Date & Bill No */}
                      <div className="text-xs sm:text-sm text-[#A8A294] font-mono min-w-[130px]">
                        <div>Issued: {inv.invoiceDate || 'Recent'}</div>
                        <div className="text-slate-300 font-semibold">
                          {inv.invoiceNumber}
                        </div>
                      </div>

                      {/* Amount */}
                      <div className="text-right text-lg sm:text-xl font-bold font-mono text-[#FFC857] min-w-[110px]">
                        {money(inv.netPayable)}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => handleSendReminder(e, inv)}
                          className="h-10 px-3.5 rounded-xl bg-[#20262E] hover:bg-[#3A2D0C] text-[#FFC857] text-xs sm:text-sm font-semibold border border-[#5C4513] flex items-center gap-1.5 transition-all shadow-sm"
                          title="Send payment reminder via WhatsApp"
                        >
                          <MessageSquare className="w-4 h-4 text-emerald-400" />
                          <span>Remind</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsPendingModalOpen(false);
                            onOpenInvoice(inv);
                          }}
                          className="h-10 px-4 rounded-xl bg-[#20262E] hover:bg-[#F2A516] hover:text-[#1F1A14] text-[#F2EFE9] text-xs sm:text-sm font-semibold border border-[#7A7568] flex items-center gap-1.5 transition-all shadow-sm"
                          title="Open invoice in Tax Bill Studio"
                        >
                          <Eye className="w-4 h-4" />
                          <span>View</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#2A3039] shrink-0">
              <div className="text-xs text-[#A8A294]">
                Showing pending bills matching current filter criteria.
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsPendingModalOpen(false);
                    onViewAllInvoices?.();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#20262E] hover:bg-[#2A3039] text-[#F2EFE9] text-xs sm:text-sm font-semibold border border-[#7A7568] transition-all"
                >
                  View All Invoices Ledger →
                </button>
                <button
                  type="button"
                  onClick={() => setIsPendingModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl bg-[#F2A516] hover:bg-[#F5C451] text-[#1F1A14] text-xs sm:text-sm font-extrabold transition-all"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
