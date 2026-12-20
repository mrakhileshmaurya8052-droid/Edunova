import React, {useState} from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {EduNovaSettings} from '../types';
import {TopCheckPopup} from './TopCheckPopup';

interface AccessGateViewProps {
  settings: EduNovaSettings;
  onUnlock: () => void;
  onOpenDownload: () => void;
  onCheckStatus: () => void;
}

export const AccessGateView: React.FC<AccessGateViewProps> = ({
  settings,
  onUnlock,
  onOpenDownload,
  onCheckStatus,
}) => {
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPopup, setShowPopup] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = code.trim();
    if (!entered) {
      setError('Please enter your access code.');
      return;
    }
    if (entered === settings.accessCode) {
      setError(null);
      onUnlock();
      return;
    }
    setError('Invalid access code. Please check and try again.');
  };

  return (
    <div className="min-h-dvh nova-canvas-bg flex flex-col justify-between">
      {/* Top popup with checkmark */}
      <div>
        {showPopup && (
          <TopCheckPopup
            message={settings.popupText}
            showCheckmark={settings.showPopupCheckmark}
            onDismiss={() => setShowPopup(false)}
          />
        )}

        {/* Compact top utility bar */}
        <header className="w-full max-w-5xl mx-auto px-4 pt-4 pb-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#050d24] ring-1 ring-amber-400/60 shadow-[0_4px_16px_rgba(245,158,11,0.3)] overflow-hidden shrink-0">
              <img
                src={settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
                alt={settings.appName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="font-display text-[15px] sm:text-2xl font-extrabold tracking-wide sm:tracking-wider leading-tight text-white uppercase truncate">
              {settings.appName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenDownload}
              className="min-h-[40px] px-3 rounded-xl border border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
          </div>
        </header>
      </div>

      {/* Main Entry Content */}
      <main className="w-full max-w-5xl mx-auto px-4 py-6 sm:py-10 flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Stylish EduNova Banner */}
          <div className="lg:col-span-7 relative rounded-3xl overflow-hidden border border-sky-400/35 shadow-[0_20px_50px_-15px_rgba(14,165,233,0.3)] min-h-[210px] sm:min-h-[280px] flex items-center justify-center">
            <img
              src={settings.heroBannerDataUrl || GENERATED_ASSETS.entryBanner}
              alt={`${settings.appName} study portal banner`}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060914]/90 via-[#060914]/35 to-[#060914]/45" />

            <div className="relative z-10 text-center px-6 py-8 max-w-lg">
              <div className="inline-flex items-center gap-1.5 text-emerald-300 text-xs font-semibold tracking-widest uppercase mb-3">
                <Check className="w-4 h-4" strokeWidth={3} />
                Verified Learning Portal
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white uppercase drop-shadow-[0_4px_20px_rgba(0,0,0,0.75)] [text-wrap:balance]">
                {settings.appName}
              </h1>
              <p className="mt-3 text-sm sm:text-base font-medium text-amber-300 tracking-wide">
                All Top Study Apps in One Place
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-sky-100/85">
                <span>Fast Access</span>
                <span aria-hidden="true">·</span>
                <span>Web + Mobile App</span>
                <span aria-hidden="true">·</span>
                <span>Instant Updates</span>
              </div>
            </div>
          </div>

          {/* Access Code Card */}
          <div className="lg:col-span-5 nova-store-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3 mb-5">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-white leading-tight">
                    Enter Access Code
                  </h2>
                  <p className="text-xs text-amber-100/70 mt-0.5">
                    Unlock payment verification & study store
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="access-code-input"
                    className="block text-xs font-semibold text-amber-100/85 mb-2 tracking-wide"
                  >
                    Access Code
                  </label>
                  <div className="relative">
                    <input
                      id="access-code-input"
                      type={showCode ? 'text' : 'password'}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter access code..."
                      autoComplete="off"
                      className="w-full h-12 rounded-xl bg-[#090d1a]/90 border border-sky-400/35 px-4 pr-12 text-sm font-medium text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/25 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCode((v) => !v)}
                      aria-label={showCode ? 'Hide access code' : 'Show access code'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-200 transition-colors"
                    >
                      {showCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {error && (
                    <p className="mt-2 text-xs font-medium text-rose-400" role="alert">
                      {error}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="w-full h-12 rounded-full nova-open-btn text-white text-sm font-bold tracking-wide uppercase flex items-center justify-center gap-2 cursor-pointer"
                >
                  Continue to Payment
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onCheckStatus}
                  className="w-full h-11 rounded-full border border-emerald-400/45 bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-200 text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Check My Status
                </button>
              </form>
            </div>

            <div className="mt-6 pt-4 border-t border-amber-500/20 flex items-center justify-between gap-3 text-xs text-amber-100/70">
              <span>Step 1 of 3 · Entry Gate</span>
              <span className="text-emerald-300/90 font-semibold">Verified Portal</span>
            </div>
          </div>
        </div>
      </main>

      {/* Subtle footer */}
      <footer className="w-full max-w-5xl mx-auto px-4 pb-5 pt-2 flex items-center justify-center text-xs text-slate-400">
        <span>© {new Date().getFullYear()} {settings.appName}. All rights reserved.</span>
      </footer>
    </div>
  );
};
