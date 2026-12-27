import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {DEFAULT_HERO_SLIDES, GENERATED_ASSETS} from '../data/defaults';
import {SyncMode} from '../store/useEduNovaStore';
import {
  AppItem,
  ApprovalStatus,
  CardStyle,
  EduNovaSettings,
  HeroSlide,
  PaymentSubmission,
  STORE_CATEGORIES,
  ViewerMode,
} from '../types';
import {
  formatShortDate,
  normalizeTelegramUrl,
  normalizeUrl,
  readAndCompressImage,
} from '../utils/image';
import {
  buildAutoUnlockUrl,
  cleanPrefix,
  clearAllUnlocks,
  generateKeyCode,
  normalizeKeyInput,
  parseValidKeys,
} from '../utils/keyAccess';
import {describeMediaKind} from '../utils/media';
import {AppLogoMark} from './AppLogoMark';

interface AdminPanelProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  syncMode: SyncMode;
  onRefresh: () => Promise<unknown> | void;
  onManualApprove: (
    name: string,
    phone: string,
    customDeviceId?: string
  ) => Promise<void>;
  onUpdateSubmission: (id: string, patch: Partial<PaymentSubmission>) => void;
  onResetDeviceLock: (id: string) => void;
  onExportBackup: () => string;
  onImportBackup: (raw: string) => Promise<boolean>;
  onFactoryReset: () => Promise<void>;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<EduNovaSettings>) => void;
  onUpdateApp: (id: string, patch: Partial<AppItem>) => void;
  onAddApp: (app: Omit<AppItem, 'id'>) => void;
  onDuplicateApp: (id: string) => void;
  onMoveAppOrder: (id: string, direction: 'up' | 'down') => void;
  onDeleteApp: (id: string) => void;
  onResetApps: () => void;
  onUpdateSubmissionStatus: (id: string, status: ApprovalStatus) => void;
  onDeleteSubmission: (id: string) => void;
}

