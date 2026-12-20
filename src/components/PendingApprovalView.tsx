import React, {useEffect, useState} from 'react';
import {
  Clock,
  Image as ImageIcon,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import {EduNovaSettings, PaymentSubmission} from '../types';
import {buildTelegramPrefillUrl, formatShortDate} from '../utils/image';
import {TopCheckPopup} from './TopCheckPopup';

interface PendingApprovalViewProps {
  settings: EduNovaSettings;
  submission: PaymentSubmission;
  onRefresh: () => Promise<unknown> | void;
  onResubmit: () => void;
}

export const PendingApprovalView: React.FC<PendingApprovalViewProps> = ({
  settings,
  submission,
  onRefresh,
  onResubmit,
}) => {
  const isRejected = submission.status === 'rejected';
  const [checking, setChecking] = useState(false);

  // Auto-check every 4 seconds while waiting for admin approval
  useEffect(() => {
    if (isRejected) return;
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isRejected, onRefresh]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setChecking(false), 450);
    }
  };

  const telegramMessage = `${settings.appName} Payment Approval Request\nName: ${submission.name}\nMobile: ${submission.phone}\nID: ${submission.id}`;
  const telegramUrl = buildTelegramPrefillUrl(
    settings.telegramSupportLink || settings.telegramLink,
    telegramMessage
  );

  return (
    <div className="min-h-dvh nova-canvas-bg pb-10 flex flex-col">
      <TopCheckPopup
        message={
          isRejected
            ? 'Submission Needs Review — Please Re-upload Valid Payment Proof'
            : 'Payment Details Submitted — Waiting for Admin Approval'
        }
        showCheckmark={settings.showPopupCheckmark}
      />

      <header className="w-full max-w-xl mx-auto px-4 pt-4 pb-2 flex items-center justify-center">
        <span className="font-display text-xl font-extrabold text-white tracking-wider uppercase">
          {settings.appName}
        </span>
      </header>

      <main className="w-full max-w-xl mx-auto px-4 flex-1 flex items-center justify-center py-6">
        <div className="w-full nova-store-card rounded-3xl p-6 sm:p-8 text-center">
          <div className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-5 bg-amber-500/15 border border-amber-400/50">
            {isRejected ? (
              <XCircle className="w-8 h-8 text-rose-400" />
            ) : (
              <Clock className="w-8 h-8 text-amber-300" />
            )}
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-wide uppercase">
            {isRejected ? 'Payment Rejected' : 'Wait For Admin Approval'}
          </h1>
          <p className="mt-2.5 text-sm text-amber-100/80 max-w-md mx-auto leading-relaxed">
            {isRejected
              ? 'Your previous payment proof could not be verified. Please submit a clearer screenshot or contact support on Telegram.'
              : `Thank you, ${submission.name}. Once the admin approves your payment, the ${settings.appName} App Store will unlock automatically.`}
          </p>

          {/* Submitted Proof Summary */}
          <div className="mt-6 rounded-2xl bg-[#070b18]/85 border border-amber-500/25 p-4 text-left flex items-center gap-4">
            {submission.screenshotDataUrl ? (
              <img
                src={submission.screenshotDataUrl}
                alt="Submitted payment screenshot"
                className="w-16 h-16 rounded-xl object-cover border border-amber-400/40 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-white/5 border border-amber-400/30 flex items-center justify-center shrink-0">
                <ImageIcon className="w-6 h-6 text-amber-300/70" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-bold text-white truncate">{submission.name}</p>
              <p className="text-xs text-sky-200 font-mono tabular-nums">{submission.phone}</p>
              <p className="text-xs text-slate-400">
                Status:{' '}
                <span
                  className={
                    isRejected
                      ? 'text-rose-400 font-semibold'
                      : 'text-amber-300 font-semibold'
                  }
                >
                  {isRejected ? 'Rejected' : 'Pending Approval'}
                </span>
                {' · '}
                {formatShortDate(submission.submittedAt)}
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {isRejected ? (
              <button
                type="button"
                onClick={onResubmit}
                className="w-full h-12 rounded-full nova-open-btn text-white text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer"
              >
                Re-upload Payment Proof
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleManualCheck()}
                disabled={checking}
                className="w-full h-12 rounded-full nova-open-btn text-white text-sm font-bold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking Status...' : 'Check Approval Status'}
              </button>
            )}

            <div className="flex items-center justify-center gap-3 pt-1">
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors px-2"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                Send on Telegram
              </a>
              <button
                type="button"
                onClick={onResubmit}
                className="flex-1 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
              >
                Submit Again
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
