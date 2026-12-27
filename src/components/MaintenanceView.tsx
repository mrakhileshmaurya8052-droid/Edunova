import React, {useState} from 'react';
import {Clock, RefreshCw, Send, Wrench} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {EduNovaSettings} from '../types';
import {normalizeTelegramUrl} from '../utils/image';

interface MaintenanceViewProps {
  settings: EduNovaSettings;
  onRetry: () => Promise<unknown> | void;
}

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({
  settings,
  onRetry,
}) => {
  const [checking, setChecking] = useState(false);

  const title =
    (settings.maintenanceTitle || '').trim() || 'App Under Maintenance';
  const message =
    (settings.maintenanceMessage || '').trim() ||
    'Hum app ko aur fast aur better bana rahe hain. Kripya thodi der baad wapas check karein — latest updates ke liye Telegram join karein.';
  const eta = (settings.maintenanceEta || '').trim();
  const telegramUrl = normalizeTelegramUrl(
    settings.telegramSupportLink || settings.telegramLink
  );

  const handleCheckAgain = async () => {
    setChecking(true);
    try {
      await onRetry();
    } finally {
      window.setTimeout(() => setChecking(false), 500);
    }
  };

  return (
    <div
      className="min-h-dvh nova-canvas-bg flex items-center justify-center p-4 sm:p-6"
      role="main"
      aria-label="Maintenance Mode"
    >
      <div className="w-full max-w-md rounded-[28px] border border-amber-400/45 bg-gradient-to-b from-[#0d1428]/95 via-[#090f1f]/98 to-[#070a14] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9),0_0_50px_-20px_rgba(245,158,11,0.32)] p-6 sm:p-8 text-center">
        {/* Brand Logo + Name */}
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-10 h-10 rounded-xl bg-[#050d24] ring-1 ring-amber-400/65 overflow-hidden shrink-0">
            <img
              src={settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
              alt={settings.appName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="font-display text-sm sm:text-base font-extrabold tracking-wider text-amber-100 uppercase truncate">
            {settings.appName}
          </span>
        </div>

        {/* Glowing Amber Wrench Icon */}
        <div className="mx-auto w-20 h-20 rounded-3xl border-2 border-amber-400/75 bg-gradient-to-b from-amber-500/20 to-amber-950/60 shadow-[0_0_32px_-4px_rgba(245,158,11,0.45)] flex items-center justify-center">
          <Wrench className="w-9 h-9 text-amber-300" strokeWidth={2.2} />
        </div>

        {/* Status Indicator */}
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-rose-400/45 bg-rose-950/65 px-3.5 py-1 text-[11px] font-extrabold tracking-widest text-rose-200 uppercase">
          <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
          Temporarily Offline
        </div>

        {/* Title & Message */}
        <h1 className="mt-4 font-display text-2xl sm:text-[26px] font-extrabold text-white leading-tight tracking-tight [text-wrap:balance]">
          {title}
        </h1>
        <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
          {message}
        </p>

        {/* Optional ETA */}
        {eta && (
          <div className="mt-5 rounded-2xl border border-amber-400/35 bg-amber-950/35 px-4 py-2.5 inline-flex items-center gap-2 text-xs font-bold text-amber-200">
            <Clock className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Back around: {eta}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-7 space-y-3">
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-[#0d6280] to-[#0284c7] hover:brightness-110 active:scale-[0.98] border border-sky-300/40 shadow-[0_10px_28px_-10px_rgba(14,165,233,0.55)] text-white text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition"
          >
            <Send className="w-4 h-4 shrink-0" />
            Join Telegram Updates
          </a>

          <button
            type="button"
            onClick={() => void handleCheckAgain()}
            disabled={checking}
            className="w-full min-h-[46px] rounded-2xl border border-slate-600/70 bg-white/6 hover:bg-white/12 text-slate-100 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-65"
          >
            <RefreshCw
              className={`w-4 h-4 text-amber-300 ${checking ? 'animate-spin' : ''}`}
            />
            {checking ? 'Checking...' : 'Check Again'}
          </button>
        </div>

        <p className="mt-5 text-[11px] text-slate-400">
          App online hote hi ye page automatically khul jayega.
        </p>
      </div>
    </div>
  );
};
