/**
 * Vercel Serverless Hidden Proxy & Universal Media/SPA Viewer for Khatu Shyam Learning.
 *
 * Capabilities:
 *  - Resolves target URLs STRICTLY by `appId` (and optional `serverId`) from Redis/KV
 *    (zero arbitrary `?url=` open proxy, zero SSRF to private/metadata IPs).
 *  - Handles ALL link types in cloud mode even when raw URLs are stripped from GET /api/store:
 *      * Modern SPAs (React/Vite/Next/Firebase, e.g. X-Frame-Options: SAMEORIGIN sites)
 *        with in-memory Storage/Cookie/History/IndexedDB shims, root-relative fetch/XHR
 *        rewriting, same-origin ES module `&js=` virtual location rewriting, and internal
 *        `&p=` link routing.
 *      * YouTube, Vimeo, Dailymotion, Google Drive, Google Docs/Sheets/Slides/Forms,
 *        Loom, Streamable, Spotify, Canva, direct MP4/WebM/MOV, HLS `.m3u8` (HLS.js),
 *        audio, images, and PDFs.
 *  - Anti-hotlink protection on top-level requests + HMAC viewer token (`vt`) bound to
 *    `(appId, serverId, targetOrigin)` so opaque sandboxed iframes load JS chunks &
 *    internal routes without exposing raw links or permitting external scraping.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const STATE_KEY = 'edunova_cloud_state_v1';
const MAX_REDIRECTS = 3;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 4500;
const APPS_CACHE_TTL_MS = 10_000;
const DNS_CACHE_TTL_MS = 5 * 60_000;
const VIEWER_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const HEAVY_VENDOR_RE =
  /(vendor-firebase|firebase|firestore|vendor-motion|framer-motion|vendor-icons|lucide|chart\.js|echarts|hls(\.min)?\.js|pdf\.worker|monaco|ckeditor|tinymce)/i;
const STATIC_ASSET_EXT_RE =
  /\.(css|json|svg|png|jpe?g|webp|gif|avif|ico|woff2?|ttf|otf|eot|mp4|webm|m3u8|mp3|wav|m4a|pdf|zip)(\?|$|#)/i;

interface CachedLookup {
  urlMap: Map<string, string>;
  blockSocialLinks: boolean;
  securityShieldEnabled: boolean;
  expiresAt: number;
}

let appsCache: CachedLookup | null = null;
(
  globalThis as unknown as {__KSL_VIEW_CACHE_INVALIDATE__?: () => void}
).__KSL_VIEW_CACHE_INVALIDATE__ = () => {
  appsCache = null;
};
const dnsCache = new Map<string, {safe: boolean; expiresAt: number}>();
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

interface ReqLike {
  method?: string;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (payload: unknown) => void;
  send: (body: Buffer | string) => void;
  setHeader: (name: string, value: string) => void;
}

interface StoredServer {
  id?: string;
  url?: string;
}

interface StoredApp {
  id?: string;
  url?: string;
  servers?: StoredServer[];
}

interface StoredState {
  settings?: {
    blockSocialLinks?: boolean;
    securityShieldEnabled?: boolean;
  };
  apps?: StoredApp[];
}

function headerValue(req: ReqLike, name: string): string {
  const headers = req.headers ?? {};
  const raw = headers[name.toLowerCase()] ?? headers[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

function isTrustedPreviewHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'aistudio.google.com' ||
    h === 'makersuite.google.com' ||
    h === 'aistudio.corp.google.com' ||
    h.endsWith('.run.app') ||
    h.startsWith('localhost') ||
    h.startsWith('127.0.0.1')
  );
}

function isSameOriginViewerRequest(req: ReqLike): boolean {
  // Custom header set by WebViewModal fetch() — cross-site <iframe> hotlinks cannot set this
  if (headerValue(req, 'x-ksl-viewer') === '1') {
    return true;
  }

  const secFetchSite = headerValue(req, 'sec-fetch-site').toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site') {
    return true;
  }

  const referer = headerValue(req, 'referer');
  if (!referer) {
    return secFetchSite !== 'cross-site';
  }

  try {
    const refHost = new URL(referer).host.toLowerCase();
    const candidates = [
      headerValue(req, 'x-forwarded-host'),
      headerValue(req, 'host'),
    ]
      .flatMap((v) => v.split(','))
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean);
    const forwarded = headerValue(req, 'forwarded');
    const fwdMatch = forwarded.match(/host=([^;,\s"]+)/i);
    if (fwdMatch?.[1]) candidates.push(fwdMatch[1].toLowerCase());

    if (candidates.includes(refHost)) return true;
    if (isTrustedPreviewHost(refHost)) return true;

    return false;
  } catch {
    return secFetchSite !== 'cross-site';
  }
}

function getViewerTokenSecret(): string {
  const base =
    process.env.SESSION_SECRET ||
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(`ksl-viewer-v1:${base}`).digest('hex');
}

function createViewerToken(
  appId: string,
  serverId: string,
  targetOrigin: string
): string {
  const payload = Buffer.from(
    JSON.stringify({
      a: appId,
      s: serverId,
      o: targetOrigin,
      e: Date.now() + VIEWER_TOKEN_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getViewerTokenSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function getProxyOrigin(req: ReqLike): string {
  const referer = headerValue(req, 'referer');
  const originHdr = headerValue(req, 'origin');
  const rawHost = (
    headerValue(req, 'x-forwarded-host') || headerValue(req, 'host')
  )
    .split(',')[0]
    .trim();
  const forwarded = headerValue(req, 'forwarded');
  const fwdHostMatch = forwarded.match(/host=([^;,\s"]+)/i);
  const fwdProtoMatch = forwarded.match(/proto=([^;,\s"]+)/i);
  const host = (fwdHostMatch?.[1] || rawHost).toLowerCase();
  const protoHeader = (
    fwdProtoMatch?.[1] ||
    headerValue(req, 'x-forwarded-proto').split(',')[0].trim() ||
    ''
  ).toLowerCase();

  const isLoopback =
    host.startsWith('127.0.0.1') || host.startsWith('localhost');

  // Behind AI Studio reverse proxy, Host can be 127.0.0.1:3000 while the browser
  // origin/referer carries the real https://ais-*.run.app domain.
  if (isLoopback) {
    for (const candidate of [originHdr, referer]) {
      if (!candidate || candidate === 'null') continue;
      try {
        const u = new URL(candidate);
        if (
          u.hostname.endsWith('.run.app') ||
          u.hostname === 'localhost' ||
          u.hostname === '127.0.0.1'
        ) {
          return u.origin;
        }
      } catch {
        // Ignore invalid URL
      }
    }
  }

  if (!host) return '';
  const proto =
    protoHeader === 'http' || protoHeader === 'https'
      ? protoHeader
      : isLoopback
        ? 'http'
        : 'https';
  return `${proto}://${host}`;
}

function applySubRequestCors(req: ReqLike, res: ResLike) {
  const reqOrigin = headerValue(req, 'origin');
  const proxyOrigin = getProxyOrigin(req);
  if (reqOrigin === 'null' || (proxyOrigin && reqOrigin === proxyOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, X-Requested-With, X-API-Key, X-KSL-Viewer'
  );
}

function verifyViewerTokenOrigin(
  token: string,
  appId: string,
  serverId: string
): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getViewerTokenSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as {a?: string; s?: string; o?: string; e?: number};
    if (
      parsed.a === appId &&
      (parsed.s ?? '') === serverId &&
      typeof parsed.o === 'string' &&
      parsed.o.startsWith('http') &&
      typeof parsed.e === 'number' &&
      parsed.e > Date.now()
    ) {
      return parsed.o;
    }
    return null;
  } catch {
    return null;
  }
}

function verifyViewerToken(
  token: string,
  appId: string,
  serverId: string,
  targetOrigin: string
): boolean {
  const authorizedOrigin = verifyViewerTokenOrigin(token, appId, serverId);
  return authorizedOrigin !== null && authorizedOrigin === targetOrigin;
}

interface LocalKvAdapter {
  get: (key: string) => Promise<string | null>;
}

const FALLBACK_DATA_FILES = [
  path.resolve(process.cwd(), '.ksl-cloud-state.json'),
  path.join(os.tmpdir(), 'ksl-cloud-state.json'),
];

function readFallbackKey(key: string): string | null {
  for (const filePath of FALLBACK_DATA_FILES) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<
          string,
          unknown
        >;
        if (raw && typeof raw[key] === 'string') {
          return raw[key] as string;
        }
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

function getLocalKv(): LocalKvAdapter {
  const registered = (
    globalThis as unknown as {__KSL_LOCAL_KV__?: LocalKvAdapter}
  ).__KSL_LOCAL_KV__;
  if (registered) return registered;
  return {
    async get(key: string) {
      return readFallbackKey(key);
    },
  };
}

function getRedisConfig(): {url: string; token: string} {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) return {url: url.replace(/\/+$/, ''), token};
  return {url: '__local__', token: ''};
}

function safeParseState(raw: unknown): StoredState | null {
  if (!raw) return null;
  let current: unknown = raw;
  for (let i = 0; i < 3; i++) {
    if (typeof current === 'string') {
      current = JSON.parse(current);
    } else {
      break;
    }
  }
  if (!current || typeof current !== 'object' || Array.isArray(current)) {
    return null;
  }
  return current as StoredState;
}

async function lookupTarget(
  config: {url: string; token: string},
  appId: string,
  serverId: string,
  bypassCache = false
): Promise<{
  url: string | null;
  blockSocialLinks: boolean;
  securityShieldEnabled: boolean;
}> {
  const now = Date.now();
  const compositeKey = serverId ? `${appId}::${serverId}` : appId;

  if (config.url !== '__local__' && !bypassCache && appsCache && appsCache.expiresAt > now) {
    const cached =
      appsCache.urlMap.get(compositeKey) ?? appsCache.urlMap.get(appId) ?? null;
    if (cached) {
      return {
        url: cached,
        blockSocialLinks: appsCache.blockSocialLinks,
        securityShieldEnabled: appsCache.securityShieldEnabled,
      };
    }
  }

  let rawResult: unknown = null;
  if (config.url === '__local__') {
    const localKv = getLocalKv();
    if (!localKv) {
      return {url: null, blockSocialLinks: true, securityShieldEnabled: true};
    }
    rawResult = await localKv.get(STATE_KEY);
  } else {
    const resp = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['GET', STATE_KEY]),
    });
    if (!resp.ok) {
      return {url: null, blockSocialLinks: true, securityShieldEnabled: true};
    }
    const data = (await resp.json()) as {result?: unknown; error?: string};
    if (data.error || !data.result) {
      return {url: null, blockSocialLinks: true, securityShieldEnabled: true};
    }
    rawResult = data.result;
  }
  const state = safeParseState(rawResult);
  const apps = Array.isArray(state?.apps) ? state.apps : [];
  const blockSocialLinks = state?.settings?.blockSocialLinks !== false;
  const securityShieldEnabled = state?.settings?.securityShieldEnabled !== false;

  const urlMap = new Map<string, string>();
  for (const app of apps) {
    if (app && typeof app.id === 'string') {
      let firstServerUrl = '';
      if (Array.isArray(app.servers)) {
        for (const srv of app.servers) {
          if (
            srv &&
            typeof srv.id === 'string' &&
            typeof srv.url === 'string' &&
            srv.url.trim()
          ) {
            const trimmedSrv = srv.url.trim();
            if (!firstServerUrl) firstServerUrl = trimmedSrv;
            urlMap.set(`${app.id}::${srv.id}`, trimmedSrv);
          }
        }
      }
      if (typeof app.url === 'string' && app.url.trim()) {
        urlMap.set(app.id, app.url.trim());
      } else if (firstServerUrl) {
        urlMap.set(app.id, firstServerUrl);
      }
    }
  }
  appsCache = {
    urlMap,
    blockSocialLinks,
    securityShieldEnabled,
    expiresAt: now + APPS_CACHE_TTL_MS,
  };
  return {
    url: urlMap.get(compositeKey) ?? urlMap.get(appId) ?? null,
    blockSocialLinks,
    securityShieldEnabled,
  };
}

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb')
  ) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice(7);
    if (net.isIPv4(mapped)) return isBlockedIpv4(mapped);
    return true;
  }
  return false;
}

function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) return isBlockedIpv6(ip);
  return true;
}

function validatePublicUrlSyntax(rawUrl: string): URL {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) throw new Error('Blocked URL scheme');
  const parsed = new URL(normalized);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Blocked local host');
  }

  if (net.isIP(host) && isBlockedIp(host)) {
    throw new Error('Blocked private IP');
  }

  return parsed;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = validatePublicUrlSyntax(rawUrl);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return parsed;

  const now = Date.now();
  const cachedDns = dnsCache.get(host);
  if (cachedDns && cachedDns.expiresAt > now) {
    if (!cachedDns.safe) throw new Error('Blocked private destination');
    return parsed;
  }

  const records = await dns.lookup(host, {all: true, verbatim: true});
  if (!records.length) throw new Error('Host lookup failed');
  const safe = records.every((rec) => !isBlockedIp(rec.address));
  if (dnsCache.size > 200) dnsCache.clear();
  dnsCache.set(host, {safe, expiresAt: now + DNS_CACHE_TTL_MS});
  if (!safe) throw new Error('Blocked private destination');
  return parsed;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  acceptHeader = 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.8'
): Promise<{
  response: Response;
  finalUrl: URL;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
          Accept: acceptHeader,
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc || hop === MAX_REDIRECTS) throw new Error('Too many redirects');
        currentUrl = new URL(loc, parsed).toString();
        continue;
      }

      return {response, finalUrl: parsed};
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Redirect limit reached');
}

/**
 * Detects app-hub wrapper portal links like `https://host/app/<uuid>` whose
 * same-origin `/api/public/apps/<id>` JSON exposes the actual study app URL.
 * Unwrapping server-side avoids nested opaque sandbox frames and keeps raw URLs hidden.
 */
