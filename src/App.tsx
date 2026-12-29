import React, {useEffect, useMemo, useState} from 'react';
import {AccessGateView} from './components/AccessGateView';
import {AdminPanel} from './components/AdminPanel';
import {AppStoreView} from './components/AppStoreView';
import {DemoModal} from './components/DemoModal';
import {DownloadModal} from './components/DownloadModal';
import {MaintenanceView} from './components/MaintenanceView';
import {PaymentView} from './components/PaymentView';
import {PendingApprovalView} from './components/PendingApprovalView';
import {ReferModal} from './components/ReferModal';
import {SecurityShield} from './components/SecurityShield';
import {ServerPickerModal} from './components/ServerPickerModal';
import {StatusCheckModal} from './components/StatusCheckModal';
import {WebViewModal} from './components/WebViewModal';
import {usePWAInstall} from './hooks/usePWAInstall';
import {useEduNovaStore} from './store/useEduNovaStore';
import {AppItem, ServerLink} from './types';
import {checkSubmissionAccess, getDeviceProfile} from './utils/deviceLock';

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
    auditLogs,
    appStats,
    session,
    currentSubmission,
    activeMembers,
    storageWarning,
    syncMode,
    syncError,
    lastSyncedAt,
    firebaseUser,
    isFirestoreAdmin,
    unlockAccess,
    logoutSession,
    submitPayment,
    updateSubmission,
    bindCurrentDevice,
    manualApproveByPhone,
    bulkApprovePending,
    bulkUnlockAllDevices,
    bulkUnblockAll,
    bulkSetCategoryBadge,
    bulkSetAppsEnabled,
    bulkUpdateSubmissions,
    bulkUpdateApps,
    checkLinksHealth,
    clearAuditLogs,
    trackAppOpen,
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
    applyAdminLoginState,
    getFreshSubmissions: _unusedFresh,
    checkStatusByPhone,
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
      document.title = `${settings.appName} — VIP Admin Panel`;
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
        activeMembers={activeMembers}
        syncMode={syncMode}
        syncError={syncError}
        lastSyncedAt={lastSyncedAt}
        isFirestoreAdmin={isFirestoreAdmin}
        firebaseUserEmail={firebaseUser?.email ?? null}
        onRefresh={refreshFromStorage}
        onAdminStateLoaded={applyAdminLoginState}
        onManualApprove={manualApproveByPhone}
        onBulkApprovePending={bulkApprovePending}
        onBulkUnlockAllDevices={bulkUnlockAllDevices}
        onBulkUnblockAll={bulkUnblockAll}
        onBulkSetCategoryBadge={bulkSetCategoryBadge}
        onBulkSetAppsEnabled={bulkSetAppsEnabled}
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
        auditLogs={auditLogs}
        appStats={appStats}
        onBulkUpdateSubmissions={bulkUpdateSubmissions}
        onBulkUpdateApps={bulkUpdateApps}
        onScanLinks={checkLinksHealth}
        onClearAuditLogs={clearAuditLogs}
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
              checkStatusByPhone={checkStatusByPhone}
              onBindDevice={bindCurrentDevice}
              onSelectSubmission={(sub) => selectSubmission(sub.id)}
              onClose={() => setShowStatusModal(false)}
            />
          )}
          <SecurityShield
            enabled={settings.securityShieldEnabled !== false}
            watermarkEnabled={settings.watermarkEnabled !== false}
            userName={currentSubmission?.name}
            userPhone={currentSubmission?.phone}
            deviceId={device.deviceId}
          />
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
        <>
          <PaymentView
            settings={settings}
            onBack={logoutSession}
            onSubmit={submitPayment}
          />
          <SecurityShield
            enabled={settings.securityShieldEnabled !== false}
            watermarkEnabled={settings.watermarkEnabled !== false}
            deviceId={device.deviceId}
          />
        </>
      );
    }

    const accessCheck = checkSubmissionAccess(
      currentSubmission,
      device.deviceId,
      settings.deviceLockEnabled
    );

    if (!accessCheck.allowed) {
      return (
        <>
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
          <SecurityShield
            enabled={settings.securityShieldEnabled !== false}
            watermarkEnabled={settings.watermarkEnabled !== false}
            userName={currentSubmission.name}
            userPhone={currentSubmission.phone}
            deviceId={device.deviceId}
          />
        </>
      );
    }
  }

  return (
    <>
      <AppStoreView
        settings={settings}
        apps={apps}
        currentSubmission={currentSubmission}
        onOpenApp={(app) => setServerPickerApp(app)}
        onOpenRefer={() => setShowReferModal(true)}
        onRefresh={() => void refreshFromStorage()}
        onLogout={logoutSession}
      />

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

      {serverPickerApp && (
        <ServerPickerModal
          app={serverPickerApp}
          onSelectServer={(server) => {
            const target = serverPickerApp;
            setServerPickerApp(null);
            trackAppOpen(target.id);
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

      <SecurityShield
        enabled={settings.securityShieldEnabled !== false}
        watermarkEnabled={settings.watermarkEnabled !== false}
        userName={currentSubmission?.name}
        userPhone={currentSubmission?.phone}
        deviceId={device.deviceId}
      />
    </>
  );
}
