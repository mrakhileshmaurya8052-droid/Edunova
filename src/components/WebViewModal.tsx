import React, {useEffect, useMemo, useRef, useState} from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {AppItem, EduNovaSettings} from '../types';
import {resolveHiddenMedia} from '../utils/media';

interface WebViewModalProps {
  app: AppItem;
  settings: EduNovaSettings;
  onClose: () => void;
}

export const WebViewModal: React.FC<WebViewModalProps> = ({
  app,
  settings,
  onClose,
}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [proxyMode, setProxyMode] = useState<'checking' | 'proxy' | 'direct'>('checking');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const media = useMemo(() => resolveHiddenMedia(app.url), [app.url]);
  const isVideoLike =
    media.kind === 'video' ||
    media.kind === 'hls' ||
    media.kind === 'youtube' ||
    media.kind === 'embed';
  const usesNativeVideo = media.kind === 'video' || media.kind === 'hls';
  const shouldTryProxy = media.kind === 'page' && app.useProxy !== false;

  const brandLogo = settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark;
  const popupMessage =
    settings.popupText.trim() || `${settings.appName} Official Player`;

  // Check if server-side Hidden Proxy (/api/view?id=...) is active for this app
  useEffect(() => {
    if (!shouldTryProxy) {
      setProxyMode('direct');
      return;
    }

    let cancelled = false;
    setProxyMode('checking');
    setLoading(true);

    const checkUrl = `/api/view?id=${encodeURIComponent(app.id)}&check=1`;
    fetch(checkUrl, {method: 'GET', cache: 'no-store'})
      .then(async (resp) => {
        if (!resp.ok) return {available: false};
        const ct = resp.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return {available: false};
        return (await resp.json()) as {available?: boolean};
      })
      .then((data) => {
        if (cancelled) return;
        setProxyMode(data.available ? 'proxy' : 'direct');
      })
      .catch(() => {
        if (cancelled) return;
        setProxyMode('direct');
      });

    return () => {
      cancelled = true;
    };
  }, [app.id, shouldTryProxy, reloadKey]);

  const effectiveSrc =
    proxyMode === 'proxy'
      ? `/api/view?id=${encodeURIComponent(app.id)}`
      : media.src;

  // Important: NEVER give allow-same-origin to proxied HTML so third-party JS
  // inside the proxied site gets an opaque origin and cannot access app storage/APIs.
  const iframeSandbox =
    proxyMode === 'proxy'
      ? 'allow-scripts allow-forms allow-popups allow-presentation'
      : 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation';

  useEffect(() => {
    if (proxyMode === 'checking') return;
    setLoading(true);
    setVideoError(false);
    // Safety fallback in case a cross-origin frame never emits a load event
    const timer = window.setTimeout(() => setLoading(false), 5500);
    return () => window.clearTimeout(timer);
  }, [reloadKey, effectiveSrc, proxyMode]);

  // Attach HLS.js for .m3u8 lecture streams on Android Chrome & desktop browsers
  useEffect(() => {
    if (media.kind !== 'hls') return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    let hls: Hls | null = null;

    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = media.src;
      void videoEl.play().catch(() => undefined);
    } else if (Hls.isSupported()) {
      hls = new Hls({enableWorker: true, lowLatencyMode: true});
      hls.loadSource(media.src);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setLoading(false);
        void videoEl.play().catch(() => undefined);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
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
  }, [media.kind, media.src, reloadKey]);

  // Background playback branding via Media Session API (no raw URL shown on lock screen)
  useEffect(() => {
    if (!usesNativeVideo || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: app.name,
        artist: settings.appName,
        album: popupMessage,
        artwork: [{src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'}],
      });
    } catch {
      // Ignore unsupported media session implementations
    }
    return () => {
      try {
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [usesNativeVideo, app.name, settings.appName, popupMessage]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked in restricted embedded contexts
    }
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    onClose();
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#040710] flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={app.name}
    >
      {/* Hidden Link Header — URL is never exposed anywhere */}
      <div className="shrink-0 bg-[#080f20] border-b border-sky-500/35 px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Back to App Store"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white uppercase truncate flex items-center gap-1.5">
              <span className="truncate">{app.name}</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </h2>
            <p className="text-[11px] text-emerald-300/85 truncate flex items-center gap-1">
              {isVideoLike ? (
                <>
                  <Play className="w-2.5 h-2.5 fill-emerald-300 text-emerald-300 shrink-0" />
                  <span>Protected Hidden Player</span>
                </>
              ) : (
                <span>
                  {proxyMode === 'proxy'
                    ? 'Protected Hidden Proxy'
                    : 'Protected Hidden View'}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload"
            title="Reload"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen with brand bar'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-indigo-500/25 hover:bg-indigo-500/40 border border-indigo-400/35 flex items-center justify-center text-indigo-100 cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            title="Close"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Pinned Khatu Shyam Learning Brand Popup Bar — stays on top during video & page playback */}
      <div
        role="status"
        className="shrink-0 z-20 bg-gradient-to-r from-[#07192d] via-[#0b2722] to-[#1a1632] border-b border-amber-400/45 px-3 py-2 shadow-[0_6px_22px_-8px_rgba(245,158,11,0.4)]"
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#050d24] ring-1 ring-amber-400/75 overflow-hidden shrink-0">
              <img
                src={brandLogo}
                alt={settings.appName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display text-xs sm:text-sm font-extrabold tracking-wider text-amber-200 uppercase truncate">
                  {settings.appName}
                </span>
                {settings.showPopupCheckmark && (
                  <CheckCircle2
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0"
                    strokeWidth={2.6}
                  />
                )}
              </div>
              <p className="text-[10px] sm:text-xs font-medium text-emerald-50/90 truncate">
                {popupMessage}
              </p>
            </div>
          </div>

          <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[10px] font-extrabold tracking-wider text-amber-200 uppercase whitespace-nowrap">
            {isVideoLike ? 'Playing' : 'Official'}
          </span>
        </div>
      </div>

      {/* Player / Hidden Web Viewport */}
      <div
        className={`flex-1 relative overflow-hidden ${
          isVideoLike ? 'bg-black' : 'bg-white'
        }`}
      >
        {(loading || proxyMode === 'checking') && !videoError && (
          <div className="absolute inset-0 z-10 bg-[#040710]/90 flex flex-col items-center justify-center gap-2.5 pointer-events-none">
            <Loader2 className="w-7 h-7 text-amber-300 animate-spin" />
            <span className="text-xs font-semibold tracking-wider text-amber-100 uppercase">
              Loading {app.name}...
            </span>
          </div>
        )}

        {usesNativeVideo ? (
          videoError ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center bg-[#040710]">
              <p className="text-sm font-semibold text-amber-100">
                Video could not load inside the player.
              </p>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="min-h-[40px] px-4 rounded-full nova-open-btn text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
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
              preload="metadata"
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
          proxyMode !== 'checking' && (
            <iframe
              key={`${reloadKey}-${proxyMode}`}
              src={effectiveSrc}
              title={app.name}
              onLoad={() => setLoading(false)}
              className="w-full h-full border-0"
              sandbox={iframeSandbox}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write; microphone; camera; web-share"
              allowFullScreen
              referrerPolicy={proxyMode === 'proxy' ? 'no-referrer' : media.referrerPolicy}
            />
          )
        )}
      </div>

      {/* Clean Branded Footer — zero URLs ever exposed */}
      <div className="shrink-0 bg-[#080f20] border-t border-slate-800/90 px-4 py-1.5 text-[10px] sm:text-[11px] text-slate-300/85 flex items-center justify-between gap-2">
        <span className="truncate font-medium">
          {settings.appName} • Hidden Secure Mode
        </span>
        <span className="text-emerald-300 font-semibold whitespace-nowrap shrink-0 flex items-center gap-1">
          <ShieldCheck className="w-3 h-3" />
          Link Hidden
        </span>
      </div>
    </div>
  );
};
