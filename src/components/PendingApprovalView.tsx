import React, {useEffect, useState} from 'react';
import {
  Clock,
  Image as ImageIcon,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  XCircle,
} from 'lucide-react';
import {EduNovaSettings, PaymentSubmission} from '../types';
import {buildTelegramPrefillUrl, formatShortDate} from '../utils/image';

interface PendingApprovalViewProps {
  settings: EduNovaSettings;
  submission: PaymentSubmission;
  blockReason?: string | null;
  onRefresh: () => Promise<unknown> | void;
  onResubmit: () => void;
  onLogout: () => void;
}

export const PendingApprovalView: React.FC<PendingApprovalViewProps> = ({
  settings,
  submission,
  blockReason,
  onRefresh,
  onResubmit,
  onLogout,
}) => {
  const isRejected = submission.status === 'rejected';
  const isBlocked = Boolean(submission.blocked) || Boolean(blockReason);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isRejected || isBlocked) return;
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isRejected, isBlocked, onRefresh]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setChecking(false), 450);
    }
  };

  const telegramMessage = `${settings.appName} Approval / Device Help\nName: ${submission.name}\nMobile: ${submission.phone}\nDevice: ${submission.deviceId || 'N/A'}\nID: ${submission.id}`;
  const telegramUrl = buildTelegramPrefillUrl(
    settings.telegramSupportLink || settings.telegramLink,
    telegramMessage
  );

  const heading = isBlocked
    ? submission.blocked
      ? 'Account Blocked'
      : 'Device Mismatch Detected'
    : isRejected
    ? 'Payment Rejected'
    : 'Wait for Approval';

  const bodyText = isBlocked
    ? blockReason ||
      'Aapka access is device par restricted hai. Kripya Admin se Telegram par sampark karein.'
    : isRejected
    ? 'Aapka previous payment screenshot verify nahi ho paya. Kripya sahi proof dobara upload karein.'
    : `Dhanyawad, ${submission.name}. Admin Panel se approve hote hi aapka ${settings.appName} Store automatically khul jayega aur is device se lock ho jayega.`;

  return (
    <div className="min-h-dvh nova-canvas-bg flex flex-col justify-between p-4 sm:p-6">
      <header className="w-full max-w-xl mx-auto pt-2 flex items-center justify-between gap-3">
        <span className="font-display text-lg font-bold text-white truncate">
          {settings.appName}
        </span>
        <button
          type="button"
          onClick={onLogout}
          className="text-xs font-medium text-slate-400 hover:text-amber-300 cursor-pointer"
        >
          Switch Account
        </button>
      </header>

      <main className="w-full max-w-xl mx-auto flex-1 flex items-center justify-center py-6">
        <div className="w-full ksl-panel rounded-3xl p-6 sm:p-8 text-center">
          <div
            className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center mb-5 border ${
              isBlocked || isRejected
                ? 'bg-rose-500/15 border-rose-400/50'
                : 'bg-amber-500/15 border-amber-400/50'
            }`}
          >
            {isBlocked ? (
              <ShieldAlert className="w-8 h-8 text-rose-400" />
            ) : isRejected ? (
              <XCircle className="w-8 h-8 text-rose-400" />
            ) : (
              <Clock className="w-8 h-8 text-amber-300" />
            )}
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {heading}
          </h1>
          <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
            {bodyText}
          </p>

          {/* Submitted proof & device summary */}
          <div className="mt-6 rounded-2xl bg-[#050915] border border-slate-800 p-4 text-left space-y-3">
            <div className="flex items-center gap-3.5">
              {submission.screenshotDataUrl ? (
                <img
                  src={submission.screenshotDataUrl}
                  alt="Submitted payment screenshot"
                  className="w-16 h-16 rounded-xl object-cover border border-amber-400/35 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-xl bg-white/5 border border-slate-700 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-6 h-6 text-slate-400" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-bold text-white truncate">
                  {submission.name}
                </p>
                <p className="text-xs text-sky-300 font-mono tabular-nums">
                  {submission.phone}
                </p>
                <p className="text-xs text-slate-400">
                  {isBlocked
                    ? 'Restricted'
                    : isRejected
                    ? 'Rejected'
                    : 'Pending Approval'}{' '}
                  · {formatShortDate(submission.submittedAt)}
                </p>
              </div>
            </div>

            {submission.deviceId && (
              <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  Locked Device ID
                </span>
                <span className="font-mono text-amber-200 tabular-nums font-semibold">
                  {submission.deviceId}
                </span>
              </div>
            )}
          </div>

          <div className="mt-6 space-y-3">
            {isRejected ? (
              <button
                type="button"
                onClick={onResubmit}
                className="w-full h-12 rounded-xl nova-open-btn text-white text-sm font-bold cursor-pointer"
              >
                Re-upload Payment Screenshot
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleManualCheck()}
                disabled={checking}
                className="w-full h-12 rounded-xl nova-open-btn text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                <RefreshCw
                  className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`}
                />
                {checking ? 'Checking Status...' : 'Check Approval Status'}
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] rounded-xl bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/40 text-sky-100 text-xs font-semibold flex items-center justify-center gap-1.5 px-3"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                Send on Telegram
              </a>
              <button
                type="button"
                onClick={onResubmit}
                className="min-h-[44px] rounded-xl ksl-ghost-btn text-slate-200 text-xs font-semibold flex items-center justify-center px-3 cursor-pointer"
              >
                Submit Again
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="text-center text-xs text-slate-500 pb-2">
        {settings.appName} · Automatic live approval check active
      </footer>
    </div>
  );
};