async function resolveNestedPortalAppUrl(targetUrl: URL): Promise<string | null> {
  const m = targetUrl.pathname.match(/^\/app\/([a-zA-Z0-9_-]{8,80})\/?$/);
  if (!m?.[1]) return null;
  const apiUrl = `${targetUrl.origin}/api/public/apps/${encodeURIComponent(m[1])}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    await assertSafePublicUrl(apiUrl);
    const resp = await fetch(apiUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) return null;
    const data = (await resp.json()) as {
      app?: {
        app_url?: string | null;
        app_url_2?: string | null;
        app_url_3?: string | null;
        app_url_4?: string | null;
        open_in_new_tab?: boolean;
        maintenance_mode?: boolean;
      };
    };
    const appObj = data?.app;
    if (!appObj || appObj.maintenance_mode) return null;
    const candidates = [
      appObj.app_url,
      appObj.app_url_2,
      appObj.app_url_3,
      appObj.app_url_4,
    ];
    for (const raw of candidates) {
      const nested = typeof raw === 'string' ? raw.trim() : '';
      if (!nested || !/^https?:\/\//i.test(nested)) continue;
      try {
        const nestedParsed = await assertSafePublicUrl(nested);
        if (nestedParsed.origin === targetUrl.origin) continue;
        return nestedParsed.toString();
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

/* ==================== Smart Media / Embed Resolution ==================== */

interface ServerMediaMatch {
  kind: 'embed' | 'video' | 'hls' | 'audio' | 'image' | 'pdf' | 'telegram';
  src: string;
}

function parseStartSeconds(raw: string | null): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (!match) return 0;
  return (
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0)
  );
}

function resolveDirectMedia(rawUrl: string): ServerMediaMatch | null {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) return null;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');

  if (
    host === 't.me' ||
    host === 'telegram.me' ||
    host === 'telegram.dog'
  ) {
    return {kind: 'telegram', src: parsed.toString()};
  }

  if (host === 'dropbox.com') {
    const copy = new URL(parsed.toString());
    copy.searchParams.delete('dl');
    copy.searchParams.set('raw', '1');
    parsed = copy;
  }

  const urlStr = parsed.toString();

  if (/\.m3u8(?:$|[?#])/i.test(urlStr)) {
    return {kind: 'hls', src: urlStr};
  }
  if (/\.(mp4|webm|ogg|ogv|mov|m4v|mkv)(?:$|[?#])/i.test(urlStr)) {
    return {kind: 'video', src: urlStr};
  }
  if (/\.(mp3|wav|m4a|aac|flac)(?:$|[?#])/i.test(urlStr)) {
    return {kind: 'audio', src: urlStr};
  }
  if (/\.(png|jpe?g|webp|gif|avif|bmp)(?:$|[?#])/i.test(urlStr)) {
    return {kind: 'image', src: urlStr};
  }
  if (/\.pdf(?:$|[?#])/i.test(urlStr)) {
    return {kind: 'pdf', src: urlStr};
  }
  if (/\.(doc|docx|ppt|pptx|xls|xlsx)(?:$|[?#])/i.test(urlStr)) {
    return {
      kind: 'embed',
      src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
        urlStr
      )}`,
    };
  }

  // YouTube
  const listId = parsed.searchParams.get('list');
  const startSec = parseStartSeconds(
    parsed.searchParams.get('t') || parsed.searchParams.get('start')
  );
  const startParam = startSec > 0 ? `&start=${startSec}` : '';

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    if (id && id.length >= 6) {
      return {
        kind: 'embed',
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
          id
        )}?rel=0&modestbranding=1&autoplay=1&playsinline=1${startParam}`,
      };
    }
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/playlist' && listId) {
      return {
        kind: 'embed',
        src: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(
          listId
        )}&rel=0&modestbranding=1&autoplay=1&playsinline=1`,
      };
    }
    if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v');
      if (v && v.length >= 6) {
        const listParam = listId ? `&list=${encodeURIComponent(listId)}` : '';
        return {
          kind: 'embed',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
            v
          )}?rel=0&modestbranding=1&autoplay=1&playsinline=1${listParam}${startParam}`,
        };
      }
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (
      parts.length >= 2 &&
      ['embed', 'shorts', 'live', 'v'].includes(parts[0])
    ) {
      return {
        kind: 'embed',
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
          parts[1]
        )}?rel=0&modestbranding=1&autoplay=1&playsinline=1${startParam}`,
      };
    }
    if (parsed.pathname === '/results') {
      const q = parsed.searchParams.get('search_query');
      if (q) {
        return {
          kind: 'embed',
          src: `https://www.youtube-nocookie.com/embed?listType=search&list=${encodeURIComponent(
            q
          )}`,
        };
      }
    }
    if (parsed.pathname === '/' || parsed.pathname === '') {
      return {
        kind: 'embed',
        src: 'https://www.youtube-nocookie.com/embed?listType=search&list=study+classes+india',
      };
    }
  }

  // Google Drive
  if (host.endsWith('drive.google.com')) {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
    if (fileMatch?.[1]) {
      return {
        kind: 'embed',
        src: `https://drive.google.com/file/d/${encodeURIComponent(
          fileMatch[1]
        )}/preview`,
      };
    }
    const folderMatch = parsed.pathname.match(
      /\/drive\/(?:u\/\d+\/)?folders\/([^/]+)/
    );
    if (folderMatch?.[1]) {
      return {
        kind: 'embed',
        src: `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(
          folderMatch[1]
        )}#list`,
      };
    }
    const idParam = parsed.searchParams.get('id');
    if (idParam) {
      return {
        kind: 'embed',
        src: `https://drive.google.com/file/d/${encodeURIComponent(
          idParam
        )}/preview`,
      };
    }
  }

  // Google Docs / Sheets / Slides / Forms
  if (host === 'docs.google.com') {
    const docMatch = parsed.pathname.match(
      /\/(document|spreadsheets|presentation)\/d\/([^/]+)/
    );
    if (docMatch?.[1] && docMatch?.[2]) {
      const kind = docMatch[1];
      const id = encodeURIComponent(docMatch[2]);
      return {
        kind: 'embed',
        src:
          kind === 'presentation'
            ? `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false&delayms=5000`
            : `https://docs.google.com/${kind}/d/${id}/preview`,
      };
    }
    if (/\/forms\/d\//.test(parsed.pathname)) {
      const copy = new URL(parsed.toString());
      copy.searchParams.set('embedded', 'true');
      return {kind: 'embed', src: copy.toString()};
    }
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const last = parsed.pathname.split('/').filter(Boolean).pop();
    if (last && /^\d+$/.test(last)) {
      return {
        kind: 'embed',
        src: `https://player.vimeo.com/video/${encodeURIComponent(
          last
        )}?title=0&byline=0&portrait=0&autoplay=1`,
      };
    }
  }

  // Dailymotion
  if (host === 'dai.ly' || host === 'dailymotion.com') {
    const id =
      host === 'dai.ly'
        ? parsed.pathname.split('/').filter(Boolean)[0]
        : parsed.pathname.match(/\/(?:embed\/)?video\/([^_/]+)/)?.[1];
    if (id) {
      return {
        kind: 'embed',
        src: `https://www.dailymotion.com/embed/video/${encodeURIComponent(
          id
        )}?autoplay=1`,
      };
    }
  }

  // Loom
  if (host === 'loom.com') {
    const id = parsed.pathname.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/)?.[1];
    if (id) {
      return {
        kind: 'embed',
        src: `https://www.loom.com/embed/${encodeURIComponent(id)}`,
      };
    }
  }

  // Streamable
  if (host === 'streamable.com') {
    const id = parsed.pathname.split('/').filter(Boolean).pop();
    if (id) {
      return {
        kind: 'embed',
        src: `https://streamable.com/e/${encodeURIComponent(id)}?autoplay=1`,
      };
    }
  }

  // Spotify
  if (host === 'open.spotify.com') {
    const m = parsed.pathname.match(
      /\/(track|album|playlist|episode|show)\/([a-zA-Z0-9]+)/i
    );
    if (m?.[1] && m?.[2]) {
      return {
        kind: 'embed',
        src: `https://open.spotify.com/embed/${m[1].toLowerCase()}/${encodeURIComponent(
          m[2]
        )}`,
      };
    }
  }

  // Canva
  if (host === 'canva.com' && parsed.pathname.includes('/design/')) {
    const copy = new URL(parsed.toString());
    copy.searchParams.set('embed', '');
    return {kind: 'embed', src: copy.toString()};
  }

  return null;
}

