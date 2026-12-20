/**
 * Vercel Serverless Hidden Proxy Endpoint for Khatu Shyam Learning.
 *
 * Security & performance model:
 *  - Looks up target URLs STRICTLY by `appId` from the app's own Redis/KV store
 *    (never accepts arbitrary `?url=` parameters from callers).
 *  - Warm in-memory caches for app map (30s) and safe DNS results (5m) cut
 *    repeat proxy latency drastically while maintaining full SSRF protection.
 *  - Validates every target URL and redirect hop against http/https schemes and
 *    blocks loopback, private, link-local, and metadata IP ranges via DNS lookup.
 *  - Strips upstream framing/cookie headers, injects safe `<base href>`, and sets
 *    `frame-ancestors 'self'` so only this app can embed the response.
 *  - Paired with a sandboxed iframe WITHOUT `allow-same-origin` on the client so
 *    third-party scripts cannot access this app's localStorage or APIs.
 */
import dns from 'node:dns/promises';
import net from 'node:net';

const STATE_KEY = 'edunova_cloud_state_v1';
const MAX_REDIRECTS = 3;
const MAX_BYTES = 4 * 1024 * 1024; // 4 MB cap (under Vercel 4.5 MB limit)
const FETCH_TIMEOUT_MS = 8000;
const APPS_CACHE_TTL_MS = 10_000;
const DNS_CACHE_TTL_MS = 5 * 60_000;

let appsCache: {map: Map<string, string>; expiresAt: number} | null = null;
const dnsCache = new Map<string, {safe: boolean; expiresAt: number}>();

interface ReqLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  url?: string;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (payload: unknown) => void;
  send: (body: Buffer | string) => void;
  setHeader: (name: string, value: string) => void;
}

interface StoredApp {
  id?: string;
  url?: string;
  useProxy?: boolean;
}

interface StoredState {
  apps?: StoredApp[];
}

function getRedisConfig(): {url: string; token: string} | null {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return {url: url.replace(/\/+$/, ''), token};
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

async function lookupAppUrl(
  config: {url: string; token: string},
  appId: string,
  bypassCache = false
): Promise<string | null> {
  const now = Date.now();
  if (!bypassCache && appsCache && appsCache.expiresAt > now) {
    const cached = appsCache.map.get(appId);
    if (cached) return cached;
  }

  const resp = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['GET', STATE_KEY]),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {result?: unknown; error?: string};
  if (data.error || !data.result) return null;
  const state = safeParseState(data.result);
  const apps = Array.isArray(state?.apps) ? state.apps : [];

  const nextMap = new Map<string, string>();
  for (const app of apps) {
    if (app && typeof app.id === 'string' && typeof app.url === 'string') {
      const trimmed = app.url.trim();
      if (trimmed) nextMap.set(app.id, trimmed);
    }
  }
  appsCache = {map: nextMap, expiresAt: now + APPS_CACHE_TTL_MS};
  return nextMap.get(appId) ?? null;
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
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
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
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
  if (
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb')
  ) {
    return true; // link-local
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

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) {
    throw new Error('Blocked URL scheme');
  }
  const parsed = new URL(normalized);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error('Blocked local host');
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw new Error('Blocked private IP');
    return parsed;
  }

  const now = Date.now();
  const cachedDns = dnsCache.get(host);
  if (cachedDns && cachedDns.expiresAt > now) {
    if (!cachedDns.safe) throw new Error('Blocked private destination');
    return parsed;
  }

  const records = await dns.lookup(host, {all: true, verbatim: true});
  if (!records.length) {
    throw new Error('Host lookup failed');
  }
  const safe = records.every((rec) => !isBlockedIp(rec.address));
  if (dnsCache.size > 200) dnsCache.clear();
  dnsCache.set(host, {safe, expiresAt: now + DNS_CACHE_TTL_MS});
  if (!safe) {
    throw new Error('Blocked private destination');
  }
  return parsed;
}