type AdminTab =
  | 'overview'
  | 'approvals'
  | 'content'
  | 'banners'
  | 'keys'
  | 'settings';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  settings,
  apps,
  submissions,
  syncMode,
  onRefresh,
  onManualApprove,
  onUpdateSubmission,
  onResetDeviceLock,
  onExportBackup,
  onImportBackup,
  onFactoryReset,
  onClose,
  onUpdateSettings,
  onUpdateApp,
  onAddApp,
  onDuplicateApp,
  onMoveAppOrder,
  onDeleteApp,
  onResetApps,
  onUpdateSubmissionStatus,
  onDeleteSubmission,
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [toast, setToast] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Approvals filters
  const [subFilter, setSubFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected' | 'blocked'
  >('all');
  const [subSearch, setSubSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualDevice, setManualDevice] = useState('');

  // Content manager state
  const [catFilter, setCatFilter] = useState<string>('All');
  const [itemSearch, setItemSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newCategory, setNewCategory] = useState<string>('Apps');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newBadge, setNewBadge] = useState('VIP');
  const [newViewerMode, setNewViewerMode] = useState<ViewerMode>('proxy');
  const [newCardStyle, setNewCardStyle] = useState<CardStyle>('icon');
  const [newLogo, setNewLogo] = useState<string | undefined>(undefined);
  const [newThumb, setNewThumb] = useState<string | undefined>(undefined);

  // Key system state
  const [newKeyInput, setNewKeyInput] = useState('');

  // Banners / Slides state
  const [draft, setDraft] = useState<EduNovaSettings>(settings);

  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const storeLogoInputRef = useRef<HTMLInputElement | null>(null);
  const entryBannerInputRef = useRef<HTMLInputElement | null>(null);
  const newLogoRef = useRef<HTMLInputElement | null>(null);
  const newThumbRef = useRef<HTMLInputElement | null>(null);
  const importBackupRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!authenticated) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [authenticated, onRefresh]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passcode.trim() === settings.adminCode) {
      setAuthenticated(true);
      setAuthError(null);
      setDraft(settings);
      return;
    }
    setAuthError('Wrong admin access code.');
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      showToast('Data synced.');
    } finally {
      window.setTimeout(() => setRefreshing(false), 350);
    }
  };

  const handleImageUpload = async (
    file: File | undefined,
    onDone: (dataUrl: string) => void,
    maxDim = 720
  ) => {
    if (!file) return;
    try {
      const compressed = await readAndCompressImage(file, maxDim, 0.72, false);
      onDone(compressed);
    } catch {
      showToast('Could not process selected image.');
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(draft);
    showToast('All settings saved!');
  };

  const handleQuickApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = manualPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      showToast('Enter a valid 10-digit mobile number.');
      return;
    }
    await onManualApprove(
      manualName.trim() || 'Student',
      manualPhone.trim(),
      manualDevice.trim() || undefined
    );
    setManualName('');
    setManualPhone('');
    setManualDevice('');
    showToast('Student approved!');
  };

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newUrl.trim()) {
      showToast('Enter both title and hidden link.');
      return;
    }
    onAddApp({
      name: newName.trim(),
      url: newUrl.trim(),
      subtitle: newSubtitle.trim() || undefined,
      category: newCategory,
      cardStyle: newCardStyle,
      viewerMode: newViewerMode,
      openType: 'webview',
      useProxy: newViewerMode === 'proxy' || newViewerMode === 'pdf',
      badgeText: newBadge.trim().toUpperCase() || 'VIP',
      iconKey: 'custom',
      logoDataUrl: newLogo,
      thumbnailDataUrl: newThumb,
      enabled: true,
    });
    setNewName('');
    setNewUrl('');
    setNewSubtitle('');
    setNewLogo(undefined);
    setNewThumb(undefined);
    showToast(`Added "${newName.trim()}" to ${newCategory}.`);
  };

  const handleExport = () => {
    const raw = onExportBackup();
    const blob = new Blob([raw], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ksl_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded.');
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const ok = await onImportBackup(text);
      showToast(ok ? 'Backup restored!' : 'Invalid backup file.');
    } catch {
      showToast('Could not read backup file.');
    }
  };

  const stats = useMemo(() => {
    const pending = submissions.filter((s) => s.status === 'pending' && !s.blocked).length;
    const approved = submissions.filter((s) => s.status === 'approved' && !s.blocked).length;
    const blocked = submissions.filter((s) => s.blocked).length;
    const locked = submissions.filter((s) => s.deviceId && s.deviceLocked !== false).length;
    const visible = apps.filter((a) => a.enabled !== false).length;
    return {
      totalItems: apps.length,
      visibleItems: visible,
      pending,
      approved,
      blocked,
      locked,
    };
  }, [apps, submissions]);

  const filteredSubmissions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (subFilter === 'blocked' && !sub.blocked) return false;
      if (subFilter === 'pending' && (sub.status !== 'pending' || sub.blocked)) return false;
      if (subFilter === 'approved' && (sub.status !== 'approved' || sub.blocked)) return false;
      if (subFilter === 'rejected' && sub.status !== 'rejected') return false;
      if (!q) return true;
      return (
        sub.name.toLowerCase().includes(q) ||
        sub.phone.toLowerCase().includes(q) ||
        (sub.deviceId ?? '').toLowerCase().includes(q) ||
        (sub.deviceLabel ?? '').toLowerCase().includes(q)
      );
    });
  }, [submissions, subFilter, subSearch]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return [...apps]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .filter((item) => {
        const cat = item.category || 'Apps';
        if (catFilter !== 'All' && cat !== catFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          (item.subtitle ?? '').toLowerCase().includes(q) ||
          cat.toLowerCase().includes(q) ||
          item.url.toLowerCase().includes(q)
        );
      });
  }, [apps, catFilter, itemSearch]);

  const slides: HeroSlide[] =
    Array.isArray(draft.heroSlides) && draft.heroSlides.length > 0
      ? draft.heroSlides
      : DEFAULT_HERO_SLIDES;

  const updateSlide = (id: string, patch: Partial<HeroSlide>) => {
    const next = slides.map((s) => (s.id === id ? {...s, ...patch} : s));
    setDraft((d) => ({...d, heroSlides: next}));
  };

  // Admin Login Screen
  if (!authenticated) {
    return (
      <div
        className="fixed inset-0 z-50 nova-canvas-bg flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Admin Login"
      >
        <div className="w-full max-w-sm ksl-panel rounded-3xl p-6 sm:p-7 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin login"
            className="absolute top-4 right-4 min-w-[40px] min-h-[40px] rounded-xl ksl-ghost-btn text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="w-12 h-12 rounded-2xl bg-amber-500/18 border border-amber-400/50 flex items-center justify-center mb-4">
            <ShieldCheck className="w-6 h-6 text-amber-300" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            Admin Control Login
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Enter your admin passcode to manage the entire {settings.appName} portal.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPass ? 'text' : 'password'}
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="Admin access code"
                autoFocus
                className="w-full h-12 rounded-xl bg-[#040711] border border-slate-700/90 pl-10 pr-12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label="Toggle passcode visibility"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] text-slate-400 hover:text-amber-200 flex items-center justify-center cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {authError && (
              <p className="text-xs text-rose-400 font-medium" role="alert">
                {authError}
              </p>
            )}
            <button
              type="submit"
              className="w-full h-12 rounded-xl nova-open-btn text-white text-sm font-bold cursor-pointer"
            >
              Unlock Admin Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04060d] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Panel"
    >
      {/* Top Bar */}
      <header className="shrink-0 bg-[#070b17] nova-header-divider px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/18 border border-amber-400/45 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-lg font-extrabold text-white truncate">
              {settings.appName} Admin
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {syncMode === 'cloud' ? 'Cloud Sync Active' : 'Local Storage Mode'} · Full Control
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={refreshing}
            className="min-h-[38px] px-3 rounded-xl ksl-ghost-btn text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Store
          </button>
        </div>
      </header>

      {/* Tab Bar */}
      <div className="shrink-0 bg-[#060914] border-b border-slate-800/80 px-3 sm:px-4 py-2 overflow-x-auto no-scrollbar">
        <div className="max-w-7xl mx-auto flex items-center gap-2 min-w-max">
          {[
            {id: 'overview' as const, label: 'Overview', icon: BarChart3},
            {
              id: 'approvals' as const,
              label: stats.pending > 0 ? `Approvals (${stats.pending})` : 'Approvals & Devices',
              icon: Smartphone,
            },
            {id: 'content' as const, label: `Content (${apps.length})`, icon: Layers},
            {id: 'banners' as const, label: 'First Page & Banners', icon: ImageIcon},
            {id: 'keys' as const, label: 'Keys & VIP', icon: KeyRound},
            {id: 'settings' as const, label: 'Settings & Backup', icon: Settings},
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDraft(settings);
                  setTab(item.id);
                }}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500/22 border border-amber-400/55 text-amber-200'
                    : 'bg-white/5 border border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-5 nova-canvas-bg">
        <div className="max-w-7xl mx-auto space-y-5 pb-8">
          {toast && (
            <div
              role="status"
              className="rounded-xl border border-emerald-400/50 bg-emerald-950/90 px-4 py-2.5 text-xs font-semibold text-emerald-100 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              {toast}
            </div>
          )}

          {settings.maintenanceMode && (
            <div className="rounded-2xl border border-rose-400/55 bg-rose-950/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Wrench className="w-5 h-5 text-rose-300 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-rose-100">
                    Maintenance Mode ON — App is OFF for Students
                  </p>
                  <p className="text-[11px] text-rose-200/80">
                    Admin Panel remains open so you can re-enable anytime.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({maintenanceMode: false});
                  showToast('App is LIVE again!');
                }}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Go Live Now
              </button>
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {tab === 'overview' && (
            <section className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  {label: 'Total Items', val: stats.totalItems, color: 'text-white'},
                  {label: 'Visible Live', val: stats.visibleItems, color: 'text-emerald-300'},
                  {label: 'Approved Users', val: stats.approved, color: 'text-sky-300'},
                  {label: 'Pending Proof', val: stats.pending, color: 'text-amber-300'},
                  {label: 'Locked Devices', val: stats.locked, color: 'text-violet-300'},
                  {label: 'Blocked Users', val: stats.blocked, color: 'text-rose-300'},
                ].map((m) => (
                  <div key={m.label} className="ksl-panel rounded-2xl p-4">
                    <p className="text-xs text-slate-400">{m.label}</p>
                    <p className={`mt-1 font-display text-2xl font-extrabold tabular-nums ${m.color}`}>
                      {m.val}
                    </p>
                  </div>
                ))}
              </div>

              {/* Instant Power Toggles */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {[
                  {
                    title: 'Entry Gate & Approval',
                    desc: settings.gateEnabled
                      ? 'Access Code → Payment QR → Approval ON'
                      : 'Direct Store open (Gate bypassed)',
                    active: settings.gateEnabled,
                    onToggle: () => {
                      const next = !settings.gateEnabled;
                      onUpdateSettings({gateEnabled: next});
                      showToast(next ? '3-Step Gate ON.' : 'Direct Store ON.');
                    },
                  },
                  {
                    title: 'Device Fetch & Lock Bot',
                    desc: settings.deviceLockEnabled
                      ? '1 Mobile Number ↔ 1 Device strictly enforced'
                      : 'Multi-device login allowed',
                    active: settings.deviceLockEnabled,
                    onToggle: () => {
                      const next = !settings.deviceLockEnabled;
                      onUpdateSettings({deviceLockEnabled: next});
                      showToast(next ? 'Device Lock Bot ON.' : 'Device Lock Bot OFF.');
                    },
                  },
                  {
                    title: '48-Hour Key Gate',
                    desc: settings.keySystemEnabled
                      ? 'Shows VIP Key Gate when opening items'
                      : 'Items open directly inside viewer',
                    active: settings.keySystemEnabled,
                    onToggle: () => {
                      const next = !settings.keySystemEnabled;
                      onUpdateSettings({keySystemEnabled: next});
                      showToast(next ? 'Key System ON.' : 'Key System OFF.');
                    },
                  },
                  {
                    title: 'Block Telegram / WhatsApp',
                    desc: settings.blockSocialLinks !== false
                      ? 'Blocks community links inside opened apps'
                      : 'External community links allowed in apps',
                    active: settings.blockSocialLinks !== false,
                    onToggle: () => {
                      const next = settings.blockSocialLinks === false;
                      onUpdateSettings({blockSocialLinks: next});
                      showToast(
                        next
                          ? 'Telegram / WhatsApp blocker ON.'
                          : 'Telegram / WhatsApp blocker OFF.'
                      );
                    },
                  },
                  {
                    title: 'Maintenance Mode',
                    desc: settings.maintenanceMode
                      ? 'App is OFF for students right now'
                      : 'App is Live & accepting students',
                    active: Boolean(settings.maintenanceMode),
                    danger: Boolean(settings.maintenanceMode),
                    onToggle: () => {
                      const next = !settings.maintenanceMode;
                      onUpdateSettings({maintenanceMode: next});
                      showToast(next ? 'Maintenance Mode ON.' : 'App is Live!');
                    },
                  },
                ].map((ctrl) => (
                  <button
                    key={ctrl.title}
                    type="button"
                    onClick={ctrl.onToggle}
                    className={`rounded-2xl p-4 text-left border transition-colors cursor-pointer ${
                      ctrl.danger
                        ? 'border-rose-400/60 bg-rose-950/50'
                        : ctrl.active
                        ? 'border-emerald-400/45 bg-emerald-950/35'
                        : 'border-slate-800 bg-[#090e1c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">{ctrl.title}</span>
                      <span
                        className={`text-xs font-bold ${
                          ctrl.danger
                            ? 'text-rose-300'
                            : ctrl.active
                            ? 'text-emerald-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {ctrl.active ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                      {ctrl.desc}
                    </p>
                  </button>
                ))}
              </div>

              {/* Quick Links */}
              <div className="ksl-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-white">
                    Share Portal Links
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Copy your student portal link or separate admin login link.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const u = `${window.location.origin}/`;
                      void navigator.clipboard?.writeText(u);
                      showToast(`Student link copied: ${u}`);
                    }}
                    className="min-h-[40px] px-4 rounded-xl nova-open-btn text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Student Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const u = `${window.location.origin}/admin`;
                      void navigator.clipboard?.writeText(u);
                      showToast(`Admin link copied: ${u}`);
                    }}
                    className="min-h-[40px] px-4 rounded-xl ksl-ghost-btn text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Admin Link
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* TAB 2: APPROVALS & DEVICES */}
          {tab === 'approvals' && (
            <section className="space-y-4">
              {/* Quick Approve Form */}
              <form
                onSubmit={(e) => void handleQuickApprove(e)}
                className="ksl-panel rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-amber-300" />
                  Quick Approve Student &amp; Pre-Bind Device
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Student name"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={manualDevice}
                    onChange={(e) => setManualDevice(e.target.value.toUpperCase())}
                    placeholder="Device ID (optional — auto-locks)"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 font-mono text-xs text-amber-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Approve Instantly
                  </button>
                </div>
              </form>

              {/* Filter + Search */}
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(['all', 'pending', 'approved', 'rejected', 'blocked'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSubFilter(f)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold capitalize whitespace-nowrap cursor-pointer ${
                        subFilter === f
                          ? 'bg-amber-500/22 border border-amber-400/55 text-amber-200'
                          : 'bg-white/5 border border-white/10 text-slate-300'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-72">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={subSearch}
                    onChange={(e) => setSubSearch(e.target.value)}
                    placeholder="Search name, phone, device ID..."
                    className="w-full h-10 rounded-xl bg-[#040711] border border-slate-700 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {filteredSubmissions.length === 0 ? (
                <div className="ksl-panel rounded-2xl p-10 text-center text-sm text-slate-400">
                  No submissions matching this filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSubmissions.map((sub) => (
                    <div key={sub.id} className="ksl-panel rounded-2xl p-4 space-y-3">
                      <div className="flex items-start gap-3.5">
                        {sub.screenshotDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(sub.screenshotDataUrl)}
                            className="w-20 h-20 rounded-xl overflow-hidden border border-amber-400/35 shrink-0 cursor-pointer"
                            title="View full screenshot"
                          >
                            <img
                              src={sub.screenshotDataUrl}
                              alt={sub.name}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : (
                          <div className="w-20 h-20 rounded-xl bg-white/5 border border-slate-700 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-6 h-6 text-slate-500" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="font-bold text-white truncate">{sub.name}</h4>
                          <p className="text-xs font-mono text-sky-300 tabular-nums">
                            {sub.phone}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {sub.blocked
                              ? 'Blocked'
                              : sub.status.toUpperCase()}{' '}
                            · {formatShortDate(sub.submittedAt)}
                          </p>
                          <p className="text-[11px] font-mono text-amber-200/90 truncate">
                            {sub.deviceId
                              ? `${sub.deviceId} (${sub.deviceLocked !== false ? 'Locked' : 'Unlocked'})`
                              : 'No device bound yet'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSubmissionStatus(sub.id, 'approved');
                            showToast(`Approved ${sub.name}`);
                          }}
                          className="min-h-[36px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSubmissionStatus(sub.id, 'rejected');
                            showToast(`Rejected ${sub.name}`);
                          }}
                          className="min-h-[36px] rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onResetDeviceLock(sub.id);
                            showToast(`Device reset for ${sub.name}. Next login will lock new device.`);
                          }}
                          className="min-h-[36px] rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Reset Dev
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextBlocked = !sub.blocked;
                            onUpdateSubmission(sub.id, {blocked: nextBlocked});
                            showToast(nextBlocked ? 'User blocked.' : 'User unblocked.');
                          }}
                          className="min-h-[36px] rounded-lg bg-white/8 hover:bg-white/15 text-amber-200 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          {sub.blocked ? 'Unblock' : 'Block'}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            const nextLock = sub.deviceLocked === false;
                            onUpdateSubmission(sub.id, {deviceLocked: nextLock});
                            showToast(
                              nextLock
                                ? 'Device lock re-enabled for user.'
                                : 'Multi-device enabled for user.'
                            );
                          }}
                          className="text-slate-400 hover:text-amber-300 cursor-pointer"
                        >
                          {sub.deviceLocked !== false
                            ? 'Allow multi-device'
                            : 'Re-enable single-device lock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSubmission(sub.id);
                            showToast('Submission deleted.');
                          }}
                          className="text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: CONTENT MANAGER (ALL 10 CATEGORIES) */}
          {tab === 'content' && (
            <section className="space-y-5">
              {/* Add New Content Card */}
              <form
                onSubmit={handleCreateItem}
                className="ksl-panel rounded-2xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-amber-300" />
                    Add New App / Batch / Book / Live Item
                  </h3>
                  {newUrl.trim() && (
                    <span className="text-xs font-semibold text-emerald-300">
                      Detected: {describeMediaKind(newUrl)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Title (e.g. Sankalp Batch)"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    placeholder="Hidden URL (Site, YT, Drive, PDF, HLS)"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3.5 text-sm text-sky-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const cat = e.target.value;
                      setNewCategory(cat);
                      setNewCardStyle(cat === 'Apps' ? 'icon' : 'thumbnail');
                    }}
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-amber-400"
                  >
                    {STORE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newBadge}
                    onChange={(e) => setNewBadge(e.target.value)}
                    placeholder="Label (VIP, LIVE, PDF, NEW)"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3.5 text-sm text-amber-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={newSubtitle}
                    onChange={(e) => setNewSubtitle(e.target.value)}
                    placeholder="Short description / subtitle"
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <select
                    value={newViewerMode}
                    onChange={(e) => setNewViewerMode(e.target.value as ViewerMode)}
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="proxy">Hidden Proxy (Community Blocked)</option>
                    <option value="direct">Direct Hidden Embed</option>
                    <option value="video">Video / HLS Stream Player</option>
                    <option value="pdf">PDF / Book Reader</option>
                  </select>
                  <select
                    value={newCardStyle}
                    onChange={(e) => setNewCardStyle(e.target.value as CardStyle)}
                    className="h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="icon">App Icon Card</option>
                    <option value="thumbnail">16:9 Thumbnail Card</option>
                  </select>

                  <div className="flex gap-2">
                    <input
                      ref={newLogoRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImageUpload(e.target.files?.[0], setNewLogo, 256);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={newThumbRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImageUpload(e.target.files?.[0], setNewThumb, 720);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => newLogoRef.current?.click()}
                      className="flex-1 h-11 px-2.5 rounded-xl ksl-ghost-btn text-xs font-semibold text-amber-200 cursor-pointer"
                    >
                      {newLogo ? 'Icon Set' : 'Icon'}
                    </button>
                    <button
                      type="button"
                      onClick={() => newThumbRef.current?.click()}
                      className="flex-1 h-11 px-2.5 rounded-xl ksl-ghost-btn text-xs font-semibold text-sky-200 cursor-pointer"
                    >
                      {newThumb ? 'Thumb Set' : 'Thumb'}
                    </button>
                    <button
                      type="submit"
                      className="h-11 px-4 rounded-xl nova-open-btn text-xs font-bold text-white cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </form>

              {/* Category Filter + Search */}
              <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {['All', ...STORE_CATEGORIES].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCatFilter(cat)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        catFilter === cat
                          ? 'bg-amber-500/22 border border-amber-400/55 text-amber-200'
                          : 'bg-white/5 border border-white/10 text-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 shrink-0">
                  <input
                    type="search"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Filter items..."
                    className="h-10 rounded-xl bg-[#040711] border border-slate-700 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onResetApps();
                      showToast('Reset store items to defaults.');
                    }}
                    className="h-10 px-3 rounded-xl ksl-ghost-btn text-xs font-semibold text-sky-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Defaults
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredItems.map((item) => (
                  <ItemEditorCard
                    key={item.id}
                    item={item}
                    onUpdate={(patch) => {
                      onUpdateApp(item.id, patch);
                      showToast(`Saved ${patch.name ?? item.name}.`);
                    }}
                    onDuplicate={() => {
                      onDuplicateApp(item.id);
                      showToast(`Duplicated ${item.name}.`);
                    }}
                    onMove={(dir) => onMoveAppOrder(item.id, dir)}
                    onDelete={() => {
                      onDeleteApp(item.id);
                      showToast(`Deleted ${item.name}.`);
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* TAB 4: FIRST PAGE & BANNERS */}
          {tab === 'banners' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Store Logo */}
                <div className="ksl-panel rounded-2xl p-5 flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl bg-[#050a18] ring-1 ring-amber-400/50 overflow-hidden shrink-0">
                    <img
                      src={draft.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
                      alt="Brand Logo"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <h4 className="font-display text-sm font-bold text-white">
                      Brand Logo
                    </h4>
                    <input
                      ref={storeLogoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImageUpload(
                          e.target.files?.[0],
                          (url) => setDraft((d) => ({...d, storeLogoDataUrl: url})),
                          320
                        );
                        e.target.value = '';
                      }}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => storeLogoInputRef.current?.click()}
                        className="min-h-[38px] px-3 rounded-xl nova-open-btn text-white text-xs font-bold cursor-pointer"
                      >
                        Upload Logo
                      </button>
                      {draft.storeLogoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((d) => ({...d, storeLogoDataUrl: undefined}))
                          }
                          className="min-h-[38px] px-3 rounded-xl ksl-ghost-btn text-rose-300 text-xs font-semibold cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* First Page Entry Banner */}
                <div className="ksl-panel rounded-2xl p-5 flex items-center gap-4">
                  <div className="w-28 h-20 rounded-xl bg-[#050a18] border border-sky-400/35 overflow-hidden shrink-0">
                    <img
                      src={draft.entryBannerDataUrl || GENERATED_ASSETS.entryBackdrop}
                      alt="Entry Banner"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-2">
                    <h4 className="font-display text-sm font-bold text-white">
                      First Page Hero Banner
                    </h4>
                    <input
                      ref={entryBannerInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImageUpload(
                          e.target.files?.[0],
                          (url) => setDraft((d) => ({...d, entryBannerDataUrl: url})),
                          960
                        );
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => entryBannerInputRef.current?.click()}
                      className="min-h-[38px] px-3 rounded-xl nova-open-btn text-white text-xs font-bold cursor-pointer"
                    >
                      Upload Entry Banner
                    </button>
                  </div>
                </div>
              </div>

              <div className="ksl-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  label="First Page Headline"
                  value={draft.entryTitle}
                  onChange={(v) => setDraft((d) => ({...d, entryTitle: v}))}
                />
                <Field
                  label="App / Portal Name"
                  value={draft.appName}
                  onChange={(v) => setDraft((d) => ({...d, appName: v}))}
                />
                <Field
                  label="First Page Subtitle"
                  value={draft.entrySubtitle}
                  onChange={(v) => setDraft((d) => ({...d, entrySubtitle: v}))}
                />
                <Field
                  label="Announcement / Top Bar Text"
                  value={draft.popupText}
                  onChange={(v) => setDraft((d) => ({...d, popupText: v}))}
                />
                <Field
                  label="Limited Offer Pill Text"
                  value={draft.limitedOfferText || 'LIMITED OFFER'}
                  onChange={(v) => setDraft((d) => ({...d, limitedOfferText: v}))}
                />
                <Field
                  label="Refer & Earn Button Label"
                  value={draft.referRewardText || 'Refer & Earn ₹50'}
                  onChange={(v) => setDraft((d) => ({...d, referRewardText: v}))}
                />
                <Field
                  label="Owner Display Name"
                  value={draft.ownerName}
                  onChange={(v) => setDraft((d) => ({...d, ownerName: v}))}
                />
                <Field
                  label="Footer Copyright Text"
                  value={draft.footerText}
                  onChange={(v) => setDraft((d) => ({...d, footerText: v}))}
                />
                <div className="md:col-span-2">
                  <Field
                    label="Refer & Earn Details"
                    value={draft.referNote || ''}
                    onChange={(v) => setDraft((d) => ({...d, referNote: v}))}
                  />
                </div>
                <div className="md:col-span-2">
                  <Field
                    label="Owner Note (Updates Tab)"
                    value={draft.ownerNote}
                    onChange={(v) => setDraft((d) => ({...d, ownerNote: v}))}
                  />
                </div>
              </div>

              {/* Store Carousel Slides Manager */}
              <div className="ksl-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-base font-bold text-white">
                      Store Hero Carousel Slides
                    </h4>
                    <p className="text-xs text-slate-400">
                      Add, edit, or upload custom slides shown at the top of the Store.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSlide: HeroSlide = {
                        id: `slide-${Date.now()}`,
                        image: GENERATED_ASSETS.heroMain,
                        title: 'New Banner Slide',
                        subtitle: 'Edit title, subtitle or upload a custom banner image',
                      };
                      setDraft((d) => ({...d, heroSlides: [...slides, nextSlide]}));
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl ksl-ghost-btn text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Slide
                  </button>
                </div>

                <div className="space-y-3">
                  {slides.map((slide, idx) => (
                    <SlideEditorRow
                      key={slide.id}
                      slide={slide}
                      index={idx}
                      onChange={(patch) => updateSlide(slide.id, patch)}
                      onDelete={() =>
                        setDraft((d) => ({
                          ...d,
                          heroSlides: slides.filter((s) => s.id !== slide.id),
                        }))
                      }
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="min-h-[48px] px-8 rounded-xl nova-open-btn text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save Banners &amp; First Page
              </button>
            </form>
          )}

          {/* TAB 5: KEYS & VIP */}
          {tab === 'keys' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="ksl-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-300" />
                      Optional 48-Hour Key Verification Gate
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      When ON, tapping any store item opens the key verification modal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({...d, keySystemEnabled: !d.keySystemEnabled}))
                    }
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border cursor-pointer ${
                      draft.keySystemEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                        : 'bg-slate-800 border-slate-600 text-slate-300'
                    }`}
                  >
                    {draft.keySystemEnabled ? 'Key System ON' : 'Key System OFF'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Field
                    label="Validity Hours"
                    value={String(draft.keyDurationHours)}
                    onChange={(v) =>
                      setDraft((d) => ({
                        ...d,
                        keyDurationHours: Math.max(1, Number(v) || 48),
                      }))
                    }
                  />
                  <Field
                    label="Key Prefix"
                    value={draft.keyPrefix}
                    onChange={(v) =>
                      setDraft((d) => ({...d, keyPrefix: cleanPrefix(v)}))
                    }
                  />
                  <div>
                    <label className="block text-xs font-semibold text-amber-100/85 mb-1.5">
                      Unlock Scope
                    </label>
                    <select
                      value={draft.keyScope}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          keyScope: e.target.value === 'per-app' ? 'per-app' : 'global',
                        }))
                      }
                      className="w-full h-11 rounded-xl bg-[#040711] border border-slate-700 px-3 text-sm text-white"
                    >
                      <option value="global">Global (All Items)</option>
                      <option value="per-app">Per-Item</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Direct VIP Key */}
              <div className="rounded-2xl border border-amber-400/50 bg-[#1a1306]/85 p-5 space-y-3">
                <h4 className="font-display text-sm font-bold text-amber-200 flex items-center gap-2">
                  <Crown className="w-4 h-4 text-amber-400" />
                  Direct VIP Key (No Free Key Generate Needed)
                </h4>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={draft.vipKey || ''}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        vipKey: e.target.value.toUpperCase().replace(/\s+/g, ''),
                      }))
                    }
                    placeholder={`e.g. ${cleanPrefix(draft.keyPrefix)}-VIP-2026`}
                    className="flex-1 h-11 rounded-xl bg-[#040711] border border-amber-400/45 px-3.5 font-mono text-sm font-bold text-amber-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const created = generateKeyCode(`${cleanPrefix(draft.keyPrefix)}V`);
                      setDraft((d) => ({...d, vipKey: created}));
                    }}
                    className="h-11 px-3 rounded-xl ksl-ghost-btn text-white text-xs font-bold cursor-pointer"
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cleanVip = normalizeKeyInput(draft.vipKey || '');
                      setDraft((d) => ({...d, vipKey: cleanVip}));
                      onUpdateSettings({vipKey: cleanVip});
                      showToast(cleanVip ? `VIP Key saved: ${cleanVip}` : 'VIP Key disabled.');
                    }}
                    className="h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#1b1102] text-xs font-extrabold cursor-pointer"
                  >
                    Save VIP Key
                  </button>
                </div>
              </div>

              <div className="ksl-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  label="Global VIP Key Generator URL"
                  value={draft.keyGeneratorUrl}
                  onChange={(v) => setDraft((d) => ({...d, keyGeneratorUrl: v}))}
                  placeholder="https://your-shortlink.com/..."
                />
                <Field
                  label="How-To Tutorial Video URL"
                  value={draft.keyTutorialUrl}
                  onChange={(v) => setDraft((d) => ({...d, keyTutorialUrl: v}))}
                  placeholder="https://youtube.com/watch?v=..."
                />
              </div>

              <div className="ksl-panel rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-white">
                    Valid Free Keys &amp; Return Links
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const created = generateKeyCode(draft.keyPrefix || 'KSL');
                      const next = [created, ...parseValidKeys(draft.keyValidCodes)].join(', ');
                      setDraft((d) => ({...d, keyValidCodes: next}));
                      showToast(`Generated ${created} — tap Save Key Settings.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl nova-open-btn text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Generate Key
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newKeyInput}
                    onChange={(e) => setNewKeyInput(e.target.value.toUpperCase())}
                    placeholder="Add custom key..."
                    className="flex-1 h-10 rounded-xl bg-[#040711] border border-slate-700 px-3 font-mono text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleaned = normalizeKeyInput(newKeyInput);
                      if (!cleaned) return;
                      const existing = parseValidKeys(draft.keyValidCodes);
                      if (!existing.includes(cleaned)) {
                        setDraft((d) => ({
                          ...d,
                          keyValidCodes: [cleaned, ...existing].join(', '),
                        }));
                      }
                      setNewKeyInput('');
                    }}
                    className="h-10 px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                <div className="space-y-2">
                  {parseValidKeys(draft.keyValidCodes).map((k) => {
                    const ret = buildAutoUnlockUrl(k);
                    return (
                      <div
                        key={k}
                        className="rounded-xl bg-[#040711] border border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-amber-300">{k}</p>
                          <p className="font-mono text-[10px] text-slate-500 truncate">{ret}</p>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(ret);
                              showToast('Return link copied!');
                            }}
                            className="min-h-[32px] px-2.5 rounded-lg ksl-ghost-btn text-emerald-200 text-[11px] font-semibold cursor-pointer"
                          >
                            Return Link
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                keyValidCodes: parseValidKeys(d.keyValidCodes)
                                  .filter((x) => x !== k)
                                  .join(', '),
                              }))
                            }
                            aria-label={`Delete ${k}`}
                            className="min-w-[32px] min-h-[32px] rounded-lg bg-rose-500/15 text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="min-h-[48px] px-8 rounded-xl nova-open-btn text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save Key Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAllUnlocks();
                    showToast('Device key unlock reset for testing.');
                  }}
                  className="min-h-[48px] px-5 rounded-xl ksl-ghost-btn text-amber-200 text-xs font-bold cursor-pointer"
                >
                  Lock My Device (Test)
                </button>
              </div>
            </form>
          )}

          {/* TAB 6: SETTINGS & BACKUP */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {/* Maintenance Mode Card */}
              <div
                className={`rounded-2xl border p-5 space-y-4 ${
                  settings.maintenanceMode
                    ? 'border-rose-400/55 bg-rose-950/35'
                    : 'border-amber-400/35 bg-[#0a0f1f]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-amber-300" />
                      Maintenance Mode (App OFF / ON)
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Turn ON to take the student store offline immediately. /admin stays open.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !settings.maintenanceMode;
                      setDraft((d) => ({...d, maintenanceMode: next}));
                      onUpdateSettings({maintenanceMode: next});
                      showToast(next ? 'Maintenance Mode ON.' : 'App is LIVE!');
                    }}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border cursor-pointer ${
                      settings.maintenanceMode
                        ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                        : 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                    }`}
                  >
                    {settings.maintenanceMode ? 'ON (App OFF)' : 'OFF (App Live)'}
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Field
                    label="Maintenance Title"
                    value={draft.maintenanceTitle ?? ''}
                    onChange={(v) => setDraft((d) => ({...d, maintenanceTitle: v}))}
                  />
                  <Field
                    label="Return Time (Optional)"
                    value={draft.maintenanceEta ?? ''}
                    onChange={(v) => setDraft((d) => ({...d, maintenanceEta: v}))}
                    placeholder="e.g. Today 8:00 PM"
                  />
                </div>
                <Field
                  label="Maintenance Message"
                  value={draft.maintenanceMessage ?? ''}
                  onChange={(v) => setDraft((d) => ({...d, maintenanceMessage: v}))}
                />
              </div>

              {/* Payment QR & Access Codes */}
              <div className="ksl-panel rounded-2xl p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                <div className="md:col-span-4 flex flex-col items-center text-center gap-3">
                  <h4 className="font-display text-sm font-bold text-white">
                    Payment QR Image
                  </h4>
                  <div className="w-36 h-36 rounded-2xl bg-white p-2 flex items-center justify-center overflow-hidden">
                    {draft.paymentQrDataUrl ? (
                      <img
                        src={draft.paymentQrDataUrl}
                        alt="Uploaded QR"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-600 font-semibold">
                        Auto UPI QR ({draft.upiId})
                      </span>
                    )}
                  </div>
                  <input
                    ref={qrInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleImageUpload(
                        e.target.files?.[0],
                        (url) => setDraft((d) => ({...d, paymentQrDataUrl: url})),
                        640
                      );
                      e.target.value = '';
                    }}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => qrInputRef.current?.click()}
                      className="min-h-[38px] px-3 rounded-xl nova-open-btn text-white text-xs font-bold cursor-pointer"
                    >
                      Upload QR
                    </button>
                    {draft.paymentQrDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({...d, paymentQrDataUrl: undefined}))
                        }
                        className="min-h-[38px] px-3 rounded-xl ksl-ghost-btn text-rose-300 text-xs font-semibold cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field
                    label="UPI ID (Auto QR)"
                    value={draft.upiId}
                    onChange={(v) => setDraft((d) => ({...d, upiId: v}))}
                  />
                  <Field
                    label="UPI Payee Name"
                    value={draft.upiPayeeName}
                    onChange={(v) => setDraft((d) => ({...d, upiPayeeName: v}))}
                  />
                  <Field
                    label="Payment Amount (₹)"
                    value={draft.paymentAmount}
                    onChange={(v) => setDraft((d) => ({...d, paymentAmount: v}))}
                  />
                  <Field
                    label="Student Access Code (Gate)"
                    value={draft.accessCode}
                    onChange={(v) => setDraft((d) => ({...d, accessCode: v}))}
                  />
                  <Field
                    label="Admin Login Passcode"
                    value={draft.adminCode}
                    onChange={(v) => setDraft((d) => ({...d, adminCode: v}))}
                  />
                  <Field
                    label="Android APK URL (Optional)"
                    value={draft.webDownloadUrl ?? ''}
                    onChange={(v) => setDraft((d) => ({...d, webDownloadUrl: v}))}
                    placeholder="https://example.com/ksl.apk"
                  />
                </div>
              </div>

              {/* Telegram Links */}
              <div className="ksl-panel rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                    <Send className="w-4 h-4 text-sky-300" />
                    Telegram Links &amp; Strip
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({...d, showTelegramStrip: !d.showTelegramStrip}))
                    }
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                      draft.showTelegramStrip
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                        : 'bg-slate-800 border-slate-600 text-slate-300'
                    }`}
                  >
                    {draft.showTelegramStrip ? 'Ticker Visible' : 'Ticker Hidden'}
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 min-w-0">
                      <Field
                        label="Telegram Channel Link"
                        value={draft.telegramLink}
                        onChange={(v) => setDraft((d) => ({...d, telegramLink: v}))}
                      />
                    </div>
                    <a
                      href={normalizeTelegramUrl(draft.telegramLink)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 px-3 rounded-xl ksl-ghost-btn text-sky-200 text-xs font-bold flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 min-w-0">
                      <Field
                        label="Telegram Support Link"
                        value={draft.telegramSupportLink}
                        onChange={(v) =>
                          setDraft((d) => ({...d, telegramSupportLink: v}))
                        }
                      />
                    </div>
                    <a
                      href={normalizeTelegramUrl(
                        draft.telegramSupportLink || draft.telegramLink
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-11 px-3 rounded-xl ksl-ghost-btn text-sky-200 text-xs font-bold flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
                <Field
                  label="Ticker Marquee Text"
                  value={draft.telegramText}
                  onChange={(v) => setDraft((d) => ({...d, telegramText: v}))}
                />
              </div>

              {/* Actions + Backup + Reset */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="min-h-[48px] px-8 rounded-xl nova-open-btn text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save All Settings
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className="min-h-[48px] px-5 rounded-xl ksl-ghost-btn text-sky-200 text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export Backup
                </button>
                <input
                  ref={importBackupRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    void handleImport(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => importBackupRef.current?.click()}
                  className="min-h-[48px] px-5 rounded-xl ksl-ghost-btn text-amber-200 text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import Backup
                </button>

                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="min-h-[48px] px-5 rounded-xl border border-rose-500/40 bg-rose-950/35 hover:bg-rose-950/60 text-rose-200 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Factory Reset
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void onFactoryReset().then(() => {
                          setConfirmReset(false);
                          showToast('App reset to fresh defaults.');
                        });
                      }}
                      className="min-h-[48px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[48px] px-4 rounded-xl ksl-ghost-btn text-slate-300 text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Screenshot Preview Lightbox */}
      {previewImg && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            aria-label="Close preview"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImg}
            alt="Payment screenshot"
            className="max-w-full max-h-[86vh] rounded-2xl border border-amber-400/35 object-contain"
          />
        </div>
      )}
    </div>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}> = ({label, value, onChange, placeholder}) => (
  <div>
    <label className="block text-xs font-semibold text-amber-100/85 mb-1.5">
      {label}
    </label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-11 rounded-xl bg-[#040711] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
    />
  </div>
);

const SlideEditorRow: React.FC<{
  slide: HeroSlide;
  index: number;
  onChange: (patch: Partial<HeroSlide>) => void;
  onDelete: () => void;
}> = ({slide, index, onChange, onDelete}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="rounded-2xl bg-[#050915] border border-slate-800 p-4 flex flex-col sm:flex-row gap-4 items-start">
      <div className="w-full sm:w-40 aspect-video rounded-xl overflow-hidden bg-[#0a1020] shrink-0">
        <img
          src={slide.image || GENERATED_ASSETS.heroMain}
          alt={slide.title}
          className="w-full h-full object-cover"
        />
      </div>
      <div className="flex-1 min-w-0 w-full space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={slide.title}
            onChange={(e) => onChange({title: e.target.value})}
            placeholder={`Slide ${index + 1} title`}
            className="h-10 rounded-lg bg-[#040711] border border-slate-700 px-3 text-xs font-bold text-white"
          />
          <input
            type="text"
            value={slide.subtitle}
            onChange={(e) => onChange({subtitle: e.target.value})}
            placeholder="Subtitle"
            className="h-10 rounded-lg bg-[#040711] border border-slate-700 px-3 text-xs text-slate-200"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              void readAndCompressImage(file, 960, 0.74, false).then((url) =>
                onChange({image: url})
              );
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[34px] px-3 rounded-lg ksl-ghost-btn text-sky-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Change Image
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="min-h-[34px] px-3 rounded-lg bg-rose-500/15 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove
          </button>
        </div>
      </div>
    </div>
  );
};

const ItemEditorCard: React.FC<{
  item: AppItem;
  onUpdate: (patch: Partial<AppItem>) => void;
  onDuplicate: () => void;
  onMove: (dir: 'up' | 'down') => void;
  onDelete: () => void;
}> = ({item, onUpdate, onDuplicate, onMove, onDelete}) => {
  const [name, setName] = useState(item.name);
  const [url, setUrl] = useState(item.url);
  const [subtitle, setSubtitle] = useState(item.subtitle ?? '');
  const [category, setCategory] = useState(item.category || 'Apps');
  const [badgeText, setBadgeText] = useState(item.badgeText || 'VIP');
  const [viewerMode, setViewerMode] = useState<ViewerMode>(
    item.viewerMode || (item.useProxy === false ? 'direct' : 'proxy')
  );
  const [cardStyle, setCardStyle] = useState<CardStyle>(
    item.cardStyle || (item.category === 'Apps' ? 'icon' : 'thumbnail')
  );
  const [keyUrl, setKeyUrl] = useState(item.keyUrl ?? '');
  const logoRef = useRef<HTMLInputElement | null>(null);
  const thumbRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setName(item.name);
    setUrl(item.url);
    setSubtitle(item.subtitle ?? '');
    setCategory(item.category || 'Apps');
    setBadgeText(item.badgeText || 'VIP');
    setViewerMode(item.viewerMode || (item.useProxy === false ? 'direct' : 'proxy'));
    setCardStyle(item.cardStyle || (item.category === 'Apps' ? 'icon' : 'thumbnail'));
    setKeyUrl(item.keyUrl ?? '');
  }, [item]);

  const isVisible = item.enabled !== false;

  return (
    <div
      className={`ksl-panel rounded-2xl p-4 space-y-3 ${
        !isVisible ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <AppLogoMark app={item} size="sm" />
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="flex-1 min-w-0 h-10 rounded-lg bg-[#040711] border border-slate-700 px-3 text-sm font-bold text-white focus:outline-none focus:border-amber-400"
        />
        <button
          type="button"
          onClick={() => onUpdate({enabled: !isVisible})}
          title={isVisible ? 'Hide item' : 'Show item'}
          className={`min-w-[38px] min-h-[38px] rounded-lg flex items-center justify-center cursor-pointer ${
            isVisible
              ? 'bg-emerald-500/18 text-emerald-300'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${item.name}`}
          className="min-w-[38px] min-h-[38px] rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <input
        type="text"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Hidden target URL"
        className="w-full h-10 rounded-lg bg-[#040711] border border-slate-700 px-3 text-xs text-sky-200"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={subtitle}
          onChange={(e) => setSubtitle(e.target.value)}
          placeholder="Short description"
          className="h-9 rounded-lg bg-[#040711] border border-slate-700 px-3 text-xs text-slate-200"
        />
        <input
          type="text"
          value={badgeText}
          onChange={(e) => setBadgeText(e.target.value.toUpperCase())}
          placeholder="Badge (VIP / LIVE / PDF)"
          className="h-9 rounded-lg bg-[#040711] border border-slate-700 px-3 text-xs text-amber-200"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-9 rounded-lg bg-[#040711] border border-slate-700 px-2 text-xs text-white"
        >
          {STORE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={viewerMode}
          onChange={(e) => setViewerMode(e.target.value as ViewerMode)}
          className="h-9 rounded-lg bg-[#040711] border border-slate-700 px-2 text-xs text-white"
        >
          <option value="proxy">Hidden Proxy</option>
          <option value="direct">Direct Hidden</option>
          <option value="video">Video / HLS</option>
          <option value="pdf">PDF Reader</option>
        </select>
        <select
          value={cardStyle}
          onChange={(e) => setCardStyle(e.target.value as CardStyle)}
          className="h-9 rounded-lg bg-[#040711] border border-slate-700 px-2 text-xs text-white"
        >
          <option value="icon">Icon Card</option>
          <option value="thumbnail">Thumbnail Card</option>
        </select>
      </div>

      <input
        type="text"
        value={keyUrl}
        onChange={(e) => setKeyUrl(e.target.value)}
        placeholder="Per-item VIP Key Link override (Optional)"
        className="w-full h-9 rounded-lg bg-[#040711] border border-amber-500/25 px-3 text-xs text-amber-200 placeholder:text-slate-500"
      />

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <input
          ref={logoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            void readAndCompressImage(f, 256, 0.78, false).then((logoDataUrl) =>
              onUpdate({logoDataUrl})
            );
            e.target.value = '';
          }}
        />
        <input
          ref={thumbRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            void readAndCompressImage(f, 720, 0.72, false).then((thumbnailDataUrl) =>
              onUpdate({thumbnailDataUrl})
            );
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => logoRef.current?.click()}
          className="min-h-[34px] px-2.5 rounded-lg ksl-ghost-btn text-amber-200 text-[11px] font-semibold cursor-pointer"
        >
          Icon
        </button>
        <button
          type="button"
          onClick={() => thumbRef.current?.click()}
          className="min-h-[34px] px-2.5 rounded-lg ksl-ghost-btn text-sky-200 text-[11px] font-semibold cursor-pointer"
        >
          Thumb
        </button>
        <button
          type="button"
          onClick={() => onMove('up')}
          aria-label="Move up"
          className="min-w-[34px] min-h-[34px] rounded-lg ksl-ghost-btn text-slate-300 flex items-center justify-center cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onMove('down')}
          aria-label="Move down"
          className="min-w-[34px] min-h-[34px] rounded-lg ksl-ghost-btn text-slate-300 flex items-center justify-center cursor-pointer"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          aria-label="Duplicate item"
          className="min-w-[34px] min-h-[34px] rounded-lg ksl-ghost-btn text-slate-300 flex items-center justify-center cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdate({
              name: name.trim(),
              url: url.trim(),
              subtitle: subtitle.trim() || undefined,
              category,
              badgeText: badgeText.trim() || 'VIP',
              viewerMode,
              cardStyle,
              useProxy: viewerMode === 'proxy' || viewerMode === 'pdf',
              keyUrl: keyUrl.trim() || undefined,
              openType: 'webview',
            })
          }
          className="ml-auto min-h-[34px] px-4 rounded-lg nova-open-btn text-white text-xs font-bold cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
};
