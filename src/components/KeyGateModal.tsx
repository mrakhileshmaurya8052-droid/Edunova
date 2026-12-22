import React, {useState} from 'react';
import {
  Check,
  CheckCircle2,
  Crown,
  ExternalLink,
  KeyRound,
  Lock,
  Play,
  Rocket,
  X,
  Zap,
} from 'lucide-react';
import {AppItem, EduNovaSettings} from '../types';
import {normalizeUrl} from '../utils/image';
import {
  cleanPrefix,
  isValidKey,
  isValidVipKey,
  savePendingAppId,
  saveUnlock,
} from '../utils/keyAccess';

interface KeyGateModalProps {
  app: AppItem;
  settings: EduNovaSettings;
  onUnlocked: (expiresAt: number, viaVip?: boolean) => void;
  onWatchTutorial: (tutorialUrl: string) => void;
  onClose: () => void;
}

export const KeyGateModal: React.FC<KeyGateModalProps> = ({
  app,
  settings,
  onUnlocked,
  onWatchTutorial,
  onClose,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [vipKeyInput, setVipKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const hours = Math.max(1, Number(settings.keyDurationHours) || 48);
  const prefix = cleanPrefix(settings.keyPrefix || 'KSL');
  const vipGeneratorUrl = (app.keyUrl || settings.keyGeneratorUrl || '').trim();
  const tutorialUrl = (settings.keyTutorialUrl || '').trim();
  const hasConfiguredVipKey = Boolean((settings.vipKey || '').trim());

  const handleOpenVipLink = () => {
    setError(null);
    if (!vipGeneratorUrl) {
      setHint(
        'Admin Panel → Key System me VIP Key Link abhi add nahi hua hai. Kripya Admin se link set karein ya neeche key code daalein.'
      );
      return;
    }
    const safeTarget = normalizeUrl(vipGeneratorUrl);
    if (safeTarget === '#') {
      setError('Invalid VIP Key link configured.');
      return;
    }
    savePendingAppId(app.id);
    const link = document.createElement('a');
    link.href = safeTarget;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setHint(
      'Verification portal open ho gaya hai. Steps complete karte hi aap automatically unlock ho kar wapas aa jayenge, ya mila hua Key Code neeche paste karein.'
    );
  };

  const handleWatchTutorial = () => {
    setError(null);
    if (!tutorialUrl) {
      setHint(
        'Tutorial video link abhi set nahi hua hai. Admin Panel → Key System me YouTube video link add kar sakte hain.'
      );
      return;
    }
    onWatchTutorial(tutorialUrl);
  };

  const handleVipUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setHint(null);
    if (!hasConfiguredVipKey) {
      setError('VIP Key abhi Admin Panel me set nahi ki gayi hai.');
      return;
    }
    if (!vipKeyInput.trim()) {
      setError('Please enter your VIP Key first.');
      return;
    }
    if (!isValidVipKey(vipKeyInput, settings)) {
      setError('Invalid VIP Key! Please check with Admin and try again.');
      return;
    }
    setError(null);
    const expiresAt = saveUnlock('global', Math.max(hours, 48), app.id);
    onUnlocked(expiresAt, true);
  };

  const handleManualUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setHint(null);
    if (!keyInput.trim()) {
      setError('Please enter or paste your Key Code first.');
      return;
    }
    if (!isValidKey(keyInput, settings)) {
      setError('Invalid Key Code! Please generate a valid key and try again.');
      return;
    }
    setError(null);
    const viaVip = isValidVipKey(keyInput, settings);
    const expiresAt = saveUnlock(
      viaVip ? 'global' : settings.keyScope || 'global',
      viaVip ? Math.max(hours, 48) : hours,
      app.id
    );
    onUnlocked(expiresAt, viaVip);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#04060e]/92 backdrop-blur-md overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Unlock ${app.name}`}
    >
      <div className="relative w-full max-w-[440px] rounded-[28px] border border-slate-700/75 bg-gradient-to-b from-[#0d111e] via-[#0b0e18] to-[#0a0c14] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9),0_0_50px_-20px_rgba(99,102,241,0.35)] p-5 sm:p-6 text-center my-auto">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close key verification"
          className="absolute top-3.5 right-3.5 min-w-[36px] min-h-[36px] rounded-xl bg-white/8 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top glowing golden lock icon box */}
        <div className="mx-auto w-[66px] h-[66px] rounded-2xl border-2 border-amber-400/80 bg-gradient-to-b from-amber-500/20 to-amber-950/50 shadow-[0_0_28px_-4px_rgba(245,158,11,0.45)] flex items-center justify-center">
          <Lock className="w-8 h-8 text-amber-400" strokeWidth={2.2} />
        </div>

        {/* Gold free-for-all pill */}
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/12 px-3.5 py-1 text-[11px] font-extrabold tracking-wider text-amber-300 uppercase">
          <Zap className="w-3.5 h-3.5 fill-amber-300 text-amber-300 shrink-0" />
          100% Free For All Students
        </div>

        {/* Main heading */}
        <h2 className="mt-3 font-display text-[22px] sm:text-[26px] font-extrabold text-white leading-tight tracking-tight">
          Unlock {hours}-Hour Free Access
        </h2>
        <p className="mt-1.5 text-[13px] text-slate-300/90 leading-relaxed max-w-[340px] mx-auto">
          To open <span className="font-bold text-amber-200">{app.name}</span> and keep high-speed video servers &amp; PDF notes 100% free, please complete a quick verification.
        </p>

        {/* Red YouTube Tutorial Card */}
        <button
          type="button"
          onClick={handleWatchTutorial}
          className="mt-4 w-full rounded-2xl border border-rose-500/55 bg-gradient-to-r from-[#3a0d16] via-[#4a101b] to-[#320c14] hover:from-[#47111c] hover:to-[#3f101a] px-3.5 py-3 flex items-center justify-between gap-3 text-left shadow-[0_10px_28px_-14px_rgba(244,63,94,0.5)] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-9 rounded-xl bg-[#e6121f] shadow-[0_4px_12px_rgba(230,18,31,0.5)] flex items-center justify-center shrink-0">
              <Play className="w-4.5 h-4.5 text-white fill-white ml-0.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-white flex items-center gap-1.5 leading-snug">
                <span className="truncate">How to generate access key</span>
                <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              </p>
              <p className="text-[11px] text-rose-100/80 leading-snug mt-0.5">
                Video dekh kar 1 minute mein key banayein
              </p>
            </div>
          </div>

          <span className="shrink-0 h-8 px-2.5 rounded-lg border border-rose-300/45 bg-rose-950/60 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap">
            Play
            <ExternalLink className="w-3 h-3 opacity-85" />
          </span>
        </button>

        {/* Feature Checklist Card */}
        <div className="mt-3.5 rounded-2xl border border-slate-700/70 bg-[#121623]/95 p-4 text-left space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center shrink-0 mt-0.5">
              <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={3} />
            </div>
            <p className="text-[12.5px] text-slate-300 leading-snug">
              <span className="font-bold text-white">{hours} Hours Full Access:</span>{' '}
              Unrestricted access to all classes.
            </p>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full bg-indigo-500/20 border border-indigo-400/45 flex items-center justify-center shrink-0 mt-0.5">
              <Zap className="w-3.5 h-3.5 text-indigo-300 fill-indigo-300" />
            </div>
            <p className="text-[12.5px] text-slate-300 leading-snug">
              <span className="font-bold text-white">All Batches &amp; PDFs:</span>{' '}
              Videos, Live Classes, Tests &amp; Study Notes.
            </p>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-400/45 flex items-center justify-center shrink-0 mt-0.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <p className="text-[12.5px] text-slate-300 leading-snug">
              <span className="font-bold text-white">Automatic Activation:</span>{' '}
              Redirects back unlocked without typing any code.
            </p>
          </div>
        </div>

        {/* Orange → Violet Signature Gradient CTA Button */}
        <button
          type="button"
          onClick={handleOpenVipLink}
          className="mt-4 w-full min-h-[52px] rounded-2xl bg-gradient-to-r from-[#ff9800] via-[#ff6a3d] to-[#6348ff] hover:brightness-110 active:scale-[0.98] shadow-[0_12px_32px_-8px_rgba(255,152,0,0.45),0_10px_28px_-10px_rgba(99,72,255,0.55)] text-white text-[15px] font-extrabold tracking-wide flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <KeyRound className="w-4.5 h-4.5 shrink-0" />
          <Rocket className="w-4.5 h-4.5 shrink-0" />
          <span>Unlock {hours}-Hour Free Key</span>
        </button>

        {/* Direct VIP Key Column (Directly below Get Key button) */}
        <form
          onSubmit={handleVipUnlock}
          className="mt-3.5 rounded-2xl border border-amber-400/55 bg-gradient-to-b from-[#231907]/95 via-[#18120a]/95 to-[#12101a]/95 shadow-[0_10px_30px_-14px_rgba(245,158,11,0.45)] p-3.5 text-left"
        >
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <label
              htmlFor="ksl-vip-key-input"
              className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-amber-300 uppercase"
            >
              <Crown className="w-3.5 h-3.5 text-amber-400 fill-amber-400/30 shrink-0" />
              VIP Key — Direct Open
            </label>
            <span className="text-[10px] font-bold tracking-wider uppercase text-amber-200/80">
              No Key Generate
            </span>
          </div>

          <div className="flex items-stretch gap-2">
            <input
              id="ksl-vip-key-input"
              type="text"
              value={vipKeyInput}
              onChange={(e) => {
                setVipKeyInput(e.target.value.toUpperCase());
                setError(null);
              }}
              placeholder="Enter VIP Key..."
              autoComplete="off"
              spellCheck={false}
              className="flex-1 min-w-0 h-11 rounded-xl bg-[#080a12] border border-amber-400/45 px-3 font-mono text-sm font-bold tracking-wider text-amber-100 placeholder:text-amber-200/35 focus:outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-500/25"
            />
            <button
              type="submit"
              className="h-11 px-4 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 hover:from-amber-300 hover:to-amber-500 border border-amber-200/60 text-[#1b1102] text-sm font-extrabold flex items-center gap-1.5 shrink-0 transition cursor-pointer shadow-[0_6px_18px_-6px_rgba(245,158,11,0.6)]"
            >
              <Crown className="w-4 h-4 shrink-0" />
              Open
            </button>
          </div>

          <p className="mt-2 text-[11px] text-amber-100/70 leading-snug">
            VIP Key daal kar bina free key banaye direct sabhi apps open karein.
          </p>
        </form>

        {/* Divider */}
        <div className="mt-4 flex items-center gap-3 text-[11px] font-bold tracking-[0.14em] text-slate-400 uppercase">
          <span className="h-px flex-1 bg-slate-700/80" />
          <span>Or Enter Key Code</span>
          <span className="h-px flex-1 bg-slate-700/80" />
        </div>

        {/* Manual Key Code Paste Box */}
        <form
          onSubmit={handleManualUnlock}
          className="mt-3.5 rounded-2xl border border-slate-700/75 bg-[#111521]/95 p-3.5 text-left"
        >
          <label
            htmlFor="ksl-key-input"
            className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-slate-200 uppercase mb-2.5"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            Paste Your Key Code Here:
          </label>

          <div className="flex items-stretch gap-2">
            <input
              id="ksl-key-input"
              type="text"
              value={keyInput}
              onChange={(e) => {
                setKeyInput(e.target.value.toUpperCase());
                setError(null);
              }}
              placeholder={`e.g. ${prefix}-XXXX-XXXX`}
              autoComplete="off"
              spellCheck={false}
              className="flex-1 min-w-0 h-11 rounded-xl bg-[#070a12] border border-slate-600/80 px-3 font-mono text-sm font-semibold tracking-wider text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20"
            />
            <button
              type="submit"
              className="h-11 px-4 rounded-xl bg-gradient-to-b from-[#9c6f19] to-[#7c5611] hover:from-[#b6821f] hover:to-[#8e6315] border border-amber-400/50 text-amber-50 text-sm font-extrabold flex items-center gap-1.5 shrink-0 transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Unlock
            </button>
          </div>

          <p className="mt-2.5 text-[11px] text-slate-400 leading-snug">
            Official Verification Portal par steps pura karke mila hua Key Code yahan paste karein.
          </p>
        </form>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/50 bg-rose-950/75 px-3 py-2 text-xs font-semibold text-rose-200"
          >
            {error}
          </p>
        )}

        {hint && !error && (
          <p
            role="status"
            className="mt-3 rounded-xl border border-amber-400/45 bg-amber-950/60 px-3 py-2 text-xs font-medium text-amber-100 leading-relaxed"
          >
            {hint}
          </p>
        )}
      </div>
    </div>
  );
};
