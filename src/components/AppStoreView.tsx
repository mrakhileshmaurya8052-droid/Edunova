import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Film,
  Gift,
  Globe,
  HelpCircle,
  Info,
  Layers,
  LayoutGrid,
  LogOut,
  Newspaper,
  Phone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {
  AppItem,
  EduNovaSettings,
  PaymentSubmission,
  STORE_CATEGORIES,
  StoreCategory,
} from '../types';
import {normalizeTelegramUrl} from '../utils/image';
import {AppLogoMark} from './AppLogoMark';

interface AppStoreViewProps {
  settings: EduNovaSettings;
  apps: AppItem[];
  currentSubmission: PaymentSubmission | null;
  onOpenApp: (app: AppItem) => void;
  onOpenRefer: () => void;
  onRefresh: () => void;
  onLogout: () => void;
}

const CATEGORY_META: Record<
  StoreCategory,
  {icon: React.ComponentType<{className?: string}>; short: string; gradient: string}
> = {
  Apps: {
    icon: LayoutGrid,
    short: 'APPS',
    gradient: 'from-amber-900/50 via-[#16120a] to-indigo-950/60',
  },
  Batch: {
    icon: Layers,
    short: 'BATCH',
    gradient: 'from-amber-900/50 via-[#17120a] to-orange-950/55',
  },
  Books: {
    icon: BookOpen,
    short: 'BOOKS',
    gradient: 'from-emerald-950/70 via-[#0e1513] to-cyan-950/60',
  },
  Test: {
    icon: ClipboardCheck,
    short: 'TEST',
    gradient: 'from-indigo-950/75 via-[#101222] to-violet-950/60',
  },
  Quiz: {
    icon: HelpCircle,
    short: 'QUIZ',
    gradient: 'from-fuchsia-950/65 via-[#150e1c] to-indigo-950/60',
  },
  Newspaper: {
    icon: Newspaper,
    short: 'NEWSPAPER',
    gradient: 'from-slate-800/80 via-[#101318] to-sky-950/60',
  },
  Cricket: {
    icon: Trophy,
    short: 'CRICKET',
    gradient: 'from-emerald-950/75 via-[#0d1812] to-amber-950/55',
  },
  Movie: {
    icon: Film,
    short: 'MOVIE',
    gradient: 'from-rose-950/70 via-[#1a0d12] to-indigo-950/60',
  },
  'Current Affairs': {
    icon: Globe,
    short: 'CURRENT AFFAIRS',
    gradient: 'from-sky-950/75 via-[#0d141d] to-amber-950/50',
  },
  'Khatu Premium Number': {
    icon: Phone,
    short: 'PREMIUM NO.',
    gradient: 'from-amber-900/65 via-[#181207] to-orange-950/65',
  },
};

