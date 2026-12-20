import React, {useState} from 'react';
import {
  CheckCircle2,
  Copy,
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
  const {isInstallable, isInstalled, isIOS, isAndroid, isInAppBrowser, install} =
    usePWAInstall();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasApkUrl = Boolean(settings.webDownloadUrl && settings.webDownloadUrl.trim());
  const apkUrl = hasApkUrl ? normalizeUrl(settings.webDownloadUrl ?? '') : '';

  const handleInstallApp = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        setStatusMessage(
          `${settings.appName} is installing on your device now. Check your home screen or app drawer.`
        );
      } else {
        setStatusMessage(
          'Install cancelled. Tap the button again anytime to install.'
        );
      }
      return;
    }
    if (isIOS) {
      setStatusMessage(
        'On iPhone / iPad: tap the Share button in Safari, then choose "Add to Home Screen".'
      );
      return;
    }
    if (isInAppBrowser) {
      setStatusMessage(
        'Open this link in Google Chrome (tap ⋮ → Open in Chrome), then tap "Install App" to install the Android app.'
      );
      return;
    }
    if (isAndroid) {
      setStatusMessage(
        'In Chrome on Android, tap the menu (⋮) at top-right and select "Install app" or "Add to Home screen" to install it like a regular Android app.'
      );
      return;
    }
    setStatusMessage(
      'Open your browser menu (⋮) and tap "Install App" or "Add to Home Screen".'
    );
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setStatusMessage('Link copied! Paste it in Google Chrome to install the Android app.');
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setStatusMessage('Copy this page address and open it in Google Chrome.');
    }
  };

  const handleWebLauncherDownload = () => {
    downloadWebShortcut(settings.appName);
    setStatusMessage(
      `Web launcher saved. Open the downloaded file anytime to launch ${settings.appName}.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Download Android App"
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
          Install {settings.appName}
        </h2>
        <p className="text-xs text-amber-100/75 mt-1">
          Install directly onto your Android home screen &amp; app drawer in full-screen app mode.
        </p>

        <div className="mt-5 space-y-3">
          {/* Option 1: Direct Android APK Download (if Admin configured an APK URL) */}
          {hasApkUrl && (
            <a
              href={apkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[58px] rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border border-emerald-300/40 px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">Download Android APK</p>
                  <p className="text-[11px] text-emerald-50/90 truncate">
                    Direct APK installer file
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-white shrink-0" />
            </a>
          )}

          {/* Option 2: Native One-Tap Android WebAPK / Desktop Install */}
          <button
            type="button"
            onClick={() => void handleInstallApp()}
            className="w-full min-h-[58px] rounded-2xl nova-open-btn px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  {isInstalled
                    ? 'App Already Installed'
                    : isInstallable
                      ? 'Install Android App Now'
                      : isIOS
                        ? 'Install on iPhone / iPad'
                        : 'Install Android App'}
                </p>
                <p className="text-[11px] text-indigo-100/85">
                  {isInstallable
                    ? 'Tap to install directly to your device'
                    : 'Full-screen standalone app with custom icon'}
                </p>
              </div>
            </div>
            {isInstalled ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
            ) : (
              <Download className="w-4.5 h-4.5 text-white shrink-0" />
            )}
          </button>

          {/* In-app browser (Telegram/WhatsApp/Instagram) helper */}
          {isInAppBrowser && !isInstalled && (
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="w-full min-h-[48px] rounded-2xl border border-amber-400/45 bg-amber-500/12 hover:bg-amber-500/22 px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-200">
                  Open in Chrome to Install
                </p>
                <p className="text-[11px] text-amber-100/75 truncate">
                  In-app browsers block Android installation
                </p>
              </div>
              {copied ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-amber-300 shrink-0" />
              )}
            </button>
          )}

          {/* Option 3: Web Shortcut Fallback */}
          <button
            type="button"
            onClick={handleWebLauncherDownload}
            className="w-full min-h-[54px] rounded-2xl border border-sky-400/40 bg-sky-500/12 hover:bg-sky-500/22 px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/20 flex items-center justify-center shrink-0">
                <Globe className="w-4.5 h-4.5 text-sky-300" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">Save Web Shortcut</p>
                <p className="text-[11px] text-sky-200/80">
                  One-tap launcher file backup
                </p>
              </div>
            </div>
            <Download className="w-4 h-4 text-sky-300 shrink-0" />
          </button>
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
