import React, {useEffect, useMemo, useRef, useState} from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Headphones,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {GENERATED_ASSETS} from '../data/defaults';
import {SyncMode} from '../store/useEduNovaStore';
import {AppItem, EduNovaSettings} from '../types';
import {normalizeTelegramUrl} from '../utils/image';
import {resolveHiddenMedia} from '../utils/media';

interface WebViewModalProps {
  app: AppItem;
  settings: EduNovaSettings;
  syncMode: SyncMode;
  onClose: () => void;
}

export const WebViewModal: React.FC<WebViewModalProps> = ({
  app,
  settings,
  syncMode,
  onClose,
}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [imgZoomed, setImgZoomed] = useState(false);
  const [useAltPdf, setUseAltPdf] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const media = useMemo(() => resolveHiddenMedia(app.url), [app.url]);
  const canUseProxy = media.kind === 'page' && syncMode === 'cloud';
  const [proxyOverride, setProxyOverride] = useState<boolean | null>(null);

  useEffect(() => {
    setProxyOverride(null);
    setUseAltPdf(false);
    setImgZoomed(false);
  }, [app.id]);

  const useProxy = canUseProxy && (proxyOverride ?? app.useProxy !== false);

  const isVideoLike =
    media.kind === 'video' ||
    media.kind === 'hls' ||
    media.kind === 'youtube' ||
    media.kind === 'embed';
  const isAudio = media.kind === 'audio';
  const isImage = media.kind === 'image';
  const isPdf = media.kind === 'pdf';
  const usesNativeVideo = media.kind === 'video' || media.kind === 'hls';

  const effectiveSrc = useProxy
    ? `/api/view?id=${encodeURIComponent(app.id)}${reloadKey > 0 ? `&fresh=1&r=${reloadKey}` : ''}`
    : isPdf && useAltPdf && media.altSrc
      ? media.altSrc
      : media.src;

  // Important:
  //  - Hidden Proxy mode: NEVER grant allow-same-origin so third-party JS gets an
  //    opaque origin and cannot access this app's localStorage, cookies, or APIs.
  //  - Direct Hidden mode: allows embedded sites' own cookies/storage-access after
  //    user tap so login-based portals work smoothly without exposing the top URL bar.
  const iframeSandbox = useProxy
    ? 'allow-scripts allow-forms allow-popups allow-presentation allow-downloads'
    : 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation allow-storage-access-by-user-activation allow-downloads';

  const brandLogo = settings.storeLogoDataUrl || GENERATED_ASSETS.logoMark;
  const popupMessage =
    settings.popupText.trim() || `${settings.appName} Official Player`;
  const adminTelegramUrl = normalizeTelegramUrl(settings.telegramLink);

  useEffect(() => {
    setLoading(true);
    setVideoError(false);
    const timer = window.setTimeout(() => setLoading(false), 2200);
    return () => window.clearTimeout(timer);
  }, [reloadKey, effectiveSrc]);

  // Attach HLS.js for fast adaptive .m3u8 lecture streams on Android Chrome & desktop
  useEffect(() => {
    if (media.kind !== 'hls') return;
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
    if (
      (!usesNativeVideo && !isAudio) ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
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
  }, [usesNativeVideo, isAudio, app.name, settings.appName, popupMessage]);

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
              ) : isAudio ? (
                <>
                  <Headphones className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                  <span>Protected Audio Player</span>
                </>
              ) : isImage ? (
                <>
                  <ImageIcon className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                  <span>Protected Notes Viewer</span>
                </>
              ) : isPdf ? (
                <>
                  <FileText className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                  <span>Protected PDF Viewer</span>
                </>
              ) : (
                <span>{useProxy ? 'Fast Hidden Proxy' : 'Fast Hidden View'}</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImage && (
            <button
              type="button"
              onClick={() => setImgZoomed((z) => !z)}
              aria-label={imgZoomed ? 'Zoom out' : 'Zoom in'}
              title={imgZoomed ? 'Fit image' : 'Zoom in'}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/35 text-amber-100 flex items-center justify-center cursor-pointer"
            >
              {imgZoomed ? (
                <ZoomOut className="w-4 h-4" />
              ) : (
                <ZoomIn className="w-4 h-4" />
              )}
            </button>
          )}
          {isPdf && media.altSrc && (
            <button
              type="button"
              onClick={() => {
                setUseAltPdf((p) => !p);
                setReloadKey((k) => k + 1);
              }}
              aria-label="Switch PDF viewer"
              title="Switch PDF viewer"
              className="min-h-[38px] px-2.5 rounded-xl bg-sky-500/18 hover:bg-sky-500/30 border border-sky-400/35 text-sky-100 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{useAltPdf ? 'Native' : 'Alt PDF'}</span>
            </button>
          )}
          {canUseProxy && (
            <button
              type="button"
              onClick={() => {
                setProxyOverride(!useProxy);
                setReloadKey((k) => k + 1);
              }}
              aria-label={useProxy ? 'Switch to Direct Hidden mode' : 'Switch to Hidden Proxy mode'}
              title={useProxy ? 'Switch to Direct Hidden' : 'Switch to Hidden Proxy'}
              className="min-h-[38px] px-2.5 rounded-xl bg-sky-500/18 hover:bg-sky-500/30 border border-sky-400/35 text-sky-100 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{useProxy ? 'Proxy' : 'Direct'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            aria-label="Reload"
            title="Reload"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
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

      {/* Pinned Khatu Shyam Learning Brand Popup Bar + Official Admin Telegram Join CTA */}
      <div
        role="status"
        className="shrink-0 z-20 bg-gradient-to-r from-[#07192d] via-[#0b2722] to-[#1a1632] border-b border-amber-400/45 px-3 py-2 shadow-[0_6px_22px_-8px_rgba(245,158,11,0.4)] relative overflow-hidden"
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

          <a
            href={adminTelegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Join ${settings.appName} Telegram`}
            className="shrink-0 min-h-[32px] px-2.5 sm:px-3 rounded-full bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-white text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase flex items-center gap-1.5 whitespace-nowrap shadow-[0_2px_10px_rgba(14,165,233,0.45)] transition-colors"
          >
            <Send className="w-3 h-3 shrink-0" />
            <span>Join Telegram</span>
          </a>
        </div>

        {/* Non-blocking thin loading progress line so content displays instantly */}
        {loading && !videoError && (
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500/20 overflow-hidden">
            <div className="h-full w-1/2 bg-gradient-to-r from-sky-400 via-amber-300 to-emerald-400 animate-pulse" />
          </div>
        )}
      </div>

      {/* Player / Hidden Web Viewport — renders immediately without blocking dark veil */}
      <div
        className={`flex-1 relative ${
          isImage ? 'overflow-auto bg-[#040710]' : 'overflow-hidden'
        } ${isVideoLike || isAudio ? 'bg-[#040710]' : isImage ? '' : 'bg-white'}`}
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
          <div className="w-full h-full flex flex-col items-center justify-center gap-5 px-6 text-center bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.14),transparent_65%)]">
            <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-3xl overflow-hidden ring-2 ring-amber-400/65 shadow-[0_12px_40px_-10px_rgba(245,158,11,0.45)]">
              <img
                src={brandLogo}
                alt={settings.appName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold text-white uppercase">
                {app.name}
              </h3>
              <p className="text-xs text-amber-200/80 mt-0.5">{settings.appName}</p>
            </div>
            <audio
              key={reloadKey}
              src={media.src}
              controls
              autoPlay
              preload="auto"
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
              preload="auto"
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
            key={`${reloadKey}-${useProxy ? 'proxy' : 'direct'}-${useAltPdf ? 'alt' : 'std'}`}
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
