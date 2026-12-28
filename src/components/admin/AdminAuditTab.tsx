import React, {useMemo, useState} from 'react';
import {
  Clock,
  Download,
  History,
  Search,
  Trash2,
} from 'lucide-react';
import {AuditLogEntry} from '../../types';

interface AdminAuditTabProps {
  logs: AuditLogEntry[];
  onClearLogs: () => Promise<void>;
}

const CAT_STYLES: Record<AuditLogEntry['category'], string> = {
  auth: 'bg-amber-500/20 text-amber-200',
  members: 'bg-emerald-500/20 text-emerald-200',
  apps: 'bg-sky-500/20 text-sky-200',
  settings: 'bg-purple-500/20 text-purple-200',
  broadcast: 'bg-orange-500/20 text-orange-200',
  backup: 'bg-rose-500/20 text-rose-200',
};

export const AdminAuditTab: React.FC<AdminAuditTabProps> = ({
  logs,
  onClearLogs,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | AuditLogEntry['category']>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        (entry.target || '').toLowerCase().includes(q) ||
        (entry.detail || '').toLowerCase().includes(q)
      );
    });
  }, [category, logs, query]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ksl-audit-log-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#13110d] border border-amber-500/28 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-extrabold text-amber-200 flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" />
            Admin Activity Audit Log
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Every login, member action, app change, broadcast, and backup restore is logged securely on the server ({logs.length} entries).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-300" />
            Export JSON
          </button>
          {confirmClear ? (
            <>
              <button
                type="button"
                onClick={() => {
                  void onClearLogs();
                  setConfirmClear(false);
                }}
                className="min-h-[36px] px-3 rounded-xl bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[36px] px-3 rounded-xl bg-white/10 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[36px] px-3 rounded-xl bg-rose-500/18 hover:bg-rose-500/28 border border-rose-400/35 text-xs font-bold text-rose-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Log
            </button>
          )}
        </div>
      </div>

      {/* Search + Category Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search action, member, app name..."
            className="w-full min-h-[40px] rounded-xl bg-[#13110d] border border-white/12 pl-9 pr-3 text-xs text-white focus:outline-none focus:border-amber-400"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['all', 'auth', 'members', 'apps', 'settings', 'broadcast', 'backup'] as const).map(
            (cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`shrink-0 px-3 py-2 rounded-xl text-[11px] font-extrabold capitalize cursor-pointer ${
                  category === cat
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10'
                }`}
              >
                {cat}
              </button>
            )
          )}
        </div>
      </div>

      {/* Log List */}
      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="rounded-2xl bg-[#13110d] border border-dashed border-white/15 p-8 text-center text-xs text-slate-400">
            No matching audit records found.
          </div>
        ) : (
          filtered.map((entry) => (
            <div
              key={entry.id}
              className="rounded-2xl bg-[#13110d] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${CAT_STYLES[entry.category]}`}
                  >
                    {entry.category}
                  </span>
                  <span className="text-xs font-extrabold text-white">{entry.action}</span>
                  {entry.target && (
                    <span className="text-[11px] font-bold text-amber-200">
                      → {entry.target}
                    </span>
                  )}
                </div>
                {entry.detail && (
                  <p className="text-[11px] text-slate-400 truncate">{entry.detail}</p>
                )}
              </div>
              <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 shrink-0">
                <Clock className="w-3 h-3" />
                {new Date(entry.at).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
