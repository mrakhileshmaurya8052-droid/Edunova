import React, {useRef, useState} from 'react';
import {
  ArrowRight,
  Bell,
  Gift,
  KeyRound,
  Megaphone,
  Play,
  Search,
  Send,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {EduNovaSettings} from '../types';
import {normalizeTelegramUrl} from '../utils/image';

interface AccessGateViewProps {
  settings: EduNovaSettings;
  activeMembers: number;
  onUnlock: () => void;
  onOpenDemo: () => void;
  onOpenRefer: () => void;
  onOpenDownload: () => void;
  onCheckStatus: () => void;
}

export const AccessGateView: React.FC<AccessGateViewProps> = ({
  settings,
  activeMembers,
  onUnlock,
  onOpenDemo,
  onOpenRefer,
  onCheckStatus,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [showNotice, setShowNotice] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const logoSrc = settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark;
  const telegramUrl = normalizeTelegramUrl(settings.telegramLink);
  const brandShort = settings.appName.slice(0, 8).toUpperCase();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = code.trim().toLowerCase();
    const expected = settings.accessCode.trim().toLowerCase();
    if (!entered) {
      setError('Kripya Access Code enter karein.');
      return;
    }
    if (entered !== expected) {
      setError('Galat Access Code. Kripya sahi code enter karein.');
      return;
    }
    setError('');
    onUnlock();
  };

  const renderSubtitle = () => {
    const raw =
      settings.entrySubtitle?.trim() || 'Education Must Be Free For Everyone';
    if (/free/i.test(raw)) {
      const parts = raw.split(/(free)/i);
      return parts.map((p, idx) =>
        /^free$/i.test(p) ? (
          <span key={idx} className="text-amber-400 font-bold">
            {p}
          </span>
        ) : (
          <span key={idx}>{p}</span>
        )
      );
    }
    return raw;
  };

  return (
    <div className="min-h-dvh w-full bg-[#090806] text-white relative overflow-x-hidden flex flex-col">
      {/* Warm Obsidian + Amber-Gold Halo matching reference Video 1 */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_80%_46%_at_50%_22%,rgba(245,158,11,0.22)_0%,rgba(120,53,15,0.08)_45%,rgba(9,8,6,0)_76%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_50%_88%,rgba(217,119,6,0.12)_0%,transparent_55%)]"
      />

      {/* Top Announcement Bar */}
      <header className="relative z-20 w-full px-3 pt-3 pb-2">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowNotice(true)}
            className="min-w-0 flex items-center gap-1.5 rounded-full bg-rose-950/55 border border-rose-500/40 px-3 py-1.5 text-[11px] font-extrabold text-rose-100 uppercase tracking-wide truncate cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            <span className="truncate">{brandShort}...</span>
          </button>

          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            className="shrink-0 flex items-center gap-1.5 rounded-full bg-amber-950/60 border border-amber-500/50 px-3 py-1.5 text-[11px] font-extrabold text-amber-200 uppercase tracking-wide cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>{settings.limitedOfferText || 'LIMITED OFFER'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotice(true)}
            aria-label="Open announcements"
            className="relative w-9 h-9 rounded-full bg-white/8 border border-white/15 flex items-center justify-center text-slate-200 shrink-0 cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-extrabold flex items-center justify-center">
              1
            </span>
          </button>
        </div>
      </header>

      {/* Main Centered Hero + Action Column */}
      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-5 pt-4 pb-8 flex flex-col items-center justify-center">
        {/* Glowing Brand Logo */}
        <div className="relative mb-5">
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden ring-2 ring-amber-400/75 shadow-[0_0_55px_-6px_rgba(245,158,11,0.55)] bg-[#0c0a07]">
            <img
              src={logoSrc}
              alt={settings.appName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* 5 Golden Stars */}
        <div className="flex items-center gap-1.5 mb-3" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className="w-4 h-4 fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]"
            />
          ))}
        </div>

        <p className="text-[11px] font-bold tracking-[0.28em] text-amber-100/75 uppercase">
          WELCOME TO
        </p>

        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-center leading-[1.1] mt-1.5 bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 bg-clip-text text-transparent drop-shadow-[0_4px_20px_rgba(245,158,11,0.3)]">
          {settings.entryTitle || settings.appName}
        </h1>

        <p className="text-sm text-slate-300 text-center mt-2.5 max-w-[300px]">
          {renderSubtitle()}
        </p>

        {/* Real-time Active Members Counter */}
        <div className="mt-4 inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.12em] text-amber-100/85 uppercase tabular-nums">
          <Users className="w-4 h-4 text-amber-400" />
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] animate-pulse" />
          <span>{activeMembers} ACTIVE MEMBERS</span>
        </div>

        {/* Action Stack */}
        <div className="w-full mt-6 space-y-3.5">
          {/* 1. Join Telegram */}
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[60px] rounded-[22px] bg-[#141210]/90 hover:bg-[#1c1814] border border-white/12 px-4 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white/6 border border-white/12 flex items-center justify-center text-white shrink-0">
                <Send className="w-4 h-4" />
              </div>
              <span className="font-display text-sm font-bold text-white truncate">
                Join our Telegram
              </span>
            </div>
            <div className="w-9 h-9 rounded-full bg-white/6 flex items-center justify-center text-slate-300 shrink-0">
              <ArrowRight className="w-4 h-4" />
            </div>
          </a>

          {/* 2. Access Code Pill with Integrated Gold Unlock Button */}
          <form onSubmit={handleSubmit} className="w-full">
            <div className="w-full min-h-[60px] rounded-full bg-[#13110d]/95 border border-amber-500/40 focus-within:border-amber-400 pl-4 pr-1.5 py-1.5 flex items-center gap-2.5 shadow-[0_12px_32px_-12px_rgba(245,158,11,0.3)] transition-colors">
              <KeyRound className="w-5 h-5 text-amber-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter Access Code"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent text-sm sm:text-base font-bold text-white placeholder:text-slate-500 outline-none tracking-wide"
              />
              <button
                type="submit"
                className="shrink-0 min-h-[46px] px-5 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 hover:brightness-105 text-slate-950 font-display text-sm font-extrabold flex items-center gap-1.5 cursor-pointer shadow-[0_6px_20px_-4px_rgba(245,158,11,0.65)] active:scale-[0.98]"
              >
                <span>Unlock</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            {error && (
              <p
                role="alert"
                className="text-xs font-semibold text-rose-300 mt-2 pl-4"
              >
                {error}
              </p>
            )}
          </form>

          {/* 3. Check My Status */}
          <button
            type="button"
            onClick={onCheckStatus}
            className="w-full min-h-[68px] rounded-[22px] bg-[#171209]/92 hover:bg-[#20190c] border border-amber-500/40 px-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer shadow-[0_10px_28px_-14px_rgba(245,158,11,0.35)]"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 flex items-center justify-center text-slate-950 shrink-0 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.6)]">
                <Search className="w-5 h-5" strokeWidth={2.6} />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-white tracking-wide uppercase">
                  CHECK MY STATUS
                </p>
                <p className="text-xs text-amber-100/70 truncate">
                  Track your approval instantly
                </p>
              </div>
            </div>
            <div className="w-9 h-9 rounded-full bg-amber-500/12 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          {/* 4. DEMO + Refer & Earn row */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenDemo}
              className="min-h-[48px] rounded-full bg-rose-950/60 hover:bg-rose-950/85 border border-rose-500/45 text-rose-100 font-display text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-rose-300 text-rose-300" />
              <span>DEMO</span>
            </button>
            <button
              type="button"
              onClick={onOpenRefer}
              className="min-h-[48px] rounded-full bg-emerald-950/60 hover:bg-emerald-950/85 border border-emerald-500/45 text-emerald-100 font-display text-xs font-extrabold tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Gift className="w-3.5 h-3.5 text-emerald-300" />
              <span className="truncate">
                {settings.referRewardText || 'Refer & Earn ₹50'}
              </span>
            </button>
          </div>
        </div>

        {/* Quiet Admin Link */}
        <footer className="mt-7 text-center">
          <p className="text-[11px] text-slate-500">
            {settings.footerText || `${settings.appName} · Official Portal`}
          </p>
          <a
            href="/admin"
            onClick={(e) => {
              e.preventDefault();
              window.history.pushState({}, '', '/admin');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }}
            className="inline-block mt-1.5 text-[11px] font-semibold text-amber-400/65 hover:text-amber-300"
          >
            Admin Panel
          </a>
        </footer>
      </main>

      {/* Notice Popup */}
      {showNotice && (
        <div
          className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Latest Notice"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#120f0b] border border-amber-500/40 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <h2 className="font-display text-sm font-extrabold text-amber-100 uppercase">
                  Official Notice
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNotice(false)}
                aria-label="Close notice"
                className="w-7 h-7 rounded-full bg-white/8 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed mt-3">
              {settings.popupText}
            </p>
            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 w-full min-h-[40px] rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Open Official Telegram
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
