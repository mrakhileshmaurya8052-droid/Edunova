import type React from 'react';
import {normalizeUrl} from './image';

export type MediaKind =
  | 'video'
  | 'audio'
  | 'image'
  | 'hls'
  | 'youtube'
  | 'embed'
  | 'pdf'
  | 'page';

export interface ResolvedMedia {
  kind: MediaKind;
  src: string;
  altSrc?: string;
  label: string;
  referrerPolicy: React.HTMLAttributeReferrerPolicy;
}

const DIRECT_VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|mkv)(?:$|[?#])/i;
const DIRECT_AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac)(?:$|[?#])/i;
const DIRECT_IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp)(?:$|[?#])/i;
const HLS_STREAM_EXT = /\.m3u8(?:$|[?#])/i;
const PDF_FILE_EXT = /\.pdf(?:$|[?#])/i;
const OFFICE_DOC_EXT = /\.(doc|docx|ppt|pptx|xls|xlsx)(?:$|[?#])/i;

function parseStartSeconds(raw: string | null): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return 0;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

function normalizeDropboxRaw(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'dropbox.com') return null;
  const copy = new URL(url.toString());
  copy.searchParams.delete('dl');
  copy.searchParams.set('raw', '1');
  return copy.toString();
}

function extractYouTubeEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const listId = url.searchParams.get('list');
  const startSec = parseStartSeconds(
    url.searchParams.get('t') || url.searchParams.get('start')
  );
  const startParam = startSec > 0 ? `&start=${startSec}` : '';

  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (id && id.length >= 6) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        id
      )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0${startParam}`;
    }
    return null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/playlist' && listId) {
      return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
        listId
      )}&rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0`;
    }
    if (url.pathname === '/watch') {
      const v = url.searchParams.get('v');
      if (v && v.length >= 6) {
        const listParam = listId ? `&list=${encodeURIComponent(listId)}` : '';
        return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
          v
        )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0${listParam}${startParam}`;
      }
      if (listId) {
        return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
          listId
        )}&rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0`;
      }
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        parts[1]
      )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0${startParam}`;
    }
  }
  return null;
}

function extractDriveEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (!host.endsWith('drive.google.com')) return null;
  const fileMatch = url.pathname.match(/\/file\/d\/([^/]+)/);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/file/d/${encodeURIComponent(fileMatch[1])}/preview`;
  }
  const folderMatch = url.pathname.match(/\/drive\/(?:u\/\d+\/)?folders\/([^/]+)/);
  if (folderMatch?.[1]) {
    return `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
      folderMatch[1]
    )}#list`;
  }
  const idParam = url.searchParams.get('id');
  if (idParam && (url.pathname.includes('/open') || url.pathname.includes('/uc') || url.pathname === '/')) {
    return `https://drive.google.com/file/d/${encodeURIComponent(idParam)}/preview`;
  }
  return null;
}

function extractGoogleDocsEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'docs.google.com') return null;
  const docMatch = url.pathname.match(/\/(document|spreadsheets|presentation)\/d\/([^/]+)/);
  if (docMatch?.[1] && docMatch?.[2]) {
    const kind = docMatch[1];
    const id = encodeURIComponent(docMatch[2]);
    if (kind === 'presentation') {
      return `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false&delayms=5000`;
    }
    return `https://docs.google.com/${kind}/d/${id}/preview`;
  }
  const formMatch = url.pathname.match(/\/forms\/d\/(?:e\/)?([^/]+)/);
  if (formMatch?.[1]) {
    const copy = new URL(url.toString());
    copy.searchParams.set('embedded', 'true');
    return copy.toString();
  }
  return null;
}

function extractVimeoId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const last = parts[parts.length - 1];
  return last && /^\d+$/.test(last) ? last : null;
}

function extractDailymotionId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'dai.ly') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id || null;
  }
  if (host === 'dailymotion.com') {
    const match = url.pathname.match(/\/(?:embed\/)?video\/([^_/]+)/);
    return match?.[1] || null;
  }
  return null;
}

function extractLoomEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'loom.com') return null;
  const match = url.pathname.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/);
  return match?.[1] ? `https://www.loom.com/embed/${encodeURIComponent(match[1])}` : null;
}

function extractStreamableEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'streamable.com') return null;
  const id = url.pathname.split('/').filter(Boolean).pop();
  return id ? `https://streamable.com/e/${encodeURIComponent(id)}?autoplay=1` : null;
}

function extractFacebookVideoEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|web\.)/, '');
  if (host === 'fb.watch' || (host === 'facebook.com' && /\/(videos|reel|watch)\b/i.test(url.pathname))) {
    return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
      url.toString()
    )}&show_text=0`;
  }
  return null;
}

function extractInstagramEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'instagram.com') return null;
  const match = url.pathname.match(/\/(p|reel|tv)\/([^/]+)/i);
  if (match?.[1] && match?.[2]) {
    return `https://www.instagram.com/${match[1].toLowerCase()}/${encodeURIComponent(
      match[2]
    )}/embed`;
  }
  return null;
}

function extractSpotifyEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'open.spotify.com') return null;
  const match = url.pathname.match(/\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i);
  if (match?.[1] && match?.[2]) {
    return `https://open.spotify.com/embed/${match[1].toLowerCase()}/${encodeURIComponent(
      match[2]
    )}`;
  }
  return null;
}

function extractCanvaEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'canva.com') return null;
  if (!url.pathname.includes('/design/')) return null;
  const copy = new URL(url.toString());
  copy.searchParams.set('embed', '');
  return copy.toString();
}

function extractCodePenEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'codepen.io') return null;
  const match = url.pathname.match(/^\/([^/]+)\/pen\/([^/]+)/i);
  if (match?.[1] && match?.[2]) {
    return `https://codepen.io/${encodeURIComponent(match[1])}/embed/${encodeURIComponent(
      match[2]
    )}?default-tab=result`;
  }
  return null;
}

/**
 * Resolves any admin-supplied URL into a safe, hidden in-app player target
 * without ever exposing the raw URL to students.
 */
export function resolveHiddenMedia(rawUrl: string): ResolvedMedia {
  const safeUrl = normalizeUrl(rawUrl);
  if (!safeUrl || safeUrl === '#') {
    return {
      kind: 'page',
      src: 'about:blank',
      label: 'Invalid Link',
      referrerPolicy: 'no-referrer',
    };
  }

  let effectiveUrl = safeUrl;
  try {
    const parsedCheck = new URL(safeUrl);
    const dropboxRaw = normalizeDropboxRaw(parsedCheck);
    if (dropboxRaw) effectiveUrl = dropboxRaw;
  } catch {
    // Keep safeUrl
  }

  if (HLS_STREAM_EXT.test(effectiveUrl)) {
    return {
      kind: 'hls',
      src: effectiveUrl,
      label: 'HLS Live / Video Stream',
      referrerPolicy: 'no-referrer',
    };
  }

  if (DIRECT_VIDEO_EXT.test(effectiveUrl)) {
    return {
      kind: 'video',
      src: effectiveUrl,
      label: 'Direct Video Player',
      referrerPolicy: 'no-referrer',
    };
  }

  if (DIRECT_AUDIO_EXT.test(effectiveUrl)) {
    return {
      kind: 'audio',
      src: effectiveUrl,
      label: 'Audio Lecture Player',
      referrerPolicy: 'no-referrer',
    };
  }

  if (DIRECT_IMAGE_EXT.test(effectiveUrl)) {
    return {
      kind: 'image',
      src: effectiveUrl,
      label: 'Image / Notes Viewer',
      referrerPolicy: 'no-referrer',
    };
  }

  if (PDF_FILE_EXT.test(effectiveUrl)) {
    return {
      kind: 'pdf',
      src: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(effectiveUrl)}`,
      altSrc: effectiveUrl,
      label: 'PDF Notes Viewer',
      referrerPolicy: 'no-referrer',
    };
  }

  if (OFFICE_DOC_EXT.test(effectiveUrl)) {
    return {
      kind: 'embed',
      src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(effectiveUrl)}`,
      label: 'Office Document Viewer',
      referrerPolicy: 'no-referrer',
    };
  }

  try {
    const parsed = new URL(safeUrl);

    const ytEmbed = extractYouTubeEmbed(parsed);
    if (ytEmbed) {
      return {
        kind: 'youtube',
        src: ytEmbed,
        label: 'YouTube Video / Playlist',
        referrerPolicy: 'strict-origin-when-cross-origin',
      };
    }

    const driveEmbed = extractDriveEmbed(parsed);
    if (driveEmbed) {
      return {
        kind: 'embed',
        src: driveEmbed,
        label: 'Google Drive Preview',
        referrerPolicy: 'no-referrer',
      };
    }

    const docsEmbed = extractGoogleDocsEmbed(parsed);
    if (docsEmbed) {
      return {
        kind: 'embed',
        src: docsEmbed,
        label: 'Google Docs / Sheet / Slides / Form',
        referrerPolicy: 'no-referrer',
      };
    }

    const vimeoId = extractVimeoId(parsed);
    if (vimeoId) {
      return {
        kind: 'embed',
        src: `https://player.vimeo.com/video/${encodeURIComponent(
          vimeoId
        )}?title=0&byline=0&portrait=0&autoplay=1`,
        label: 'Vimeo Video',
        referrerPolicy: 'no-referrer',
      };
    }

    const dmId = extractDailymotionId(parsed);
    if (dmId) {
      return {
        kind: 'embed',
        src: `https://www.dailymotion.com/embed/video/${encodeURIComponent(dmId)}?autoplay=1`,
        label: 'Dailymotion Video',
        referrerPolicy: 'no-referrer',
      };
    }

    const loomEmbed = extractLoomEmbed(parsed);
    if (loomEmbed) {
      return {
        kind: 'embed',
        src: loomEmbed,
        label: 'Loom Video',
        referrerPolicy: 'no-referrer',
      };
    }

    const streamableEmbed = extractStreamableEmbed(parsed);
    if (streamableEmbed) {
      return {
        kind: 'embed',
        src: streamableEmbed,
        label: 'Streamable Video',
        referrerPolicy: 'no-referrer',
      };
    }

    const fbEmbed = extractFacebookVideoEmbed(parsed);
    if (fbEmbed) {
      return {
        kind: 'embed',
        src: fbEmbed,
        label: 'Facebook Video',
        referrerPolicy: 'no-referrer',
      };
    }

    const igEmbed = extractInstagramEmbed(parsed);
    if (igEmbed) {
      return {
        kind: 'embed',
        src: igEmbed,
        label: 'Instagram Post / Reel',
        referrerPolicy: 'no-referrer',
      };
    }

    const spotifyEmbed = extractSpotifyEmbed(parsed);
    if (spotifyEmbed) {
      return {
        kind: 'embed',
        src: spotifyEmbed,
        label: 'Spotify Audio',
        referrerPolicy: 'no-referrer',
      };
    }

    const canvaEmbed = extractCanvaEmbed(parsed);
    if (canvaEmbed) {
      return {
        kind: 'embed',
        src: canvaEmbed,
        label: 'Canva Design / Slides',
        referrerPolicy: 'no-referrer',
      };
    }

    const codepenEmbed = extractCodePenEmbed(parsed);
    if (codepenEmbed) {
      return {
        kind: 'embed',
        src: codepenEmbed,
        label: 'CodePen Interactive',
        referrerPolicy: 'no-referrer',
      };
    }
  } catch {
    // Fall back to regular hidden iframe
  }

  return {
    kind: 'page',
    src: safeUrl,
    label: 'Website (Hidden Proxy)',
    referrerPolicy: 'no-referrer',
  };
}

export function describeMediaKind(rawUrl: string): string {
  if (!rawUrl.trim()) return '';
  return resolveHiddenMedia(rawUrl).label;
}
