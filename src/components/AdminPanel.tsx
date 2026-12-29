import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Ban,
  BarChart3,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  Command,
  Copy,
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderPlus,
  History,
  ImagePlus,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Server,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Users,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  browserPopupRedirectResolver,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {GENERATED_ASSETS} from '../data/defaults';
import {
  ADMIN_EMAIL,
  auth,
  googleProvider,
  isSameOriginAuthProxyHost,
  shouldPreferRedirectAuth,
} from '../lib/firebase';
import {SyncMode} from '../store/useEduNovaStore';
import {
  AppItem,
  AppStats,
  ApprovalStatus,
  AuditLogEntry,
  EduNovaSettings,
  EduNovaState,
  HeroSlide,
  LinkHealthResult,
  PaymentSubmission,
  STORE_CATEGORIES,
  ServerLink,
  StoreCategory,
  ViewerMode,
} from '../types';
import {
  BulkAppOp,
  BulkSubmissionOp,
  clearAdminBearerToken,
  getLastCloudError,
  postCloudAction,
  setAdminBearerToken,
} from '../utils/cloudSync';
import {
  buildTelegramPrefillUrl,
  formatShortDate,
  normalizePhoneDigits,
  normalizeTelegramUrl,
  readAndCompressImage,
} from '../utils/image';
import {AppLogoMark} from './AppLogoMark';
import {AdminAnalyticsTab} from './admin/AdminAnalyticsTab';
import {AdminAuditTab} from './admin/AdminAuditTab';
import {AdminBroadcastTab} from './admin/AdminBroadcastTab';
import {AdminCommandPalette} from './admin/AdminCommandPalette';
import {AdminHealthTab} from './admin/AdminHealthTab';

interface AdminPanelProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  activeMembers: number;
  syncMode: SyncMode;
  syncError?: string | null;
  lastSyncedAt: string | null;
  isFirestoreAdmin?: boolean;
  firebaseUserEmail?: string | null;
  onRefresh: () => Promise<unknown>;
  onAdminStateLoaded?: (rawState: Partial<EduNovaState>) => void;
  onManualApprove: (
    name: string,
    phone: string,
    customDeviceId?: string
  ) => Promise<boolean>;
  onBulkApprovePending: () => Promise<boolean>;
  onBulkUnlockAllDevices: () => Promise<boolean>;
  onBulkUnblockAll: () => Promise<boolean>;
  onBulkSetCategoryBadge: (category: string, badgeText: string) => Promise<void>;
  onBulkSetAppsEnabled: (category: string, enabled: boolean) => Promise<void>;
  onUpdateSubmission: (id: string, patch: Partial<PaymentSubmission>) => Promise<boolean>;
  onResetDeviceLock: (id: string) => Promise<boolean>;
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
  onUpdateSubmissionStatus: (id: string, status: ApprovalStatus) => Promise<boolean>;
  onDeleteSubmission: (id: string) => void;
  auditLogs?: AuditLogEntry[];
  appStats?: AppStats;
  onBulkUpdateSubmissions?: (ids: string[], op: BulkSubmissionOp) => Promise<boolean>;
  onBulkUpdateApps?: (ids: string[], op: BulkAppOp, value?: string) => Promise<boolean>;
  onScanLinks?: (
    appIds?: string[]
  ) => Promise<{results: LinkHealthResult[]; checkedAt: string; error?: string}>;
  onClearAuditLogs?: () => Promise<void>;
}

type AdminTab =
  | 'overview'
  | 'analytics'
  | 'health'
  | 'members'
  | 'content'
  | 'broadcast'
  | 'design'
  | 'vip'
  | 'audit'
  | 'backup';

type MemberFilter =
  | 'all'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'blocked'
  | 'locked'
  | 'unlocked';

type ItemStyleFilter = 'all' | 'vip' | 'free' | 'hidden';

const BADGE_PRESETS = ['VIP', 'FREE', 'LIVE', 'NEW', 'PDF', 'HD', 'HOT'];

const ICON_OPTIONS = [
  {key: 'pw', label: 'PW'},
  {key: 'nexttopper', label: 'Next Topper'},
  {key: 'khangs', label: 'Khan GS'},
  {key: 'vidyakul', label: 'Vidyakul'},
  {key: 'careerwill', label: 'Careerwill'},
  {key: 'vidyagram', label: 'Vidyagram'},
  {key: 'custom', label: 'Auto Initials'},
];

function createEmptyApp(category: StoreCategory = 'Apps'): Omit<AppItem, 'id'> {
  return {
    name: '',
    subtitle: '',
    url: '',
    servers: [{id: `srv_${Date.now()}`, label: 'Server', url: ''}],
    openType: 'webview',
    viewerMode: 'proxy',
    cardStyle: category === 'Apps' ? 'icon' : 'thumbnail',
    useProxy: true,
    badgeText: category === 'Apps' ? 'VIP' : 'FREE',
    iconKey: 'custom',
    category,
    enabled: true,
    featured: false,
  };
}

