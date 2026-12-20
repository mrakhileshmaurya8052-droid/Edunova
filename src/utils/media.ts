import type React from 'react';
import {normalizeUrl} from './image';

export type MediaKind = 'video' | 'hls' | 'youtube' | 'embed' | 'pdf' | 'page';

export interface ResolvedMedia {
  kind: MediaKind;
  src: string;
  referrerPolicy: React.HTMLAttributeReferrerPolicy;
}

const DIRECT_VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v|mkv)(?:$|[?#])/i;
const HLS_STREAM_EXT = /\.m3u8(?:$|[?#])/i;
const PDF_FILE_EXT = /\.pdf(?:$|[?#])/i;

function extractYouTubeEmbed(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  const listId = url.searchParams.get('list');

  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (id && id.length >= 6) {
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
        id
      )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0`;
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
        )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0${listParam}`;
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
      )}?rel=0&modestbranding=1&autoplay=1&playsinline=1&fs=0`;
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
  if (idParam) {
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

/**
 * Resolves any admin-supplied URL into a safe, hidden in-app player target
 * without ever exposing the raw URL to students.
 */
export function resolveHiddenMedia(rawUrl: string): ResolvedMedia {
  const safeUrl = normalizeUrl(rawUrl);
  if (!safeUrl || safeUrl === '#') {
    return {kind: 'page', src: 'about:blank', referrerPolicy: 'no-referrer'};
  }

  if (HLS_STREAM_EXT.test(safeUrl)) {
    return {kind: 'hls', src: safeUrl, referrerPolicy: 'no-referrer'};
  }

  if (DIRECT_VIDEO_EXT.test(safeUrl)) {
    return {kind: 'video', src: safeUrl, referrerPolicy: 'no-referrer'};
  }

  if (PDF_FILE_EXT.test(safeUrl)) {
    return {
      kind: 'pdf',
      src: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(safeUrl)}`,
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
        referrerPolicy: 'strict-origin-when-cross-origin',
      };
    }

    const driveEmbed = extractDriveEmbed(parsed);
    if (driveEmbed) {
      return {kind: 'embed', src: driveEmbed, referrerPolicy: 'no-referrer'};
    }

    const docsEmbed = extractGoogleDocsEmbed(parsed);
    if (docsEmbed) {
      return {kind: 'embed', src: docsEmbed, referrerPolicy: 'no-referrer'};
    }

    const vimeoId = extractVimeoId(parsed);
    if (vimeoId) {
      return {
        kind: 'embed',
        src: `https://player.vimeo.com/video/${encodeURIComponent(
          vimeoId
        )}?title=0&byline=0&portrait=0&autoplay=1`,
        referrerPolicy: 'no-referrer',
      };
    }

    const dmId = extractDailymotionId(parsed);
    if (dmId) {
      return {
        kind: 'embed',
        src: `https://www.dailymotion.com/embed/video/${encodeURIComponent(dmId)}?autoplay=1`,
        referrerPolicy: 'no-referrer',
      };
    }
  } catch {
    // Fall back to regular hidden iframe
  }

  return {kind: 'page', src: safeUrl, referrerPolicy: 'no-referrer'};
}
