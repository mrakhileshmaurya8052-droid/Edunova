import React, {useEffect} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {AppItem, ServerLink} from '../types';
import {AppLogoMark} from './AppLogoMark';

interface ServerPickerModalProps {
  app: AppItem;
  onSelectServer: (server: ServerLink) => void;
  onClose: () => void;
}

export const ServerPickerModal: React.FC<ServerPickerModalProps> = ({
  app,
  onSelectServer,
  onClose,
}) => {
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const servers: ServerLink[] =
    Array.isArray(app.servers) && app.servers.length > 0
      ? app.servers.filter((s) => s && (s.url?.trim() || s.id?.trim()))
      : [{id: 'srv-1', label: 'Server', url: app.url}];

  const isVip = (app.badgeText || '').toUpperCase().includes('VIP');
  const categoryLabel = (app.category || 'GENERAL').toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/68 backdrop-blur-[2px] flex items-end justify-center overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Select server for ${app.name}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] bg-[#faf9f6] text-slate-900 px-5 pt-5 pb-7 shadow-[0_-20px_60px_rgba(0,0,0,0.65)] animate-[slideUp_180ms_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="shrink-0">
              {app.thumbnailDataUrl && app.category !== 'Apps' ? (
                <div className="w-12 h-12 rounded-2xl overflow-hidden bg-slate-900 ring-1 ring-slate-200">
                  <img
                    src={app.thumbnailDataUrl}
                    alt={app.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <AppLogoMark app={app} size="sm" />
              )}
            </div>

            <div className="min-w-0">
              <h2 className="font-display text-base font-extrabold text-slate-950 uppercase truncate">
                {app.name}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-[10px] font-extrabold text-slate-700 tracking-wide">
                  {categoryLabel}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide ${
                    isVip
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {isVip ? 'VIP UNLOCKED' : 'UNLOCKED'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close server picker"
            className="w-9 h-9 rounded-full bg-slate-200/80 hover:bg-slate-300/80 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 mt-4">
          Pick a server below — opens smoothly inside the secure hidden viewer.
        </p>

        {/* Server Rows */}
        <div className="mt-3.5 space-y-2.5 max-h-[50dvh] overflow-y-auto overscroll-contain">
          {servers.map((srv, idx) => (
            <button
              key={srv.id || `srv-${idx}`}
              type="button"
              onClick={() => onSelectServer(srv)}
              className="w-full rounded-2xl bg-white hover:bg-amber-50/70 active:scale-[0.99] border border-slate-200/90 hover:border-amber-400/70 px-3.5 py-3 flex items-center justify-between gap-3 text-left shadow-sm transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-100/80 border border-amber-300/60 text-amber-800 font-display text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <p className="font-display text-sm font-extrabold text-slate-900 truncate">
                    {srv.label || `Server ${idx + 1}`}
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5 mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                    <span>Ready · secure in-app player</span>
                  </p>
                </div>
              </div>

              <span className="shrink-0 text-xs font-extrabold text-amber-700 flex items-center gap-1">
                <span>Open</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