function generateRandomCode(prefix = 'KSL'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i++) out += chars[bytes[i] % chars.length];
  } else {
    for (let i = 0; i < 4; i++)
      out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${out}`;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  settings,
  apps,
  submissions,
  activeMembers,
  syncMode,
  syncError,
  lastSyncedAt,
  isFirestoreAdmin = false,
  firebaseUserEmail = null,
  onRefresh,
  onAdminStateLoaded,
  onManualApprove,
  onBulkApprovePending,
  onBulkUnlockAllDevices,
  onBulkUnblockAll,
  onBulkSetCategoryBadge,
  onBulkSetAppsEnabled,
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
  auditLogs = [],
  appStats = {totals: {}, daily: {}},
  onBulkUpdateSubmissions,
  onBulkUpdateApps,
  onScanLinks,
  onClearAuditLogs,
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [googleLoggingIn, setGoogleLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [draft, setDraft] = useState<EduNovaSettings>(settings);
  const [toast, setToast] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [confirmFactory, setConfirmFactory] = useState(false);
  const [confirmResetApps, setConfirmResetApps] = useState(false);

  // Members state
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all');
  const [memberSearch, setMemberSearch] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickDevice, setQuickDevice] = useState('');
  const [zoomScreenshot, setZoomScreenshot] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  // Content & Servers state
  const [catFilter, setCatFilter] = useState<'ALL' | StoreCategory>('ALL');
  const [styleFilter, setStyleFilter] = useState<ItemStyleFilter>('all');
  const [itemSearch, setItemSearch] = useState('');
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [appForm, setAppForm] = useState<Omit<AppItem, 'id'>>(() =>
    createEmptyApp('Apps')
  );

  // Advanced Admin state
  const [cmdOpen, setCmdOpen] = useState(false);
  const [selectedSubIds, setSelectedSubIds] = useState<string[]>([]);
  const [selectedAppIds, setSelectedAppIds] = useState<string[]>([]);
  const [bulkCategory, setBulkCategory] = useState<StoreCategory>('Apps');
  const [detectingMode, setDetectingMode] = useState(false);
  const [detectedMode, setDetectedMode] = useState<{
    ok: boolean;
    mode: string;
    latencyMs: number;
    recommendedLabel: string;
    error?: string;
  } | null>(null);

  // Automatically enter Admin Panel when verified Google Admin session is active
  useEffect(() => {
    if (isFirestoreAdmin && !authenticated) {
      setAuthenticated(true);
      setAuthError('');
      setDraft(settings);
    }
  }, [isFirestoreAdmin, authenticated, settings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    const onAuthExpired = (ev: Event) => {
      if (isFirestoreAdmin) return;
      const detail = (ev as CustomEvent<string>).detail;
      setAuthenticated(false);
      setAuthError(
        detail ||
          'Admin session expire ho gaya. Kripya dubara login karein.'
      );
    };
    const onAuthError = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail) setAuthError(detail);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('ksl-admin-auth-expired', onAuthExpired);
    window.addEventListener('ksl-admin-auth-error', onAuthError);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('ksl-admin-auth-expired', onAuthExpired);
      window.removeEventListener('ksl-admin-auth-error', onAuthError);
    };
  }, [isFirestoreAdmin]);

  // Keep Admin Panel live: Firestore onSnapshot updates instantly when signed in via Google,
  // so only run the 4s fallback poll when using passcode-only mode.
  useEffect(() => {
    if (!authenticated || isFirestoreAdmin) return;
    if (tab === 'members' || tab === 'overview') {
      void onRefresh();
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void onRefresh();
      }
    }, 4000);
    return () => window.clearInterval(timer);
  }, [authenticated, isFirestoreAdmin, tab, onRefresh]);

  // Hidden file input refs
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const entryBannerInputRef = useRef<HTMLInputElement | null>(null);
  const heroBannerInputRef = useRef<HTMLInputElement | null>(null);
  const appIconInputRef = useRef<HTMLInputElement | null>(null);
  const appThumbInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    const entered = passcode.trim();
    if (!entered) {
      setAuthError('Kripya Admin Passcode enter karein.');
      return;
    }

    setLoggingIn(true);
    setAuthError('');
    try {
      const cloudRes = await postCloudAction({
        action: 'adminLogin',
        passcode: entered,
      });
      if (!cloudRes.configured) {
        setAuthError(
          cloudRes.error || 'Server se connect nahi ho paya. Kripya Retry karein.'
        );
        return;
      }
      if (!cloudRes.token) {
        setAuthError(cloudRes.error || 'Galat Admin Passcode.');
        return;
      }
      setAdminBearerToken(cloudRes.token);
      setAuthError('');
      if (cloudRes.state) {
        onAdminStateLoaded?.(cloudRes.state);
      }
      if (cloudRes.state?.settings) {
        setDraft((prev) => ({...prev, ...cloudRes.state!.settings}));
      } else {
        setDraft(settings);
      }
      setAuthenticated(true);
      if (!cloudRes.state) {
        await onRefresh();
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    if (googleLoggingIn || loggingIn) return;
    setGoogleLoggingIn(true);
    setAuthError('');
    try {
      // On mobile browsers & installed PWAs over our same-origin /__/auth proxy,
      // redirect avoids Chrome Custom Tab popup state loss ("requested action is invalid").
      if (shouldPreferRedirectAuth()) {
        await signInWithRedirect(
          auth,
          googleProvider,
          browserPopupRedirectResolver
        );
        return;
      }

      const cred = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      const email = (cred.user.email || '').toLowerCase();
      if (!cred.user.emailVerified || email !== ADMIN_EMAIL.toLowerCase()) {
        await signOut(auth);
        setAuthError(
          `Sirf authorized admin Google account (${ADMIN_EMAIL}) allowed hai.`
        );
        return;
      }
      setDraft(settings);
      setAuthError('');
      setAuthenticated(true);
    } catch (err) {
      const code = (err as {code?: string})?.code || '';
      const canFallbackToRedirect =
        isSameOriginAuthProxyHost() &&
        (() => {
          try {
            return window.self === window.top;
          } catch {
            return false;
          }
        })();

      if (
        canFallbackToRedirect &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/bad-request' ||
          code === 'auth/web-storage-unsupported')
      ) {
        await signInWithRedirect(
          auth,
          googleProvider,
          browserPopupRedirectResolver
        );
        return;
      }

      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setAuthError('Google sign-in cancel ho gaya. Dubara try karein.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Browser ne popup block kar diya. Popup allow karke dubara try karein.'
        );
      } else {
        setAuthError(
          code
            ? `Google sign-in fail hua (${code}). Kripya dubara try karein.`
            : 'Google sign-in nahi ho paya. Kripya dubara try karein.'
        );
      }
    } finally {
      setGoogleLoggingIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out error
    }
    clearAdminBearerToken();
    setAuthenticated(false);
  };

  const handleExit = () => {
    clearAdminBearerToken();
    onClose();
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied!`);
    } catch {
      showToast(`Could not copy ${label}`);
    }
  };

  const handleSaveDraft = (message = 'Settings saved!') => {
    onUpdateSettings(draft);
    showToast(message);
  };

  const handleForceSync = async () => {
    setSyncing(true);
    try {
      await onRefresh();
      const err = getLastCloudError();
      showToast(err ? `Sync issue: ${err}` : 'Cloud sync complete!');
    } finally {
      setSyncing(false);
    }
  };

  // CSV export helper
  const exportMembersCsv = () => {
    const header = [
      'Name',
      'Phone',
      'Telegram',
      'Status',
      'Blocked',
      'Device ID',
      'Device Label',
      'Submitted At',
      'Admin Note',
    ];
    const rows = submissions.map((s) => [
      s.name,
      s.phone,
      s.telegramUsername || '',
      s.status,
      s.blocked ? 'YES' : 'NO',
      s.deviceId || '',
      s.deviceLabel || '',
      s.submittedAt,
      (s.adminNote || '').replace(/\r?\n/g, ' '),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khatu-shyam-members-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Members CSV downloaded!');
  };

  const exportJsonFile = () => {
    const raw = onExportBackup();
    const blob = new Blob([raw], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `khatu-shyam-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON Backup downloaded!');
  };

  // Metrics
  const stats = useMemo(() => {
    const approved = submissions.filter((s) => s.status === 'approved' && !s.blocked).length;
    const pending = submissions.filter((s) => s.status === 'pending').length;
    const locked = submissions.filter((s) => Boolean(s.deviceId) && s.deviceLocked !== false).length;
    const blocked = submissions.filter((s) => Boolean(s.blocked)).length;
    const vipItems = apps.filter((a) => (a.badgeText || '').toUpperCase().includes('VIP')).length;
    const hiddenItems = apps.filter((a) => a.enabled === false).length;
    const appsCatCount = apps.filter((a) => (a.category || 'Apps') === 'Apps').length;
    return {
      approved,
      pending,
      locked,
      blocked,
      totalItems: apps.length,
      appsCatCount,
      thumbCatCount: apps.length - appsCatCount,
      vipItems,
      hiddenItems,
    };
  }, [apps, submissions]);

  const filteredSubmissions = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return submissions.filter((s) => {
      if (memberFilter === 'pending' && s.status !== 'pending') return false;
      if (memberFilter === 'approved' && s.status !== 'approved') return false;
      if (memberFilter === 'rejected' && s.status !== 'rejected') return false;
      if (memberFilter === 'blocked' && !s.blocked) return false;
      if (memberFilter === 'locked' && !s.deviceId) return false;
      if (memberFilter === 'unlocked' && Boolean(s.deviceId)) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.telegramUsername || '').toLowerCase().includes(q) ||
        (s.deviceId || '').toLowerCase().includes(q)
      );
    });
  }, [submissions, memberFilter, memberSearch]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of STORE_CATEGORIES) map.set(c, 0);
    for (const a of apps) {
      const cat = a.category || 'Apps';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return map;
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return [...apps]
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .filter((a) => {
        if (catFilter !== 'ALL' && (a.category || 'Apps') !== catFilter) return false;
        const isVip = (a.badgeText || '').toUpperCase().includes('VIP');
        if (styleFilter === 'vip' && !isVip) return false;
        if (styleFilter === 'free' && isVip) return false;
        if (styleFilter === 'hidden' && a.enabled !== false) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          (a.subtitle || '').toLowerCase().includes(q) ||
          (a.category || '').toLowerCase().includes(q)
        );
      });
  }, [apps, catFilter, styleFilter, itemSearch]);

  const openEditItem = (item: AppItem) => {
    const normalizedServers: ServerLink[] =
      Array.isArray(item.servers) && item.servers.length > 0
        ? item.servers
        : [{id: `srv_${Date.now()}`, label: 'Server', url: item.url || ''}];
    setEditingAppId(item.id);
    setShowAddForm(true);
    setAppForm({
      name: item.name,
      subtitle: item.subtitle || '',
      url: item.url || normalizedServers[0]?.url || '',
      servers: normalizedServers,
      openType: 'webview',
      viewerMode: 'proxy',
      cardStyle:
        item.cardStyle || ((item.category || 'Apps') === 'Apps' ? 'icon' : 'thumbnail'),
      useProxy: true,
      badgeText: item.badgeText || 'FREE',
      iconKey: item.iconKey || 'custom',
      logoDataUrl: item.logoDataUrl,
      thumbnailDataUrl: item.thumbnailDataUrl,
      category: item.category || 'Apps',
      enabled: item.enabled !== false,
      featured: Boolean(item.featured),
      sortOrder: item.sortOrder,
    });
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!appForm.name.trim()) {
      showToast('App / Item ka naam likhein.');
      return;
    }
    const cleanServers = (appForm.servers || [])
      .map((s, idx) => ({
        id: s.id || `srv_${Date.now()}_${idx}`,
        label: s.label.trim() || `Server ${idx + 1}`,
        url: s.url.trim(),
      }))
      .filter((s) => s.url.length > 0);

    const primaryUrl = cleanServers[0]?.url || appForm.url.trim();
    if (!primaryUrl) {
      showToast('Kam se kam 1 server link daalein.');
      return;
    }

    const payload: Omit<AppItem, 'id'> = {
      ...appForm,
      name: appForm.name.trim(),
      url: primaryUrl,
      servers: cleanServers.length > 0 ? cleanServers : [{id: 'srv-1', label: 'Server', url: primaryUrl}],
      openType: 'webview',
      viewerMode: 'proxy',
      useProxy: true,
    };

    if (editingAppId) {
      onUpdateApp(editingAppId, payload);
      showToast('Item updated!');
    } else {
      onAddApp(payload);
      showToast('New item added to Store!');
    }
    setShowAddForm(false);
    setEditingAppId(null);
    setAppForm(createEmptyApp(catFilter === 'ALL' ? 'Apps' : catFilter));
  };

  const handleQuickApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = normalizePhoneDigits(quickPhone);
    if (digits.length !== 10) {
      showToast('Sahi 10-digit mobile number daalein.');
      return;
    }
    if (busyMemberId === 'quick') return;
    setBusyMemberId('quick');
    try {
      const ok = await onManualApprove(
        quickName.trim() || 'VIP Student',
        digits,
        quickDevice.trim()
      );
      if (!ok) {
        showToast(getLastCloudError() || 'Approve failed. Please retry / re-login.');
        return;
      }
      setQuickName('');
      setQuickPhone('');
      setQuickDevice('');
      showToast('Member Pre-Approved!');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleUploadImage = async (
    file: File,
    maxDim: number,
    onDone: (dataUrl: string) => void
  ) => {
    try {
      const dataUrl = await readAndCompressImage(file, maxDim, 0.78);
      onDone(dataUrl);
      showToast('Image uploaded! Save karein.');
    } catch {
      showToast('Image upload failed.');
    }
  };

  // PASSCODE LOCK SCREEN
  if (!authenticated) {
    return (
      <div className="min-h-dvh w-full bg-[#090806] text-white flex items-center justify-center p-4 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_45%_at_50%_28%,rgba(245,158,11,0.22)_0%,transparent_72%)]"
        />
        <div className="relative z-10 w-full max-w-sm rounded-[28px] bg-[#13100b]/95 border border-amber-500/40 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.92)]">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 flex items-center justify-center text-slate-950 shadow-[0_0_32px_rgba(245,158,11,0.5)] mb-3.5">
              <Crown className="w-8 h-8" strokeWidth={2.4} />
            </div>
            <h1 className="font-display text-2xl font-extrabold text-amber-200">
              VIP Admin Panel
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              {settings.appName} Command Center
            </p>
          </div>

          <div className="space-y-4">
            <button
              type="button"
              disabled={googleLoggingIn || loggingIn}
              onClick={() => void handleGoogleAdminLogin()}
              className="w-full min-h-[48px] rounded-full bg-white hover:bg-slate-100 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2.5 shadow-[0_10px_28px_-10px_rgba(255,255,255,0.45)] cursor-pointer disabled:opacity-70"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              {googleLoggingIn
                ? 'Signing in...'
                : 'Sign in with Google (Permanent Cloud)'}
            </button>

            <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              <div className="h-px flex-1 bg-white/10" />
              <span>or passcode</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <div className="relative">
                <input
                  type={showPasscode ? 'text' : 'password'}
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    setAuthError('');
                  }}
                  placeholder="Enter Admin Passcode"
                  className="w-full min-h-[48px] rounded-2xl bg-black/60 border border-amber-500/35 focus:border-amber-400 pl-4 pr-11 text-sm font-bold text-white placeholder:text-slate-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label="Toggle passcode visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-amber-300 cursor-pointer"
                >
                  {showPasscode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {authError && (
                <p className="text-xs font-bold text-rose-300 text-center">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={loggingIn || googleLoggingIn}
                className="w-full min-h-[48px] rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-sm font-extrabold uppercase tracking-wider shadow-[0_10px_28px_-8px_rgba(245,158,11,0.75)] cursor-pointer disabled:opacity-70"
              >
                {loggingIn ? 'Unlocking...' : 'Unlock Admin Panel'}
              </button>

              <button
                type="button"
                onClick={handleExit}
                className="w-full min-h-[40px] rounded-full bg-white/6 hover:bg-white/10 text-xs font-bold text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to App
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{className?: string}>;
    badge?: number;
  }> = [
    {id: 'overview', label: 'Dashboard', icon: LayoutDashboard},
    {id: 'analytics', label: 'Analytics', icon: BarChart3},
    {id: 'health', label: 'Link Health', icon: Activity},
    {
      id: 'members',
      label: 'VIP Members',
      icon: Users,
      badge: stats.pending > 0 ? stats.pending : undefined,
    },
    {id: 'content', label: 'Store & Servers', icon: Server},
    {id: 'broadcast', label: 'Broadcast', icon: Megaphone},
    {id: 'design', label: 'Entry & Banners', icon: Palette},
    {id: 'vip', label: 'VIP Controls', icon: Crown},
    {id: 'audit', label: 'Audit Log', icon: History},
    {id: 'backup', label: 'Security & Backup', icon: Database},
  ];

  const pendingList = submissions.filter((s) => s.status === 'pending').slice(0, 4);
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="min-h-dvh w-full bg-[#090806] text-white flex flex-col">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#0d0b08]/95 backdrop-blur-xl border-b border-amber-500/25 px-3 sm:px-5 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-sm sm:text-base font-extrabold text-amber-200 truncate">
                {settings.appName} — VIP Admin
              </h1>
              <p className="text-[10px] text-emerald-400 font-bold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block animate-pulse" />
                <span>
                  {activeMembers} Live •{' '}
                  {isFirestoreAdmin
                    ? 'Cloud DB Live'
                    : syncMode === 'cloud'
                      ? 'Cloud Live'
                      : 'Connecting...'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette"
              className="min-h-[36px] px-2.5 rounded-xl bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ctrl+K</span>
            </button>
            <button
              type="button"
              onClick={() => void handleForceSync()}
              className="min-h-[36px] px-2.5 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-amber-400' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
            {isFirestoreAdmin && (
              <button
                type="button"
                onClick={() => void handleGoogleSignOut()}
                title={firebaseUserEmail ? `Sign out (${firebaseUserEmail})` : 'Sign out'}
                aria-label="Sign out Google admin"
                className="min-h-[36px] px-2.5 rounded-xl bg-white/8 hover:bg-rose-500/25 border border-white/10 text-xs font-bold text-slate-200 hover:text-rose-200 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleExit}
              className="min-h-[36px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/32 border border-amber-400/40 text-xs font-extrabold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>App</span>
            </button>
          </div>
        </div>

        {/* Scrollable Tab Bar */}
        <nav className="max-w-6xl mx-auto mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.75)]'
                    : 'bg-white/6 hover:bg-white/12 text-slate-200 border border-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
                {t.badge !== undefined && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-5 py-5 space-y-5 pb-20">
        {syncError && (
          <div className="rounded-2xl bg-rose-950/70 border border-rose-400/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-rose-100">
              Sync issue: {syncError}. Please refresh or sign in again so all app links save to the server.
            </p>
            <button
              type="button"
              onClick={() => void handleForceSync()}
              className="px-3 py-1.5 rounded-full bg-rose-400 text-slate-950 text-[11px] font-extrabold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
        {settings.maintenanceMode && (
          <div className="rounded-2xl bg-rose-950/70 border border-rose-500/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-rose-100 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-rose-300" />
              Maintenance Mode ON hai — students ko abhi Offline screen dikh rahi hai.
            </p>
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({maintenanceMode: false});
                setDraft((d) => ({...d, maintenanceMode: false}));
                showToast('App is Live now!');
              }}
              className="min-h-[32px] px-3 rounded-full bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer"
            >
              Turn App LIVE
            </button>
          </div>
        )}

        {/* ==================== 1. DASHBOARD / OVERVIEW ==================== */}
        {tab === 'overview' && (
          <div className="space-y-5">
            {/* 8 Live KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                {label: 'Live Active', val: activeMembers, color: 'text-emerald-300'},
                {label: 'Approved VIP', val: stats.approved, color: 'text-amber-300'},
                {label: 'Pending', val: stats.pending, color: 'text-rose-300'},
                {label: 'Locked Devices', val: stats.locked, color: 'text-sky-300'},
                {label: 'Blocked Users', val: stats.blocked, color: 'text-red-400'},
                {label: 'Store Items', val: stats.totalItems, color: 'text-white'},
                {label: 'VIP Items', val: stats.vipItems, color: 'text-amber-400'},
                {label: 'Hidden Items', val: stats.hiddenItems, color: 'text-slate-400'},
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-2xl bg-[#13100b] border border-amber-500/22 p-3.5"
                >
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {m.label}
                  </p>
                  <p className={`font-display text-2xl font-extrabold tabular-nums mt-1 ${m.color}`}>
                    {m.val}
                  </p>
                </div>
              ))}
            </div>

            {/* 5 One-Tap Power Toggles */}
            <div className="space-y-2.5">
              <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-amber-300">
                One-Tap Power Controls
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  {
                    title: 'Entry Gate & Payment Flow',
                    desc: settings.gateEnabled
                      ? 'Access Code → QR → Approval active'
                      : 'Bypass ON (Direct Store open)',
                    active: settings.gateEnabled,
                    onClick: () => {
                      const next = !settings.gateEnabled;
                      onUpdateSettings({gateEnabled: next});
                      setDraft((d) => ({...d, gateEnabled: next}));
                      showToast(next ? 'Entry Gate ON.' : 'Direct Store ON.');
                    },
                  },
                  {
                    title: 'Device Fetch & Lock Bot',
                    desc: settings.deviceLockEnabled
                      ? '1 Number ↔ 1 Device strictly locked'
                      : 'Multi-device login allowed',
                    active: settings.deviceLockEnabled,
                    onClick: () => {
                      const next = !settings.deviceLockEnabled;
                      onUpdateSettings({deviceLockEnabled: next});
                      setDraft((d) => ({...d, deviceLockEnabled: next}));
                      showToast(next ? 'Device Lock Bot ON.' : 'Device Lock Bot OFF.');
                    },
                  },
                  {
                    title: 'Block Telegram / WhatsApp',
                    desc:
                      settings.blockSocialLinks !== false
                        ? 'Community links blocked inside opened apps'
                        : 'External links allowed inside apps',
                    active: settings.blockSocialLinks !== false,
                    onClick: () => {
                      const next = settings.blockSocialLinks === false;
                      onUpdateSettings({blockSocialLinks: next});
                      setDraft((d) => ({...d, blockSocialLinks: next}));
                      showToast(next ? 'Social Blocker ON.' : 'Social Blocker OFF.');
                    },
                  },
                  {
                    title: 'Maintenance Mode',
                    desc: settings.maintenanceMode
                      ? 'App is OFF for students right now'
                      : 'App is Live for all students',
                    active: Boolean(settings.maintenanceMode),
                    danger: Boolean(settings.maintenanceMode),
                    onClick: () => {
                      const next = !settings.maintenanceMode;
                      onUpdateSettings({maintenanceMode: next});
                      setDraft((d) => ({...d, maintenanceMode: next}));
                      showToast(next ? 'Maintenance Mode ON.' : 'App is LIVE!');
                    },
                  },
                  {
                    title: 'Telegram Strip in App',
                    desc: settings.showTelegramStrip
                      ? 'Shows official Telegram CTA'
                      : 'Telegram strip hidden',
                    active: settings.showTelegramStrip,
                    onClick: () => {
                      const next = !settings.showTelegramStrip;
                      onUpdateSettings({showTelegramStrip: next});
                      setDraft((d) => ({...d, showTelegramStrip: next}));
                      showToast(next ? 'Telegram Strip ON.' : 'Telegram Strip OFF.');
                    },
                  },
                  {
                    title: 'Silent Anti-Copy Shield',
                    desc:
                      settings.securityShieldEnabled !== false
                        ? 'Silent anti-copy & inspect block ON (zero popups/overlays)'
                        : 'Shield OFF',
                    active: settings.securityShieldEnabled !== false,
                    onClick: () => {
                      const next = settings.securityShieldEnabled === false;
                      onUpdateSettings({securityShieldEnabled: next});
                      setDraft((d) => ({...d, securityShieldEnabled: next}));
                      showToast(
                        next ? 'Silent Shield ON!' : 'Silent Shield OFF.'
                      );
                    },
                  },
                  {
                    title: 'Smooth Zero-Overlay Mode',
                    desc: 'No blackout screen, no popup & no watermark during use',
                    active: true,
                    onClick: () => {
                      onUpdateSettings({watermarkEnabled: false});
                      setDraft((d) => ({...d, watermarkEnabled: false}));
                      showToast('Smooth zero-overlay mode is always ON.');
                    },
                  },
                ].map((c) => (
                  <button
                    key={c.title}
                    type="button"
                    onClick={c.onClick}
                    className={`rounded-2xl p-4 text-left border transition-colors cursor-pointer ${
                      c.danger
                        ? 'bg-rose-950/55 border-rose-500/60'
                        : c.active
                          ? 'bg-emerald-950/38 border-emerald-500/45'
                          : 'bg-[#12100d] border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-extrabold text-white">
                        {c.title}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          c.danger
                            ? 'bg-rose-500 text-white'
                            : c.active
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {c.active ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300/80 mt-1.5">{c.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick VIP Actions Bar */}
            <div className="rounded-2xl bg-[#13100b] border border-amber-500/25 p-4 space-y-3">
              <h2 className="font-display text-sm font-extrabold text-amber-200 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Quick Actions
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(appOrigin, 'App link')}
                  className="min-h-[38px] px-3.5 rounded-full bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                  Copy App Link
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopy(settings.accessCode, 'Access Code')}
                  className="min-h-[38px] px-3.5 rounded-full bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Code: {settings.accessCode}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('members')}
                  className="min-h-[38px] px-3.5 rounded-full bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/35 text-xs font-bold text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add VIP Member
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAppId(null);
                    setAppForm(createEmptyApp('Apps'));
                    setShowAddForm(true);
                    setTab('content');
                  }}
                  className="min-h-[38px] px-3.5 rounded-full bg-indigo-500/22 hover:bg-indigo-500/32 border border-indigo-400/40 text-xs font-bold text-indigo-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Add New App
                </button>
                <button
                  type="button"
                  onClick={exportMembersCsv}
                  className="min-h-[38px] px-3.5 rounded-full bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/35 text-xs font-bold text-sky-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {/* Live Pending Preview */}
            {pendingList.length > 0 && (
              <div className="rounded-2xl bg-[#13100b] border border-rose-500/35 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-sm font-extrabold text-rose-200">
                    Pending Requests ({stats.pending})
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('members');
                        setMemberFilter('approved');
                      }}
                      className="min-h-[32px] px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      View All
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await onBulkApprovePending();
                        showToast(
                          ok
                            ? 'All pending approved! (VIP Members → Approved)'
                            : getLastCloudError() || 'Approve failed. Please retry.'
                        );
                      }}
                      className="min-h-[32px] px-3 rounded-full bg-emerald-500 text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Approve All
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pendingList.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl bg-black/45 border border-white/10 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-white truncate">
                          {s.name}
                        </p>
                        <p className="text-xs font-mono text-amber-200/80">
                          {s.phone}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const ok = await onUpdateSubmissionStatus(
                                s.id,
                                'approved'
                              );
                              showToast(
                                ok
                                  ? `${s.name} approved! (VIP Members → Approved)`
                                  : getLastCloudError() || 'Approve failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center cursor-pointer disabled:opacity-60"
                          title="Approve"
                        >
                          <Check className="w-4 h-4" strokeWidth={2.8} />
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const ok = await onUpdateSubmissionStatus(
                                s.id,
                                'rejected'
                              );
                              showToast(
                                ok
                                  ? `${s.name} rejected.`
                                  : getLastCloudError() || 'Reject failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="w-9 h-9 rounded-xl bg-rose-500/25 text-rose-200 flex items-center justify-center cursor-pointer disabled:opacity-60"
                          title="Reject"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 2. VIP MEMBERS & DEVICES ==================== */}
        {tab === 'members' && (
          <div className="space-y-4">
            {/* Quick Direct Pre-Approve Card */}
            <form
              onSubmit={(e) => void handleQuickApprove(e)}
              className="rounded-2xl bg-[#13100b] border border-emerald-500/35 p-4 space-y-3"
            >
              <h2 className="font-display text-sm font-extrabold text-emerald-200 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-400" />
                Direct Add / Pre-Approve VIP Member
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Student Name"
                  className="min-h-[42px] rounded-xl bg-black/55 border border-white/15 px-3 text-xs text-white outline-none focus:border-emerald-400"
                />
                <input
                  type="tel"
                  maxLength={10}
                  value={quickPhone}
                  onChange={(e) =>
                    setQuickPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  placeholder="10-digit Mobile *"
                  className="min-h-[42px] rounded-xl bg-black/55 border border-white/15 px-3 text-xs font-mono text-white outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={quickDevice}
                  onChange={(e) => setQuickDevice(e.target.value)}
                  placeholder="Optional Device ID"
                  className="min-h-[42px] rounded-xl bg-black/55 border border-white/15 px-3 text-xs font-mono text-white outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 font-display text-xs font-extrabold uppercase cursor-pointer"
                >
                  + Approve Member
                </button>
              </div>
            </form>

            {/* Bulk Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await onBulkApprovePending();
                  showToast(
                    ok
                      ? 'All pending members approved!'
                      : getLastCloudError() || 'Approve failed. Please retry.'
                  );
                }}
                className="min-h-[36px] px-3 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-200 flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Approve All Pending
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onBulkUnlockAllDevices();
                  showToast(
                    ok
                      ? 'All device locks cleared!'
                      : getLastCloudError() || 'Device reset failed. Please retry.'
                  );
                }}
                className="min-h-[36px] px-3 rounded-full bg-sky-500/20 border border-sky-400/40 text-xs font-bold text-sky-200 flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Reset All Devices
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onBulkUnblockAll();
                  showToast(
                    ok
                      ? 'All members unblocked!'
                      : getLastCloudError() || 'Unblock failed. Please retry.'
                  );
                }}
                className="min-h-[36px] px-3 rounded-full bg-amber-500/18 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Unblock All
              </button>
              <button
                type="button"
                onClick={exportMembersCsv}
                className="min-h-[36px] px-3 rounded-full bg-white/8 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>

            {/* Search + Filters */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 rounded-2xl bg-[#13100b] border border-white/12 px-3.5 min-h-[44px]">
                <Search className="w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search by name, mobile, telegram, or Device ID..."
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {(
                  [
                    ['all', `All (${submissions.length})`],
                    ['pending', `Pending (${stats.pending})`],
                    ['approved', `Approved (${stats.approved})`],
                    ['rejected', `Rejected (${submissions.filter((s) => s.status === 'rejected').length})`],
                    ['blocked', `Blocked (${stats.blocked})`],
                    ['locked', `Device Locked (${stats.locked})`],
                    ['unlocked', `Unlocked (${submissions.filter((s) => !s.deviceId).length})`],
                  ] as Array<[MemberFilter, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setMemberFilter(k)}
                    className={`shrink-0 min-h-[32px] px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                      memberFilter === k
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/8 text-slate-300 border border-white/10'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Bulk Member Action Bar */}
            {filteredSubmissions.length > 0 && (
              <div className="rounded-2xl bg-[#13110d] border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      filteredSubmissions.length > 0 &&
                      filteredSubmissions.every((s) => selectedSubIds.includes(s.id))
                    }
                    onChange={(e) =>
                      setSelectedSubIds(
                        e.target.checked ? filteredSubmissions.map((s) => s.id) : []
                      )
                    }
                    className="accent-amber-400 w-4 h-4"
                  />
                  <span>
                    {selectedSubIds.length > 0
                      ? `${selectedSubIds.length} selected`
                      : 'Select all filtered'}
                  </span>
                </label>

                {selectedSubIds.length > 0 && onBulkUpdateSubmissions && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        {op: 'approve', label: 'Approve', cls: 'bg-emerald-500 text-slate-950'},
                        {op: 'extend30d', label: '+30 Days', cls: 'bg-amber-400 text-slate-950'},
                        {op: 'unlockDevice', label: 'Unlock Dev', cls: 'bg-sky-500/25 text-sky-200'},
                        {op: 'block', label: 'Block', cls: 'bg-rose-500/25 text-rose-200'},
                        {op: 'unblock', label: 'Unblock', cls: 'bg-white/12 text-white'},
                        {op: 'delete', label: 'Delete', cls: 'bg-red-600 text-white'},
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.op}
                        type="button"
                        onClick={() => {
                          void onBulkUpdateSubmissions(selectedSubIds, btn.op).then((ok) => {
                            if (ok) {
                              showToast(`Applied ${btn.label} to ${selectedSubIds.length} member(s)`);
                              setSelectedSubIds([]);
                            } else {
                              showToast(getLastCloudError() || `${btn.label} failed. Please retry.`);
                            }
                          });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${btn.cls}`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Members List */}
            {filteredSubmissions.length === 0 ? (
              <div className="rounded-2xl bg-[#13100b] border border-white/10 py-10 text-center text-xs text-slate-400">
                No members match this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filteredSubmissions.map((s) => {
                  const tgMsg = buildTelegramPrefillUrl(
                    settings.telegramSupportLink || settings.telegramLink,
                    `Hello ${s.name} (${s.phone}), Khatu Shyam Learning VIP Status: ${s.status.toUpperCase()}.`
                  );
                  const expMs = s.expiresAt ? Date.parse(s.expiresAt) : 0;
                  const daysLeft = expMs ? Math.ceil((expMs - Date.now()) / 86400000) : null;
                  const isSelected = selectedSubIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      className={`rounded-2xl p-4 border space-y-3 ${
                        isSelected
                          ? 'ring-2 ring-amber-400/70 bg-[#18140d] border-amber-400/60'
                          : s.blocked
                            ? 'bg-rose-950/35 border-rose-500/45'
                            : s.status === 'approved'
                              ? 'bg-[#12130d] border-emerald-500/35'
                              : s.status === 'rejected'
                                ? 'bg-[#171010] border-rose-500/30'
                                : 'bg-[#14110b] border-amber-500/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) =>
                                setSelectedSubIds((prev) =>
                                  e.target.checked
                                    ? [...prev, s.id]
                                    : prev.filter((id) => id !== s.id)
                                )
                              }
                              className="accent-amber-400 w-3.5 h-3.5 cursor-pointer"
                            />
                            <h3 className="font-display text-sm font-extrabold text-white truncate">
                              {s.name}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                                s.blocked
                                  ? 'bg-rose-500 text-white'
                                  : s.status === 'approved'
                                    ? 'bg-emerald-500 text-slate-950'
                                    : s.status === 'rejected'
                                      ? 'bg-rose-500/30 text-rose-200'
                                      : 'bg-amber-400 text-slate-950'
                              }`}
                            >
                              {s.blocked ? 'BLOCKED' : s.status}
                            </span>
                            {daysLeft !== null && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                                  daysLeft <= 0
                                    ? 'bg-red-600 text-white'
                                    : daysLeft <= 7
                                      ? 'bg-orange-500/30 text-orange-200'
                                      : 'bg-sky-500/20 text-sky-200'
                                }`}
                              >
                                {daysLeft <= 0 ? 'EXPIRED' : `${daysLeft}d left`}
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-xs font-bold text-amber-200 mt-0.5">
                            {s.phone}
                            {s.telegramUsername ? ` · ${s.telegramUsername}` : ''}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {formatShortDate(s.submittedAt)}
                          </p>
                          <p className="text-[11px] font-mono text-sky-300 mt-1 flex items-center gap-1">
                            <Smartphone className="w-3 h-3 shrink-0" />
                            <span>
                              {s.deviceId
                                ? `${s.deviceId} (${s.deviceLocked !== false ? 'LOCKED' : 'OPEN'})`
                                : 'No device locked yet'}
                            </span>
                          </p>
                        </div>

                        {s.screenshotDataUrl && (
                          <button
                            type="button"
                            onClick={() => setZoomScreenshot(s.screenshotDataUrl)}
                            className="w-16 h-16 rounded-xl overflow-hidden border border-amber-400/40 shrink-0 cursor-pointer"
                            title="Zoom screenshot"
                          >
                            <img
                              src={s.screenshotDataUrl}
                              alt="Payment proof"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                      </div>

                      {editingNoteId === s.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Write admin note..."
                            className="flex-1 min-h-[34px] rounded-lg bg-black/60 border border-white/15 px-2.5 text-xs text-white outline-none"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await onUpdateSubmission(s.id, {adminNote: noteDraft});
                              if (ok) {
                                setEditingNoteId(null);
                                showToast('Note saved!');
                              } else {
                                showToast(getLastCloudError() || 'Could not save note.');
                              }
                            }}
                            className="min-h-[34px] px-3 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        s.adminNote && (
                          <p className="text-[11px] text-amber-100/80 bg-black/35 rounded-lg px-2.5 py-1.5">
                            Note: {s.adminNote}
                          </p>
                        )
                      )}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const ok = await onUpdateSubmission(s.id, {
                                status: 'approved',
                                blocked: false,
                                reviewedAt: new Date().toISOString(),
                              });
                              showToast(
                                ok
                                  ? `${s.name} approved!`
                                  : getLastCloudError() || 'Approve failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const ok = await onUpdateSubmissionStatus(
                                s.id,
                                'rejected'
                              );
                              showToast(
                                ok
                                  ? `${s.name} rejected.`
                                  : getLastCloudError() || 'Reject failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/22 text-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const ok = await onResetDeviceLock(s.id);
                              showToast(
                                ok
                                  ? 'Device lock reset!'
                                  : getLastCloudError() || 'Reset failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/20 text-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset Dev
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const cur = s.expiresAt ? Date.parse(s.expiresAt) : 0;
                              const base = cur > Date.now() ? cur : Date.now();
                              const ok = await onUpdateSubmission(s.id, {
                                expiresAt: new Date(base + 30 * 86400000).toISOString(),
                              });
                              showToast(
                                ok
                                  ? `${s.name} extended +30 days!`
                                  : getLastCloudError() || 'Extend failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/20 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Calendar className="w-3 h-3" />
                          +30d
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const next = !(s.deviceLocked !== false);
                              const ok = await onUpdateSubmission(s.id, {
                                deviceLocked: next,
                              });
                              showToast(
                                ok
                                  ? next
                                    ? 'Device lock ON'
                                    : 'Device lock OFF'
                                  : getLastCloudError() || 'Update failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-white/8 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {s.deviceLocked !== false ? (
                            <Lock className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                          {s.deviceLocked !== false ? 'Locked' : 'Free'}
                        </button>
                        <button
                          type="button"
                          disabled={busyMemberId === s.id}
                          onClick={async () => {
                            setBusyMemberId(s.id);
                            try {
                              const next = !s.blocked;
                              const ok = await onUpdateSubmission(s.id, {
                                blocked: next,
                              });
                              showToast(
                                ok
                                  ? next
                                    ? 'User blocked!'
                                    : 'User unblocked!'
                                  : getLastCloudError() || 'Update failed. Please retry.'
                              );
                            } finally {
                              setBusyMemberId(null);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-red-500/20 text-red-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          <Ban className="w-3 h-3" />
                          {s.blocked ? 'Unblock' : 'Block'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(s.id);
                            setNoteDraft(s.adminNote || '');
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-white/8 text-amber-200 text-[11px] font-bold cursor-pointer"
                        >
                          Note
                        </button>
                        <a
                          href={tgMsg}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] px-2.5 rounded-lg bg-sky-500/18 text-sky-200 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          TG
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSubmission(s.id);
                            showToast('Deleted.');
                          }}
                          className="min-h-[32px] px-2.5 rounded-lg bg-white/6 hover:bg-rose-500/25 text-slate-400 hover:text-rose-200 text-[11px] font-bold cursor-pointer"
                          title="Delete member"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== 3. STORE CONTENT & MULTI-SERVER ==================== */}
        {tab === 'content' && (
          <div className="space-y-4">
            {/* Top Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditingAppId(null);
                  setAppForm(createEmptyApp(catFilter === 'ALL' ? 'Apps' : catFilter));
                  setShowAddForm((v) => !v);
                }}
                className="min-h-[42px] px-4 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2.8} />
                {showAddForm && !editingAppId ? 'Close Form' : 'Add New App / Item'}
              </button>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void onBulkSetCategoryBadge(catFilter, 'VIP');
                    showToast(`${catFilter} marked VIP!`);
                  }}
                  className="min-h-[34px] px-3 rounded-full bg-amber-500/20 border border-amber-400/40 text-[11px] font-bold text-amber-200 cursor-pointer"
                >
                  Mark {catFilter} VIP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onBulkSetCategoryBadge(catFilter, 'FREE');
                    showToast(`${catFilter} marked FREE!`);
                  }}
                  className="min-h-[34px] px-3 rounded-full bg-emerald-500/18 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 cursor-pointer"
                >
                  Mark {catFilter} FREE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onBulkSetAppsEnabled(catFilter, true);
                    showToast(`${catFilter} visible!`);
                  }}
                  className="min-h-[34px] px-3 rounded-full bg-white/8 text-[11px] font-bold text-white cursor-pointer"
                >
                  Show All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onBulkSetAppsEnabled(catFilter, false);
                    showToast(`${catFilter} hidden!`);
                  }}
                  className="min-h-[34px] px-3 rounded-full bg-white/8 text-[11px] font-bold text-slate-300 cursor-pointer"
                >
                  Hide All
                </button>
              </div>
            </div>

            {/* Add / Edit Item Form with Multi-Server Manager */}
            {showAddForm && (
              <form
                onSubmit={handleSaveItem}
                className="rounded-2xl bg-[#14110b] border border-amber-500/40 p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold text-amber-200">
                    {editingAppId ? 'Edit App / Item' : 'Add New App / Item'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm(false);
                      setEditingAppId(null);
                    }}
                    className="w-8 h-8 rounded-full bg-white/8 text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <Field
                    label="Name *"
                    value={appForm.name}
                    onChange={(v) => setAppForm((f) => ({...f, name: v}))}
                    placeholder="e.g. Target Board"
                  />
                  <Field
                    label="Subtitle"
                    value={appForm.subtitle || ''}
                    onChange={(v) => setAppForm((f) => ({...f, subtitle: v}))}
                    placeholder="Short description"
                  />
                  <label className="block">
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85 mb-1">
                      Category
                    </span>
                    <select
                      value={appForm.category || 'Apps'}
                      onChange={(e) => {
                        const nextCat = e.target.value as StoreCategory;
                        setAppForm((f) => ({
                          ...f,
                          category: nextCat,
                          cardStyle: nextCat === 'Apps' ? 'icon' : 'thumbnail',
                        }));
                      }}
                      className="w-full min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-bold text-white outline-none"
                    >
                      {STORE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="block">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85">
                        Viewer Mode
                      </span>
                      <button
                        type="button"
                        disabled={detectingMode}
                        onClick={() => {
                          const targetUrl =
                            appForm.servers?.[0]?.url?.trim() || appForm.url.trim();
                          if (!targetUrl) {
                            showToast('Pehle server URL enter karein.');
                            return;
                          }
                          setDetectingMode(true);
                          setDetectedMode(null);
                          void postCloudAction({action: 'detectMode', url: targetUrl}).then(
                            (res) => {
                              setDetectingMode(false);
                              if (res.modeResult) {
                                setDetectedMode({
                                  ok: res.modeResult.ok,
                                  mode: res.modeResult.mode,
                                  latencyMs: res.modeResult.latencyMs,
                                  recommendedLabel: res.modeResult.recommendedLabel,
                                  error: res.modeResult.error,
                                });
                                setAppForm((f) => ({
                                  ...f,
                                  viewerMode: 'proxy',
                                  useProxy: true,
                                }));
                                showToast(res.modeResult.recommendedLabel);
                              } else {
                                showToast(res.error || 'Auto-detect failed');
                              }
                            }
                          );
                        }}
                        className="px-2 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[10px] font-extrabold text-amber-200 flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        <Activity className={`w-3 h-3 ${detectingMode ? 'animate-pulse' : ''}`} />
                        {detectingMode ? 'Checking...' : 'Auto-Detect'}
                      </button>
                    </div>
                    <select
                      value={appForm.viewerMode || 'proxy'}
                      onChange={(e) =>
                        setAppForm((f) => ({
                          ...f,
                          viewerMode: e.target.value as ViewerMode,
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-bold text-white outline-none"
                    >
                      <option value="proxy">Auto Smart Hidden (Recommended for All Links)</option>
                      <option value="video">Video / Stream (Auto Hidden)</option>
                      <option value="pdf">PDF Reader (Auto Hidden)</option>
                      <option value="direct">Website (Auto Hidden)</option>
                    </select>
                    {detectedMode && (
                      <p
                        className={`mt-1.5 text-[10px] font-extrabold px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5 ${
                          detectedMode.ok
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/35'
                            : 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                        }`}
                      >
                        <span>
                          {detectedMode.recommendedLabel} • {detectedMode.mode} ({detectedMode.latencyMs}ms)
                          {detectedMode.error ? ` — ${detectedMode.error}` : ''}
                        </span>
                      </p>
                    )}
                  </div>

                  <label className="block">
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85 mb-1">
                      Card Style
                    </span>
                    <select
                      value={appForm.cardStyle || 'icon'}
                      onChange={(e) =>
                        setAppForm((f) => ({
                          ...f,
                          cardStyle: e.target.value as 'icon' | 'thumbnail',
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-bold text-white outline-none"
                    >
                      <option value="icon">Icon Card (Apps Grid)</option>
                      <option value="thumbnail">16:9 Thumbnail Card</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85 mb-1">
                      Icon Preset
                    </span>
                    <select
                      value={appForm.iconKey}
                      onChange={(e) =>
                        setAppForm((f) => ({...f, iconKey: e.target.value}))
                      }
                      className="w-full min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-bold text-white outline-none"
                    >
                      {ICON_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Badge Presets */}
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85">
                    Badge Text
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {BADGE_PRESETS.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setAppForm((f) => ({...f, badgeText: b}))}
                        className={`min-h-[30px] px-3 rounded-full text-[11px] font-extrabold cursor-pointer ${
                          appForm.badgeText === b
                            ? b === 'VIP'
                              ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white'
                              : 'bg-emerald-500 text-slate-950'
                            : 'bg-white/8 text-slate-300'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                    <input
                      type="text"
                      value={appForm.badgeText}
                      onChange={(e) =>
                        setAppForm((f) => ({...f, badgeText: e.target.value}))
                      }
                      placeholder="Custom"
                      className="min-h-[30px] w-24 rounded-full bg-black/60 border border-white/15 px-3 text-[11px] font-bold text-white outline-none"
                    />
                  </div>
                </div>

                {/* Multi-Server Links Manager */}
                <div className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-200 flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5 text-amber-400" />
                      Server Links (Hidden in-app player)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAppForm((f) => ({
                          ...f,
                          servers: [
                            ...(f.servers || []),
                            {
                              id: `srv_${Date.now()}`,
                              label: `Server ${(f.servers?.length || 0) + 1}`,
                              url: '',
                            },
                          ],
                        }))
                      }
                      className="min-h-[28px] px-2.5 rounded-full bg-amber-500/20 border border-amber-400/35 text-[11px] font-bold text-amber-200 cursor-pointer"
                    >
                      + Add Server
                    </button>
                  </div>

                  {(appForm.servers || []).map((srv, idx) => (
                    <div key={srv.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={srv.label}
                        onChange={(e) =>
                          setAppForm((f) => ({
                            ...f,
                            servers: (f.servers || []).map((it, i) =>
                              i === idx ? {...it, label: e.target.value} : it
                            ),
                          }))
                        }
                        placeholder="Label (e.g. Server)"
                        className="sm:col-span-3 min-h-[38px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-bold text-white outline-none"
                      />
                      <input
                        type="text"
                        value={srv.url}
                        onChange={(e) =>
                          setAppForm((f) => ({
                            ...f,
                            url: idx === 0 ? e.target.value : f.url,
                            servers: (f.servers || []).map((it, i) =>
                              i === idx ? {...it, url: e.target.value} : it
                            ),
                          }))
                        }
                        placeholder="https://..."
                        className="sm:col-span-8 min-h-[38px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-mono text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAppForm((f) => ({
                            ...f,
                            servers: (f.servers || []).filter((_, i) => i !== idx),
                          }))
                        }
                        disabled={(appForm.servers || []).length <= 1}
                        className="sm:col-span-1 min-h-[38px] rounded-xl bg-rose-500/18 text-rose-200 flex items-center justify-center cursor-pointer disabled:opacity-30"
                        title="Remove server"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Upload Icon & Thumbnail */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={appIconInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file)
                        void handleUploadImage(file, 360, (url) =>
                          setAppForm((f) => ({...f, logoDataUrl: url}))
                        );
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={appThumbInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file)
                        void handleUploadImage(file, 880, (url) =>
                          setAppForm((f) => ({...f, thumbnailDataUrl: url}))
                        );
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => appIconInputRef.current?.click()}
                    className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                    {appForm.logoDataUrl ? 'Change Icon' : 'Upload Icon'}
                  </button>
                  <button
                    type="button"
                    onClick={() => appThumbInputRef.current?.click()}
                    className="min-h-[36px] px-3 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-sky-400" />
                    {appForm.thumbnailDataUrl ? 'Change Thumbnail' : 'Upload Thumbnail'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAppForm((f) => ({...f, enabled: f.enabled === false}))
                    }
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      appForm.enabled !== false
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-slate-700/50 text-slate-300'
                    }`}
                  >
                    {appForm.enabled !== false ? 'Visible' : 'Hidden'}
                  </button>
                </div>

                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] px-6 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {editingAppId ? 'Update Item' : 'Save to Store'}
                </button>
              </form>
            )}

            {/* Category + Search + Style Filters */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 flex items-center gap-2 rounded-2xl bg-[#13100b] border border-white/12 px-3.5 min-h-[42px]">
                  <Search className="w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Search store items..."
                    className="flex-1 bg-transparent text-xs text-white outline-none"
                  />
                </div>
                <select
                  value={styleFilter}
                  onChange={(e) => setStyleFilter(e.target.value as ItemStyleFilter)}
                  className="min-h-[42px] rounded-2xl bg-[#13100b] border border-white/12 px-3 text-xs font-bold text-white outline-none"
                >
                  <option value="all">All Items</option>
                  <option value="vip">VIP Only</option>
                  <option value="free">FREE Only</option>
                  <option value="hidden">Hidden Only</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setCatFilter('ALL')}
                  className={`shrink-0 min-h-[32px] px-3 rounded-full text-[11px] font-bold cursor-pointer ${
                    catFilter === 'ALL'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/8 text-slate-300'
                  }`}
                >
                  ALL ({apps.length})
                </button>
                {STORE_CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCatFilter(c)}
                    className={`shrink-0 min-h-[32px] px-3 rounded-full text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                      catFilter === c
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/8 text-slate-300'
                    }`}
                  >
                    {c} ({categoryCounts.get(c) || 0})
                  </button>
                ))}
              </div>
            </div>

            {/* Bulk App Toolbar */}
            {filteredApps.length > 0 && (
              <div className="rounded-2xl bg-[#13110d] border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      filteredApps.length > 0 &&
                      filteredApps.every((a) => selectedAppIds.includes(a.id))
                    }
                    onChange={(e) =>
                      setSelectedAppIds(
                        e.target.checked ? filteredApps.map((a) => a.id) : []
                      )
                    }
                    className="accent-amber-400 w-4 h-4"
                  />
                  <span>
                    {selectedAppIds.length > 0
                      ? `${selectedAppIds.length} app(s) selected`
                      : 'Bulk select apps'}
                  </span>
                </label>

                {selectedAppIds.length > 0 && onBulkUpdateApps && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void onBulkUpdateApps(selectedAppIds, 'enable').then((ok) => {
                          if (ok) {
                            showToast(`Enabled ${selectedAppIds.length} app(s)`);
                            setSelectedAppIds([]);
                          }
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                    >
                      Enable
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onBulkUpdateApps(selectedAppIds, 'disable').then((ok) => {
                          if (ok) {
                            showToast(`Disabled ${selectedAppIds.length} app(s)`);
                            setSelectedAppIds([]);
                          }
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-white/12 text-slate-100 text-[10px] font-extrabold cursor-pointer"
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onBulkUpdateApps(selectedAppIds, 'setBadge', 'VIP').then((ok) => {
                          if (ok) {
                            showToast('Marked VIP');
                            setSelectedAppIds([]);
                          }
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                    >
                      Set VIP
                    </button>
                    <select
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value as StoreCategory)}
                      className="rounded-lg bg-black/60 border border-white/15 text-[10px] font-bold text-white px-2 py-1"
                    >
                      {STORE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        void onBulkUpdateApps(selectedAppIds, 'setCategory', bulkCategory).then(
                          (ok) => {
                            if (ok) {
                              showToast(`Moved to ${bulkCategory}`);
                              setSelectedAppIds([]);
                            }
                          }
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-sky-500/25 text-sky-200 text-[10px] font-extrabold cursor-pointer"
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onBulkUpdateApps(selectedAppIds, 'delete').then((ok) => {
                          if (ok) {
                            showToast(`Deleted ${selectedAppIds.length} app(s)`);
                            setSelectedAppIds([]);
                          }
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[10px] font-extrabold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Items List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredApps.map((item) => {
                const isVip = (item.badgeText || '').toUpperCase().includes('VIP');
                const srvCount = Math.max(
                  1,
                  Array.isArray(item.servers)
                    ? item.servers.filter((s) => s.url?.trim()).length
                    : 1
                );
                const opens = Number(appStats.totals?.[item.id]) || 0;
                const isAppSel = selectedAppIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl p-3.5 border flex flex-col gap-3 ${
                      isAppSel
                        ? 'ring-2 ring-amber-400/70 bg-[#1a150c] border-amber-400/60'
                        : item.enabled === false
                          ? 'bg-[#0e0d0c] border-white/8 opacity-65'
                          : isVip
                            ? 'bg-[#15110a] border-amber-500/35'
                            : 'bg-[#12100d] border-white/12'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isAppSel}
                        onChange={(e) =>
                          setSelectedAppIds((prev) =>
                            e.target.checked
                              ? [...prev, item.id]
                              : prev.filter((id) => id !== item.id)
                          )
                        }
                        className="accent-amber-400 w-3.5 h-3.5 shrink-0 cursor-pointer"
                      />
                      <AppLogoMark app={item} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-display text-sm font-extrabold text-white truncate">
                            {item.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                              isVip
                                ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white'
                                : 'bg-emerald-500 text-slate-950'
                            }`}
                          >
                            {item.badgeText || 'FREE'}
                          </span>
                          {opens > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 text-[9px] font-extrabold">
                              {opens} opens
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {item.category || 'Apps'} • {srvCount}{' '}
                          {srvCount === 1 ? 'Server' : 'Servers'} • Auto Hidden
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onMoveAppOrder(item.id, 'up')}
                        className="min-h-[30px] px-2 rounded-lg bg-white/8 text-slate-300 cursor-pointer"
                        title="Move Up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveAppOrder(item.id, 'down')}
                        className="min-h-[30px] px-2 rounded-lg bg-white/8 text-slate-300 cursor-pointer"
                        title="Move Down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = isVip ? 'FREE' : 'VIP';
                          onUpdateApp(item.id, {badgeText: next});
                          showToast(`${item.name} → ${next}`);
                        }}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                          isVip
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        <Crown className="w-3 h-3" />
                        {isVip ? 'Make FREE' : 'Make VIP'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateApp(item.id, {enabled: item.enabled === false})
                        }
                        className="min-h-[30px] px-2.5 rounded-lg bg-white/8 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {item.enabled === false ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3" />
                        )}
                        {item.enabled === false ? 'Show' : 'Hide'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditItem(item)}
                        className="min-h-[30px] px-2.5 rounded-lg bg-sky-500/18 text-sky-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDuplicateApp(item.id);
                          showToast('Duplicated!');
                        }}
                        className="min-h-[30px] px-2.5 rounded-lg bg-white/8 text-slate-300 text-[11px] font-bold cursor-pointer"
                        title="Duplicate"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteApp(item.id);
                          showToast('Item deleted.');
                        }}
                        className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/18 text-rose-200 text-[11px] font-bold cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== 4. ENTRY PAGE & BANNERS ==================== */}
        {tab === 'design' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  label: 'Brand Logo',
                  src: draft.storeLogoDataUrl || GENERATED_ASSETS.logoMark,
                  ref: logoInputRef,
                  onUpload: (u: string) => setDraft((d) => ({...d, storeLogoDataUrl: u})),
                },
                {
                  label: 'Entry Backdrop',
                  src: draft.entryBannerDataUrl || GENERATED_ASSETS.entryBackdrop,
                  ref: entryBannerInputRef,
                  onUpload: (u: string) => setDraft((d) => ({...d, entryBannerDataUrl: u})),
                },
                {
                  label: 'Hero Banner',
                  src: draft.heroBannerDataUrl || GENERATED_ASSETS.heroMain,
                  ref: heroBannerInputRef,
                  onUpload: (u: string) => setDraft((d) => ({...d, heroBannerDataUrl: u})),
                },
              ].map((b) => (
                <div
                  key={b.label}
                  className="rounded-2xl bg-[#13100b] border border-amber-500/25 p-3.5 space-y-2.5"
                >
                  <p className="text-xs font-extrabold text-amber-200">{b.label}</p>
                  <div className="w-full h-28 rounded-xl overflow-hidden bg-black/60 border border-white/10">
                    <img
                      src={b.src}
                      alt={b.label}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <input
                    ref={b.ref}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadImage(file, 960, b.onUpload);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => b.ref.current?.click()}
                    className="w-full min-h-[36px] rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 text-xs font-bold text-amber-200 cursor-pointer"
                  >
                    Upload {b.label}
                  </button>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-[#13100b] border border-amber-500/25 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Field
                label="App / Portal Name"
                value={draft.appName}
                onChange={(v) => setDraft((d) => ({...d, appName: v}))}
              />
              <Field
                label="Entry Headline"
                value={draft.entryTitle}
                onChange={(v) => setDraft((d) => ({...d, entryTitle: v}))}
              />
              <Field
                label="Entry Subtitle"
                value={draft.entrySubtitle}
                onChange={(v) => setDraft((d) => ({...d, entrySubtitle: v}))}
              />
              <Field
                label="Official Notice Text"
                value={draft.popupText}
                onChange={(v) => setDraft((d) => ({...d, popupText: v}))}
              />
              <Field
                label="Limited Offer Pill"
                value={draft.limitedOfferText || 'LIMITED OFFER'}
                onChange={(v) => setDraft((d) => ({...d, limitedOfferText: v}))}
              />
              <Field
                label="Refer & Earn Button Label"
                value={draft.referRewardText || 'Refer & Earn ₹50'}
                onChange={(v) => setDraft((d) => ({...d, referRewardText: v}))}
              />
              <Field
                label="Owner Name"
                value={draft.ownerName}
                onChange={(v) => setDraft((d) => ({...d, ownerName: v}))}
              />
              <Field
                label="Footer Text"
                value={draft.footerText}
                onChange={(v) => setDraft((d) => ({...d, footerText: v}))}
              />
              <div className="sm:col-span-2">
                <Field
                  label="Refer & Earn Details"
                  value={draft.referNote || ''}
                  onChange={(v) => setDraft((d) => ({...d, referNote: v}))}
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => handleSaveDraft('Entry Page & Banners saved!')}
                  className="min-h-[44px] px-6 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save Entry & Banners
                </button>
              </div>
            </div>

            {/* Carousel Slides */}
            <div className="rounded-2xl bg-[#13100b] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-extrabold text-amber-200">
                  Carousel Slides ({(draft.heroSlides || []).length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const next: HeroSlide = {
                      id: `slide_${Date.now()}`,
                      image: GENERATED_ASSETS.heroMain,
                      title: 'New Offer',
                      subtitle: 'Edit subtitle here',
                    };
                    setDraft((d) => ({
                      ...d,
                      heroSlides: [...(d.heroSlides || []), next],
                    }));
                  }}
                  className="min-h-[32px] px-3 rounded-full bg-amber-500/20 text-amber-200 text-xs font-bold cursor-pointer"
                >
                  + Add Slide
                </button>
              </div>

              {(draft.heroSlides || []).map((slide, idx) => (
                <div
                  key={slide.id}
                  className="rounded-xl bg-black/45 border border-white/10 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                >
                  <input
                    type="text"
                    value={slide.title}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        heroSlides: (d.heroSlides || []).map((s, i) =>
                          i === idx ? {...s, title: e.target.value} : s
                        ),
                      }))
                    }
                    placeholder="Title"
                    className="sm:col-span-4 min-h-[38px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs text-white outline-none"
                  />
                  <input
                    type="text"
                    value={slide.subtitle}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        heroSlides: (d.heroSlides || []).map((s, i) =>
                          i === idx ? {...s, subtitle: e.target.value} : s
                        ),
                      }))
                    }
                    placeholder="Subtitle"
                    className="sm:col-span-4 min-h-[38px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs text-white outline-none"
                  />
                  <input
                    type="text"
                    value={slide.image}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        heroSlides: (d.heroSlides || []).map((s, i) =>
                          i === idx ? {...s, image: e.target.value} : s
                        ),
                      }))
                    }
                    placeholder="Image URL"
                    className="sm:col-span-3 min-h-[38px] rounded-xl bg-black/60 border border-white/15 px-3 text-xs font-mono text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        heroSlides: (d.heroSlides || []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="sm:col-span-1 min-h-[38px] rounded-xl bg-rose-500/20 text-rose-200 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 5. VIP CONTROLS & PAYMENT ==================== */}
        {tab === 'vip' && (
          <div className="space-y-4">
            {/* Access Code & Payment QR */}
            <div className="rounded-2xl bg-[#13100b] border border-amber-500/35 p-4 space-y-4">
              <h2 className="font-display text-base font-extrabold text-amber-200 flex items-center gap-2">
                <Crown className="w-5 h-5 text-amber-400" />
                VIP Access & Payment QR Settings
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85">
                    Student Access Code
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft.accessCode}
                      onChange={(e) =>
                        setDraft((d) => ({...d, accessCode: e.target.value}))
                      }
                      className="flex-1 min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-sm font-mono font-bold text-amber-200 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          accessCode: generateRandomCode('KSL'),
                        }))
                      }
                      className="min-h-[42px] px-3 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs font-bold text-amber-200 cursor-pointer"
                    >
                      Random
                    </button>
                  </div>
                </div>

                <Field
                  label="Membership Fee (₹)"
                  value={draft.paymentAmount}
                  onChange={(v) => setDraft((d) => ({...d, paymentAmount: v}))}
                  placeholder="199"
                />
                <Field
                  label="UPI ID"
                  value={draft.upiId}
                  onChange={(v) => setDraft((d) => ({...d, upiId: v}))}
                  placeholder="yourname@upi"
                />
                <Field
                  label="UPI Payee Name"
                  value={draft.upiPayeeName}
                  onChange={(v) => setDraft((d) => ({...d, upiPayeeName: v}))}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <input
                  ref={qrInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      void handleUploadImage(file, 720, (u) =>
                        setDraft((d) => ({...d, paymentQrDataUrl: u}))
                      );
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => qrInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Custom Payment QR
                </button>
                {draft.paymentQrDataUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({...d, paymentQrDataUrl: ''}))}
                    className="min-h-[40px] px-3 rounded-xl bg-white/8 text-xs font-bold text-slate-300 cursor-pointer"
                  >
                    Use Auto UPI QR
                  </button>
                )}
              </div>
            </div>

            {/* Telegram & Links */}
            <div className="rounded-2xl bg-[#13100b] border border-sky-500/30 p-4 space-y-3.5">
              <h3 className="font-display text-sm font-extrabold text-sky-200 flex items-center gap-2">
                <Send className="w-4 h-4 text-sky-400" />
                Official Telegram & APK Links
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field
                  label="Official Telegram Channel URL"
                  value={draft.telegramLink}
                  onChange={(v) => setDraft((d) => ({...d, telegramLink: v}))}
                />
                <Field
                  label="Support Telegram URL"
                  value={draft.telegramSupportLink}
                  onChange={(v) =>
                    setDraft((d) => ({...d, telegramSupportLink: v}))
                  }
                />
                <Field
                  label="Scrolling Alert Text"
                  value={draft.telegramText}
                  onChange={(v) => setDraft((d) => ({...d, telegramText: v}))}
                />
                <Field
                  label="Custom APK / Web Download URL"
                  value={draft.webDownloadUrl || ''}
                  onChange={(v) => setDraft((d) => ({...d, webDownloadUrl: v}))}
                  placeholder="Optional APK link"
                />
              </div>
            </div>

            {/* Protection & Maintenance */}
            <div className="rounded-2xl bg-[#13100b] border border-rose-500/30 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-extrabold text-rose-200 flex items-center gap-2">
                  <ShieldBan className="w-4 h-4 text-rose-400" />
                  Maintenance Mode & Blocker
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    const next = !draft.maintenanceMode;
                    setDraft((d) => ({...d, maintenanceMode: next}));
                    onUpdateSettings({maintenanceMode: next});
                    showToast(next ? 'Maintenance ON (App OFF)' : 'App is LIVE!');
                  }}
                  className={`min-h-[36px] px-4 rounded-full text-xs font-extrabold cursor-pointer ${
                    draft.maintenanceMode
                      ? 'bg-rose-500 text-white'
                      : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                  }`}
                >
                  {draft.maintenanceMode ? 'ON (App OFF)' : 'OFF (App Live)'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field
                  label="Maintenance Title"
                  value={draft.maintenanceTitle || 'App Under Maintenance'}
                  onChange={(v) => setDraft((d) => ({...d, maintenanceTitle: v}))}
                />
                <Field
                  label="Expected Back (ETA)"
                  value={draft.maintenanceEta || ''}
                  onChange={(v) => setDraft((d) => ({...d, maintenanceEta: v}))}
                  placeholder="e.g. Today 8:00 PM"
                />
                <div className="sm:col-span-2">
                  <Field
                    label="Maintenance Message"
                    value={draft.maintenanceMessage || ''}
                    onChange={(v) =>
                      setDraft((d) => ({...d, maintenanceMessage: v}))
                    }
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveDraft('All VIP Controls saved!')}
                className="min-h-[44px] px-6 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Save All VIP Settings
              </button>
            </div>
          </div>
        )}

        {/* ==================== 6. SECURITY & BACKUP ==================== */}
        {tab === 'backup' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#13100b] border border-amber-500/30 p-4 space-y-3.5">
              <h2 className="font-display text-sm font-extrabold text-amber-200 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Admin Passcode Security
              </h2>
              <div className="flex flex-wrap gap-2.5">
                <input
                  type="text"
                  value={draft.adminCode}
                  onChange={(e) =>
                    setDraft((d) => ({...d, adminCode: e.target.value}))
                  }
                  className="flex-1 min-w-[200px] min-h-[42px] rounded-xl bg-black/60 border border-white/15 px-3 text-sm font-mono font-bold text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleSaveDraft('Admin passcode updated!')}
                  className="min-h-[42px] px-5 rounded-xl bg-amber-400 text-slate-950 font-display text-xs font-extrabold uppercase cursor-pointer"
                >
                  Update Passcode
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Last Synced:{' '}
                {lastSyncedAt ? formatShortDate(lastSyncedAt) : 'Just now'} • Mode:{' '}
                {isFirestoreAdmin
                  ? 'Cloud DB Live (Firestore)'
                  : syncMode === 'cloud'
                    ? 'Cloud Live'
                    : 'Connecting...'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#13100b] border border-white/12 p-4 space-y-3">
              <h3 className="font-display text-sm font-extrabold text-white">
                Backup & Restore
              </h3>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={exportJsonFile}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs font-bold text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download JSON Backup
                </button>
                <button
                  type="button"
                  onClick={exportMembersCsv}
                  className="min-h-[40px] px-4 rounded-xl bg-sky-500/20 border border-sky-400/40 text-xs font-bold text-sky-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Download Members CSV
                </button>
                <input
                  ref={backupInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const raw = await file.text();
                      const ok = await onImportBackup(raw);
                      showToast(ok ? 'Backup restored!' : 'Invalid JSON backup.');
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/14 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import JSON Backup
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-rose-950/35 border border-rose-500/40 p-4 space-y-3">
              <h3 className="font-display text-sm font-extrabold text-rose-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Danger Zone
              </h3>
              <div className="flex flex-wrap gap-2.5">
                {!confirmResetApps ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetApps(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-500/18 border border-amber-400/35 text-xs font-bold text-amber-200 cursor-pointer"
                  >
                    Reset Store Items to Default
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetApps();
                        setConfirmResetApps(false);
                        showToast('Default store items restored!');
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      Confirm Reset Items
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetApps(false)}
                      className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {!confirmFactory ? (
                  <button
                    type="button"
                    onClick={() => setConfirmFactory(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-rose-500/25 border border-rose-500/45 text-xs font-bold text-rose-200 cursor-pointer"
                  >
                    Factory Reset Entire App
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await onFactoryReset();
                        setConfirmFactory(false);
                        showToast('Factory reset complete!');
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Yes, Reset Everything
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmFactory(false)}
                      className="min-h-[40px] px-3 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Telegram Support:{' '}
                <a
                  href={normalizeTelegramUrl(settings.telegramLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-300 underline"
                >
                  {settings.telegramLink}
                </a>
              </p>
            </div>
          </div>
        )}

        {tab === 'analytics' && (
          <AdminAnalyticsTab
            settings={settings}
            apps={apps}
            submissions={submissions}
            appStats={appStats}
            activeMembers={activeMembers}
            onEditApp={(app) => {
              setTab('content');
              openEditItem(app);
            }}
          />
        )}

        {tab === 'health' && (
          <AdminHealthTab
            apps={apps}
            onScanLinks={
              onScanLinks ||
              (async () => ({
                results: [],
                checkedAt: new Date().toISOString(),
                error: 'Scanner unavailable',
              }))
            }
            onBulkDisableApps={(ids) =>
              onBulkUpdateApps
                ? onBulkUpdateApps(ids, 'disable')
                : Promise.resolve(false)
            }
            onForceAllProxy={() =>
              onBulkUpdateApps
                ? onBulkUpdateApps(
                    apps.map((a) => a.id),
                    'forceProxy'
                  )
                : Promise.resolve(false)
            }
            onEditApp={(app) => {
              setTab('content');
              openEditItem(app);
            }}
          />
        )}

        {tab === 'broadcast' && (
          <AdminBroadcastTab
            settings={settings}
            onUpdateSettings={(patch) => {
              onUpdateSettings(patch);
              setDraft((d) => ({...d, ...patch}));
              showToast('Broadcast settings saved!');
            }}
          />
        )}

        {tab === 'audit' && (
          <AdminAuditTab
            logs={auditLogs}
            onClearLogs={onClearAuditLogs || (async () => undefined)}
          />
        )}
      </main>

      <AdminCommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        apps={apps}
        submissions={submissions}
        maintenanceMode={Boolean(settings.maintenanceMode)}
        onJumpTab={(t) => setTab(t as AdminTab)}
        onEditApp={(app) => {
          setTab('content');
          openEditItem(app);
        }}
        onApprovePending={() => {
          void onBulkApprovePending().then((ok) =>
            showToast(
              ok
                ? 'Approved all pending members'
                : getLastCloudError() || 'Approve failed. Please retry.'
            )
          );
        }}
        onToggleMaintenance={() => {
          const next = !settings.maintenanceMode;
          onUpdateSettings({maintenanceMode: next});
          setDraft((d) => ({...d, maintenanceMode: next}));
          showToast(next ? 'Maintenance ON' : 'Maintenance OFF');
        }}
        onRunHealthScan={() => setTab('health')}
      />

      {/* Screenshot Zoom Lightbox */}
      {zoomScreenshot && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomScreenshot(null)}
        >
          <button
            type="button"
            onClick={() => setZoomScreenshot(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/12 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomScreenshot}
            alt="Payment screenshot"
            className="max-w-full max-h-[85dvh] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] rounded-full bg-emerald-950/95 border border-emerald-400/55 px-5 py-2.5 text-xs font-extrabold text-emerald-100 shadow-2xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const Field: React.FC<FieldProps> = ({label, value, onChange, placeholder}) => (
  <label className="block">
    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-amber-300/85 mb-1">
      {label}
    </span>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full min-h-[42px] rounded-xl bg-black/60 border border-white/15 focus:border-amber-400 px-3 text-xs font-semibold text-white placeholder:text-slate-500 outline-none"
    />
  </label>
);