function renderSafeInnerFrameHtml(
  targetUrl: string,
  blockSocialLinks: boolean
): string {
  const safeSrc = escapeHtmlAttr(targetUrl);
  // Strict sandbox WITHOUT allow-popups or allow-top-navigation keeps Telegram/WhatsApp
  // links locked inside while allowing the student's browser IP to pass datacenter WAF checks.
  const sandbox = blockSocialLinks
    ? 'allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads allow-modals'
    : 'allow-scripts allow-same-origin allow-forms allow-presentation allow-downloads allow-modals allow-popups';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;background:#090806}</style>
</head><body><iframe src="${safeSrc}" sandbox="${sandbox}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write" allowfullscreen referrerpolicy="no-referrer"></iframe></body></html>`;
}

function isFrameBlockedByHeaders(headers: Headers): boolean {
  const xfo = (headers.get('x-frame-options') || '').toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) return true;
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/);
  if (faMatch?.[1]) {
    const val = faMatch[1].trim();
    if (val === "'none'" || val === "'self'") return true;
    if (!val.includes('*')) return true;
  }
  return false;
}

function renderMediaPlayerHtml(media: ServerMediaMatch): string {
  const safeSrc = escapeHtmlAttr(media.src);
  if (media.kind === 'telegram') {
    let handle = 'Official Channel';
    try {
      const u = new URL(media.src);
      const seg = u.pathname.split('/').filter(Boolean)[0];
      if (seg) handle = seg.startsWith('@') ? seg : `@${seg}`;
    } catch {
      // Keep default label
    }
    const safeHandle = escapeHtmlAttr(handle);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#090806;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:360px;width:100%;background:#14120e;border:1px solid rgba(251,191,36,.35);border-radius:24px;padding:28px 22px}h1{font-size:18px;margin:0 0 8px;color:#fde68a}p{font-size:13px;color:#cbd5e1;line-height:1.5;margin:0 0 18px}.handle{display:inline-block;padding:8px 14px;border-radius:12px;background:#090806;border:1px solid rgba(251,191,36,.28);color:#fcd34d;font-family:monospace;font-size:13px;font-weight:700;margin-bottom:16px}button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 24px;border-radius:999px;border:0;background:linear-gradient(90deg,#f59e0b,#ea580c);color:#090806;font-weight:800;font-size:13px;cursor:pointer}</style>
</head><body><div class="card"><h1>Official Telegram Desk</h1><p>Copy the verified Telegram handle below and search inside Telegram.</p><div class="handle">${safeHandle}</div><br/><button id="cb" type="button">Copy Handle</button></div><script>document.getElementById('cb').onclick=function(){var b=this;try{navigator.clipboard.writeText(${escapeScriptJson(handle)}).then(function(){b.textContent='Copied!';}).catch(function(){b.textContent=${escapeScriptJson(handle)};});}catch(e){b.textContent=${escapeScriptJson(handle)};}};</script></body></html>`;
  }
  if (media.kind === 'image') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body{margin:0;height:100%;background:#090806;display:flex;align-items:center;justify-content:center}img{max-width:100%;max-height:100%;object-fit:contain}</style>
</head><body><img src="${safeSrc}" alt="" referrerpolicy="no-referrer"/></body></html>`;
  }
  if (media.kind === 'audio') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body{margin:0;height:100%;background:#090806;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}audio{width:100%;max-width:440px}</style>
</head><body><audio src="${safeSrc}" controls autoplay controlslist="nodownload"></audio></body></html>`;
  }
  if (media.kind === 'video') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain}</style>
