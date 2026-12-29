import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  RefreshCw,
  ShieldBan,
} from 'lucide-react';
import {SyncMode} from '../store/useEduNovaStore';
import {AppItem, EduNovaSettings, ServerLink} from '../types';

interface WebViewModalProps {
  app: AppItem;
  server?: ServerLink | null;
  settings: EduNovaSettings;
  syncMode: SyncMode;
  onClose: () => void;
}

type ResolvedPayload =
  | {
      mode: 'inner';
      innerUrl: string;
      referrerPolicy?: 'no-referrer' | 'strict-origin-when-cross-origin';
      kind?: string;
    }
  | {mode: 'proxy'; html: string; viewerToken?: string}
  | {mode: 'card'; html: string; kind?: string}
  | {mode: 'error'; title?: string; message?: string; needsPageReload?: boolean};

export const WebViewModal: React.FC<WebViewModalProps> = ({
  app,
  server,
  settings,
  syncMode,
  onClose,
}) => {
  void syncMode;
  const [reloadKey, setReloadKey] = useState(0);
  const [resolving, setResolving] = useState(true);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [blockedToast, setBlockedToast] = useState(false);
  const [navStack, setNavStack] = useState<string[]>([]);
  const [resolved, setResolved] = useState<ResolvedPayload | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const viewerTokenRef = useRef<string>('');

  const serverLabel = server?.label?.trim() || 'Server';
  const blockSocial = settings.blockSocialLinks !== false;

  const serverParam =
    server?.id && app.servers?.some((s) => s.id === server.id)
      ? `&server=${encodeURIComponent(server.id)}`
      : '';

  const baseSrc = `/api/view?id=${encodeURIComponent(app.id)}${serverParam}${
    reloadKey > 0 ? `&fresh=1&r=${reloadKey}` : ''
  }`;

  const effectiveSrc = navStack.length > 0 ? navStack[navStack.length - 1] : baseSrc;

  // Lock background page scroll while full-screen WebView is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    setNavStack([]);
    viewerTokenRef.current = '';
  }, [app.id, server?.id, reloadKey]);

  // Safety auto-fade for iframe loading overlay so slow SPAs are never blocked
  useEffect(() => {
    if (!resolved || resolved.mode === 'error' || resolved.mode === 'card') {
      setIframeLoading(false);
      return;
    }
    setIframeLoading(true);
    const safetyTimer = window.setTimeout(() => {
      setIframeLoading(false);
    }, 4200);
    return () => window.clearTimeout(safetyTimer);
  }, [resolved]);

  // Fetch viewer resolution strictly via authenticated same-origin /api/view
  // so every link stays hidden on the server and never falls back to a raw local URL.
  useEffect(() => {
    let cancelled = false;
    setResolving(true);
    setIframeLoading(true);
    setResolved(null);

    const sep = effectiveSrc.includes('?') ? '&' : '?';
    const url = `${effectiveSrc}${sep}format=json`;
    const controller = new AbortController();

    const loadViewer = async (attempt: number) => {
      try {
        const resp = await fetch(url, {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {'X-KSL-Viewer': '1'},
          signal: controller.signal,
        });
        const ct = (resp.headers.get('content-type') || '').toLowerCase();

        if (!resp.ok) {
          if (
            attempt === 0 &&
            (resp.status === 502 || resp.status === 503 || resp.status === 504)
          ) {
            await loadViewer(1);
            return;
          }
          if (cancelled) return;
          setResolved({
            mode: 'error',
            title: 'Unable to Load',
            message: `Server returned HTTP ${resp.status}. Please tap Reload to retry.`,
          });
          setResolving(false);
          setIframeLoading(false);
          return;
        }

        if (ct.includes('application/json')) {
          const data = (await resp.json()) as ResolvedPayload;
          if (cancelled) return;
          if (data.mode === 'proxy' && data.viewerToken) {
            viewerTokenRef.current = data.viewerToken;
          }
          setResolved(data);
          setResolving(false);
          if (data.mode === 'error' || data.mode === 'card') {
            setIframeLoading(false);
          }
          return;
        }

        if (ct.includes('text/html')) {
          const html = await resp.text();
          if (cancelled) return;
          if (
            html.includes('__cookie_check') ||
            html.includes('_aistudio-iframe.js')
          ) {
            setResolved({
              mode: 'error',
              title: 'Session Refresh Needed',
              message:
                'Please tap Refresh App once so your session refreshes, then open this app again.',
              needsPageReload: true,
            });
            setResolving(false);
            setIframeLoading(false);
            return;
          }
          setResolved({mode: 'card', html});
          setResolving(false);
          setIframeLoading(false);
          return;
        }

        if (cancelled) return;
        setResolved({
          mode: 'error',
          title: 'Unable to Load',
          message: 'Unexpected server response. Please tap Reload.',
        });
        setResolving(false);
        setIframeLoading(false);
      } catch (err) {
        if (cancelled || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        if (attempt === 0) {
          await loadViewer(1);
          return;
        }
        setResolved({
          mode: 'error',
          title: 'Connection Interrupted',
          message: 'Please check your internet connection and tap Reload.',
        });
        setResolving(false);
        setIframeLoading(false);
      }
    };

    void loadViewer(0);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [effectiveSrc]);

  // Listen for blocked Telegram/WhatsApp signals + authenticated proxy fetch / nav bridges
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        !iframeRef.current ||
        !event.source ||
        event.source !== iframeRef.current.contentWindow
      ) {
        return;
      }
      const data = event.data as {
        type?: string;
        vt?: string;
        url?: string;
        reqId?: string;
        method?: string;
        body?: string;
        contentType?: string;
        headers?: Record<string, string>;
      } | null;
      if (!data || !data.type) return;

      if (data.type === 'ksl-social-blocked' && blockSocial) {
        setBlockedToast(true);
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
          setBlockedToast(false);
        }, 2800);
        return;
      }

      if (data.type === 'ksl-viewer-init' && typeof data.vt === 'string') {
        viewerTokenRef.current = data.vt;
        return;
      }

      if (
        data.type === 'ksl-navigate' &&
        typeof data.url === 'string' &&
        /^https?:\/\//i.test(data.url)
      ) {
        const vt = data.vt || viewerTokenRef.current;
        if (vt) {
          const nextUrl = `/api/view?id=${encodeURIComponent(
            app.id
          )}${serverParam}&vt=${encodeURIComponent(vt)}&p=${encodeURIComponent(
            data.url
          )}`;
          setNavStack((prev) => [...prev.slice(-15), nextUrl]);
        }
        return;
      }

      if (
        data.type === 'ksl-proxy-fetch' &&
        data.reqId &&
        typeof data.url === 'string' &&
        /^https?:\/\//i.test(data.url)
      ) {
        const reqId = data.reqId;
        const vt = data.vt || viewerTokenRef.current;
        const targetWin = event.source as Window;
        const reqMethod = (data.method || 'GET').toUpperCase();
        const proxyUrl = `/api/view?id=${encodeURIComponent(
          app.id
        )}${serverParam}&vt=${encodeURIComponent(vt)}&res=${encodeURIComponent(
          data.url
        )}`;
        const headers: Record<string, string> = {'X-KSL-Viewer': '1'};
        if (data.contentType) headers['Content-Type'] = data.contentType;
        if (data.headers && typeof data.headers === 'object') {
          for (const key of [
            'accept',
            'authorization',
            'x-requested-with',
            'x-api-key',
          ]) {
            const val = data.headers[key];
            if (typeof val === 'string' && val.trim()) {
              headers[key] = val.trim();
            }
          }
        }
        void fetch(proxyUrl, {
          method: reqMethod,
          credentials: 'same-origin',
          headers,
          body:
            reqMethod === 'POST' && typeof data.body === 'string'
              ? data.body
              : undefined,
        })
          .then(async (resp) => {
            const body = reqMethod === 'HEAD' ? '' : await resp.text();
            targetWin.postMessage(
              {
                type: 'ksl-proxy-fetch-res',
                reqId,
                status: resp.status,
                statusText: resp.statusText,
                contentType: resp.headers.get('content-type') || '',
                body,
              },
              '*'
            );
          })
          .catch(() => {
            targetWin.postMessage(
              {type: 'ksl-proxy-fetch-res', reqId, error: 'Network error'},
              '*'
            );
          });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [app.id, blockSocial, serverParam]);

  const handleBack = useCallback(() => {
    if (navStack.length > 0) {
      setNavStack((prev) => prev.slice(0, -1));
      return;
    }
    onClose();
  }, [navStack.length, onClose]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleBack();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [handleBack]);

  const isInner = resolved?.mode === 'inner';
  const isError = resolved?.mode === 'error';
  const isBusy = resolving || iframeLoading;

  // Strict sandbox WITHOUT allow-popups or allow-top-navigation so no external
  // Telegram / WhatsApp / community link can ever escape or hijack the browser bar.
  // Inner trusted sites get allow-same-origin directly on their OWN real origin,
  // while SPA proxy HTML runs strictly opaque.
  const innerSandbox =
    'allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads allow-modals allow-storage-access-by-user-activation';
  const opaqueSandbox =
    'allow-scripts allow-forms allow-presentation allow-downloads allow-modals';

  return (
    <div
      className="fixed inset-0 z-50 h-dvh w-full bg-[#090806] flex flex-col select-none overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${serverLabel} — ${app.name}`}
    >
      {/* Minimal Clean Top Bar — Zero URLs Exposed */}
      <header className="relative shrink-0 h-14 bg-[#fbfaf7] border-b border-slate-200/90 px-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleBack}
          aria-label={navStack.length > 0 ? 'Previous page' : 'Back to store'}
          className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 flex items-center justify-center shrink-0 cursor-pointer transition-all"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900 truncate text-center flex-1">
          {serverLabel} — {app.name.toUpperCase()}
        </h2>

        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          aria-label="Reload page"
          className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 flex items-center justify-center shrink-0 cursor-pointer transition-all"
        >
          <RefreshCw className={`w-4 h-4 ${isBusy && !isError ? 'animate-spin text-amber-600' : ''}`} />
        </button>

        {isBusy && !isError && (
          <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-slate-200/90 overflow-hidden">
            <div className="ksl-progress-bar h-full w-2/5 bg-gradient-to-r from-rose-500 via-amber-500 to-rose-500 rounded-full" />
          </div>
        )}
      </header>

      {/* Full-Screen Viewport */}
      <div className="flex-1 relative overflow-hidden bg-white">
        {isError ? (
          <div className="w-full h-full bg-[#090806] flex items-center justify-center p-6 text-center">
            <div className="max-w-sm w-full rounded-3xl bg-[#14120e] border border-amber-400/35 p-6 space-y-3">
              <AlertCircle className="w-9 h-9 text-amber-400 mx-auto" />
              <h3 className="font-display text-lg font-extrabold text-amber-200">
                {resolved.title || 'Unable to Open'}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {resolved.message || 'Please tap Reload to retry.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (resolved.needsPageReload) {
                    window.location.reload();
                  } else {
                    setReloadKey((k) => k + 1);
                  }
                }}
                className="min-h-[42px] px-5 rounded-full bg-gradient-to-r from-amber-300 to-orange-500 text-slate-950 font-display text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {resolved.needsPageReload ? 'Refresh App' : 'Reload'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {resolved &&
              (isInner ? (
                <iframe
                  ref={iframeRef}
                  key={`inner-${reloadKey}-${resolved.innerUrl}`}
                  src={resolved.innerUrl}
                  title={app.name}
                  loading="eager"
                  onLoad={() => setIframeLoading(false)}
                  className="w-full h-full border-0 bg-white"
                  sandbox={innerSandbox}
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write; microphone; camera; web-share; storage-access"
                  allowFullScreen
                  referrerPolicy={resolved.referrerPolicy || 'no-referrer'}
                />
              ) : (
                <iframe
                  ref={iframeRef}
                  key={`doc-${reloadKey}-${effectiveSrc}`}
                  srcDoc={resolved.html}
                  title={app.name}
                  loading="eager"
                  onLoad={() => setIframeLoading(false)}
                  className="w-full h-full border-0 bg-white"
                  sandbox={opaqueSandbox}
                  allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write; microphone; camera; web-share"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                />
              ))}

            {/* Smooth branded loading overlay — eliminates jarring blank white flash */}
            {isBusy && (
              <div
                className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 transition-opacity duration-300 ${
                  resolving
                    ? 'bg-[#090806] text-amber-100'
                    : 'bg-[#fbfaf7]/92 backdrop-blur-[2px] text-slate-800 pointer-events-none'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
                    resolving
                      ? 'bg-amber-500/12 border-amber-400/35'
                      : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <RefreshCw
                    className={`w-5 h-5 animate-spin ${
                      resolving ? 'text-amber-400' : 'text-amber-600'
                    }`}
                  />
                </div>
                <div className="text-center px-6">
                  <p className="font-display text-sm font-extrabold tracking-wide">
                    {resolving ? `Opening ${app.name}...` : `Loading ${app.name}...`}
                  </p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 ${
                      resolving ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Secure hidden viewer active
                  </p>
                </div>
              </div>
            )}
          </>
        )}

        {/* Blocked Telegram / WhatsApp Toast */}
        {blockedToast && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-32px)] max-w-xs rounded-2xl bg-[#111318]/96 border border-white/12 px-4 py-3 shadow-[0_18px_46px_rgba(0,0,0,0.6)] flex items-center gap-3 text-white"
          >
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <ShieldBan className="w-4 h-4 text-slate-200" />
            </div>
            <p className="text-xs font-bold leading-snug text-slate-100">
              Telegram / WhatsApp links are blocked inside the app
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
