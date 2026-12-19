import React, {useState} from 'react';
import {ArrowLeft, ExternalLink, RefreshCw, X} from 'lucide-react';
import {AppItem} from '../types';
import {normalizeUrl} from '../utils/image';

interface WebViewModalProps {
  app: AppItem;
  onClose: () => void;
}

export const WebViewModal: React.FC<WebViewModalProps> = ({app, onClose}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const safeUrl = normalizeUrl(app.url);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#040710] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`${app.name} WebView`}
    >
      <div className="shrink-0 bg-[#091022] border-b border-sky-500/40 px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to App Store"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white uppercase truncate">
              {app.name}
            </h2>
            <p className="text-[11px] text-sky-300/80 truncate">{safeUrl}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload page"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3 rounded-xl bg-indigo-600/80 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Browser</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WebView"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center"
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
        <span>If a website blocks embedded preview, open it directly in your browser.</span>
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-300 hover:text-sky-200 font-semibold whitespace-nowrap shrink-0 underline underline-offset-2"
        >
          Open Externally
        </a>
      </div>
    </div>
  );
};