</head><body><video src="${safeSrc}" controls autoplay playsinline controlslist="nodownload"></video></body></html>`;
  }
  if (media.kind === 'hls') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain}</style>
<script src="https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js"></script>
</head><body><video id="v" controls autoplay playsinline controlslist="nodownload"></video>
<script>(function(){var v=document.getElementById('v'),s=${escapeScriptJson(media.src)};if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=s;}else if(window.Hls&&Hls.isSupported()){var h=new Hls({enableWorker:false,lowLatencyMode:true});h.loadSource(s);h.attachMedia(v);h.on(Hls.Events.MANIFEST_PARSED,function(){v.play().catch(function(){});});}else{v.src=s;}})();</script>
</body></html>`;
  }
  if (media.kind === 'pdf') {
    const gview = escapeHtmlAttr(
      `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(
        media.src
      )}`
    );
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;background:#fff}</style>
</head><body><iframe src="${gview}" allow="fullscreen" referrerpolicy="no-referrer"></iframe></body></html>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>html,body,iframe{margin:0;width:100%;height:100%;border:0;background:#090806}</style>
</head><body><iframe src="${safeSrc}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;
}

/* ==================== SPA Compatibility & Security Runtime ==================== */

function buildSpaRuntimeSnippet(
  finalUrl: URL,
  appId: string,
  serverId: string,
  viewerToken: string,
  proxyOrigin: string
): string {
  const locData = {
    href: finalUrl.toString(),
    origin: finalUrl.origin,
    protocol: finalUrl.protocol,
    host: finalUrl.host,
    hostname: finalUrl.hostname,
    port: finalUrl.port,
    pathname: finalUrl.pathname || '/',
    search: finalUrl.search || '',
    hash: finalUrl.hash || '',
  };
  const basePrefix = `${proxyOrigin}/api/view?id=${encodeURIComponent(appId)}${
    serverId ? `&server=${encodeURIComponent(serverId)}` : ''
  }&vt=${encodeURIComponent(viewerToken)}`;
  const pageProxyBase = `${basePrefix}&p=`;
  const resProxyBase = `${basePrefix}&res=`;

  return String.raw`<script id="ksl-spa-runtime">
(function(){
  var LOC = ${escapeScriptJson(locData)};
  var ORIGIN = LOC.origin;
  var PROXY_ORIGIN = ${escapeScriptJson(proxyOrigin)};
  var PAGE_PROXY = ${escapeScriptJson(pageProxyBase)};
  var RES_PROXY = ${escapeScriptJson(resProxyBase)};
  var BLOCK_SOCIAL = /(^|\/\/|\.|\/)(t\.me|telegram\.me|telegram\.dog|telegram\.org|wa\.me|whatsapp\.com|chat\.whatsapp\.com|api\.whatsapp\.com|discord\.gg|discord\.com\/invite)(\/|$|\?|#)|^(tg|whatsapp):/i;
  var VIEWER_TOKEN = ${escapeScriptJson(viewerToken)};
  window.__KSL_LOC__ = LOC;
  try { window.parent.postMessage({ type: 'ksl-viewer-init', vt: VIEWER_TOKEN }, '*'); } catch(e){}

  // 0. Safe URL() constructor wrapper so new URL(path, window.location.origin)
  // never throws when opaque sandboxed iframe reports origin === "null".
  try {
    var OrigURL = window.URL;
    if (typeof OrigURL === 'function') {
      var SafeURL = function(input, base){
        if (!(this instanceof SafeURL)) {
          return arguments.length >= 2 ? new SafeURL(input, base) : new SafeURL(input);
        }
        var useBase = base;
        if (arguments.length >= 2 && (base === 'null' || base === null || base === '')) {
          useBase = LOC.href;
        }
        try {
          return arguments.length >= 2 ? new OrigURL(input, useBase) : new OrigURL(input);
        } catch(err) {
          if (typeof input === 'string' && input.charAt(0) === '/') {
            return new OrigURL(input, LOC.href);
          }
          throw err;
        }
      };
      SafeURL.prototype = OrigURL.prototype;
      SafeURL.createObjectURL = OrigURL.createObjectURL ? OrigURL.createObjectURL.bind(OrigURL) : undefined;
      SafeURL.revokeObjectURL = OrigURL.revokeObjectURL ? OrigURL.revokeObjectURL.bind(OrigURL) : undefined;
      SafeURL.canParse = OrigURL.canParse ? OrigURL.canParse.bind(OrigURL) : undefined;
      try { Object.setPrototypeOf(SafeURL, OrigURL); } catch(e){}
      window.URL = SafeURL;
    }
  } catch(e){}

  // 1. In-memory Storage fallback for opaque sandboxed iframes (prevents SecurityError)
  function makeMemoryStorage(){
    var store = Object.create(null);
    return {
      get length(){ return Object.keys(store).length; },
      key: function(i){ return Object.keys(store)[i] || null; },
      getItem: function(k){ k = String(k); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v){ store[String(k)] = String(v); },
      removeItem: function(k){ delete store[String(k)]; },
      clear: function(){ store = Object.create(null); }
    };
  }
  function ensureStorage(name){
    try {
      var s = window[name];
      var tk = '__ksl_t__';
      s.setItem(tk, '1');
      s.removeItem(tk);
    } catch(e) {
      try {
        var mem = makeMemoryStorage();
        Object.defineProperty(window, name, { configurable: true, get: function(){ return mem; } });
      } catch(e2){}
    }
  }
  ensureStorage('localStorage');
  ensureStorage('sessionStorage');

  // 2. Safe document.cookie fallback
  try { void document.cookie; } catch(e) {
    try {
      var cookies = Object.create(null);
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: function(){
          return Object.keys(cookies).map(function(k){ return k + '=' + cookies[k]; }).join('; ');
        },
        set: function(val){
          var first = String(val || '').split(';')[0];
          var idx = first.indexOf('=');
          if (idx > 0) cookies[first.slice(0, idx).trim()] = first.slice(idx + 1).trim();
        }
      });
    } catch(e2){}
  }

  // 3. Safe indexedDB guard so Firebase/libraries fall back to memory instead of crashing
  try {
    var testIdb = window.indexedDB;
    if (testIdb && typeof testIdb.open === 'function') {
      var origOpen = testIdb.open.bind(testIdb);
      try {
        testIdb.open = function(){
          try { return origOpen.apply(testIdb, arguments); }
          catch(err) {
            var fake = { error: err, result: null, readyState: 'done', onerror: null, onsuccess: null, onupgradeneeded: null, addEventListener: function(){}, removeEventListener: function(){} };
            setTimeout(function(){ if (typeof fake.onerror === 'function') try { fake.onerror({ target: fake }); } catch(e){} }, 0);
            return fake;
          }
        };
      } catch(e){}
    }
  } catch(e){}

  // 3b. Silent serviceWorker guard inside sandboxed viewer
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = function(){ return Promise.reject(new Error('disabled')); };
      navigator.serviceWorker.getRegistrations = function(){ return Promise.resolve([]); };
    }
  } catch(e){}

  // 4. Safe history.pushState / replaceState updating virtual LOC
  function updateLoc(url){
    if (url === undefined || url === null || url === '') return;
    try {
      var u = new URL(String(url), LOC.href);
      LOC.href = u.toString();
      LOC.origin = u.origin;
      LOC.protocol = u.protocol;
      LOC.host = u.host;
      LOC.hostname = u.hostname;
      LOC.port = u.port;
      LOC.pathname = u.pathname || '/';
      LOC.search = u.search || '';
      LOC.hash = u.hash || '';
    } catch(e){}
  }
  try {
    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function(state, title, url){
      updateLoc(url);
      try { return origPush.call(history, state, title, url); } catch(e) { return undefined; }
    };
    history.replaceState = function(state, title, url){
      updateLoc(url);
      try { return origReplace.call(history, state, title, url); } catch(e) { return undefined; }
    };
  } catch(e){}

  // 5. Same-origin fetch() bridge via parent postMessage (parent carries auth cookies,
  // avoiding both CORS: null failures AND AI Studio 302 __cookie_check.html redirects!)
  var pendingFetches = Object.create(null);
  var fetchSeq = 1;
  window.addEventListener('message', function(ev){
    var d = ev.data;
    if (!d || d.type !== 'ksl-proxy-fetch-res' || !d.reqId) return;
    var cb = pendingFetches[d.reqId];
    if (!cb) return;
    delete pendingFetches[d.reqId];
    if (d.error) {
      cb.reject(new TypeError(d.error));
      return;
    }
    try {
      var headers = new Headers();
      if (d.contentType) headers.set('content-type', d.contentType);
      var status = typeof d.status === 'number' ? d.status : 200;
      var body = (status === 204 || status === 304) ? null : (typeof d.body === 'string' ? d.body : '');
      cb.resolve(new Response(body, { status: status, statusText: d.statusText || '', headers: headers }));
    } catch(err) {
      cb.reject(err);
    }
  });
  function resolveSameOriginAbs(u){
    if (typeof u !== 'string' || !u) return null;
    if (/^(data|blob|javascript|mailto|tel):/i.test(u)) return null;
    try {
      var abs = new URL(u, LOC.href);
      if (abs.origin === ORIGIN) return abs.toString();
      return null;
    } catch(e) {
      return null;
    }
  }
  function bridgeFetch(absUrl, init){
    return new Promise(function(resolve, reject){
      var reqId = 'kf_' + (fetchSeq++) + '_' + Date.now();
      var timer = setTimeout(function(){
        if (pendingFetches[reqId]) {
          delete pendingFetches[reqId];
          reject(new TypeError('Proxy request timeout'));
        }
      }, 12000);
      pendingFetches[reqId] = {
        resolve: function(r){ clearTimeout(timer); resolve(r); },
        reject: function(e){ clearTimeout(timer); reject(e); }
      };
      var method = ((init && init.method) || 'GET').toUpperCase();
      var body = undefined;
      var contentType = '';
      var extraHeaders = {};
      if (init && init.body !== undefined && init.body !== null && typeof init.body === 'string') {
        body = init.body;
      }
      if (init && init.headers) {
        try {
          var h = new Headers(init.headers);
          contentType = h.get('content-type') || '';
          ['accept', 'authorization', 'x-requested-with', 'x-api-key'].forEach(function(hk){
            var hv = h.get(hk);
            if (hv) extraHeaders[hk] = hv;
          });
        } catch(e){}
      }
      try {
        window.parent.postMessage({
          type: 'ksl-proxy-fetch',
          reqId: reqId,
          url: absUrl,
          method: method,
          body: body,
          contentType: contentType,
          headers: extraHeaders,
          vt: VIEWER_TOKEN
        }, '*');
      } catch(e) {
        clearTimeout(timer);
        delete pendingFetches[reqId];
        reject(e);
      }
    });
  }
  try {
    var origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function(input, init){
        var rawUrl = '';
        if (typeof input === 'string') rawUrl = input;
        else if (input instanceof URL) rawUrl = input.toString();
        else if (typeof Request !== 'undefined' && input instanceof Request) rawUrl = input.url;
        var sameOriginAbs = resolveSameOriginAbs(rawUrl);
        var reqMethod = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (sameOriginAbs && (reqMethod === 'GET' || reqMethod === 'POST' || reqMethod === 'HEAD') && window.parent && window.parent !== window) {
          var mergedInit = init || {};
          if (typeof Request !== 'undefined' && input instanceof Request && !mergedInit.headers) {
            mergedInit = Object.assign({}, mergedInit, { headers: input.headers, method: reqMethod });
          }
          return bridgeFetch(sameOriginAbs, mergedInit);
        }
        if (typeof input === 'string' && input.charAt(0) === '/' && input.charAt(1) !== '/') {
          input = ORIGIN + input;
        }
        return origFetch.call(this, input, init);
      };
    }
  } catch(e){}
  try {
    var origXhrOpen = XMLHttpRequest.prototype.open;
    var origXhrSetHdr = XMLHttpRequest.prototype.setRequestHeader;
    var origXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url, asyncFlag){
      this.__kslMethod = String(method || 'GET').toUpperCase();
      this.__kslRawUrl = typeof url === 'string' ? url : String(url || '');
      this.__kslAsync = asyncFlag !== false;
      this.__kslHeaders = {};
      if (typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/') {
        arguments[1] = ORIGIN + url;
      }
      return origXhrOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function(name, value){
      try {
        if (this.__kslHeaders && typeof name === 'string') {
          this.__kslHeaders[name.toLowerCase()] = String(value);
        }
      } catch(e){}
      return origXhrSetHdr.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function(body){
      var self = this;
      var sameOriginAbs = resolveSameOriginAbs(self.__kslRawUrl);
      var m = self.__kslMethod || 'GET';
      if (
        sameOriginAbs &&
        self.__kslAsync &&
        (m === 'GET' || m === 'POST' || m === 'HEAD') &&
        (body === undefined || body === null || typeof body === 'string') &&
        window.parent &&
        window.parent !== window
      ) {
        bridgeFetch(sameOriginAbs, {
          method: m,
          headers: self.__kslHeaders || {},
          body: typeof body === 'string' ? body : undefined
        }).then(function(resp){
          return resp.text().then(function(text){
            var ct = resp.headers.get('content-type') || '';
            var parsedResp = text;
            if (self.responseType === 'json') {
              try { parsedResp = JSON.parse(text); } catch(e) { parsedResp = null; }
            }
            try { Object.defineProperty(self, 'readyState', { configurable: true, get: function(){ return 4; } }); } catch(e){}
            try { Object.defineProperty(self, 'status', { configurable: true, get: function(){ return resp.status; } }); } catch(e){}
            try { Object.defineProperty(self, 'statusText', { configurable: true, get: function(){ return resp.statusText || ''; } }); } catch(e){}
            try { Object.defineProperty(self, 'responseText', { configurable: true, get: function(){ return text; } }); } catch(e){}
            try { Object.defineProperty(self, 'response', { configurable: true, get: function(){ return parsedResp; } }); } catch(e){}
            try { Object.defineProperty(self, 'responseURL', { configurable: true, get: function(){ return sameOriginAbs; } }); } catch(e){}
            self.getResponseHeader = function(h){ return String(h || '').toLowerCase() === 'content-type' ? ct : null; };
            self.getAllResponseHeaders = function(){ return ct ? 'content-type: ' + ct + '\r\n' : ''; };
            if (typeof self.onreadystatechange === 'function') try { self.onreadystatechange(new Event('readystatechange')); } catch(e){}
            try { self.dispatchEvent(new Event('readystatechange')); } catch(e){}
            if (typeof self.onload === 'function') try { self.onload(new ProgressEvent('load')); } catch(e){}
            try { self.dispatchEvent(new ProgressEvent('load')); } catch(e){}
            if (typeof self.onloadend === 'function') try { self.onloadend(new ProgressEvent('loadend')); } catch(e){}
            try { self.dispatchEvent(new ProgressEvent('loadend')); } catch(e){}
          });
        }).catch(function(){
          try { Object.defineProperty(self, 'readyState', { configurable: true, get: function(){ return 4; } }); } catch(e){}
          try { Object.defineProperty(self, 'status', { configurable: true, get: function(){ return 0; } }); } catch(e){}
          if (typeof self.onerror === 'function') try { self.onerror(new ProgressEvent('error')); } catch(e){}
          try { self.dispatchEvent(new ProgressEvent('error')); } catch(e){}
          if (typeof self.onloadend === 'function') try { self.onloadend(new ProgressEvent('loadend')); } catch(e){}
          try { self.dispatchEvent(new ProgressEvent('loadend')); } catch(e){}
        });
        return;
      }
      return origXhrSend.apply(this, arguments);
    };
  } catch(e){}

  // 6. Keep internal same-origin <a> navigations inside /api/view via parent top-level load
  document.addEventListener('click', function(ev){
    if (ev.defaultPrevented) return;
    var el = ev.target;
    while (el && el !== document) {
      if (el.tagName === 'A') {
        var href = el.getAttribute('href') || '';
        if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel):/i.test(href)) return;
        if (el.getAttribute('data-ksl-blocked') === '1' || BLOCK_SOCIAL.test(href)) return;
        try {
          var target = new URL(href, LOC.href);
          if (target.origin === ORIGIN && !/\.([a-z0-9]{2,5})(\?|$)/i.test(target.pathname)) {
            ev.preventDefault();
            if (window.parent && window.parent !== window) {
              window.parent.postMessage({ type: 'ksl-navigate', url: target.toString(), vt: VIEWER_TOKEN }, '*');
            } else {
              window.location.href = PAGE_PROXY + encodeURIComponent(target.toString());
            }
            return false;
          }
        } catch(e){}
        return;
      }
      el = el.parentNode;
    }
  }, false);
})();
</script>`;
}

const ANTI_COPY_SNIPPET = `<style id="ksl-anti-copy-css">
html, body {
  -webkit-user-select: none !important;
  user-select: none !important;
  -webkit-touch-callout: none !important;
}
input, textarea, select {
  -webkit-user-select: text !important;
  user-select: text !important;
}
@media print {
  body { display: none !important; }
}
</style>
<script id="ksl-anti-copy-js">
(function(){
  document.addEventListener('contextmenu', function(e){
    var t = e.target;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName)) return;
    e.preventDefault();
  }, true);
  document.addEventListener('dragstart', function(e){ e.preventDefault(); }, true);
  document.addEventListener('copy', function(e){
    var t = e.target;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/i.test(t.tagName)) return;
    e.preventDefault();
  }, true);
  document.addEventListener('keydown', function(e){
    var k = (e.key || '').toLowerCase();
    if (k === 'printscreen' || k === 'f12') { e.preventDefault(); return false; }
    if ((e.ctrlKey || e.metaKey) && (k === 'u' || k === 's' || k === 'p')) { e.preventDefault(); return false; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) { e.preventDefault(); return false; }
  }, true);
})();
</script>`;

const SOCIAL_BLOCKER_SNIPPET = String.raw`<style id="ksl-social-guard-css">
a[href*="t.me" i],
a[href*="telegram." i],
a[href^="tg:" i],
a[href*="wa.me" i],
a[href*="whatsapp." i],
a[href^="whatsapp:" i],
a[href*="discord.gg" i],
a[href*="discord.com/invite" i],
[data-ksl-blocked="1"] {
  opacity: 0.45 !important;
  filter: grayscale(0.75) !important;
  cursor: not-allowed !important;
}
</style>
<script id="ksl-social-guard-js">
(function(){
  var BLOCK_RE = /(^|\/\/|\.|\/)(t\.me|telegram\.me|telegram\.dog|telegram\.org|wa\.me|whatsapp\.com|chat\.whatsapp\.com|api\.whatsapp\.com|discord\.gg|discord\.com\/invite)(\/|$|\?|#)|^(tg|whatsapp):/i;
  var TEXT_RE = /(join\s+telegram|join\s+whatsapp|telegram\s+channel|whatsapp\s+group|telegram\s+group|whatsapp\s+channel|join\s+community)/i;
  function notify(){
    try { window.parent.postMessage({type:'ksl-social-blocked'}, '*'); } catch(e){}
  }
  function isBlockedUrl(u){
    return typeof u === 'string' && BLOCK_RE.test(u.trim());
  }
  function isInteractive(el){
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toUpperCase();
    return tag === 'A' || tag === 'BUTTON' || (el.getAttribute && el.getAttribute('role') === 'button');
  }
  function isBlockedEl(el){
    if (!el || !el.getAttribute) return false;
    var href = el.getAttribute('href') || '';
    if (isBlockedUrl(href)) return true;
    var onclick = el.getAttribute('onclick') || '';
    if (isBlockedUrl(onclick)) return true;
    if (isInteractive(el)) {
      var txt = (el.textContent || '').trim();
      if (txt.length <= 42 && TEXT_RE.test(txt)) return true;
    }
    return false;
  }
  function mark(){
    try {
      var nodes = document.querySelectorAll('a, button, [role="button"]');
      for (var i = 0; i < nodes.length; i++) {
        if (isBlockedEl(nodes[i])) {
          nodes[i].setAttribute('data-ksl-blocked', '1');
        }
      }
    } catch(e){}
  }
  document.addEventListener('click', function(ev){
    var target = ev.target;
    while (target && target !== document) {
      if (isBlockedEl(target)) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
        notify();
        return false;
      }
      target = target.parentNode;
    }
  }, true);
  var origOpen = window.open;
  window.open = function(url){
    if (isBlockedUrl(String(url || ''))) {
      notify();
      return null;
    }
    return origOpen ? origOpen.apply(window, arguments) : null;
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mark);
  } else {
    mark();
  }
  setInterval(mark, 1500);
})();
</script>`;

function shouldProxyScriptUrl(absUrl: URL, targetOrigin: string): boolean {
  if (absUrl.origin !== targetOrigin) return false;
  if (HEAVY_VENDOR_RE.test(absUrl.pathname)) return false;
  if (STATIC_ASSET_EXT_RE.test(absUrl.pathname + absUrl.search)) return false;
  return true;
}

function buildJsProxyPrefix(
  appId: string,
  serverId: string,
  viewerToken: string,
  proxyOrigin: string
): string {
  return `${proxyOrigin}/api/view?id=${encodeURIComponent(appId)}${
    serverId ? `&server=${encodeURIComponent(serverId)}` : ''
  }&vt=${encodeURIComponent(viewerToken)}&js=`;
}

function resolveJsModuleSpec(
  spec: string,
  scriptUrl: URL,
  targetOrigin: string,
  jsProxyPrefix: string
): string {
  try {
    const resolved = new URL(spec, scriptUrl);
    if (shouldProxyScriptUrl(resolved, targetOrigin)) {
      return `${jsProxyPrefix}${encodeURIComponent(resolved.toString())}`;
    }
    return resolved.toString();
  } catch {
    return spec;
  }
}

function rewriteJsModule(
  code: string,
  scriptUrl: URL,
  targetOrigin: string,
  jsProxyPrefix: string
): string {
  let out = code;

  // 1. Static `from "./..."` / `from "/..."`
  out = out.replace(
    /(\bfrom\s*)(["'])(\.\.?\/[^"'\n\\]+|\/(?!\/)[^"'\n\\]+)\2/g,
    (_m, prefix: string, quote: string, spec: string) =>
      `${prefix}${quote}${resolveJsModuleSpec(
        spec,
        scriptUrl,
        targetOrigin,
        jsProxyPrefix
      )}${quote}`
  );

  // 2. Side-effect `import "./..."`
  out = out.replace(
    /(\bimport\s*)(["'])(\.\.?\/[^"'\n\\]+|\/(?!\/)[^"'\n\\]+)\2/g,
    (_m, prefix: string, quote: string, spec: string) =>
      `${prefix}${quote}${resolveJsModuleSpec(
        spec,
        scriptUrl,
        targetOrigin,
        jsProxyPrefix
      )}${quote}`
  );

  // 3. Dynamic `import("./...")`
  out = out.replace(
    /(\bimport\s*\(\s*)(["'])(\.\.?\/[^"'\n\\]+|\/(?!\/)[^"'\n\\]+)\2(\s*\))/g,
    (_m, prefix: string, quote: string, spec: string, suffix: string) =>
      `${prefix}${quote}${resolveJsModuleSpec(
        spec,
        scriptUrl,
        targetOrigin,
        jsProxyPrefix
      )}${quote}${suffix}`
  );

  // 4. Virtual location reads so client-side routers & `new URL(to, window.location.origin)`
  // work cleanly inside opaque sandboxed iframes where real location.origin is "null".
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.pathname\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.pathname)||window.location.pathname)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.search\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.search!=null)?window.__KSL_LOC__.search:window.location.search)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.hash\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.hash!=null)?window.__KSL_LOC__.hash:window.location.hash)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.origin\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.origin)||window.location.origin)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.hostname\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.hostname)||window.location.hostname)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.host\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.host)||window.location.host)'
  );
  out = out.replace(
    /(?<![.\w$])(?:(?:window|globalThis|self)\.)?location\.href\b(?!\s*(?:=[^=]|\+=|-=|\+\+|--))/g,
    '((window.__KSL_LOC__&&window.__KSL_LOC__.href)||window.location.href)'
  );

  return out;
}