async function fetchWithSafeRedirects(initialUrl: string): Promise<{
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
          Accept:
            'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc || hop === MAX_REDIRECTS) {
          throw new Error('Too many redirects');
        }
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

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectBaseTag(html: string, finalUrl: URL): string {
  const safeBase = escapeHtmlAttr(finalUrl.toString());
  const injection = `<base href="${safeBase}" /><meta name="referrer" content="no-referrer" />`;

  // Strip upstream frame-busting CSP meta tags when present
  const cleaned = html.replace(
    /<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]*>/gi,
    ''
  );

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
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060914;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
.card{max-width:420px;background:#0b1328;border:1px solid rgba(251,191,36,.35);border-radius:20px;padding:24px}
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
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
}

export default async function handler(req: ReqLike, res: ResLike) {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    res.status(405).json({error: 'Method not allowed'});
    return;
  }

  const appId = getQueryParam(req, 'id');
  const checkOnly = getQueryParam(req, 'check') === '1';
  const fresh = getQueryParam(req, 'fresh') === '1';

  if (!appId || !/^[a-zA-Z0-9_-]{1,80}$/.test(appId)) {
    res.status(400).json({available: false, error: 'Invalid app id'});
    return;
  }

  const config = getRedisConfig();
  if (!config) {
    if (checkOnly) {
      res.status(200).json({available: false, reason: 'store_not_configured'});
      return;
    }
    res.status(503).json({available: false, error: 'Proxy storage not configured'});
    return;
  }

  try {
    const targetUrl = await lookupAppUrl(config, appId, fresh);
    if (!targetUrl) {
      if (checkOnly) {
        res.status(200).json({available: false, reason: 'app_not_found'});
        return;
      }
      res.status(404).json({available: false, error: 'App not found'});
      return;
    }

    await assertSafePublicUrl(targetUrl);

    if (checkOnly) {
      res.status(200).json({available: true, mode: 'proxy'});
      return;
    }

    const {response, finalUrl} = await fetchWithSafeRedirects(targetUrl);
    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_BYTES) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res
        .status(413)
        .send(
          renderProxyNoticeHtml(
            'Large Page Detected',
            'This page is larger than the proxy limit. Tap the Proxy button in the top bar to switch to Direct mode.'
          )
        );
      return;
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > MAX_BYTES) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res
        .status(413)
        .send(
          renderProxyNoticeHtml(
            'Large Page Detected',
            'This page is larger than the proxy limit. Tap the Proxy button in the top bar to switch to Direct mode.'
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
      let rawHtml: string;
      try {
        rawHtml = new TextDecoder(getCharset(contentType)).decode(arrayBuf);
      } catch {
        rawHtml = new TextDecoder('utf-8').decode(arrayBuf);
      }
      const rewritten = injectBaseTag(rawHtml, finalUrl);
      applySecurityHeaders(res, 'no-store');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(response.status >= 400 ? response.status : 200).send(rewritten);
      return;
    }

    if (
      contentType.startsWith('text/plain') ||
      contentType.startsWith('application/pdf') ||
      contentType.startsWith('image/') ||
      contentType.startsWith('audio/') ||
      contentType.startsWith('video/')
    ) {
      applySecurityHeaders(res, 'private, max-age=60');
      res.setHeader('Content-Type', contentType);
      res
        .status(response.status >= 400 ? response.status : 200)
        .send(Buffer.from(arrayBuf));
      return;
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res
      .status(415)
      .send(
        renderProxyNoticeHtml(
          'Switch to Direct Mode',
          'This link format works best directly. Tap the Proxy button in the top bar to switch to Direct Hidden mode.'
        )
      );
  } catch {
    if (checkOnly) {
      res.status(200).json({available: false, reason: 'blocked_or_unreachable'});
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res
      .status(502)
      .send(
        renderProxyNoticeHtml(
          'Unable to Open in Proxy Mode',
          'This website did not respond inside Proxy mode. Tap the Proxy button in the top bar to try Direct Hidden mode, or tap Reload.'
        )
      );
  }
}
