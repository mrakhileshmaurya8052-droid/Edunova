import React from 'react';
import {CheckCircle2, Crown, X} from 'lucide-react';
import {AppItem} from '../types';
import {AppLogoMark} from './AppLogoMark';

interface DemoModalProps {
  apps: AppItem[];
  onClose: () => void;
  onUnlockClick: () => void;
}

export const DemoModal: React.FC<DemoModalProps> = ({
  apps,
  onClose,
  onUnlockClick,
}) => {
  const visible = apps.filter((a) => a.enabled !== false);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/82 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Apps inside the store"
    >
      <div className="w-full max-w-md max-h-[86dvh] flex flex-col rounded-[26px] bg-[#0b0a08] border border-amber-500/35 shadow-[0_24px_80px_rgba(0,0,0,0.92),0_0_40px_-14px_rgba(245,158,11,0.35)] overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-white/8 flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[10px] font-extrabold tracking-[0.2em] text-amber-400 uppercase">
              DEMO
            </p>
            <h2 className="font-display text-lg font-extrabold text-white leading-tight mt-0.5">
              Apps inside the store
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              These are previews only. Apps open after you get access.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close demo preview"
            className="w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Scrollable Grid */}
        <div className="flex-1 overflow-y-auto px-4 py-4">
          {visible.length === 0 ? (
            <p className="text-center text-sm text-slate-400 py-10">
              Preview apps will appear here once added by Admin.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {visible.map((app) => {
                const isThumb =
                  app.cardStyle === 'thumbnail' ||
                  (app.category && app.category !== 'Apps');
                const isVip = (app.badgeText || '').toUpperCase().includes('VIP');
                return (
                  <div
                    key={app.id}
                    className={`relative rounded-2xl p-2.5 flex flex-col items-center text-center overflow-hidden ${
                      isVip
                        ? 'bg-[#141008] border border-amber-500/35'
                        : 'bg-[#0f0f10] border border-white/10'
                    }`}
                  >
                    {isThumb ? (
                      <div className="w-full aspect-[16/10] rounded-xl overflow-hidden bg-slate-900 relative mb-2">
                        {app.thumbnailDataUrl ? (
                          <img
                            src={app.thumbnailDataUrl}
                            alt={app.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-900/40 via-slate-900 to-indigo-950/60">
                            <span className="font-display text-xs font-extrabold text-amber-200/85 uppercase px-2 line-clamp-1">
                              {app.category || app.name}
                            </span>
                          </div>
                        )}
                        <span
                          className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wide ${
                            isVip
                              ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white'
                              : 'bg-emerald-500 text-slate-950'
                          }`}
                        >
                          {app.badgeText || (isVip ? 'VIP' : 'FREE')}
                        </span>
                      </div>
                    ) : (
                      <>
                        {isVip && (
                          <span className="mb-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-600 text-[9px] font-extrabold text-white uppercase tracking-wider shadow">
                            <Crown className="w-2.5 h-2.5" />
                            VIP
                          </span>
                        )}
                        <div className="mb-2 flex items-center justify-center">
                          <AppLogoMark app={app} size="md" />
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-center gap-1 max-w-full px-1">
                      <span className="font-display text-[11px] font-extrabold text-white uppercase truncate">
                        {app.name}
                      </span>
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                    </div>
                    <span className="text-[9px] font-semibold tracking-[0.14em] text-slate-400 uppercase mt-1">
                      PREVIEW ONLY
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="p-3.5 border-t border-white/8 bg-[#090806] shrink-0">
          <button
            type="button"
            onClick={onUnlockClick}
            className="w-full min-h-[44px] rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 text-slate-950 font-display text-sm font-extrabold uppercase tracking-wide shadow-[0_8px_24px_-6px_rgba(245,158,11,0.65)] cursor-pointer active:scale-[0.99]"
          >
            Enter Access Code to Unlock →
          </button>
        </div>
      </div>
    </div>
  );
};
