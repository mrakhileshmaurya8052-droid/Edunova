import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowRight,
  AudioLines,
  Clock,
  Crown,
  Download,
  ExternalLink,
  Globe,
  Home,
  Search,
  Send,
  User,
  X,
} from 'lucide-react';
import {GENERATED_ASSETS, UPCOMING_APPS} from '../data/defaults';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {AppItem, EduNovaSettings, StoreTab} from '../types';
import {normalizeTelegramUrl} from '../utils/image';
import {AppLogoMark} from './AppLogoMark';
import {TopCheckPopup} from './TopCheckPopup';

interface AppStoreViewProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  onOpenApp: (app: AppItem) => void;
  onOpenDownload: () => void;
}

export const AppStoreView: React.FC<AppStoreViewProps> = ({
  settings,
  apps,
  onOpenApp,
  onOpenDownload,
}) => {
  const {isInstalled} = usePWAInstall();
  const [activeTab, setActiveTab] = useState<StoreTab>('home');
  const [query, setQuery] = useState('');
  const [slideIndex, setSlideIndex] = useState(0);
  const [showPopup, setShowPopup] = useState(true);

  const slides = useMemo(
    () => [
      {
        id: 'main',
        image: settings.heroBannerDataUrl || GENERATED_ASSETS.heroBannerPrimary,
        title: settings.appName.toUpperCase(),
        subtitle: 'ALL STUDY APPS IN ONE PLACE',
        ctaLabel: null as string | null,
      },
      {
        id: 'updates',
        image: GENERATED_ASSETS.heroBannerAlt,
        title: settings.appName.toUpperCase(),
        subtitle: 'DAILY BATCHES & STUDY NOTES',
      },
    ],
    [settings.appName, settings.heroBannerDataUrl]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [slides.length]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        (app.category ?? '').toLowerCase().includes(q)
    );
  }, [apps, query]);

  const marqueeLoop = `${settings.telegramText}   •   ${settings.telegramText}   •   `;

  return (
    <div className="min-h-dvh nova-canvas-bg pb-28">
      {/* Top Sticky App Bar + Search matching attached screenshot */}
      <header className="sticky top-0 z-30 bg-[#060a16]/92 backdrop-blur-lg nova-header-divider">
        <div className="w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-3 pb-3.5 space-y-3">
          {/* Row 1: Logo + Wordmark + LIVE / Download / Admin */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#050d24] ring-1 ring-amber-400/65 shadow-[0_4px_16px_rgba(245,158,11,0.3)] overflow-hidden shrink-0">
                <img
                  src={settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
                  alt={settings.appName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h1 className="font-display text-[16px] sm:text-2xl font-extrabold tracking-wide sm:tracking-wider leading-tight text-white uppercase truncate">
                {settings.appName}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={onOpenDownload}
                  title="Install Android App"
                  aria-label="Install Android App"
                  className="min-h-[36px] px-2.5 sm:px-3 rounded-full border border-sky-400/45 bg-sky-500/12 hover:bg-sky-500/24 text-sky-200 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Install App</span>
                  <span className="sm:hidden">App</span>
                </button>
              )}
              <div
                className="h-9 px-3 rounded-full border border-emerald-500/60 bg-emerald-950/60 flex items-center gap-2 text-emerald-300 text-xs font-extrabold tracking-wider uppercase whitespace-nowrap"
                aria-label="Store status: Live"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                LIVE
              </div>
            </div>
          </div>

          {/* Row 2: Search Bar */}
          {activeTab === 'home' && (
            <div className="relative">
              <Search className="w-4.5 h-4.5 text-emerald-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="SEARCH APP..."
                aria-label="Search study apps"
                className="w-full h-11 sm:h-12 rounded-2xl bg-[#111724]/95 border border-slate-700/75 pl-11 pr-12 text-xs sm:text-sm font-semibold tracking-wider text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400/75 focus:ring-2 focus:ring-sky-500/20 transition"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-400/80"
                >
                  <AudioLines className="w-5 h-5" />
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 space-y-4 sm:space-y-5">
        {activeTab === 'home' && showPopup && settings.popupText.trim() && (
          <div className="-mx-3 sm:-mx-4 -mt-3">
            <TopCheckPopup
              message={settings.popupText}
              showCheckmark={settings.showPopupCheckmark}
              onDismiss={() => setShowPopup(false)}
            />
          </div>
        )}
        {activeTab === 'home' && (
          <>
            {/* Hero Banner Slider matching attached screenshot */}
            <section
              aria-label="Featured banner"
              className="relative w-full rounded-2xl sm:rounded-3xl overflow-hidden border border-sky-400/40 shadow-[0_14px_38px_-12px_rgba(14,165,233,0.34)] aspect-[16/8.2] sm:aspect-[16/5.6] lg:aspect-[16/4.6]"
            >
              {slides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className={`absolute inset-0 transition-opacity duration-500 ${
                    idx === slideIndex ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                  }`}
                >
                  <img
                    src={slide.image}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#060914]/82 via-[#060914]/25 to-[#060914]/30" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pb-4">
                    <h2 className="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-[0.04em] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] uppercase leading-tight [text-wrap:balance]">
                      {slide.title}
                    </h2>
                    <div className="mt-1.5 sm:mt-2 flex items-center gap-2.5 text-amber-300 font-bold text-[11px] sm:text-sm tracking-[0.22em] uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                      <span className="h-px w-6 bg-amber-300/60 hidden sm:inline-block" />
                      <span>{slide.subtitle}</span>
                      <span className="h-px w-6 bg-amber-300/60 hidden sm:inline-block" />
                    </div>
                  </div>
                </div>
              ))}

              {/* Pagination dots inside banner bottom */}
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#060914]/65 backdrop-blur-sm border border-white/10">
                {slides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    aria-label={`Show banner slide ${idx + 1}`}
                    className={`w-2.5 h-2.5 rounded-full transition-all cursor-pointer ${
                      idx === slideIndex
                        ? 'bg-sky-400 scale-110 shadow-[0_0_8px_#38bdf8]'
                        : 'bg-slate-400/50 hover:bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </section>

            {/* Scrolling Telegram Marquee + JOIN NOW matching screenshot */}
            {settings.showTelegramStrip && (
              <section
                aria-label="Telegram updates"
                className="rounded-2xl border border-cyan-500/45 bg-[#07111e] overflow-hidden flex items-stretch shadow-[0_8px_24px_-12px_rgba(6,182,212,0.45)]"
              >
                <div className="flex-1 min-w-0 overflow-hidden flex items-center py-3 px-3 nova-marquee-container">
                  <div className="nova-marquee-track text-xs sm:text-sm font-bold tracking-wider text-slate-100 uppercase whitespace-nowrap">
                    <span className="pr-6">{marqueeLoop}</span>
                    <span className="pr-6" aria-hidden="true">
                      {marqueeLoop}
                    </span>
                  </div>
                </div>

                <a
                  href={normalizeTelegramUrl(settings.telegramLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 bg-gradient-to-r from-[#0d4d63] to-[#0a637a] hover:from-[#12627d] hover:to-[#0d7894] border-l border-cyan-400/35 px-3.5 sm:px-5 py-2.5 flex items-center gap-2.5 transition-colors"
                >
                  <div className="w-8 h-8 rounded-full bg-sky-400 flex items-center justify-center shrink-0 shadow-[0_2px_10px_rgba(56,189,248,0.55)]">
                    <Send className="w-4 h-4 text-white -ml-0.5" />
                  </div>
                  <div className="text-left leading-tight whitespace-nowrap">
                    <div className="text-[10px] font-semibold tracking-wider text-cyan-100 uppercase">
                      Telegram
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold tracking-wide text-white uppercase">
                      Join Now
                    </div>
                  </div>
                </a>
              </section>
            )}

            {/* App Store Grid — 2 columns on mobile, 3-4 on desktop */}
            {filteredApps.length > 0 ? (
              <section
                aria-label="Study apps"
                className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3.5 gap-y-6 sm:gap-x-5 sm:gap-y-7 pt-3"
              >
                {filteredApps.map((app) => (
                  <article
                    key={app.id}
                    className="nova-store-card relative rounded-2xl px-3.5 pt-8 pb-4 sm:px-4 sm:pt-9 sm:pb-5 flex flex-col items-center text-center"
                  >
                    {/* Top overlapping orange VIP crown badge */}
                    <div className="nova-vip-badge absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold tracking-wider text-white uppercase whitespace-nowrap">
                      <Crown className="w-3 h-3" strokeWidth={2.5} />
                      {app.badgeText || 'VIP'}
                    </div>

                    <div className="mb-3.5 sm:mb-4">
                      <AppLogoMark app={app} size="md" />
                    </div>

                    <h3 className="font-display text-sm sm:text-base font-extrabold tracking-wider text-amber-50 uppercase truncate w-full">
                      {app.name}
                    </h3>

                    <p className="mt-1 text-[11px] text-amber-200/60 truncate w-full">
                      Protected Hidden View
                    </p>

                    <button
                      type="button"
                      onClick={() => onOpenApp(app)}
                      className="mt-4 w-full min-h-[42px] px-3 rounded-full nova-open-btn text-white text-[11px] sm:text-xs font-extrabold tracking-wider uppercase flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span className="truncate">Open This App</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </article>
                ))}
              </section>
            ) : (
              <div className="nova-store-card rounded-2xl p-8 text-center">
                <p className="text-sm font-semibold text-amber-100">
                  No apps found matching &ldquo;{query}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="mt-3 px-4 py-2 rounded-full nova-open-btn text-xs font-bold text-white uppercase tracking-wide"
                >
                  Show All Apps
                </button>
              </div>
            )}

          </>
        )}

        {/* OWNER Tab */}
        {activeTab === 'owner' && (
          <section className="max-w-2xl mx-auto space-y-4 pt-2">
            <div className="nova-store-card rounded-3xl p-6 sm:p-7 text-center">
              <div className="mx-auto w-20 h-20 rounded-full bg-[#050d24] ring-2 ring-amber-400/70 shadow-xl overflow-hidden mb-4">
                <img
                  src={settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark}
                  alt={settings.ownerName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white uppercase tracking-wide">
                {settings.ownerName}
              </h2>
              <p className="mt-2 text-sm text-amber-100/80 max-w-md mx-auto">
                {settings.ownerNote}
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href={normalizeTelegramUrl(settings.telegramLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-2xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  Telegram Channel
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>

                <a
                  href={normalizeTelegramUrl(settings.telegramSupportLink || settings.telegramLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 rounded-2xl nova-open-btn text-white text-sm font-bold flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  Telegram Support
                  <ExternalLink className="w-3.5 h-3.5 opacity-75" />
                </a>
              </div>

              <div className="mt-5 pt-5 border-t border-amber-500/20 flex items-center justify-center text-xs text-amber-100/70">
                <span className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-sky-300" />
                  {settings.appName} Official Portal
                </span>
              </div>
            </div>
          </section>
        )}

        {/* SOON Tab */}
        {activeTab === 'soon' && (
          <section className="max-w-2xl mx-auto space-y-4 pt-2">
            <div className="text-center mb-2">
              <h2 className="font-display text-2xl font-extrabold text-white uppercase tracking-wide">
                Coming Soon
              </h2>
              <p className="text-xs sm:text-sm text-sky-200/75 mt-1">
                New study tools and modules planned for upcoming {settings.appName} updates.
              </p>
            </div>

            <div className="space-y-3">
              {UPCOMING_APPS.map((item) => (
                <div
                  key={item.name}
                  className="nova-store-card rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5 text-amber-300" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm sm:text-base font-bold text-amber-50 uppercase truncate">
                        {item.name}
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">{item.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
                    {item.eta}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Floating Bottom Navigation Bar matching attached screenshot */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-md nova-bottom-nav rounded-3xl p-1.5 pb-safe"
      >
        <div className="grid grid-cols-3 gap-1">
          {[
            {id: 'home' as const, label: 'HOME', icon: Home},
            {id: 'owner' as const, label: 'OWNER', icon: User},
            {id: 'soon' as const, label: 'SOON', icon: Clock},
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                  active
                    ? 'nova-bottom-nav-active text-amber-300'
                    : 'text-slate-300/80 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-extrabold tracking-widest uppercase">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
