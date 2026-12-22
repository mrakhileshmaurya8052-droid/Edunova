import React, {useEffect, useState} from 'react';
import {CheckCircle2} from 'lucide-react';
import {AdminPanel} from './components/AdminPanel';
import {AppStoreView} from './components/AppStoreView';
import {DownloadModal} from './components/DownloadModal';
import {KeyGateModal} from './components/KeyGateModal';
import {WebViewModal} from './components/WebViewModal';
import {usePWAInstall} from './hooks/usePWAInstall';
import {useEduNovaStore} from './store/useEduNovaStore';
import {AppItem} from './types';
import {
  consumePendingAppId,
  formatRemainingTime,
  isUnlocked,
  isValidKey,
  saveUnlock,
} from './utils/keyAccess';

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return path === '/admin' || hash === 'admin' || params.get('admin') === '1';
}

export default function App() {
  const {
    settings,
    apps,
    submissions,
    storageWarning,
    syncMode,
    manualApproveByPhone,
    updateSubmissionStatus,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    deleteApp,
    resetAppsToDefault,
    refreshFromStorage,
    exportBackupJson,
    importBackupJson,
  } = useEduNovaStore();

  const {isInstallable, install} = usePWAInstall();
  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() => isAdminRoute());
  const [showDownload, setShowDownload] = useState(false);
  const [activeWebViewApp, setActiveWebViewApp] = useState<AppItem | null>(null);
  const [lockedApp, setLockedApp] = useState<AppItem | null>(null);
  const [unlockNotice, setUnlockNotice] = useState<string | null>(null);

  useEffect(() => {
    const syncRoute = () => setOnAdminRoute(isAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Sync browser tab title when admin changes the app name
  useEffect(() => {
    document.title = onAdminRoute
      ? `${settings.appName} — Admin Panel`
      : `${settings.appName} — Study App Store`;
  }, [settings.appName, onAdminRoute]);

  // Auto-unlock handler when redirected back from VIP Key Generator Link (?unlock=KEY or ?key=KEY)
  useEffect(() => {
    if (onAdminRoute || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const incomingKey = params.get('unlock') || params.get('key');
    if (!incomingKey) return;

    if (!isValidKey(incomingKey, settings)) {
      // Wait for cloud settings if still checking
      if (syncMode === 'checking') return;
      setUnlockNotice('Invalid or expired verification key link.');
      window.setTimeout(() => setUnlockNotice(null), 4000);
      try {
        window.history.replaceState({}, '', window.location.pathname || '/');
      } catch {
        // Ignore history error
      }
      return;
    }

    const pendingId = consumePendingAppId();
    const hours = Math.max(1, Number(settings.keyDurationHours) || 48);
    const expiresAt = saveUnlock(
      settings.keyScope || 'global',
      hours,
      pendingId || undefined
    );

    try {
      window.history.replaceState({}, '', window.location.pathname || '/');
    } catch {
      // Ignore history error
    }

    setUnlockNotice(`Access Unlocked! (${formatRemainingTime(expiresAt)})`);
    window.setTimeout(() => setUnlockNotice(null), 4000);

    if (pendingId) {
      const targetApp = apps.find((a) => a.id === pendingId);
      if (targetApp) {
        setActiveWebViewApp(targetApp);
      }
    }
  }, [settings, apps, syncMode, onAdminRoute]);

  const handleExitAdmin = () => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      window.location.hash = '';
    }
    setOnAdminRoute(false);
  };

  if (onAdminRoute) {
    return (
      <AdminPanel
        settings={settings}
        apps={apps}
        submissions={submissions}
        syncMode={syncMode}
        onRefresh={refreshFromStorage}
        onManualApprove={manualApproveByPhone}
        onExportBackup={exportBackupJson}
        onImportBackup={importBackupJson}
        onClose={handleExitAdmin}
        onUpdateSettings={updateSettings}
        onUpdateApp={updateApp}
        onAddApp={addApp}
        onDeleteApp={deleteApp}
        onResetApps={resetAppsToDefault}
        onUpdateSubmissionStatus={updateSubmissionStatus}
        onDeleteSubmission={deleteSubmission}
      />
    );
  }

  const handleOpenApp = (app: AppItem) => {
    // If Key System is enabled and this device is not unlocked yet, open the matching VIP Key Gate
    if (settings.keySystemEnabled && !isUnlocked(settings, app.id)) {
      setLockedApp(app);
      return;
    }
    setActiveWebViewApp(app);
  };

  const handleWatchKeyTutorial = (tutorialUrl: string) => {
    const tutorialApp: AppItem = {
      id: 'ksl-key-tutorial',
      name: 'KEY GUIDE VIDEO',
      url: tutorialUrl,
      openType: 'webview',
      useProxy: false,
      badgeText: 'GUIDE',
      iconKey: 'custom',
    };
    setLockedApp(null);
    setActiveWebViewApp(tutorialApp);
  };

  const handleDownloadClick = () => {
    const hasCustomApk = Boolean(settings.webDownloadUrl && settings.webDownloadUrl.trim());
    if (isInstallable && !hasCustomApk) {
      void install().then((installed) => {
        if (!installed) setShowDownload(true);
      });
      return;
    }
    setShowDownload(true);
  };

  return (
    <>
      <AppStoreView
        settings={settings}
        apps={apps}
        onOpenApp={handleOpenApp}
        onOpenDownload={handleDownloadClick}
      />

      {unlockNotice && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[80] max-w-sm w-[calc(100%-32px)] rounded-2xl bg-emerald-950/95 border border-emerald-400/60 px-4 py-2.5 text-xs font-bold text-emerald-100 shadow-2xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{unlockNotice}</span>
        </div>
      )}

      {storageWarning && (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[calc(100%-32px)] rounded-2xl bg-amber-950/95 border border-amber-400/55 px-4 py-2.5 text-xs font-medium text-amber-100 shadow-xl"
        >
          {storageWarning}
        </div>
      )}

      {lockedApp && (
        <KeyGateModal
          app={lockedApp}
          settings={settings}
          onUnlocked={(expiresAt, viaVip) => {
            const target = lockedApp;
            setLockedApp(null);
            setUnlockNotice(
              viaVip
                ? `VIP Key Verified! App Unlocked (${formatRemainingTime(expiresAt)})`
                : `Access Unlocked! (${formatRemainingTime(expiresAt)})`
            );
            window.setTimeout(() => setUnlockNotice(null), 4000);
            setActiveWebViewApp(target);
          }}
          onWatchTutorial={handleWatchKeyTutorial}
          onClose={() => setLockedApp(null)}
        />
      )}

      {activeWebViewApp && (
        <WebViewModal
          app={activeWebViewApp}
          settings={settings}
          syncMode={syncMode}
          onClose={() => setActiveWebViewApp(null)}
        />
      )}

      {showDownload && (
        <DownloadModal
          settings={settings}
          onClose={() => setShowDownload(false)}
        />
      )}
    </>
  );
}
