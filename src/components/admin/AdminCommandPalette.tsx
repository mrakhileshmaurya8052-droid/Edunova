import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  BarChart3,
  CheckCheck,
  Crown,
  Database,
  History,
  LayoutDashboard,
  Megaphone,
  Palette,
  Search,
  Server,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {AppItem, PaymentSubmission} from '../../types';

export interface CommandItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  icon: React.ComponentType<{className?: string}>;
  onRun: () => void;
}

interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  maintenanceMode: boolean;
  onJumpTab: (tab: string) => void;
  onEditApp: (app: AppItem) => void;
  onApprovePending: () => void;
  onToggleMaintenance: () => void;
  onRunHealthScan: () => void;
}

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({
  open,
  onClose,
  apps,
  submissions,
  maintenanceMode,
  onJumpTab,
  onEditApp,
  onApprovePending,
  onToggleMaintenance,
  onRunHealthScan,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {id: 'nav-overview', group: 'Navigate', label: 'Dashboard Overview', icon: LayoutDashboard, onRun: () => onJumpTab('overview')},
      {id: 'nav-analytics', group: 'Navigate', label: 'Analytics & CSV Reports', icon: BarChart3, onRun: () => onJumpTab('analytics')},
      {id: 'nav-health', group: 'Navigate', label: 'Link Health Scanner', icon: Activity, onRun: () => onJumpTab('health')},
      {id: 'nav-members', group: 'Navigate', label: 'VIP Members Manager', icon: Users, onRun: () => onJumpTab('members')},
      {id: 'nav-content', group: 'Navigate', label: 'Store & Servers', icon: Server, onRun: () => onJumpTab('content')},
      {id: 'nav-broadcast', group: 'Navigate', label: 'Live Broadcast Alerts', icon: Megaphone, onRun: () => onJumpTab('broadcast')},
      {id: 'nav-design', group: 'Navigate', label: 'Entry & Banners Design', icon: Palette, onRun: () => onJumpTab('design')},
      {id: 'nav-vip', group: 'Navigate', label: 'VIP Security Controls', icon: Crown, onRun: () => onJumpTab('vip')},
      {id: 'nav-audit', group: 'Navigate', label: 'Admin Audit Log', icon: History, onRun: () => onJumpTab('audit')},
      {id: 'nav-backup', group: 'Navigate', label: 'Security & Backup', icon: Database, onRun: () => onJumpTab('backup')},
      {id: 'act-scan', group: 'Quick Actions', label: 'Run Live Link Health Scan', sublabel: 'Checks all server URLs', icon: Activity, onRun: onRunHealthScan},
      {id: 'act-approve', group: 'Quick Actions', label: 'Approve All Pending Members', sublabel: `${submissions.filter((s) => s.status === 'pending').length} pending`, icon: CheckCheck, onRun: onApprovePending},
      {id: 'act-maint', group: 'Quick Actions', label: maintenanceMode ? 'Turn OFF Maintenance Mode' : 'Turn ON Maintenance Mode', icon: Wrench, onRun: onToggleMaintenance},
    ];

    const appItems: CommandItem[] = apps.map((a) => ({
      id: `app-${a.id}`,
      group: 'Edit App',
      label: a.name,
      sublabel: `${a.category || 'Apps'} • ${a.servers?.length || 1} server(s)`,
      icon: Server,
      onRun: () => onEditApp(a),
    }));

    return [...base, ...appItems];
  }, [apps, maintenanceMode, onApprovePending, onEditApp, onJumpTab, onRunHealthScan, onToggleMaintenance, submissions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 18);
    return items
      .filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          (i.sublabel || '').toLowerCase().includes(q) ||
          i.group.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-start justify-center px-3 pt-16 sm:pt-24"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Admin command palette"
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[#12100c] border border-amber-400/35 shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/10">
          <Search className="w-4 h-4 text-amber-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to tab, edit app, or run action..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="w-7 h-7 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8">No matching commands</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.onRun();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-amber-500/14 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white/6 border border-white/10 flex items-center justify-center text-amber-300 shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">{item.label}</p>
                      {item.sublabel && (
                        <p className="text-[10px] text-slate-400 truncate">{item.sublabel}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
