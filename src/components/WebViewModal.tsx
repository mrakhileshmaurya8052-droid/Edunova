import React, {useEffect, useMemo, useRef, useState} from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  RefreshCw,
  ShieldBan,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {SyncMode} from '../store/useEduNovaStore';
import {AppItem, EduNovaSettings, ServerLink} from '../types';
import {resolveHiddenMedia} from '../utils/media';

interface WebViewModalProps {
  app: AppItem;
  server?: ServerLink | null;
  settings: EduNovaSettings;
  syncMode: SyncMode;
  onClose: () => void;
}

export const WebViewModal: React.FC<WebViewModalProps> = ({
  app,
  server,
  settings,
  syncMode,
  onClose,
}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [videoError, setVideoError] = useState(false);
  const [imgZoomed, setImgZoomed] = useState(false);
  const [blockedToast, setBlockedToast] = useState(false);
  const [navOverrideSrc, setNavOverrideSrc] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const viewerTokenRef = useRef<string>('');

  const activeUrl = server?.url?.trim() || app.url;
  const serverLabel = server?.label?.trim() || 'Server';

  const media = useMemo(() => resolveHiddenMedia(activeUrl), [activeUrl]);
  const blockSocial = settings.blockSocialLinks !== false;

  // Always keep every opened app hidden behind /api/view so raw URLs are never exposed
  // in the browser bar, DOM, or iframe src (even during flaky network checks).
  void syncMode;
  const useProxy = true;

  const isVideoLike =
    !useProxy &&
    (media.kind === 'video' ||
      media.kind === 'hls' ||
      media.kind === 'youtube' ||
      media.kind === 'embed');
  const isAudio = !useProxy && media.kind === 'audio';
  const isImage = !useProxy && media.kind === 'image';
  const usesNativeVideo =
    !useProxy && (media.kind === 'video' || media.kind === 'hls');

  const serverParam =
    server?.id && app.servers?.some((s) => s.id === server.id)
      ? `&server=${encodeURIComponent(server.id)}`
      : '';

  const baseSrc = useProxy
    ? `/api/view?id=${encodeURIComponent(app.id)}${serverParam}${
        reloadKey > 0 ? `&fresh=1&r=${reloadKey}` : ''
      }`
    : media.src;

  const effectiveSrc = navOverrideSrc || baseSrc;

  // Strict sandbox WITHOUT allow-popups or allow-top-navigation so embedded
  // Telegram / WhatsApp / community links can NEVER escape or open external tabs.
  const iframeSandbox = useProxy
    ? 'allow-scripts allow-forms allow-presentation allow-downloads allow-modals'
    : 'allow-scripts allow-same-origin allow-forms allow-presentation allow-storage-access-by-user-activation allow-downloads allow-modals';

  useEffect(() => {
    setNavOverrideSrc(null);
    viewerTokenRef.current = '';
  }, [app.id, server?.id, reloadKey]);

  useEffect(() => {
    setLoading(true);
    setVideoError(false);
    const timer = window.setTimeout(() => setLoading(false), 2600);
    return () => window.clearTimeout(timer);
  }, [reloadKey, effectiveSrc]);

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
        useProxy &&
        typeof data.url === 'string' &&
        /^https?:\/\//i.test(data.url)
      ) {
        const vt = data.vt || viewerTokenRef.current;
        if (vt) {
          setNavOverrideSrc(
            `/api/view?id=${encodeURIComponent(app.id)}${serverParam}&vt=${encodeURIComponent(
              vt
            )}&p=${encodeURIComponent(data.url)}`
          );
        }
        return;
      }

      if (
        data.type === 'ksl-proxy-fetch' &&
        useProxy &&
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
        const headers: Record<string, string> = {};
        if (data.contentType) headers['Content-Type'] = data.contentType;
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
  }, [app.id, blockSocial, serverParam, useProxy]);

  // Adaptive HLS.js playback for .m3u8 lecture streams
  useEffect(() => {
    if (useProxy || media.kind !== 'hls') return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    let hls: Hls | null = null;
    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = media.src;
      void videoEl.play().catch(() => undefined);
    } else if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 15,
        startLevel: -1,
      });
      hls.loadSource(media.src);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setLoading(false);
        void videoEl.play().catch(() => undefined);
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setLoading(false);
          setVideoError(true);
          hls?.destroy();
        }
      });
    } else {
      videoEl.src = media.src;
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [useProxy, media.kind, media.src, reloadKey]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#f6f4ef] flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${serverLabel} — ${app.name}`}
    >
      {/* Minimal Clean Top Bar matching Video 2 (0:01–0:13) — Zero URLs Exposed */}
      <header className="relative shrink-0 h-14 bg-[#fbfaf7] border-b border-slate-200/90 px-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to store"
          className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h2 className="font-display text-sm sm:text-base font-extrabold text-slate-900 truncate text-center flex-1">
          {serverLabel} — {app.name.toUpperCase()}
        </h2>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImage && (
            <button
              type="button"
              onClick={() => setImgZoomed((z) => !z)}
              aria-label={imgZoomed ? 'Zoom out' : 'Zoom in'}
              className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer"
            >
              {imgZoomed ? (
                <ZoomOut className="w-4 h-4" />
              ) : (
                <ZoomIn className="w-4 h-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload page"
            className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Slim red/amber loading bar */}
        {loading && !videoError && (
          <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-slate-200 overflow-hidden">
            <div className="h-full w-2/5 mx-auto bg-gradient-to-r from-rose-500 via-amber-500 to-rose-500 rounded-full animate-pulse" />
          </div>
        )}
      </header>

      {/* Full-Screen Viewport */}
      <div
        className={`flex-1 relative ${
          isImage ? 'overflow-auto bg-[#0b0a08]' : 'overflow-hidden'
        } ${isVideoLike || isAudio ? 'bg-[#090806]' : isImage ? '' : 'bg-white'}`}
      >
        {isImage ? (
          <div className="min-h-full w-full flex items-center justify-center p-2 sm:p-4">
            <img
              key={reloadKey}
              src={media.src}
              alt={app.name}
              referrerPolicy="no-referrer"
              onLoad={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setVideoError(true);
              }}
              onClick={() => setImgZoomed((z) => !z)}
              className={`rounded-lg transition-all cursor-zoom-in ${
                imgZoomed
                  ? 'max-w-none w-[180%] sm:w-[150%] cursor-zoom-out'
                  : 'max-w-full max-h-full object-contain'
              }`}
            />
          </div>
        ) : isAudio ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-4 px-6 text-center bg-[#090806] text-white">
            <h3 className="font-display text-lg font-extrabold uppercase">
              {app.name}
            </h3>
            <audio
              key={reloadKey}
              src={media.src}
              controls
              autoPlay
              controlsList="nodownload"
              onCanPlay={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setVideoError(true);
              }}
              className="w-full max-w-md"
            />
          </div>
        ) : usesNativeVideo ? (
          videoError ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center bg-[#090806] text-white">
              <p className="text-sm font-semibold text-amber-100">
                Video could not load inside the player.
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="min-h-[42px] px-5 rounded-full bg-amber-500 text-slate-950 font-display text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Video
              </button>
            </div>
          ) : (
            <video
              key={reloadKey}
              ref={videoRef}
              src={media.kind === 'video' ? media.src : undefined}
              controls
              autoPlay
              playsInline
              controlsList="nodownload"
              onLoadedData={() => setLoading(false)}
              onCanPlay={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setVideoError(true);
              }}
              className="w-full h-full object-contain bg-black"
            />
          )
        ) : (
          <iframe
            ref={iframeRef}
            key={`${reloadKey}-${effectiveSrc}`}
            src={effectiveSrc}
            title={app.name}
            loading="eager"
            onLoad={() => setLoading(false)}
            className="w-full h-full border-0"
            sandbox={iframeSandbox}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write; microphone; camera; web-share; storage-access"
            allowFullScreen
            referrerPolicy={useProxy ? 'no-referrer' : media.referrerPolicy}
          />
        )}

        {/* Blocked Telegram / WhatsApp Toast matching Video 2 (0:04–0:09) */}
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
