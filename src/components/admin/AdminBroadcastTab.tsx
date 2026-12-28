import React, {useState} from 'react';
import {
  AlertTriangle,
  Info,
  Megaphone,
  Save,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {BroadcastLevel, BroadcastNotice, EduNovaSettings} from '../../types';

interface AdminBroadcastTabProps {
  settings: EduNovaSettings;
  onUpdateSettings: (patch: Partial<EduNovaSettings>) => void;
}

const PRESETS: Array<{
  label: string;
  level: BroadcastLevel;
  title: string;
  message: string;
  ctaLabel?: string;
}> = [
  {
    label: 'New Batch Live',
    level: 'promo',
    title: 'New Batch Added!',
    message: 'Latest JEE / NEET & Board classes are now unlocked inside the Apps & Batch section.',
    ctaLabel: 'Open Store',
  },
  {
    label: 'Exam Alert',
    level: 'info',
    title: 'Daily Test Series Live',
    message: 'Attempt today’s mock test & daily quiz inside the Test and Quiz tabs for instant practice.',
  },
  {
    label: 'Urgent Update',
    level: 'urgent',
    title: 'Server Refresh Notice',
    message: 'Please tap the refresh icon once in the top bar if any batch takes a second to load.',
  },
];

export const AdminBroadcastTab: React.FC<AdminBroadcastTabProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const initial: BroadcastNotice = settings.broadcast ?? {
    enabled: false,
    title: '',
    message: '',
    level: 'info',
    ctaLabel: '',
    ctaUrl: '',
    dismissible: true,
  };

  const [draft, setDraft] = useState<BroadcastNotice>(initial);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const saveBroadcast = (next: BroadcastNotice) => {
    const clean: BroadcastNotice = {
      ...next,
      title: next.title.trim(),
      message: next.message.trim(),
      ctaLabel: (next.ctaLabel || '').trim(),
      ctaUrl: (next.ctaUrl || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    setDraft(clean);
    onUpdateSettings({broadcast: clean});
    setSavedMsg(clean.enabled ? 'Broadcast is now LIVE for all students!' : 'Broadcast turned OFF');
    window.setTimeout(() => setSavedMsg(null), 2600);
  };

  const levelStyles: Record<BroadcastLevel, {wrap: string; icon: React.ComponentType<{className?: string}>; badge: string}> = {
    info: {
      wrap: 'bg-sky-950/65 border-sky-400/40 text-sky-100',
      icon: Info,
      badge: 'bg-sky-400 text-slate-950',
    },
    promo: {
      wrap: 'bg-amber-950/65 border-amber-400/45 text-amber-100',
      icon: Sparkles,
      badge: 'bg-amber-400 text-slate-950',
    },
    urgent: {
      wrap: 'bg-rose-950/75 border-rose-400/50 text-rose-100',
      icon: AlertTriangle,
      badge: 'bg-rose-500 text-white',
    },
  };

  const PreviewIcon = levelStyles[draft.level].icon;

  return (
    <div className="space-y-5">
      {/* Broadcast Composer */}
      <section className="rounded-2xl bg-[#13110d] border border-amber-500/28 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-extrabold text-amber-200 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-amber-400" />
              Live Broadcast Announcement Banner
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Push real-time alerts, exam notices, or new batch offers straight to every student’s store home screen.
            </p>
          </div>

          <button
            type="button"
            onClick={() => saveBroadcast({...draft, enabled: !draft.enabled})}
            className={`min-h-[38px] px-4 rounded-full text-xs font-extrabold cursor-pointer transition-colors ${
              draft.enabled
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-white/10 text-slate-300 border border-white/15'
            }`}
          >
            {draft.enabled ? 'LIVE ON' : 'OFFLINE'}
          </button>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-400">Quick Presets:</span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  level: p.level,
                  title: p.title,
                  message: p.message,
                  ctaLabel: p.ctaLabel || '',
                }))
              }
              className="px-3 py-1 rounded-full bg-white/6 hover:bg-white/12 border border-white/10 text-[11px] font-bold text-amber-200 cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
              Alert Style
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(['info', 'promo', 'urgent'] as BroadcastLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDraft((d) => ({...d, level: lvl}))}
                  className={`min-h-[38px] rounded-xl text-xs font-extrabold capitalize cursor-pointer border ${
                    draft.level === lvl
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-white/6 text-slate-300 border-white/10'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </label>

          <label className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
              Banner Title
            </span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => setDraft((d) => ({...d, title: e.target.value}))}
              placeholder="e.g. New Batch Live Today!"
              className="w-full min-h-[38px] rounded-xl bg-black/50 border border-white/12 px-3 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
            Message
          </span>
          <textarea
            rows={3}
            value={draft.message}
            onChange={(e) => setDraft((d) => ({...d, message: e.target.value}))}
            placeholder="Write the announcement students will see..."
            className="w-full rounded-xl bg-black/50 border border-white/12 p-3 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.dismissible !== false}
              onChange={(e) => setDraft((d) => ({...d, dismissible: e.target.checked}))}
              className="accent-amber-400 w-4 h-4"
            />
            Students can dismiss banner
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => saveBroadcast({...draft, enabled: true})}
              className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 text-slate-950 font-display text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save & Push Live
            </button>
          </div>
        </div>

        {savedMsg && (
          <p className="text-xs font-bold text-emerald-300">{savedMsg}</p>
        )}
      </section>

      {/* Live Student Preview */}
      <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 space-y-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Student Store Live Preview
        </p>
        <div
          className={`rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 ${levelStyles[draft.level].wrap}`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <PreviewIcon className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${levelStyles[draft.level].badge}`}
                >
                  {draft.level}
                </span>
                <p className="text-xs font-extrabold">
                  {draft.title || 'Announcement title preview'}
                </p>
              </div>
              <p className="text-[11px] opacity-90 mt-1 leading-relaxed">
                {draft.message || 'Your broadcast message will appear right here at the top of the student store.'}
              </p>
            </div>
          </div>
          {draft.dismissible !== false && (
            <X className="w-4 h-4 opacity-60 shrink-0" />
          )}
        </div>
      </section>

      {/* Quick Maintenance Switch */}
      <section className="rounded-2xl bg-[#13110d] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center text-rose-300">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-extrabold text-white">Emergency Maintenance Mode</p>
            <p className="text-[11px] text-slate-400">
              {settings.maintenanceMode
                ? 'ON — Students see offline screen right now.'
                : 'OFF — Store is open to all approved members.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onUpdateSettings({maintenanceMode: !settings.maintenanceMode})}
          className={`min-h-[38px] px-4 rounded-xl text-xs font-extrabold cursor-pointer ${
            settings.maintenanceMode
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200'
          }`}
        >
          {settings.maintenanceMode ? 'Bring Store Online' : 'Turn On Maintenance'}
        </button>
      </section>
    </div>
  );
};
