import React, {useEffect, useState} from 'react';
import {AdminPanel} from './components/AdminPanel';
import {AppStoreView} from './components/AppStoreView';
import {DownloadModal} from './components/DownloadModal';
import {WebViewModal} from './components/WebViewModal';
import {usePWAInstall} from './hooks/usePWAInstall';
import {useEduNovaStore} from './store/useEduNovaStore';
import {AppItem} from './types';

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

  const handleOpenApp = (app: AppItem) => {
    // Always open every link inside the hidden in-app player with the pinned brand popup
    setActiveWebViewApp(app);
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
