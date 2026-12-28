import React, {useMemo} from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Layers,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  AppItem,
  AppStats,
  EduNovaSettings,
  PaymentSubmission,
  STORE_CATEGORIES,
} from '../../types';

interface AdminAnalyticsTabProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  appStats: AppStats;
  activeMembers: number;
  onEditApp: (app: AppItem) => void;
}

function downloadCsv(filename: string, rows: string[][]) {
  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map((r) => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const AdminAnalyticsTab: React.FC<AdminAnalyticsTabProps> = ({
  settings,
  apps,
  submissions,
  appStats,
  activeMembers,
  onEditApp,
}) => {
  const pricePerMember = Math.max(
    0,
    Number(String(settings.paymentAmount || '199').replace(/[^0-9.]/g, '')) || 0
  );

  const metrics = useMemo(() => {
    const total = submissions.length;
    const approved = submissions.filter(
      (s) => s.status === 'approved' && !s.blocked
    ).length;
    const pending = submissions.filter((s) => s.status === 'pending').length;
    const rejected = submissions.filter((s) => s.status === 'rejected').length;
    const blocked = submissions.filter((s) => s.blocked).length;
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const expiringSoon = submissions.filter((s) => {
      if (!s.expiresAt || s.status !== 'approved' || s.blocked) return false;
      const t = Date.parse(s.expiresAt);
      return Number.isFinite(t) && t > now && t - now <= sevenDaysMs;
    }).length;
    const expired = submissions.filter((s) => {
      if (!s.expiresAt || s.status !== 'approved') return false;
      const t = Date.parse(s.expiresAt);
      return Number.isFinite(t) && t <= now;
    }).length;
    const estRevenue = approved * pricePerMember;
    const approvalRate = total > 0 ? Math.round((approved / total) * 100) : 0;
    const totalOpens = Object.values(appStats.totals || {}).reduce(
      (sum, n) => sum + (Number(n) || 0),
      0
    );
    const enabledApps = apps.filter((a) => a.enabled !== false).length;
    const totalServers = apps.reduce((sum, a) => {
      const len = Array.isArray(a.servers) ? a.servers.length : a.url ? 1 : 0;
      return sum + Math.max(len, 0);
    }, 0);
    return {
      total,
      approved,
      pending,
      rejected,
      blocked,
      expiringSoon,
      expired,
      estRevenue,
      approvalRate,
      totalOpens,
      enabledApps,
      totalServers,
    };
  }, [apps, appStats.totals, pricePerMember, submissions]);

  const last7Days = useMemo(() => {
    const out: Array<{day: string; label: string; count: number}> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', {weekday: 'short'});
      out.push({day: iso, label, count: Number(appStats.daily?.[iso]) || 0});
    }
    return out;
  }, [appStats.daily]);

  const maxDaily = Math.max(1, ...last7Days.map((d) => d.count));

  const topApps = useMemo(() => {
    return [...apps]
      .map((app) => ({app, opens: Number(appStats.totals?.[app.id]) || 0}))
      .sort((a, b) => b.opens - a.opens)
      .slice(0, 8);
  }, [apps, appStats.totals]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of apps) {
      const cat = a.category || 'Apps';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    const ordered = STORE_CATEGORIES.map((cat) => ({
      category: cat,
      count: map.get(cat) || 0,
    })).filter((c) => c.count > 0);
    return ordered.sort((a, b) => b.count - a.count);
  }, [apps]);

  const maxCat = Math.max(1, ...categoryBreakdown.map((c) => c.count));

  const handleExportMembersCsv = () => {
    const rows = [
      ['Name', 'Phone', 'Telegram', 'Status', 'Blocked', 'DeviceLocked', 'ExpiresAt', 'SubmittedAt'],
      ...submissions.map((s) => [
        s.name,
        s.phone,
        s.telegramUsername || '',
        s.status,
        s.blocked ? 'YES' : 'NO',
        s.deviceLocked ? 'YES' : 'NO',
        s.expiresAt || 'Lifetime',
        s.submittedAt || '',
      ]),
    ];
    downloadCsv(`ksl-members-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const handleExportAppsCsv = () => {
    const rows = [
      ['ID', 'Name', 'Category', 'Badge', 'Enabled', 'Featured', 'Servers', 'Opens', 'PrimaryURL'],
      ...apps.map((a) => [
        a.id,
        a.name,
        a.category || 'Apps',
        a.badgeText || '',
        a.enabled === false ? 'NO' : 'YES',
        a.featured ? 'YES' : 'NO',
        String(a.servers?.length || (a.url ? 1 : 0)),
        String(appStats.totals?.[a.id] || 0),
        a.url || a.servers?.[0]?.url || '',
      ]),
    ];
    downloadCsv(`ksl-apps-inventory-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  const handleExportRevenueCsv = () => {
    const approvedSubs = submissions.filter((s) => s.status === 'approved' && !s.blocked);
    const rows = [
      ['Member', 'Phone', 'AmountINR', 'ReviewedAt', 'ExpiresAt'],
      ...approvedSubs.map((s) => [
        s.name,
        s.phone,
        String(pricePerMember),
        s.reviewedAt || s.submittedAt || '',
        s.expiresAt || 'Lifetime',
      ]),
    ];
    downloadCsv(`ksl-revenue-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div className="space-y-5">
      {/* KPI Header Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#13110d] border border-amber-500/28 p-4">
          <div className="flex items-center justify-between text-amber-300">
            <span className="text-[11px] font-bold uppercase tracking-wider">Est. Revenue</span>
            <IndianRupee className="w-4 h-4" />
          </div>
          <p className="font-display text-2xl font-extrabold text-white mt-2">
            ₹{metrics.estRevenue.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {metrics.approved} paid × ₹{pricePerMember}
          </p>
        </div>

        <div className="rounded-2xl bg-[#13110d] border border-emerald-500/28 p-4">
          <div className="flex items-center justify-between text-emerald-300">
            <span className="text-[11px] font-bold uppercase tracking-wider">Approval Rate</span>
            <TrendingUp className="w-4 h-4" />
          </div>
          <p className="font-display text-2xl font-extrabold text-white mt-2">
            {metrics.approvalRate}%
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {activeMembers} live now • {metrics.pending} pending
          </p>
        </div>

        <div className="rounded-2xl bg-[#13110d] border border-sky-500/28 p-4">
          <div className="flex items-center justify-between text-sky-300">
            <span className="text-[11px] font-bold uppercase tracking-wider">App Launches</span>
            <Activity className="w-4 h-4" />
          </div>
          <p className="font-display text-2xl font-extrabold text-white mt-2">
            {metrics.totalOpens.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {metrics.enabledApps}/{apps.length} active • {metrics.totalServers} servers
          </p>
        </div>

        <div className="rounded-2xl bg-[#13110d] border border-rose-500/28 p-4">
          <div className="flex items-center justify-between text-rose-300">
            <span className="text-[11px] font-bold uppercase tracking-wider">Plan Alerts</span>
            <Clock className="w-4 h-4" />
          </div>
          <p className="font-display text-2xl font-extrabold text-white mt-2">
            {metrics.expiringSoon + metrics.expired}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            {metrics.expiringSoon} expiring ≤7d • {metrics.expired} expired
          </p>
        </div>
      </div>

      {/* Export Bar */}
      <div className="rounded-2xl bg-[#13110d] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-extrabold text-amber-200 flex items-center gap-2">
            <Download className="w-4 h-4" />
            Instant CSV Reports
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Download live member ledger, revenue report, or full app inventory directly to your device.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMembersCsv}
            className="min-h-[36px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-amber-300" />
            Members CSV
          </button>
          <button
            type="button"
            onClick={handleExportRevenueCsv}
            className="min-h-[36px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <IndianRupee className="w-3.5 h-3.5 text-emerald-300" />
            Revenue CSV
          </button>
          <button
            type="button"
            onClick={handleExportAppsCsv}
            className="min-h-[36px] px-3.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-bold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-sky-300" />
            Apps CSV
          </button>
        </div>
      </div>

      {/* 7-Day Launch Chart + Conversion Funnel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-extrabold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              7-Day App Launch Activity
            </h3>
            <span className="text-[11px] font-bold text-amber-300">
              {last7Days.reduce((s, d) => s + d.count, 0)} opens
            </span>
          </div>
          <div className="h-44 flex items-end justify-between gap-2 pt-4">
            {last7Days.map((d) => {
              const pct = Math.max(8, Math.round((d.count / maxDaily) * 100));
              return (
                <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[10px] font-bold text-amber-200">{d.count}</span>
                  <div className="w-full max-w-[34px] h-full flex items-end">
                    <div
                      className="w-full rounded-t-xl bg-gradient-to-t from-orange-600/80 via-amber-500 to-amber-300 transition-all"
                      style={{height: `${d.count === 0 ? 6 : pct}%`, opacity: d.count === 0 ? 0.25 : 1}}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">{d.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 space-y-3">
          <h3 className="font-display text-sm font-extrabold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            Member Conversion Funnel
          </h3>
          {[
            {label: 'Total Submissions', value: metrics.total, color: 'bg-slate-400'},
            {label: 'Approved & Active', value: metrics.approved, color: 'bg-emerald-400'},
            {label: 'Awaiting Review', value: metrics.pending, color: 'bg-amber-400'},
            {label: 'Rejected', value: metrics.rejected, color: 'bg-rose-400'},
            {label: 'Blocked', value: metrics.blocked, color: 'bg-red-600'},
          ].map((row) => {
            const pct = metrics.total > 0 ? Math.round((row.value / metrics.total) * 100) : 0;
            return (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">{row.label}</span>
                  <span className="font-extrabold text-white">
                    {row.value} <span className="text-slate-500 font-semibold">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                  <div className={`h-full rounded-full ${row.color}`} style={{width: `${pct}%`}} />
                </div>
              </div>
            );
          })}
          {metrics.blocked > 0 && (
            <p className="text-[11px] text-rose-300 flex items-center gap-1.5 pt-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              {metrics.blocked} blocked member(s) cannot access the store.
            </p>
          )}
        </section>
      </div>

      {/* Top Apps + Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 space-y-3">
          <h3 className="font-display text-sm font-extrabold text-white">
            Most Opened Apps (Live Leaderboard)
          </h3>
          {topApps.length === 0 ? (
            <p className="text-xs text-slate-400">No apps yet.</p>
          ) : (
            <div className="space-y-2">
              {topApps.map(({app, opens}, i) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onEditApp(app)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/4 hover:bg-white/8 border border-white/8 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-extrabold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">{app.name}</p>
                      <p className="text-[10px] text-slate-400 truncate">{app.category || 'Apps'}</p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-amber-300 shrink-0">
                    {opens} opens
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 space-y-3">
          <h3 className="font-display text-sm font-extrabold text-white">
            Category Distribution
          </h3>
          <div className="space-y-2.5">
            {categoryBreakdown.map((c) => {
              const pct = Math.round((c.count / maxCat) * 100);
              return (
                <div key={c.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">{c.category}</span>
                    <span className="font-extrabold text-amber-200">{c.count} items</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500"
                      style={{width: `${pct}%`}}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