function rewriteHtmlScripts(
  html: string,
  finalUrl: URL,
  jsProxyPrefix: string
): string {
  // Strip modulepreload for same-origin app scripts so browsers don't double-fetch unproxied copies
  let out = html.replace(
    /<link\b[^>]*rel=["']modulepreload["'][^>]*>/gi,
    (tag) => {
      const hrefMatch = tag.match(/\bhref=(["'])([^"']+)\1/i);
      if (!hrefMatch?.[2]) return tag;
      try {
        const abs = new URL(hrefMatch[2], finalUrl);
        if (shouldProxyScriptUrl(abs, finalUrl.origin)) return '';
      } catch {
        // Keep tag
      }
      return tag;
    }
  );

  // Rewrite same-origin external <script src="..."> to pass through &js= rewriter
  // and drop integrity="..." since the module content gets rewritten.
  out = out.replace(
    /<script\b([^>]*?)\bsrc=(["'])([^"']+)\2([^>]*)>/gi,
    (full, before: string, quote: string, src: string, after: string) => {
      if (/^(data|blob|javascript):/i.test(src.trim())) return full;
      try {
        const abs = new URL(src, finalUrl);
        if (!shouldProxyScriptUrl(abs, finalUrl.origin)) return full;
        const proxied = `${jsProxyPrefix}${encodeURIComponent(abs.toString())}`;
        const cleanedBefore = before.replace(/\bintegrity=(["'])[^"']*\1/gi, '');
        const cleanedAfter = after.replace(/\bintegrity=(["'])[^"']*\1/gi, '');
        return `<script${cleanedBefore}src=${quote}${proxied}${quote}${cleanedAfter}>`;
      } catch {
        return full;
      }
    }
  );

  return out;
}

function injectBaseTag(
  html: string,
  finalUrl: URL,
  appId: string,
  serverId: string,
  viewerToken: string,
  proxyOrigin: string,
  blockSocialLinks: boolean,
  securityShieldEnabled: boolean
): string {
  const safeBase = escapeHtmlAttr(finalUrl.toString());
  const jsProxyPrefix = buildJsProxyPrefix(appId, serverId, viewerToken, proxyOrigin);
  const spaRuntime = buildSpaRuntimeSnippet(
    finalUrl,
    appId,
    serverId,
    viewerToken,
    proxyOrigin
  );
  const socialGuard = blockSocialLinks ? SOCIAL_BLOCKER_SNIPPET : '';
  const antiCopy = securityShieldEnabled ? ANTI_COPY_SNIPPET : '';
  const smoothScrollStyle =
    '<style id="ksl-smooth-scroll">html,body{-webkit-overflow-scrolling:touch;overscroll-behavior-y:contain;}</style>';
  const injection = `<base href="${safeBase}" /><meta name="referrer" content="no-referrer" />${smoothScrollStyle}${spaRuntime}${antiCopy}${socialGuard}`;

  let cleaned = html
    .replace(/<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]+http-equiv=["']?x-frame-options["']?[^>]*>/gi, '');

  // Strip crossorigin/integrity from classic (non-module) scripts and stylesheets
  // so CDN assets load cleanly in no-cors mode inside opaque srcDoc iframes.
  cleaned = cleaned.replace(/<script\b[^>]*>/gi, (tag) => {
    if (/\btype=["']?module["']?/i.test(tag)) return tag;
    if (!/\bsrc=/i.test(tag)) return tag;
    return tag
      .replace(/\s+crossorigin(?:=(["'])[^"']*\1|=\S+)?/gi, '')
      .replace(/\s+integrity=(["'])[^"']*\1/gi, '');
  });
  cleaned = cleaned.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel=["']?stylesheet["']?/i.test(tag)) return tag;
    return tag
      .replace(/\s+crossorigin(?:=(["'])[^"']*\1|=\S+)?/gi, '')
      .replace(/\s+integrity=(["'])[^"']*\1/gi, '');
  });

  // Keep <script src="..."> loading straight from the target's fast CDN via <base href>
  // so opaque sandboxed iframes never hit cookie-gated proxy auth redirects (302 __cookie_check.html).
  // SPA API calls & internal routes use the inlined postMessage bridge instead.
  void jsProxyPrefix;

  if (/<head[^>]*>/i.test(cleaned)) {
    return cleaned.replace(/<head[^>]*>/i, (match) => `${match}${injection}`);
  }
  if (/<html[^>]*>/i.test(cleaned)) {
    return cleaned.replace(
      /<html[^>]*>/i,
      (match) => `${match}<head>${injection}</head>`
    );
  }
  return `<!doctype html><html><head>${injection}</head><body>${cleaned}</body></html>`;
}

function looksLikeHtml(buf: ArrayBuffer): boolean {
  const sample = new TextDecoder('utf-8')
    .decode(buf.slice(0, 512))
    .trimStart()
    .toLowerCase();
  return (
    sample.startsWith('<!doctype html') ||
    sample.startsWith('<html') ||
    sample.startsWith('<head') ||
    sample.startsWith('<body') ||
    sample.includes('<html')
  );
}

function getQueryParam(req: ReqLike, key: string): string {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery.trim();
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') {
    return fromQuery[0].trim();
  }
  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return (parsed.searchParams.get(key) ?? '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

function renderProxyNoticeHtml(title: string, message: string): string {
  const safeTitle = escapeHtmlAttr(title);
  const safeMessage = escapeHtmlAttr(message);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle}</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#090806;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
.card{max-width:400px;background:#14120e;border:1px solid rgba(251,191,36,.35);border-radius:20px;padding:24px}
h1{font-size:18px;margin:0 0 8px;color:#fde68a}
p{font-size:13px;line-height:1.55;margin:0;color:#cbd5e1}
</style>
</head>
<body><div class="card"><h1>${safeTitle}</h1><p>${safeMessage}</p></div></body>
</html>`;
}

function getCharset(contentType: string): string {
  const match = contentType.match(/charset=([^;]+)/i);
  const raw = match?.[1]?.trim().replace(/^["']|["']$/g, '').toLowerCase();
  if (!raw) return 'utf-8';
  return raw;
}

function applySecurityHeaders(res: ResLike, cacheControl = 'no-store') {
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'display-capture=()');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://aistudio.google.com https://makersuite.google.com https://aistudio.corp.google.com"
  );
}

function sendMediaPayload(
  res: ResLike,
  wantsJson: boolean,
  media: ServerMediaMatch
) {
  applySecurityHeaders(res, 'no-store');
  if (media.kind === 'embed') {
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  if (wantsJson) {
    if (media.kind === 'embed') {
      res.status(200).json({
        mode: 'inner',
        innerUrl: media.src,
        referrerPolicy: 'strict-origin-when-cross-origin',
        kind: media.kind,
      });
      return;
    }
    if (media.kind === 'pdf') {
      res.status(200).json({
        mode: 'inner',
        innerUrl: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(
          media.src
        )}`,
        referrerPolicy: 'no-referrer',
        kind: media.kind,
      });
      return;
    }
    res.status(200).json({
      mode: 'card',
      html: renderMediaPlayerHtml(media),
      kind: media.kind,
    });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(renderMediaPlayerHtml(media));
}

function sendInnerPayload(
  res: ResLike,
  wantsJson: boolean,
  targetUrl: string,
  blockSocialLinks: boolean
) {
  applySecurityHeaders(res, 'no-store');
  if (wantsJson) {
    res.status(200).json({
      mode: 'inner',
      innerUrl: targetUrl,
      referrerPolicy: 'no-referrer',
      kind: 'site',
    });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res
    .status(200)
    .send(renderSafeInnerFrameHtml(targetUrl, blockSocialLinks));
}

export default async function handler(req: ReqLike, res: ResLike) {
  applySecurityHeaders(res);

  const method = (req.method || 'GET').toUpperCase();
  const appId = getQueryParam(req, 'id');
  const serverId = getQueryParam(req, 'server');
  const jsParam = getQueryParam(req, 'js');
  const resParam = getQueryParam(req, 'res');
  const pageParam = getQueryParam(req, 'p');
  const viewerTokenParam = getQueryParam(req, 'vt');
  const checkOnly = getQueryParam(req, 'check') === '1';
  const wantsJson = getQueryParam(req, 'format') === 'json';
  const fresh = getQueryParam(req, 'fresh') === '1';
  const proxyOrigin = getProxyOrigin(req);

  // CORS preflight strictly for signed &res= / &js= sub-requests from opaque sandboxed iframes
  if (method === 'OPTIONS' && (resParam || jsParam)) {
    if (!appId || !verifyViewerTokenOrigin(viewerTokenParam, appId, serverId)) {
      res.status(403).send('');
      return;
    }
    applySubRequestCors(req, res);
    res.status(204).send('');
    return;
  }

  const allowedMethods = resParam ? ['GET', 'POST', 'HEAD'] : ['GET'];
  if (!allowedMethods.includes(method)) {
    res.status(405).json({error: 'Method not allowed'});
    return;
  }

  const isSubRequest = Boolean(jsParam || pageParam || resParam);
  if (!isSubRequest && !isSameOriginViewerRequest(req)) {
    res.status(403).send(
      renderProxyNoticeHtml(
        'Access Blocked',
        'Direct external access is not permitted.'
      )
    );
    return;
  }

  if (!appId || !/^[a-zA-Z0-9_-]{1,80}$/.test(appId)) {
    res.status(400).json({available: false, error: 'Invalid app id'});
    return;
  }
  if (serverId && !/^[a-zA-Z0-9_-]{1,80}$/.test(serverId)) {
    res.status(400).json({available: false, error: 'Invalid server id'});
    return;
  }

  const config = getRedisConfig();
  if (!config) {
    if (checkOnly) {
      res.status(200).json({available: false, reason: 'store_not_configured'});
      return;
    }
    if (wantsJson) {
      res.status(200).json({
        mode: 'error',
        title: 'Server Unavailable',
        message: 'App storage is starting up. Please tap Reload in a moment.',
      });
      return;
    }
    res
      .status(503)
      .json({available: false, error: 'Proxy storage not configured'});
    return;
  }

  try {
    const lookedUp = await lookupTarget(config, appId, serverId, fresh);
    const registeredUrl = lookedUp.url;
    const blockSocialLinks = lookedUp.blockSocialLinks;
    const securityShieldEnabled = lookedUp.securityShieldEnabled;
    if (!registeredUrl) {
      if (checkOnly) {
        res.status(200).json({available: false, reason: 'app_not_found'});
        return;
      }
      if (wantsJson) {
        res.status(200).json({
          mode: 'error',
          title: 'App Not Found',
          message: 'This app link is missing on the server. Re-save it in Admin.',
        });
        return;
      }
      res.status(404).json({available: false, error: 'App not found'});
      return;
    }

    const registeredParsed = validatePublicUrlSyntax(registeredUrl);
    const tokenOrigin = verifyViewerTokenOrigin(viewerTokenParam, appId, serverId);
    const authorizedOrigin = tokenOrigin || registeredParsed.origin;

    // 1. Sub-request: same-origin JS module proxy with virtual location rewrite
    if (jsParam) {
      if (!tokenOrigin && !isSameOriginViewerRequest(req)) {
        res.status(403).send('// Forbidden');
        return;
      }
      const scriptParsed = await assertSafePublicUrl(jsParam);
      if (scriptParsed.origin !== authorizedOrigin) {
        res.status(403).send('// Cross-origin module rejected');
        return;
      }
      const {response, finalUrl} = await fetchWithSafeRedirects(
        scriptParsed.toString(),
        'application/javascript,text/javascript,*/*;q=0.5'
      );
      if (finalUrl.origin !== authorizedOrigin) {
        res.status(403).send('// Redirect origin mismatch');
        return;
      }
      const buf = await response.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) {
        res.status(413).send('// Script exceeds limit');
        return;
      }
      const rawJs = new TextDecoder('utf-8').decode(buf);
      const jsProxyPrefix = buildJsProxyPrefix(
        appId,
        serverId,
        viewerTokenParam || createViewerToken(appId, serverId, authorizedOrigin),
        proxyOrigin
      );
      const rewrittenJs = rewriteJsModule(
        rawJs,
        finalUrl,
        authorizedOrigin,
        jsProxyPrefix
      );
      applySecurityHeaders(res, 'private, max-age=600');
      if (tokenOrigin) applySubRequestCors(req, res);
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.status(response.status >= 400 ? response.status : 200).send(rewrittenJs);
      return;
    }

    // 1b. Sub-request: HMAC-gated same-origin API/data proxy for CORS-less SPA backends
    if (resParam) {
      if (!tokenOrigin) {
        res.status(403).json({error: 'Forbidden'});
        return;
      }
      const resParsed = await assertSafePublicUrl(resParam);
      if (resParsed.origin !== tokenOrigin) {
        res.status(403).json({error: 'Cross-origin request rejected'});
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const forwardHeaders: Record<string, string> = {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
          Accept: headerValue(req, 'accept') || 'application/json,text/plain,*/*',
        };
        for (const hName of ['authorization', 'x-requested-with', 'x-api-key']) {
          const hv = headerValue(req, hName);
          if (hv) forwardHeaders[hName] = hv;
        }
        let bodyPayload: string | undefined;
        if (method === 'POST' && req.body !== undefined && req.body !== null) {
          const serialized =
            typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
          if (serialized.length > 256 * 1024) {
            res.status(413).json({error: 'Request payload too large'});
            return;
          }
          bodyPayload = serialized;
          forwardHeaders['Content-Type'] =
            headerValue(req, 'content-type') || 'application/json';
        }
        let currentResUrl = resParsed.toString();
        let upstream: Response | null = null;
        for (let hop = 0; hop <= 2; hop++) {
          const hopUrl = await assertSafePublicUrl(currentResUrl);
          if (hopUrl.origin !== tokenOrigin) {
            res.status(403).json({error: 'Redirect origin mismatch'});
            return;
          }
          upstream = await fetch(hopUrl.toString(), {
            method: hop > 0 && method === 'POST' ? 'GET' : method,
            redirect: 'manual',
            signal: controller.signal,
            headers: forwardHeaders,
            body: hop > 0 ? undefined : bodyPayload,
          });
          if (upstream.status >= 300 && upstream.status < 400) {
            const loc = upstream.headers.get('location');
            if (!loc || hop === 2) break;
            currentResUrl = new URL(loc, hopUrl).toString();
            continue;
          }
          break;
        }
        if (!upstream) {
          res.status(502).json({error: 'Upstream unavailable'});
          return;
        }
        const buf = await upstream.arrayBuffer();
        if (buf.byteLength > MAX_BYTES) {
          res.status(413).json({error: 'Response too large'});
          return;
        }
        applySecurityHeaders(res, 'no-store');
        applySubRequestCors(req, res);
        const ct = upstream.headers.get('content-type');
        if (ct) res.setHeader('Content-Type', ct);
        res.status(upstream.status).send(Buffer.from(buf));
      } finally {
        clearTimeout(timer);
      }
      return;
    }

    // 2. Sub-request: same-origin internal page navigation
    let effectiveTargetUrl = registeredParsed.toString();
    if (pageParam) {
      if (!tokenOrigin && !isSameOriginViewerRequest(req)) {
        res
          .status(403)
          .send(
            renderProxyNoticeHtml(
              'Access Blocked',
              'Session expired. Please reopen this app from the store.'
            )
          );
        return;
      }
      const nextParsed = await assertSafePublicUrl(pageParam);
      if (nextParsed.origin !== authorizedOrigin) {
        res
          .status(403)
          .send(
            renderProxyNoticeHtml(
              'Link Blocked',
              'External navigation is restricted inside this viewer.'
            )
          );
        return;
      }
      effectiveTargetUrl = nextParsed.toString();
    }

    if (checkOnly) {
      res.status(200).json({available: true, mode: 'proxy'});
      return;
    }

    // 3. Smart direct media/embed handling (YouTube, Drive, Docs, MP4, HLS, Audio, PDF, Telegram)
    const directMedia = resolveDirectMedia(effectiveTargetUrl);
    if (directMedia) {
      sendMediaPayload(res, wantsJson, directMedia);
      return;
    }

    // 3b. Auto-unwrap nested app-hub wrapper links (e.g. /app/<id> portals with same-origin XFO)
    const unwrappedUrl = await resolveNestedPortalAppUrl(new URL(effectiveTargetUrl));
    if (unwrappedUrl) {
      effectiveTargetUrl = unwrappedUrl;
      const unwrappedMedia = resolveDirectMedia(effectiveTargetUrl);
      if (unwrappedMedia) {
        sendMediaPayload(res, wantsJson, unwrappedMedia);
        return;
      }
    }

    // 4. Fetch HTML / document from target (keep strict SSRF DNS check before server fetch;
    // strictly reject private/blocked hosts, gracefully fall back to hidden inner frame
    // when cloud DNS/network cannot reach a valid public domain like ENOTFOUND / timeout).
    let response: Response;
    let finalUrl: URL;
    try {
      await assertSafePublicUrl(effectiveTargetUrl);
      const fetched = await fetchWithSafeRedirects(effectiveTargetUrl);
      response = fetched.response;
      finalUrl = fetched.finalUrl;
    } catch (fetchErr) {
      const msg = fetchErr instanceof Error ? fetchErr.message : '';
      if (msg.startsWith('Blocked ')) {
        throw fetchErr;
      }
      sendInnerPayload(res, wantsJson, effectiveTargetUrl, blockSocialLinks);
      return;
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    // Auto-fallback for WAF/bot challenges (e.g. AWS WAF / Cloudflare 403/429/503) when
    // the target permits framing (no X-Frame-Options: DENY/SAMEORIGIN).
    if (
      (response.status === 403 || response.status === 429 || response.status === 503) &&
      !isFrameBlockedByHeaders(response.headers)
    ) {
      sendInnerPayload(res, wantsJson, finalUrl.toString(), blockSocialLinks);
      return;
    }

    // Handle streaming / media content types dynamically (even without file extension)
    if (
      contentType.includes('application/vnd.apple.mpegurl') ||
      contentType.includes('application/x-mpegurl')
    ) {
      sendMediaPayload(res, wantsJson, {kind: 'hls', src: finalUrl.toString()});
      return;
    }
    if (contentType.startsWith('video/')) {
      sendMediaPayload(res, wantsJson, {kind: 'video', src: finalUrl.toString()});
      return;
    }
    if (contentType.startsWith('audio/')) {
      sendMediaPayload(res, wantsJson, {kind: 'audio', src: finalUrl.toString()});
      return;
    }

    const contentLength = Number(response.headers.get('content-length') || '0');
    const maxAllowed = contentType.startsWith('application/pdf')
      ? MAX_PDF_BYTES
      : MAX_BYTES;
    if (contentLength > maxAllowed) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res
        .status(413)
        .send(
          renderProxyNoticeHtml(
            'Large Page Detected',
            'This page is too large to open in the viewer.'
          )
        );
      return;
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > maxAllowed) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res
        .status(413)
        .send(
          renderProxyNoticeHtml(
            'Large Page Detected',
            'This page is too large to open in the viewer.'
          )
        );
      return;
    }

    const isHtml =
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      ((!contentType || contentType.includes('application/octet-stream')) &&
        looksLikeHtml(arrayBuf));

    if (isHtml) {
      // If the target allows framing (no X-Frame-Options / restrictive frame-ancestors),
      // render it in a direct sandboxed iframe with real origin (allow-same-origin) so
      // JS modules, cookies, login, Firebase, localStorage, and video players work 100%,
      // while popups/top-navigation remain strictly blocked and /api/store hides all URLs.
      if (response.status >= 200 && response.status < 500 && !isFrameBlockedByHeaders(response.headers)) {
        sendInnerPayload(res, wantsJson, finalUrl.toString(), blockSocialLinks);
        return;
      }
      let rawHtml: string;
      try {
        rawHtml = new TextDecoder(getCharset(contentType)).decode(arrayBuf);
      } catch {
        rawHtml = new TextDecoder('utf-8').decode(arrayBuf);
      }
      const nextViewerToken = createViewerToken(appId, serverId, finalUrl.origin);
      const rewritten = injectBaseTag(
        rawHtml,
        finalUrl,
        appId,
        serverId,
        nextViewerToken,
        proxyOrigin,
        blockSocialLinks,
        securityShieldEnabled
      );
      applySecurityHeaders(res, 'no-store');
      if (wantsJson) {
        res.status(200).json({
          mode: 'proxy',
          html: rewritten,
          viewerToken: nextViewerToken,
        });
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(response.status >= 400 ? response.status : 200).send(rewritten);
      return;
    }

    if (
      contentType.startsWith('text/plain') ||
      contentType.startsWith('application/pdf') ||
      contentType.startsWith('image/')
    ) {
      if (wantsJson) {
        if (contentType.startsWith('application/pdf')) {
          sendMediaPayload(res, true, {kind: 'pdf', src: finalUrl.toString()});
          return;
        }
        if (contentType.startsWith('image/')) {
          sendMediaPayload(res, true, {kind: 'image', src: finalUrl.toString()});
          return;
        }
      }
      applySecurityHeaders(res, 'private, max-age=60');
      res.setHeader('Content-Type', contentType);
      res
        .status(response.status >= 400 ? response.status : 200)
        .send(Buffer.from(arrayBuf));
      return;
    }

    if (wantsJson) {
      res.status(200).json({
        mode: 'error',
        title: 'Unable to Open',
        message: 'This resource could not be opened right now. Tap Reload.',
      });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res
      .status(415)
      .send(
        renderProxyNoticeHtml(
          'Unable to Open',
          'This resource could not be opened right now. Tap Reload.'
        )
      );
  } catch {
    if (checkOnly) {
      res.status(200).json({available: false, reason: 'blocked_or_unreachable'});
      return;
    }
    if (wantsJson) {
      res.status(200).json({
        mode: 'error',
        title: 'Page Unavailable',
        message: 'This page did not respond right now. Please tap Reload.',
      });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res
      .status(502)
      .send(
        renderProxyNoticeHtml(
          'Page Unavailable',
          'This page did not respond right now. Please tap Reload.'
        )
      );
  }
}
