import React, {useState} from 'react';
import {Check, Copy, Gift, Send, X} from 'lucide-react';
import {EduNovaSettings} from '../types';
import {normalizeTelegramUrl} from '../utils/image';

interface ReferModalProps {
  settings: EduNovaSettings;
  onClose: () => void;
}

export const ReferModal: React.FC<ReferModalProps> = ({settings, onClose}) => {
  const [copied, setCopied] = useState(false);
  const shareUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://khatushyam.app';
  const shareText = `Join ${settings.appName} — ${settings.entrySubtitle}. Access Code: ${settings.accessCode} | Open: ${shareUrl}`;
  const telegramUrl = normalizeTelegramUrl(
    settings.telegramSupportLink || settings.telegramLink
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Refer and Earn"
    >
      <div className="w-full max-w-sm rounded-[26px] bg-[#0b0a08] border border-emerald-500/35 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.92)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/18 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-white">
                {settings.referRewardText || 'Refer & Earn ₹50'}
              </h2>
              <p className="text-[11px] text-emerald-300/85 font-semibold">
                {settings.appName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close referral modal"
            className="w-8 h-8 rounded-full bg-white/8 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed mt-4">
          {settings.referNote ||
            'Apne dosto ko Khatu Shyam Learning share karein aur har verified join par reward paayein.'}
        </p>

        <div className="mt-4 rounded-2xl bg-black/50 border border-white/10 p-3 text-xs text-amber-100/90 break-all">
          {shareText}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="w-full min-h-[44px] rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Referral Message Copied!' : 'Copy Referral Message'}
          </button>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[42px] rounded-full bg-white/8 hover:bg-white/12 border border-white/12 text-sky-200 text-xs font-bold flex items-center justify-center gap-2"
          >
            <Send className="w-3.5 h-3.5" />
            Claim Reward on Telegram
          </a>
        </div>
      </div>
    </div>
  );
};