export const AppStoreView: React.FC<AppStoreViewProps> = ({
  settings,
  apps,
  currentSubmission,
  onOpenApp,
  onOpenRefer,
  onRefresh,
  onLogout,
}) => {
  const [activeCategory, setActiveCategory] = useState<'ALL' | 'SAVED' | StoreCategory>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showNotice, setShowNotice] = useState(false);
  const [dismissedBroadcastAt, setDismissedBroadcastAt] = useState<string>('');
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('ksl_saved_apps_v1');
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    } catch {
      return [];
    }
  });

  const toggleSaved = (id: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        window.localStorage.setItem('ksl_saved_apps_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const broadcast = settings.broadcast;
  const broadcastKey = broadcast?.updatedAt || broadcast?.title || '';
  const showBroadcast =
    Boolean(broadcast?.enabled) &&
    Boolean(broadcast?.title?.trim() || broadcast?.message?.trim()) &&
    dismissedBroadcastAt !== broadcastKey;

  const logoSrc = settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark;
  const telegramUrl = normalizeTelegramUrl(settings.telegramLink);

  const enabledApps = useMemo(() => {
    return [...apps]
      .filter((a) => a.enabled !== false)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [apps]);

  const counts = useMemo(() => {
    const map = new Map<StoreCategory, number>();
    for (const cat of STORE_CATEGORIES) map.set(cat, 0);
    for (const item of enabledApps) {
      const cat = (item.category || 'Apps') as StoreCategory;
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return map;
  }, [enabledApps]);

  const savedCount = useMemo(
    () => enabledApps.filter((a) => savedIds.includes(a.id)).length,
    [enabledApps, savedIds]
  );

  const query = search.trim().toLowerCase();

  const filteredBySearch = useMemo(() => {
    const base =
      activeCategory === 'SAVED'
        ? enabledApps.filter((a) => savedIds.includes(a.id))
        : enabledApps;
    if (!query) return base;
    return base.filter(
      (a) =>
        a.name.toLowerCase().includes(query) ||
        (a.subtitle || '').toLowerCase().includes(query) ||
        (a.category || '').toLowerCase().includes(query)
    );
  }, [activeCategory, enabledApps, query, savedIds]);

  const visibleSections = useMemo(() => {
    const targetCats: StoreCategory[] =
      activeCategory === 'ALL' || activeCategory === 'SAVED'
        ? STORE_CATEGORIES
        : [activeCategory];
    return targetCats
      .map((category) => ({
        category,
        items: filteredBySearch.filter(
          (item) => (item.category || 'Apps') === category
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [activeCategory, filteredBySearch]);

  const handleRefresh = () => {
    setRefreshing(true);
    onRefresh();
    window.setTimeout(() => setRefreshing(false), 700);
  };

  const userName = currentSubmission?.name || 'Member';

  return (
    <div className="min-h-dvh w-full bg-[#090806] text-white relative overflow-x-hidden pb-16">
      {/* Subtle warm obsidian-amber ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_80%_40%_at_50%_-4%,rgba(245,158,11,0.16)_0%,rgba(9,8,6,0)_72%)]"
      />

      {/* Sticky Top Header matching Video 1 (0:56) */}
      <header className="sticky top-0 z-30 bg-[#0b0a07]/92 backdrop-blur-xl border-b border-amber-500/18 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full overflow-hidden ring-2 ring-amber-400/70 shrink-0 shadow-[0_0_20px_-4px_rgba(245,158,11,0.55)]">
              <img
                src={logoSrc}
                alt={settings.appName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <h1 className="font-display text-sm sm:text-base font-extrabold text-amber-200 uppercase truncate">
                {settings.appName.replace(/\s+learning$/i, '').toUpperCase() ||
                  'KHATU SHYAM'}
              </h1>
              <p className="text-[9px] sm:text-[10px] font-bold tracking-[0.18em] text-amber-400/80 uppercase truncate">
                LEARNING PLATFORM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowNotice(true)}
              aria-label="Notices"
              className="w-9 h-9 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-amber-200 flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenRefer}
              aria-label="Refer and earn"
              className="w-9 h-9 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/30 text-emerald-300 flex items-center justify-center cursor-pointer"
            >
              <Gift className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Refresh store"
              className="w-9 h-9 rounded-xl bg-white/6 hover:bg-white/12 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="w-9 h-9 rounded-xl bg-white/6 hover:bg-rose-500/20 border border-white/10 text-slate-200 hover:text-rose-200 flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 w-full max-w-3xl mx-auto px-4 pt-4 space-y-5">
        {showBroadcast && broadcast && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 ${
              broadcast.level === 'urgent'
                ? 'bg-rose-950/80 border-rose-400/50 text-rose-100'
                : broadcast.level === 'promo'
                  ? 'bg-amber-950/75 border-amber-400/50 text-amber-100'
                  : 'bg-sky-950/75 border-sky-400/45 text-sky-100'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {broadcast.level === 'urgent' ? (
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-rose-300" />
              ) : broadcast.level === 'promo' ? (
                <Sparkles className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" />
              ) : (
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-sky-300" />
              )}
              <div className="min-w-0">
                {broadcast.title && (
                  <p className="text-xs font-extrabold leading-snug">{broadcast.title}</p>
                )}
                {broadcast.message && (
                  <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                    {broadcast.message}
                  </p>
                )}
              </div>
            </div>
            {broadcast.dismissible !== false && (
              <button
                type="button"
                aria-label="Dismiss announcement"
                onClick={() => setDismissedBroadcastAt(broadcastKey)}
                className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Welcome Back Banner matching Video 1 (0:56) */}
        <section className="rounded-[22px] bg-[#14110c]/95 border border-amber-500/28 px-4 py-3.5 shadow-[0_14px_40px_-18px_rgba(0,0,0,0.9)]">
          <p className="text-xs text-slate-400 font-medium">Welcome back,</p>
          <div className="flex items-center flex-wrap gap-2 mt-0.5">
            <h2 className="font-display text-xl font-extrabold text-white">
              {userName}
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/45 text-[10px] font-extrabold text-amber-300 uppercase tracking-wider">
              <Crown className="w-3 h-3" />
              PREMIUM
            </span>
          </div>
          <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 mt-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
            <span>Access Approved</span>
          </p>
        </section>

        {/* Stores Header + Search + Category Filter Chips */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-2xl font-extrabold text-white">
              Stores
            </h3>
            <span className="text-xs font-extrabold text-amber-400 tabular-nums">
              {enabledApps.length} total
            </span>
          </div>

          <div className="flex items-center gap-2.5 rounded-2xl bg-[#14120e] border border-white/12 focus-within:border-amber-400/60 px-3.5 min-h-[48px] transition-colors">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search apps, cricket, movies..."
              className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="w-6 h-6 rounded-full bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Horizontal Scrollable Category Chips */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setActiveCategory('ALL')}
              className={`shrink-0 min-h-[38px] px-4 rounded-full font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                activeCategory === 'ALL'
                  ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.65)]'
                  : 'bg-[#16130e] border border-white/12 text-slate-200 hover:border-amber-400/40'
              }`}
            >
              ALL
            </button>

            <button
              type="button"
              onClick={() => setActiveCategory('SAVED')}
              className={`shrink-0 min-h-[38px] px-3.5 rounded-full font-display text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeCategory === 'SAVED'
                  ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.65)]'
                  : 'bg-[#16130e] border border-white/12 text-slate-200 hover:border-amber-400/40'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span>SAVED</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                  activeCategory === 'SAVED'
                    ? 'bg-black/20 text-slate-950'
                    : 'bg-white/10 text-amber-300'
                }`}
              >
                {savedCount}
              </span>
            </button>

            {STORE_CATEGORIES.map((cat) => {
              const meta = CATEGORY_META[cat];
              const Icon = meta.icon;
              const isSelected = activeCategory === cat;
              const count = counts.get(cat) || 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 min-h-[38px] px-3.5 rounded-full font-display text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.65)]'
                      : 'bg-[#16130e] border border-white/12 text-slate-200 hover:border-amber-400/40'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{meta.short}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                      isSelected
                        ? 'bg-black/20 text-slate-950'
                        : 'bg-white/10 text-amber-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Category Sections */}
        {visibleSections.length === 0 ? (
          <div className="rounded-[22px] bg-[#14110c] border border-white/10 py-14 px-5 text-center">
            <p className="font-display text-base font-bold text-slate-200">
              {apps.length === 0
                ? 'New apps coming soon'
                : activeCategory === 'SAVED'
                  ? 'No saved apps yet'
                  : 'No items found'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {apps.length === 0
                ? 'Apps added from the Admin Panel will appear here automatically.'
                : activeCategory === 'SAVED'
                  ? 'Tap the bookmark icon on any app card to save it here for quick access.'
                  : 'Try clearing your search or selecting another category.'}
            </p>
          </div>
        ) : (
          <div className="space-y-7">
            {visibleSections.map(({category, items}) => {
              const meta = CATEGORY_META[category];
              const Icon = meta.icon;
              const isAppsCategory = category === 'Apps';

              return (
                <section key={category} className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h4 className="font-display text-base font-extrabold text-white">
                        {category}
                      </h4>
                    </div>
                    <span className="text-xs font-bold text-slate-400 tabular-nums">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  {isAppsCategory ? (
                    /* 2-Column Icon Cards with VIP Crown & Indigo OPEN THIS APP Button (Video 1 0:56–1:08) */
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                      {items.map((app) => {
                        const isVip = (app.badgeText || '')
                          .toUpperCase()
                          .includes('VIP');
                        return (
                          <article
                            key={app.id}
                            className="relative rounded-[22px] bg-gradient-to-b from-[#17120a] to-[#0f0c08] border border-amber-500/30 hover:border-amber-400/65 pt-5 pb-3 px-3 flex flex-col items-center text-center shadow-[0_14px_34px_-16px_rgba(0,0,0,0.92),0_0_24px_-18px_rgba(245,158,11,0.45)] transition-all"
                          >
                            {isVip && (
                              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 text-[9px] font-extrabold text-white uppercase tracking-wider shadow-[0_4px_12px_rgba(245,158,11,0.45)]">
                                <Crown className="w-2.5 h-2.5" />
                                VIP
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleSaved(app.id)}
                              aria-label={savedIds.includes(app.id) ? 'Remove from saved' : 'Save app'}
                              className={`absolute top-2.5 right-2.5 w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                                savedIds.includes(app.id)
                                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                                  : 'bg-black/35 border-white/10 text-slate-400 hover:text-amber-200'
                              }`}
                            >
                              <Bookmark
                                className="w-3.5 h-3.5"
                                fill={savedIds.includes(app.id) ? 'currentColor' : 'none'}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenApp(app)}
                              className="mb-3 cursor-pointer flex items-center justify-center"
                            >
                              <AppLogoMark app={app} size="lg" />
                            </button>

                            <div className="flex items-center justify-center gap-1 max-w-full mb-3">
                              <h5 className="font-display text-xs sm:text-[13px] font-extrabold text-white uppercase truncate">
                                {app.name}
                              </h5>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            </div>

                            <button
                              type="button"
                              onClick={() => onOpenApp(app)}
                              className="mt-auto w-full min-h-[38px] rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600 hover:brightness-110 text-white font-display text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider flex items-center justify-center gap-1 shadow-[0_8px_20px_-8px_rgba(99,102,241,0.7)] cursor-pointer active:scale-[0.98]"
                            >
                              <span>OPEN THIS APP</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    /* Full-Width / Responsive Thumbnail Cards (Video 1 1:09–1:15) */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {items.map((item) => {
                        const isVip = (item.badgeText || '')
                          .toUpperCase()
                          .includes('VIP');
                        return (
                          <article
                            key={item.id}
                            className="rounded-[22px] overflow-hidden bg-[#12100d] border border-white/12 hover:border-amber-400/45 shadow-[0_16px_40px_-18px_rgba(0,0,0,0.92)] flex flex-col transition-all"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenApp(item)}
                              className="relative w-full aspect-[16/9] overflow-hidden bg-slate-900 cursor-pointer block"
                            >
                              {item.thumbnailDataUrl ? (
                                <img
                                  src={item.thumbnailDataUrl}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div
                                  className={`w-full h-full bg-gradient-to-br ${meta.gradient} flex flex-col items-center justify-center gap-2 px-4`}
                                >
                                  <Icon className="w-10 h-10 text-amber-300/80" />
                                  <span className="font-display text-sm font-extrabold text-amber-100/90 uppercase tracking-wider text-center">
                                    {item.name}
                                  </span>
                                </div>
                              )}
                              <span
                                className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow ${
                                  isVip
                                    ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white'
                                    : 'bg-emerald-500 text-slate-950'
                                }`}
                              >
                                {item.badgeText || (isVip ? 'VIP' : 'FREE')}
                              </span>
                            </button>

                            <div className="p-3.5 flex flex-col gap-3 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h5 className="font-display text-sm font-extrabold text-white truncate">
                                    {item.name}
                                  </h5>
                                  {item.subtitle && (
                                    <p className="text-xs text-slate-400 truncate mt-0.5">
                                      {item.subtitle}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleSaved(item.id)}
                                    aria-label={savedIds.includes(item.id) ? 'Remove from saved' : 'Save item'}
                                    className={`w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                                      savedIds.includes(item.id)
                                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                                        : 'bg-white/6 border-white/10 text-slate-400 hover:text-amber-200'
                                    }`}
                                  >
                                    <Bookmark
                                      className="w-3.5 h-3.5"
                                      fill={savedIds.includes(item.id) ? 'currentColor' : 'none'}
                                    />
                                  </button>
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => onOpenApp(item)}
                                className="mt-auto w-full min-h-[42px] rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600 hover:brightness-110 text-white font-display text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-[0_8px_22px_-8px_rgba(99,102,241,0.75)] cursor-pointer active:scale-[0.98]"
                              >
                                <span>OPEN THIS APP</span>
                                <ArrowUpRight className="w-4 h-4" />
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {/* Footer Telegram CTA */}
        <div className="pt-4 text-center">
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-sky-500/12 border border-sky-400/35 text-xs font-bold text-sky-200 hover:bg-sky-500/20"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Official Telegram Updates</span>
          </a>
        </div>
      </main>

      {/* Notice Modal */}
      {showNotice && (
        <div
          className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Official notice"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-[#120f0b] border border-amber-500/40 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-sm font-extrabold text-amber-100 uppercase">
                Latest Updates
              </h2>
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
              Join Telegram Channel
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
