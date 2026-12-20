import React, {useState} from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Smartphone,
  X,
} from 'lucide-react';
import {downloadWebShortcut, usePWAInstall} from '../hooks/usePWAInstall';
import {EduNovaSettings} from '../types';
import {normalizeUrl} from '../utils/image';

interface DownloadModalProps {
  settings: EduNovaSettings;
  onClose: () => void;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({settings, onClose}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleInstallApp = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setStatusMessage(`${settings.appName} has been installed to your device.`);
      }
      return;
    }
    if (isIOS) {
      setStatusMessage(
        'On iPhone/iPad: tap Share in Safari, then choose "Add to Home Screen".'
      );
      return;
    }
    setStatusMessage(
      'Open your browser menu (⋮) and tap "Install App" or "Add to Home Screen".'
    );
  };

  const handleWebLauncherDownload = () => {
    downloadWebShortcut(settings.appName);
    setStatusMessage(
      `Web launcher downloaded. Open the saved file anytime to launch ${settings.appName}.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Download Web and Mobile App"
    >
      <div className="w-full max-w-md nova-store-card rounded-3xl p-5 sm:p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close download modal"
          className="absolute top-4 right-4 min-w-[38px] min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <h2 className="font-display text-xl font-extrabold text-white uppercase tracking-wide pr-10">
          Download {settings.appName}
        </h2>
        <p className="text-xs text-amber-100/75 mt-1">
          Choose how you want to use {settings.appName} on mobile or desktop.
        </p>

        <div className="mt-5 space-y-3">
          {/* Option 1: Install as App (PWA) */}
          <button
            type="button"
            onClick={handleInstallApp}
            className="w-full min-h-[58px] rounded-2xl nova-open-btn px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  {isInstalled ? 'App Already Installed' : 'Install Mobile / Desktop App'}
                </p>
                <p className="text-[11px] text-indigo-100/85">
                  Fast full-screen standalone app mode
                </p>
              </div>
            </div>
            {isInstalled ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
            ) : (
              <Download className="w-4.5 h-4.5 text-white shrink-0" />
            )}
          </button>

          {/* Option 2: Download Web Launcher Shortcut */}
          <button
            type="button"
            onClick={handleWebLauncherDownload}
            className="w-full min-h-[58px] rounded-2xl border border-sky-400/40 bg-sky-500/12 hover:bg-sky-500/22 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5 text-sky-300" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Download Web Shortcut</p>
                <p className="text-[11px] text-sky-200/80">
                  Save an instant one-tap launcher file
                </p>
              </div>
            </div>
            <Download className="w-4.5 h-4.5 text-sky-300 shrink-0" />
          </button>

          {/* Option 3: Custom Admin APK / Download URL */}
          {settings.webDownloadUrl && settings.webDownloadUrl.trim() && (
            <a
              href={normalizeUrl(settings.webDownloadUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[58px] rounded-2xl border border-emerald-400/40 bg-emerald-500/12 hover:bg-emerald-500/22 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5 text-emerald-300" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Direct App Download Link</p>
                  <p className="text-[11px] text-emerald-200/80 truncate">
                    Official APK / external installer
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-300 shrink-0" />
            </a>
          )}
        </div>

        {statusMessage && (
          <p className="mt-4 text-xs text-emerald-200 bg-emerald-950/70 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 leading-relaxed">
            {statusMessage}
          </p>
        )}
      </div>
    </div>
  );
};
