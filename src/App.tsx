import React, {useEffect, useMemo, useState} from 'react';
import {CheckCircle2} from 'lucide-react';
import {AccessGateView} from './components/AccessGateView';
import {AdminPanel} from './components/AdminPanel';
import {AppStoreView} from './components/AppStoreView';
import {DemoModal} from './components/DemoModal';
import {DownloadModal} from './components/DownloadModal';
import {KeyGateModal} from './components/KeyGateModal';
import {MaintenanceView} from './components/MaintenanceView';
import {PaymentView} from './components/PaymentView';
import {PendingApprovalView} from './components/PendingApprovalView';
import {ReferModal} from './components/ReferModal';
import {ServerPickerModal} from './components/ServerPickerModal';
import {StatusCheckModal} from './components/StatusCheckModal';
import {WebViewModal} from './components/WebViewModal';
import {usePWAInstall} from './hooks/usePWAInstall';
import {useEduNovaStore} from './store/useEduNovaStore';
import {AppItem, ServerLink} from './types';
import {checkSubmissionAccess, getDeviceProfile} from './utils/deviceLock';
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
    session,
    currentSubmission,
    activeMembers,
    storageWarning,
    syncMode,
    unlockAccess,
    logoutSession,
    submitPayment,
    updateSubmission,
    bindCurrentDevice,
    manualApproveByPhone,
    resetSubmission,
    selectSubmission,
    updateSubmissionStatus,
    resetDeviceLock,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    duplicateApp,
    moveAppOrder,
    deleteApp,
    resetAppsToDefault,
    factoryResetAll,
    refreshFromStorage,
    getFreshSubmissions,
    exportBackupJson,
    importBackupJson,
  } = useEduNovaStore();

  const {isInstallable, install} = usePWAInstall();
  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() => isAdminRoute());
  const [showDownload, setShowDownload] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [showReferModal, setShowReferModal] = useState(false);
  const [serverPickerApp, setServerPickerApp] = useState<AppItem | null>(null);
  const [activeViewer, setActiveViewer] = useState<{
    app: AppItem;
    server?: ServerLink | null;
  } | null>(null);
  const [lockedApp, setLockedApp] = useState<AppItem | null>(null);
  const [unlockNotice, setUnlockNotice] = useState<string | null>(null);

  const device = useMemo(() => getDeviceProfile(), []);

  useEffect(() => {
    const syncRoute = () => setOnAdminRoute(isAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (onAdminRoute) {
      document.title = `${settings.appName} — Admin Panel`;
    } else if (settings.maintenanceMode) {
      document.title = `${settings.appName} — Under Maintenance`;
    } else {
      document.title = `${settings.appName} — Study Portal`;
    }
  }, [settings.appName, settings.maintenanceMode, onAdminRoute]);

  useEffect(() => {
    if (!currentSubmission || onAdminRoute) return;
    const check = checkSubmissionAccess(
      currentSubmission,
      device.deviceId,
      settings.deviceLockEnabled
    );
    if (check.allowed && check.needsBind) {
      bindCurrentDevice(currentSubmission.id);
    }
  }, [
    currentSubmission,
    device.deviceId,
    settings.deviceLockEnabled,
    onAdminRoute,
    bindCurrentDevice,
  ]);

  useEffect(() => {
    if (onAdminRoute || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const incomingKey = params.get('unlock') || params.get('key');
    if (!incomingKey) return;

    if (!isValidKey(incomingKey, settings)) {
      if (syncMode === 'checking') return;
      setUnlockNotice('Invalid or expired verification key link.');
      window.setTimeout(() => setUnlockNotice(null), 4000);
      try {
        window.history.replaceState({}, '', window.location.pathname || '/');
      } catch {
        // Ignore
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
      // Ignore
    }

    setUnlockNotice(`Access Unlocked! (${formatRemainingTime(expiresAt)})`);
    window.setTimeout(() => setUnlockNotice(null), 4000);

    if (pendingId) {
      const targetApp = apps.find((a) => a.id === pendingId);
      if (targetApp) setServerPickerApp(targetApp);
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
        onUpdateSubmission={updateSubmission}
        onResetDeviceLock={resetDeviceLock}
        onExportBackup={exportBackupJson}
        onImportBackup={importBackupJson}
        onFactoryReset={factoryResetAll}
        onClose={handleExitAdmin}
        onUpdateSettings={updateSettings}
        onUpdateApp={updateApp}
        onAddApp={addApp}
        onDuplicateApp={duplicateApp}
        onMoveAppOrder={moveAppOrder}
        onDeleteApp={deleteApp}
        onResetApps={resetAppsToDefault}
        onUpdateSubmissionStatus={updateSubmissionStatus}
        onDeleteSubmission={deleteSubmission}
      />
    );
  }

  if (settings.maintenanceMode) {
    return (
      <MaintenanceView
        settings={settings}
        onRetry={refreshFromStorage}
      />
    );
  }

  const handleDownloadClick = () => {
    const hasCustomApk = Boolean(
      settings.webDownloadUrl && settings.webDownloadUrl.trim()
    );
    if (isInstallable && !hasCustomApk) {
      void install().then((installed) => {
        if (!installed) setShowDownload(true);
      });
      return;
    }
    setShowDownload(true);
  };

  // Full 3-Step Gate + Device-Lock Bot enforcement
  if (settings.gateEnabled) {
    if (!session.accessUnlocked) {
      return (
        <>
          <AccessGateView
            settings={settings}
            activeMembers={activeMembers}
            onUnlock={unlockAccess}
            onOpenDemo={() => setShowDemoModal(true)}
            onOpenRefer={() => setShowReferModal(true)}
            onOpenDownload={handleDownloadClick}
            onCheckStatus={() => setShowStatusModal(true)}
          />
          {showDemoModal && (
            <DemoModal
              apps={apps}
              onClose={() => setShowDemoModal(false)}
              onUnlockClick={() => setShowDemoModal(false)}
            />
          )}
          {showReferModal && (
            <ReferModal
              settings={settings}
              onClose={() => setShowReferModal(false)}
            />
          )}
          {showStatusModal && (
            <StatusCheckModal
              currentSubmission={currentSubmission}
              deviceLockEnabled={settings.deviceLockEnabled}
              getFreshSubmissions={getFreshSubmissions}
              onBindDevice={bindCurrentDevice}
              onSelectSubmission={(sub) => selectSubmission(sub.id)}
              onClose={() => setShowStatusModal(false)}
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

    if (!currentSubmission) {
      return (
        <PaymentView
          settings={settings}
          onBack={logoutSession}
          onSubmit={submitPayment}
        />
      );
    }

    const accessCheck = checkSubmissionAccess(
      currentSubmission,
      device.deviceId,
      settings.deviceLockEnabled
    );

    if (!accessCheck.allowed) {
      return (
        <PendingApprovalView
          settings={settings}
          submission={currentSubmission}
          blockReason={
            accessCheck.reason === 'device-mismatch' ||
            accessCheck.reason === 'blocked'
              ? accessCheck.message
              : null
          }
          onRefresh={refreshFromStorage}
          onResubmit={resetSubmission}
          onLogout={logoutSession}
        />
      );
    }
  }

  const handleOpenApp = (app: AppItem) => {
    if (settings.keySystemEnabled && !isUnlocked(settings, app.id)) {
      setLockedApp(app);
      return;
    }
    setServerPickerApp(app);
  };

  const handleWatchKeyTutorial = (tutorialUrl: string) => {
    const tutorialApp: AppItem = {
      id: 'ksl-key-tutorial',
      name: 'KEY GUIDE VIDEO',
      url: tutorialUrl,
      openType: 'webview',
      viewerMode: 'video',
      useProxy: false,
      badgeText: 'GUIDE',
      iconKey: 'custom',
    };
    setLockedApp(null);
    setActiveViewer({app: tutorialApp, server: {id: 'guide', label: 'Guide', url: tutorialUrl}});
  };

  return (
    <>
      <AppStoreView
        settings={settings}
        apps={apps}
        currentSubmission={currentSubmission}
        onOpenApp={handleOpenApp}
        onOpenRefer={() => setShowReferModal(true)}
        onRefresh={() => void refreshFromStorage()}
        onLogout={logoutSession}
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

      {showReferModal && (
        <ReferModal
          settings={settings}
          onClose={() => setShowReferModal(false)}
        />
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
            setServerPickerApp(target);
          }}
          onWatchTutorial={handleWatchKeyTutorial}
          onClose={() => setLockedApp(null)}
        />
      )}

      {serverPickerApp && (
        <ServerPickerModal
          app={serverPickerApp}
          onSelectServer={(server) => {
            const target = serverPickerApp;
            setServerPickerApp(null);
            setActiveViewer({app: target, server});
          }}
          onClose={() => setServerPickerApp(null)}
        />
      )}

      {activeViewer && (
        <WebViewModal
          app={activeViewer.app}
          server={activeViewer.server}
          settings={settings}
          syncMode={syncMode}
          onClose={() => setActiveViewer(null)}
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
