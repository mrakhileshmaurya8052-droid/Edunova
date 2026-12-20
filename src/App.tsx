import React, {useEffect, useState} from 'react';
import {AccessGateView} from './components/AccessGateView';
import {AdminPanel} from './components/AdminPanel';
import {AppStoreView} from './components/AppStoreView';
import {DownloadModal} from './components/DownloadModal';
import {PaymentView} from './components/PaymentView';
import {PendingApprovalView} from './components/PendingApprovalView';
import {StatusCheckModal} from './components/StatusCheckModal';
import {WebViewModal} from './components/WebViewModal';
import {useEduNovaStore} from './store/useEduNovaStore';
import {AppItem, UserFlowStep} from './types';
import {normalizeUrl} from './utils/image';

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
    storageWarning,
    syncMode,
    unlockAccess,
    submitPayment,
    manualApproveByPhone,
    resetSubmission,
    selectSubmission,
    updateSubmissionStatus,
    deleteSubmission,
    updateSettings,
    updateApp,
    addApp,
    deleteApp,
    resetAppsToDefault,
    refreshFromStorage,
    getFreshSubmissions,
    exportBackupJson,
    importBackupJson,
  } = useEduNovaStore();

  const [onAdminRoute, setOnAdminRoute] = useState<boolean>(() => isAdminRoute());
  const [showDownload, setShowDownload] = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [activeWebViewApp, setActiveWebViewApp] = useState<AppItem | null>(null);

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

  // Determine the user's current screen step
  let step: UserFlowStep = 'access';
  if (session.accessUnlocked) {
    if (!currentSubmission) {
      step = 'payment';
    } else if (currentSubmission.status === 'approved') {
      step = 'store';
    } else {
      step = 'pending';
    }
  }

  const handleOpenApp = (app: AppItem) => {
    if (app.openType === 'webview') {
      setActiveWebViewApp(app);
      return;
    }
    const target = normalizeUrl(app.url);
    const link = document.createElement('a');
    link.href = target;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      {step === 'access' && (
        <AccessGateView
          settings={settings}
          onUnlock={unlockAccess}
          onOpenDownload={() => setShowDownload(true)}
          onCheckStatus={() => setShowStatusModal(true)}
        />
      )}

      {step === 'payment' && (
        <PaymentView
          settings={settings}
          onSubmit={submitPayment}
        />
      )}

      {step === 'pending' && currentSubmission && (
        <PendingApprovalView
          settings={settings}
          submission={currentSubmission}
          onRefresh={refreshFromStorage}
          onResubmit={resetSubmission}
        />
      )}

      {step === 'store' && (
        <AppStoreView
          settings={settings}
          apps={apps}
          onOpenApp={handleOpenApp}
        />
      )}

      {storageWarning && (
        <div
          role="alert"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[calc(100%-32px)] rounded-2xl bg-amber-950/95 border border-amber-400/55 px-4 py-2.5 text-xs font-medium text-amber-100 shadow-xl"
        >
          {storageWarning}
        </div>
      )}

      {activeWebViewApp && (
        <WebViewModal
          app={activeWebViewApp}
          onClose={() => setActiveWebViewApp(null)}
        />
      )}

      {showDownload && (
        <DownloadModal
          settings={settings}
          onClose={() => setShowDownload(false)}
        />
      )}

      {showStatusModal && (
        <StatusCheckModal
          currentSubmission={currentSubmission}
          getFreshSubmissions={getFreshSubmissions}
          onSelectSubmission={(sub) => selectSubmission(sub.id)}
          onClose={() => setShowStatusModal(false)}
        />
      )}
    </>
  );
}
