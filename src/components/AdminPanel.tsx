import React, {useEffect, useRef, useState} from 'react';
import {
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {SyncMode} from '../store/useEduNovaStore';
import {
  AppItem,
  ApprovalStatus,
  EduNovaSettings,
  PaymentSubmission,
} from '../types';
import {
  formatShortDate,
  normalizeTelegramUrl,
  readAndCompressImage,
} from '../utils/image';
import {describeMediaKind} from '../utils/media';
import {AppLogoMark} from './AppLogoMark';

interface AdminPanelProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  submissions: PaymentSubmission[];
  syncMode: SyncMode;
  onRefresh: () => Promise<unknown> | void;
  onManualApprove: (name: string, phone: string) => Promise<void>;
  onExportBackup: () => string;
  onImportBackup: (raw: string) => Promise<boolean>;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<EduNovaSettings>) => void;
  onUpdateApp: (id: string, patch: Partial<AppItem>) => void;
  onAddApp: (app: Omit<AppItem, 'id'>) => void;
  onDeleteApp: (id: string) => void;
  onResetApps: () => void;
  onUpdateSubmissionStatus: (id: string, status: ApprovalStatus) => void;
  onDeleteSubmission: (id: string) => void;
}

type AdminTab = 'approvals' | 'apps' | 'settings';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  settings,
  apps,
  submissions,
  syncMode,
  onRefresh,
  onManualApprove,
  onExportBackup,
  onImportBackup,
  onClose,
  onUpdateSettings,
  onUpdateApp,
  onAddApp,
  onDeleteApp,
  onResetApps,
  onUpdateSubmissionStatus,
  onDeleteSubmission,
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [toast, setToast] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Manual quick-approve draft
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');

  // Add new app draft
  const [newAppName, setNewAppName] = useState('');
  const [newAppUrl, setNewAppUrl] = useState('');
  const [newAppLogo, setNewAppLogo] = useState<string | undefined>(undefined);

  // Settings form draft
  const [draft, setDraft] = useState<EduNovaSettings>(settings);

  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const storeLogoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const newAppLogoInputRef = useRef<HTMLInputElement | null>(null);
  const importBackupRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  // Auto-refresh incoming requests every 5 seconds while Admin Panel is open
  useEffect(() => {
    if (!authenticated) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [authenticated, onRefresh]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      showToast('Requests refreshed.');
    } finally {
      window.setTimeout(() => setRefreshing(false), 350);
    }
  };

  const handleQuickApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = manualPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      showToast('Enter a valid 10-digit mobile number.');
      return;
    }
    await onManualApprove(manualName.trim() || 'Student', manualPhone.trim());
    setManualName('');
    setManualPhone('');
    showToast('Student approved successfully.');
  };

  const handleExport = () => {
    const raw = onExportBackup();
    const blob = new Blob([raw], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `khatu_shyam_learning_backup_${new Date().toISOString().slice(0, 10)}.json`;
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
      showToast(ok ? 'Backup restored successfully.' : 'Invalid backup JSON file.');
    } catch {
      showToast('Failed to read backup file.');
    }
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

  const handleImageUpload = async (
    file: File | undefined,
    onDone: (dataUrl: string) => void,
    maxDim = 640
  ) => {
    if (!file) return;
    try {
      const compressed = await readAndCompressImage(file, maxDim, 0.72, false);
      onDone(compressed);
    } catch {
      showToast('Could not read the selected image.');
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(draft);
    showToast('Settings saved successfully.');
  };

  const handleCreateApp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppName.trim() || !newAppUrl.trim()) {
      showToast('Enter both app name and link.');
      return;
    }
    onAddApp({
      name: newAppName.trim().toUpperCase(),
      url: newAppUrl.trim(),
      openType: 'webview',
      useProxy: true,
      badgeText: 'VIP',
      iconKey: 'custom',
      logoDataUrl: newAppLogo,
    });
    setNewAppName('');
    setNewAppUrl('');
    setNewAppLogo(undefined);
    showToast('New app added to store.');
  };

  const pendingCount = submissions.filter((s) => s.status === 'pending').length;

  // Admin Login Gate
  if (!authenticated) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Admin Login"
      >
        <div className="w-full max-w-sm nova-store-card rounded-3xl p-6 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin login"
            className="absolute top-4 right-4 min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center mb-4">
            <ShieldCheck className="w-6 h-6 text-amber-300" />
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white uppercase">
            Admin Login
          </h2>
          <p className="text-xs text-amber-100/75 mt-1">
            Enter admin access code to manage approvals, apps, QR & links.
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="Admin access code"
                autoFocus
                className="w-full h-12 rounded-xl bg-[#090d1a] border border-sky-400/35 pl-10 pr-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400"
              />
            </div>
            {authError && (
              <p className="text-xs text-rose-400 font-medium">{authError}</p>
            )}
            <button
              type="submit"
              className="w-full h-12 rounded-full nova-open-btn text-white text-sm font-bold uppercase tracking-wider cursor-pointer"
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
      className="fixed inset-0 z-50 bg-[#050812] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Panel"
    >
      {/* Top Bar */}
      <header className="shrink-0 bg-[#091022] nova-header-divider px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-extrabold text-white uppercase truncate flex items-center gap-1.5">
              <span className="truncate">{settings.appName} Admin Panel</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-label="Verified" />
            </h2>
            <p className="text-[11px] text-sky-300/80">
              Manage approvals, app links, open types, logos, checkmark & Telegram
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
          Close
        </button>
      </header>

      {/* Tabs */}
      <div className="shrink-0 bg-[#080d1c] border-b border-slate-800 px-4 py-2.5">
        <div className="max-w-5xl mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className={`min-h-[42px] rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'approvals'
                ? 'bg-amber-500/25 border border-amber-400/55 text-amber-200'
                : 'bg-white/5 border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            Approvals {pendingCount > 0 ? `(${pendingCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('apps')}
            className={`min-h-[42px] rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'apps'
                ? 'bg-amber-500/25 border border-amber-400/55 text-amber-200'
                : 'bg-white/5 border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            Apps ({apps.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(settings);
              setTab('settings');
            }}
            className={`min-h-[42px] rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'settings'
                ? 'bg-amber-500/25 border border-amber-400/55 text-amber-200'
                : 'bg-white/5 border border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            QR & Settings
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5 nova-canvas-bg">
        <div className="max-w-5xl mx-auto space-y-5">
          {toast && (
            <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/90 px-4 py-2.5 text-xs font-semibold text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              {toast}
            </div>
          )}

          {/* TAB 1: APPROVALS */}
          {tab === 'approvals' && (
            <section className="space-y-4">
              {/* Sync Mode Banner */}
              <div
                className={`rounded-2xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  syncMode === 'cloud'
                    ? 'border-emerald-400/45 bg-emerald-950/60 text-emerald-100'
                    : 'border-amber-400/40 bg-amber-950/45 text-amber-100'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-bold">
                    {syncMode === 'cloud'
                      ? 'Cloud Sync Active — All Devices Connected'
                      : 'Local-Only Mode (Connect Redis on Vercel for Cross-Device Sync)'}
                  </p>
                  <p className="opacity-85 mt-0.5 leading-relaxed">
                    {syncMode === 'cloud'
                      ? 'New apps added here appear live on student phones, and submitted payment requests appear here automatically.'
                      : 'On Vercel, open your project → Storage → Create Free Upstash Redis / KV → Connect to Project → Redeploy. Once connected, every app edit and student request syncs across all devices automatically.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const studentUrl = `${window.location.origin}/`;
                      void navigator.clipboard?.writeText(studentUrl);
                      showToast(`Student link copied: ${studentUrl}`);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 font-bold whitespace-nowrap cursor-pointer"
                  >
                    Copy Student Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const adminUrl = `${window.location.origin}/admin`;
                      void navigator.clipboard?.writeText(adminUrl);
                      showToast(`Admin link copied: ${adminUrl}`);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold whitespace-nowrap cursor-pointer"
                  >
                    Copy Admin Link
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleManualRefresh()}
                    disabled={refreshing}
                    className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </div>

              {/* Manual Quick Approve by Mobile Number */}
              <form
                onSubmit={(e) => void handleQuickApprove(e)}
                className="rounded-2xl border border-sky-400/30 bg-[#091224] p-4 space-y-3"
              >
                <h4 className="font-display text-sm font-bold text-white flex items-center gap-2 uppercase">
                  <UserPlus className="w-4 h-4 text-sky-300" />
                  Quick Approve Student by Number
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Student name"
                    className="h-10 rounded-xl bg-[#060914] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="tel"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="h-10 rounded-xl bg-[#060914] border border-slate-700 px-3 text-sm text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    Approve Instantly
                  </button>
                </div>
              </form>

              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-white">
                  Student Payment Requests
                </h3>
                <span className="text-xs text-slate-300 tabular-nums">
                  Total: {submissions.length} · Pending: {pendingCount}
                </span>
              </div>

              {submissions.length === 0 ? (
                <div className="nova-store-card rounded-2xl p-8 text-center">
                  <p className="text-sm font-semibold text-amber-100">
                    No payment requests yet.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    When a user enters the access code and submits a screenshot, it appears here for approval.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="nova-store-card rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3.5">
                        {sub.screenshotDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewImg(sub.screenshotDataUrl)}
                            className="w-20 h-20 rounded-xl overflow-hidden border border-amber-400/40 shrink-0 cursor-pointer hover:opacity-90"
                            title="Click to enlarge screenshot"
                          >
                            <img
                              src={sub.screenshotDataUrl}
                              alt={`Proof from ${sub.name}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : (
                          <div className="w-20 h-20 rounded-xl bg-white/5 border border-amber-400/30 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-7 h-7 text-amber-300/60" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-white truncate">{sub.name}</h4>
                          <p className="text-xs text-sky-300 font-mono tabular-nums mt-0.5">
                            {sub.phone}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">
                            {formatShortDate(sub.submittedAt)}
                          </p>
                          <p className="text-xs mt-1.5 font-semibold">
                            Status:{' '}
                            <span
                              className={
                                sub.status === 'approved'
                                  ? 'text-emerald-400'
                                  : sub.status === 'rejected'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                              }
                            >
                              {sub.status.toUpperCase()}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-amber-500/20">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSubmissionStatus(sub.id, 'approved');
                            showToast(`Approved ${sub.name}. App Store unlocked.`);
                          }}
                          className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSubmissionStatus(sub.id, 'rejected');
                            showToast(`Rejected ${sub.name}.`);
                          }}
                          className="flex-1 min-h-[40px] rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteSubmission(sub.id);
                            showToast('Request deleted.');
                          }}
                          aria-label={`Delete ${sub.name}`}
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-rose-600/40 text-slate-200 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: APPS MANAGER */}
          {tab === 'apps' && (
            <section className="space-y-6">
              {/* Add New App Card */}
              <form
                onSubmit={handleCreateApp}
                className="rounded-2xl border border-sky-400/35 bg-[#091224] p-4 sm:p-5 space-y-4"
              >
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-sky-300" />
                  Add New App to Store
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    value={newAppName}
                    onChange={(e) => setNewAppName(e.target.value)}
                    placeholder="App name (e.g. ALLEN)"
                    className="h-11 rounded-xl bg-[#060914] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    value={newAppUrl}
                    onChange={(e) => setNewAppUrl(e.target.value)}
                    placeholder="Hidden link (Site, YouTube, Drive, MP4)"
                    className="h-11 rounded-xl bg-[#060914] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                  />
                  <div className="h-11 rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-3 text-xs font-semibold text-emerald-200 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="truncate">Always Hidden + Top Popup</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      ref={newAppLogoInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleImageUpload(
                          e.target.files?.[0],
                          (url) => setNewAppLogo(url),
                          256
                        );
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => newAppLogoInputRef.current?.click()}
                      className="flex-1 h-11 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-amber-300" />
                      {newAppLogo ? 'Logo Set' : 'Upload Logo'}
                    </button>
                    <button
                      type="submit"
                      className="h-11 px-4 rounded-xl nova-open-btn text-xs font-bold text-white uppercase cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-300/80">
                    Supports Websites (Hidden Proxy / Direct), YouTube videos &amp; playlists, Vimeo, Dailymotion, Loom, Streamable, Facebook/Instagram videos, Drive files &amp; folders, Dropbox, Docs/Office/PDFs, Images, Audio, MP4, and HLS (.m3u8).
                  </p>
                  {newAppUrl.trim() && (
                    <span className="text-[11px] font-bold text-emerald-300 whitespace-nowrap shrink-0">
                      Detected: {describeMediaKind(newAppUrl)}
                    </span>
                  )}
                </div>
              </form>

              {/* Edit Existing Apps */}
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-white">
                  Edit Store Apps
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onResetApps();
                    showToast('Apps reset to default list.');
                  }}
                  className="text-xs font-semibold text-sky-300 hover:text-sky-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {apps.map((app) => (
                  <AppEditorRow
                    key={app.id}
                    app={app}
                    onUpdate={(patch) => {
                      onUpdateApp(app.id, patch);
                      showToast(`Updated ${patch.name ?? app.name}.`);
                    }}
                    onDelete={() => {
                      onDeleteApp(app.id);
                      showToast(`Deleted ${app.name}.`);
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* TAB 3: QR & SETTINGS */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {/* Uploads Row: Payment QR, Store Logo, Hero Banner */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Payment QR Upload */}
                <div className="nova-store-card rounded-2xl p-4 flex flex-col items-center text-center gap-3">
                  <h4 className="font-display text-sm font-bold text-white uppercase">
                    Payment QR Code
                  </h4>
                  <div className="w-32 h-32 rounded-xl bg-white p-2 flex items-center justify-center overflow-hidden">
                    {draft.paymentQrDataUrl ? (
                      <img
                        src={draft.paymentQrDataUrl}
                        alt="Uploaded QR"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-600 font-semibold px-2">
                        Using Auto UPI QR ({draft.upiId})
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
                  <div className="flex gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => qrInputRef.current?.click()}
                      className="flex-1 min-h-[40px] rounded-xl nova-open-btn text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Upload QR
                    </button>
                    {draft.paymentQrDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({...d, paymentQrDataUrl: undefined}))
                        }
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 text-rose-300 flex items-center justify-center cursor-pointer"
                        title="Remove custom QR"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Store Logo Upload */}
                <div className="nova-store-card rounded-2xl p-4 flex flex-col items-center text-center gap-3">
                  <h4 className="font-display text-sm font-bold text-white uppercase">
                    Store Brand Logo
                  </h4>
                  <div className="w-32 h-32 rounded-2xl bg-[#050d24] ring-1 ring-amber-400/50 flex items-center justify-center overflow-hidden">
                    <img
                      src={draft.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
                      alt="Store Brand Logo"
                      className="w-full h-full object-cover"
                    />
                  </div>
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
                  <div className="flex gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => storeLogoInputRef.current?.click()}
                      className="flex-1 min-h-[40px] rounded-xl nova-open-btn text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Upload Logo
                    </button>
                    {draft.storeLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({...d, storeLogoDataUrl: undefined}))
                        }
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Custom Hero Banner Upload */}
                <div className="nova-store-card rounded-2xl p-4 flex flex-col items-center text-center gap-3">
                  <h4 className="font-display text-sm font-bold text-white uppercase">
                    Banner Image
                  </h4>
                  <div className="w-full h-32 rounded-xl bg-[#070b18] border border-sky-400/30 flex items-center justify-center overflow-hidden">
                    {draft.heroBannerDataUrl ? (
                      <img
                        src={draft.heroBannerDataUrl}
                        alt="Uploaded Banner"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-sky-200/80 font-semibold px-3">
                        Using Default Cosmic Banner
                      </span>
                    )}
                  </div>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleImageUpload(
                        e.target.files?.[0],
                        (url) => setDraft((d) => ({...d, heroBannerDataUrl: url})),
                        960
                      );
                      e.target.value = '';
                    }}
                  />
                  <div className="flex gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => bannerInputRef.current?.click()}
                      className="flex-1 min-h-[40px] rounded-xl nova-open-btn text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Upload Banner
                    </button>
                    {draft.heroBannerDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({...d, heroBannerDataUrl: undefined}))
                        }
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Checkmark & Display Toggles */}
              <div className="rounded-2xl border border-emerald-400/35 bg-[#071a18]/80 p-4 sm:p-5 space-y-3">
                <h4 className="font-display text-sm font-bold text-white uppercase flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Checkmark & Visibility Options
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={draft.showPopupCheckmark}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        showPopupCheckmark: !d.showPopupCheckmark,
                      }))
                    }
                    className={`min-h-[52px] rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      draft.showPopupCheckmark
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-50'
                        : 'bg-[#060914]/70 border-slate-700 text-slate-300'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition-colors ${
                        draft.showPopupCheckmark
                          ? 'bg-emerald-500 border-emerald-400 text-white'
                          : 'bg-transparent border-slate-500'
                      }`}
                    >
                      {draft.showPopupCheckmark && <Check className="w-4 h-4" strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">
                        Top Popup Checkmark
                      </p>
                      <p className="text-[11px] opacity-75">
                        Show green checkmark before popup text
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={draft.showTelegramStrip}
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        showTelegramStrip: !d.showTelegramStrip,
                      }))
                    }
                    className={`min-h-[52px] rounded-xl border px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      draft.showTelegramStrip
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-50'
                        : 'bg-[#060914]/70 border-slate-700 text-slate-300'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 transition-colors ${
                        draft.showTelegramStrip
                          ? 'bg-sky-500 border-sky-400 text-white'
                          : 'bg-transparent border-slate-500'
                      }`}
                    >
                      {draft.showTelegramStrip && <Check className="w-4 h-4" strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">
                        Telegram Join Banner
                      </p>
                      <p className="text-[11px] opacity-75">
                        Show scrolling Telegram strip in store
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Telegram Links Section */}
              <div className="rounded-2xl border border-cyan-400/35 bg-[#071624] p-4 sm:p-5 space-y-4">
                <h4 className="font-display text-sm font-bold text-white uppercase flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-300" />
                  Telegram Links (@username, t.me/... or Full URL)
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-amber-100/85 mb-1.5 tracking-wide">
                      Telegram Channel Link
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={draft.telegramLink}
                        onChange={(e) =>
                          setDraft((d) => ({...d, telegramLink: e.target.value}))
                        }
                        placeholder="https://t.me/your_channel or @your_channel"
                        className="flex-1 min-w-0 h-11 rounded-xl bg-[#060914] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                      />
                      <a
                        href={normalizeTelegramUrl(draft.telegramLink)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-11 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center gap-1 shrink-0"
                        title="Test Telegram Channel link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-amber-100/85 mb-1.5 tracking-wide">
                      Telegram Support Link
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={draft.telegramSupportLink}
                        onChange={(e) =>
                          setDraft((d) => ({...d, telegramSupportLink: e.target.value}))
                        }
                        placeholder="https://t.me/your_support or @your_support"
                        className="flex-1 min-w-0 h-11 rounded-xl bg-[#060914] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                      />
                      <a
                        href={normalizeTelegramUrl(
                          draft.telegramSupportLink || draft.telegramLink
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-11 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-200 text-xs font-bold flex items-center gap-1 shrink-0"
                        title="Test Telegram Support link"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open
                      </a>
                    </div>
                  </div>
                </div>
                <Field
                  label="Telegram Marquee Text"
                  value={draft.telegramText}
                  onChange={(v) => setDraft((d) => ({...d, telegramText: v}))}
                />
              </div>

              {/* Text Fields */}
              <div className="rounded-2xl border border-sky-400/30 bg-[#091224] p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  label="App Name"
                  value={draft.appName}
                  onChange={(v) => setDraft((d) => ({...d, appName: v}))}
                />
                <Field
                  label="Top Popup Text"
                  value={draft.popupText}
                  onChange={(v) => setDraft((d) => ({...d, popupText: v}))}
                />
                <Field
                  label="UPI ID (Auto QR)"
                  value={draft.upiId}
                  onChange={(v) => setDraft((d) => ({...d, upiId: v}))}
                />
                <Field
                  label="Payment Amount (₹)"
                  value={draft.paymentAmount}
                  onChange={(v) => setDraft((d) => ({...d, paymentAmount: v}))}
                />
                <Field
                  label="Student Access Code"
                  value={draft.accessCode}
                  onChange={(v) => setDraft((d) => ({...d, accessCode: v}))}
                />
                <Field
                  label="Admin Login Code"
                  value={draft.adminCode}
                  onChange={(v) => setDraft((d) => ({...d, adminCode: v}))}
                />
                <Field
                  label="Web / APK Download URL (Optional)"
                  value={draft.webDownloadUrl ?? ''}
                  onChange={(v) => setDraft((d) => ({...d, webDownloadUrl: v}))}
                  placeholder="https://example.com/khatushyamlearning.apk"
                />
                <Field
                  label="Owner Display Name"
                  value={draft.ownerName}
                  onChange={(v) => setDraft((d) => ({...d, ownerName: v}))}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[48px] px-8 rounded-full nova-open-btn text-white text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Save All Settings
                </button>

                <button
                  type="button"
                  onClick={handleExport}
                  className="min-h-[48px] px-5 rounded-full border border-sky-400/40 bg-sky-500/12 hover:bg-sky-500/22 text-sky-200 text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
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
                  className="min-h-[48px] px-5 rounded-full border border-amber-400/40 bg-amber-500/12 hover:bg-amber-500/22 text-amber-200 text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import Backup
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Screenshot Full-Size Preview */}
      {previewImg && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreviewImg(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImg(null)}
            aria-label="Close preview"
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={previewImg}
            alt="Payment screenshot preview"
            className="max-w-full max-h-[85vh] rounded-2xl border border-amber-400/40 object-contain"
          />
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
  <div>
    <label className="block text-xs font-semibold text-amber-100/85 mb-1.5 tracking-wide">
      {label}
    </label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-11 rounded-xl bg-[#060914] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
    />
  </div>
);

interface AppEditorRowProps {
  app: AppItem;
  onUpdate: (patch: Partial<AppItem>) => void;
  onDelete: () => void;
}

const AppEditorRow: React.FC<AppEditorRowProps> = ({app, onUpdate, onDelete}) => {
  const [name, setName] = useState(app.name);
  const [url, setUrl] = useState(app.url);
  const [useProxy, setUseProxy] = useState<boolean>(app.useProxy !== false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setName(app.name);
    setUrl(app.url);
    setUseProxy(app.useProxy !== false);
  }, [app.name, app.url, app.useProxy]);

  return (
    <div className="nova-store-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-3">
        <AppLogoMark app={app} size="sm" />
        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="App name"
            className="w-full h-10 rounded-lg bg-[#060914] border border-slate-700 px-3 text-sm font-bold text-white uppercase focus:outline-none focus:border-amber-400"
          />
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${app.name}`}
          className="min-w-[40px] min-h-[40px] rounded-lg bg-white/10 hover:bg-rose-600/40 text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      <input
        type="text"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Hidden target link (https://...)"
        aria-label="Hidden target link"
        className="w-full h-10 rounded-lg bg-[#060914] border border-slate-700 px-3 text-xs text-sky-200 focus:outline-none focus:border-amber-400"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setUseProxy((p) => !p)}
          title={
            useProxy
              ? 'Server-side Hidden Proxy enabled on Vercel'
              : 'Direct Hidden Embed (better for login portals)'
          }
          className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            useProxy
              ? 'bg-emerald-950/55 border border-emerald-500/45 text-emerald-200'
              : 'bg-sky-950/45 border border-sky-400/40 text-sky-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          {useProxy ? 'Hidden Proxy' : 'Direct Hidden'}
        </button>

        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            void readAndCompressImage(file, 256, 0.78, false).then((logoDataUrl) => {
              onUpdate({logoDataUrl});
            });
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => logoInputRef.current?.click()}
          className="min-h-[38px] px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Logo
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdate({
              name: name.trim().toUpperCase(),
              url: url.trim(),
              openType: 'webview',
              useProxy,
            })
          }
          className="min-h-[38px] px-3.5 rounded-lg nova-open-btn text-white text-xs font-bold uppercase cursor-pointer"
        >
          Save
        </button>
      </div>
    </div>
  );
};
