import React, {useState} from 'react';
import {ArrowLeft, ExternalLink, RefreshCw, ShieldCheck, X} from 'lucide-react';
import {AppItem} from '../types';
import {normalizeUrl} from '../utils/image';

interface WebViewModalProps {
  app: AppItem;
  onClose: () => void;
}

export const WebViewModal: React.FC<WebViewModalProps> = ({app, onClose}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const safeUrl = normalizeUrl(app.url);

  const handleOpenFallback = () => {
    const link = document.createElement('a');
    link.href = safeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#040710] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={app.name}
    >
      {/* Hidden Link Header — URL is never shown to users */}
      <div className="shrink-0 bg-[#091022] border-b border-sky-500/40 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to App Store"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white uppercase truncate flex items-center gap-1.5">
              <span className="truncate">{app.name}</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </h2>
            <p className="text-[11px] text-emerald-300/85 truncate">
              Secure In-App View
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload app"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleOpenFallback}
            title="Open externally"
            className="min-h-[40px] px-3 rounded-xl bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close app"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative bg-white">
        <iframe
          key={reloadKey}
          src={safeUrl}
          title={app.name}
          className="w-full h-full border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
        />
      </div>

      <div className="shrink-0 bg-[#091022] border-t border-slate-800 px-4 py-2 text-[11px] text-slate-300 flex items-center justify-between gap-3">
        <span>If the page stays blank, tap Open to launch it directly.</span>
        <button
          type="button"
          onClick={handleOpenFallback}
          className="text-sky-300 hover:text-sky-200 font-semibold whitespace-nowrap shrink-0 underline underline-offset-2 cursor-pointer"
        >
          Open Now
        </button>
      </div>
    </div>
  );
};
