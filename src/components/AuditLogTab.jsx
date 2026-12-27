import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, ShieldX } from 'lucide-react';
import { fetchAuditLogs, AUDIT_OUTCOME } from '../firebase/services/auditService.js';
import { DEFAULT_BUSINESS_ID } from '../context/authConstants.js';
import { useAuth } from '../context/useAuth.js';
import { actionLabel } from '../utils/auditLabels.js';
import { replaceLegacyShopName } from '../utils/branding.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: AUDIT_OUTCOME.DENIED, label: 'Denied' },
  { id: AUDIT_OUTCOME.ALLOWED, label: 'Allowed' },
];

function formatWhen(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function AuditLogTab() {
  const { member } = useAuth();
  const isAdmin = member?.role === 'admin';
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  const [reloadKey, setReloadKey] = useState(0);
  const load = useCallback(() => {
    setLoading(true);
    setError('');
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    fetchAuditLogs(DEFAULT_BUSINESS_ID)
      .then((rows) => active && setEntries(rows))
      .catch((err) => {
        if (!active) return;
        setError(err?.code === 'permission-denied'
          ? 'Only the admin can read the audit log.'
          : 'Could not load the audit log. Check your connection and try again.');
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [isAdmin, reloadKey]);

  const visible = useMemo(
    () => (filter === 'all' ? entries : entries.filter((e) => e.outcome === filter)),
    [entries, filter]
  );

  if (!isAdmin) {
    return <p className="p-6 sm:p-8 text-[17px] text-[#A8A294]">Only the admin can read the audit log.</p>;
  }

  return (
    <div className="p-6 sm:p-8 flex flex-col gap-5" data-testid="audit-log-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#F2EFE9] m-0">Audit log</h2>
          <p className="text-[15px] text-[#A8A294] m-0 mt-1">
            Changes to issued bills, prices and settings, and anything staff tried but were not allowed to do. Entries cannot be edited or deleted.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="min-h-[44px] px-4 rounded-xl bg-[#20262E] hover:bg-[#2A3039] border border-[#7A7568]/70 text-[#F2EFE9] font-semibold flex items-center gap-2 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div role="group" aria-label="Filter by outcome" className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-[40px] px-4 rounded-full text-[15px] font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60 ${
              filter === f.id
                ? 'bg-[#3A2D0C] border-[#F2A516] text-[#FFC857]'
                : 'bg-transparent border-[#2A3039] text-[#A8A294] hover:text-[#F2EFE9]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 px-4 py-3 text-[15px] text-red-300">
          {error}
        </div>
      )}

      {!error && !loading && visible.length === 0 && (
        <p className="text-[16px] text-[#A8A294]">
          {entries.length === 0 ? 'Nothing logged yet. Admin changes and blocked attempts will show up here.' : 'No entries match this filter.'}
        </p>
      )}

      {visible.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#2A3039]">
          <table className="w-full text-left text-[15px]">
            <thead className="bg-[#0F1216] text-[#A8A294]">
              <tr>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">When</th>
                <th className="px-4 py-3 font-semibold">Who</th>
                <th className="px-4 py-3 font-semibold">What</th>
                <th className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => {
                const denied = e.outcome === AUDIT_OUTCOME.DENIED;
                return (
                  <tr key={e.id} className="border-t border-[#2A3039] align-top">
                    <td className="px-4 py-3 whitespace-nowrap text-[#A8A294]">{formatWhen(e.createdAtMs)}</td>
                    <td className="px-4 py-3 text-[#F2EFE9]">
                      <div className="capitalize font-semibold">{e.actorRole}</div>
                      <div className="font-mono text-[12px] text-[#A8A294] break-all">{e.actorUid}</div>
                    </td>
                    <td className="px-4 py-3 text-[#F2EFE9] max-w-[420px]">
                      <div className="font-semibold">{actionLabel(e.action)}</div>
                      {e.summary && <div className="text-[#A8A294] break-words">{replaceLegacyShopName(e.summary)}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[14px] font-semibold ${
                          denied ? 'bg-[#3A1414] text-[#FF8A80]' : 'bg-[#123221] text-[#6EE7A0]'
                        }`}
                      >
                        {denied ? <ShieldX className="w-4 h-4" aria-hidden="true" /> : <ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                        {denied ? 'Denied' : 'Allowed'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
