import React, {useMemo, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Gauge,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  XCircle,
} from 'lucide-react';
import {AppItem, LinkHealthResult} from '../../types';

interface AdminHealthTabProps {
  apps: AppItem[];
  onScanLinks: (
    appIds?: string[]
  ) => Promise<{results: LinkHealthResult[]; checkedAt: string; error?: string}>;
  onBulkDisableApps: (ids: string[]) => Promise<boolean>;
  onForceAllProxy: () => Promise<boolean>;
  onEditApp: (app: AppItem) => void;
}

type HealthFilter = 'all' | 'ok' | 'slow' | 'broken' | 'proxy' | 'dup';

export const AdminHealthTab: React.FC<AdminHealthTabProps> = ({
  apps,
  onScanLinks,
  onBulkDisableApps,
  onForceAllProxy,
  onEditApp,
}) => {
  const [results, setResults] = useState<LinkHealthResult[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [filter, setFilter] = useState<HealthFilter>('all');
  const [confirmDisableBroken, setConfirmDisableBroken] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleScanAll = async (appIds?: string[]) => {
    setScanning(true);
    setScanError(null);
    setConfirmDisableBroken(false);
    const res = await onScanLinks(appIds);
    setScanning(false);
    if (res.error) {
      setScanError(res.error);
      return;
    }
    if (appIds && appIds.length > 0 && results.length > 0) {
      const idSet = new Set(appIds);
      setResults((prev) => [
        ...prev.filter((r) => !idSet.has(r.appId)),
        ...res.results,
      ]);
    } else {
      setResults(res.results);
    }
    setCheckedAt(res.checkedAt);
    const okCount = res.results.filter((r) => r.ok).length;
    showToast(`Scanned ${res.results.length} server link(s) — ${okCount} healthy`);
  };

  const summary = useMemo(() => {
    const total = results.length;
    const ok = results.filter((r) => r.ok).length;
    const broken = results.filter((r) => !r.ok).length;
    const slow = results.filter((r) => r.latencyMs >= 1500).length;
    const dup = results.filter((r) => r.isDuplicate).length;
    const avgMs =
      total > 0
        ? Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / total)
        : 0;
    const brokenAppIds = Array.from(
      new Set(results.filter((r) => !r.ok).map((r) => r.appId))
    );
    return {total, ok, broken, slow, dup, avgMs, brokenAppIds};
  }, [results]);

  const filtered = useMemo(() => {
    return results.filter((r) => {
      if (filter === 'ok') return r.ok;
      if (filter === 'slow') return r.latencyMs >= 1500;
      if (filter === 'broken') return !r.ok;
      if (filter === 'proxy') return r.mode === 'SPA-PROXY';
      if (filter === 'dup') return Boolean(r.isDuplicate);
      return true;
    });
  }, [filter, results]);

  const emptyServerApps = useMemo(
    () =>
      apps.filter((a) => {
        const srvs = Array.isArray(a.servers) ? a.servers : [];
        const hasUrl = Boolean(a.url?.trim()) || srvs.some((s) => s.url?.trim());
        return !hasUrl;
      }),
    [apps]
  );

  const nonProxyCount = useMemo(
    () => apps.filter((a) => a.viewerMode !== 'proxy' || a.useProxy === false).length,
    [apps]
  );

  const handleDisableBroken = async () => {
    if (summary.brokenAppIds.length === 0) return;
    const ok = await onBulkDisableApps(summary.brokenAppIds);
    setConfirmDisableBroken(false);
    if (ok) showToast(`Disabled ${summary.brokenAppIds.length} broken app(s)`);
  };

  const handleNormalizeProxy = async () => {
    const ok = await onForceAllProxy();
    if (ok) showToast('All apps locked to Auto Hidden Proxy mode');
  };

  return (
    <div className="space-y-4">
      {/* Scanner Hero Bar */}
      <section className="rounded-2xl bg-[#13110d] border border-amber-500/28 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-extrabold text-amber-200 flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-400" />
            Live Link Health & Routing Diagnostics
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Ping every server link server-side to measure latency, HTTP status, duplicate URLs, and auto routing mode (`SAFE-INNER` / `SPA-PROXY` / `MEDIA`).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {nonProxyCount > 0 && (
            <button
              type="button"
              onClick={() => void handleNormalizeProxy()}
              className="min-h-[40px] px-3.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/40 text-xs font-extrabold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Lock All Hidden ({nonProxyCount})
            </button>
          )}
          <button
            type="button"
            disabled={scanning}
            onClick={() => void handleScanAll()}
            className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Scanning Links...' : 'Scan All Servers'}
          </button>
        </div>
      </section>

      {toast && (
        <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/40 px-4 py-2.5 text-xs font-bold text-emerald-200">
          {toast}
        </div>
      )}

      {scanError && (
        <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-4 py-2.5 text-xs font-bold text-rose-200">
          Scan failed: {scanError}
        </div>
      )}

      {/* Alerts for empty server URLs */}
      {emptyServerApps.length > 0 && (
        <div className="rounded-2xl bg-amber-950/50 border border-amber-500/35 p-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-amber-100 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            {emptyServerApps.length} app(s) have empty URLs:{' '}
            {emptyServerApps.map((a) => a.name).join(', ')}
          </div>
          <button
            type="button"
            onClick={() => onEditApp(emptyServerApps[0])}
            className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-extrabold cursor-pointer"
          >
            Fix First
          </button>
        </div>
      )}

      {/* KPI Strip after Scan */}
      {results.length > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              {label: 'Checked', val: summary.total, tone: 'text-white'},
              {label: 'Healthy', val: summary.ok, tone: 'text-emerald-300'},
              {label: 'Issues', val: summary.broken, tone: 'text-rose-300'},
              {label: 'Duplicates', val: summary.dup, tone: 'text-amber-300'},
              {label: 'Avg Ping', val: `${summary.avgMs}ms`, tone: 'text-sky-300'},
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl bg-[#13110d] border border-white/10 p-3 text-center"
              >
                <p className={`font-display text-xl font-extrabold ${k.tone}`}>{k.val}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                  {k.label}
                </p>
              </div>
            ))}
          </div>

          {/* Filter Pills + Auto-Disable Broken */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {id: 'all', label: `All (${summary.total})`},
                  {id: 'ok', label: `Healthy (${summary.ok})`},
                  {id: 'broken', label: `Issues (${summary.broken})`},
                  {id: 'slow', label: `Slow (${summary.slow})`},
                  {id: 'proxy', label: 'SPA-PROXY'},
                  {id: 'dup', label: `Duplicates (${summary.dup})`},
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer transition-colors ${
                    filter === f.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {summary.brokenAppIds.length > 0 && (
              <div className="flex items-center gap-2">
                {confirmDisableBroken ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleDisableBroken()}
                      className="px-3 py-1.5 rounded-xl bg-rose-500 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      Confirm Disable ({summary.brokenAppIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisableBroken(false)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/10 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDisableBroken(true)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Auto-Disable Broken
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Results Table / Cards */}
          <div className="space-y-2">
            {filtered.map((r) => {
              const appObj = apps.find((a) => a.id === r.appId);
              return (
                <div
                  key={`${r.appId}-${r.serverId}`}
                  className="rounded-2xl bg-[#13110d] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {r.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-xs font-extrabold text-white truncate">
                          {r.appName}
                        </p>
                        <span className="text-[10px] font-bold text-slate-400">
                          • {r.serverLabel}
                        </span>
                        {r.isDuplicate && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 text-[9px] font-extrabold uppercase">
                            <Copy className="w-2.5 h-2.5" />
                            Duplicate
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {r.urlHost || 'hidden-host'}
                        {r.error ? ` — ${r.error}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        r.mode === 'SAFE-INNER'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : r.mode === 'SPA-PROXY'
                            ? 'bg-sky-500/20 text-sky-300'
                            : r.mode === 'MEDIA'
                              ? 'bg-purple-500/20 text-purple-300'
                              : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.mode}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-200">
                      <Gauge className="w-3.5 h-3.5 text-amber-400" />
                      {r.latencyMs}ms
                    </span>
                    <span className="text-[11px] font-extrabold text-slate-300">
                      {r.status > 0 ? `HTTP ${r.status}` : 'ERR'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleScanAll([r.appId])}
                      className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-slate-200 cursor-pointer"
                    >
                      Re-ping
                    </button>
                    {appObj && (
                      <button
                        type="button"
                        onClick={() => onEditApp(appObj)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-[10px] font-extrabold text-amber-200 cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {checkedAt && (
            <p className="text-[11px] text-slate-500 text-right">
              Last scanned: {new Date(checkedAt).toLocaleTimeString('en-IN')}
            </p>
          )}
        </>
      )}

      {results.length === 0 && !scanning && (
        <div className="rounded-2xl bg-[#13110d] border border-dashed border-white/15 p-10 text-center space-y-2">
          <Activity className="w-8 h-8 text-amber-400/70 mx-auto" />
          <p className="text-sm font-extrabold text-white">Ready to run diagnostics</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Click <strong>Scan All Servers</strong> to verify every app link, measure live response times, detect duplicates, and see which routing mode each website uses.
          </p>
        </div>
      )}
    </div>
  );
};
