/**
 * Vercel Serverless Hidden Proxy Endpoint for Khatu Shyam Learning.
 *
 * Security & link-protection model:
 *  - Anti-hotlink / anti-scraping check blocks cross-site requests and direct external scraping.
 *  - Looks up target URLs STRICTLY by `appId` (and optional `serverId`) from the
 *    app's own Redis/KV store (never accepts arbitrary `?url=` parameters).
 *  - Blocks SSRF via http/https check and private/loopback/metadata IP filtering.
 *  - Injects `<base href>`, removes upstream framing headers, blocks Telegram/WhatsApp
 *    community links, AND applies anti-copy / anti-context-menu / anti-print guards.
 */
import dns from 'node:dns/promises';
import net from 'node:net';

const STATE_KEY = 'edunova_cloud_state_v1';
const MAX_REDIRECTS = 3;
const MAX_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 8000;
const APPS_CACHE_TTL_MS = 10_000;
const DNS_CACHE_TTL_MS = 5 * 60_000;

interface CachedLookup {
  urlMap: Map<string, string>;
  blockSocialLinks: boolean;
  securityShieldEnabled: boolean;
  expiresAt: number;
}

let appsCache: CachedLookup | null = null;
const dnsCache = new Map<string, {safe: boolean; expiresAt: number}>();

interface ReqLike {
  method?: string;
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

function isSameOriginViewerRequest(req: ReqLike): boolean {
  const secFetchSite = headerValue(req, 'sec-fetch-site').toLowerCase();
  if (secFetchSite === 'cross-site') return false;

  const expectedHost = (
    headerValue(req, 'x-forwarded-host') || headerValue(req, 'host') || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  const referer = headerValue(req, 'referer');
  if (referer && expectedHost) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (refHost !== expectedHost) return false;
    } catch {
      return false;
    }
  }
  return true;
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

  if (!bypassCache && appsCache && appsCache.expiresAt > now) {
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
  const state = safeParseState(data.result);
  const apps = Array.isArray(state?.apps) ? state.apps : [];
  const blockSocialLinks = state?.settings?.blockSocialLinks !== false;
  const securityShieldEnabled = state?.settings?.securityShieldEnabled !== false;

  const urlMap = new Map<string, string>();
  for (const app of apps) {
    if (app && typeof app.id === 'string') {
      if (typeof app.url === 'string' && app.url.trim()) {
        urlMap.set(app.id, app.url.trim());
      }
      if (Array.isArray(app.servers)) {
        for (const srv of app.servers) {
          if (
            srv &&
            typeof srv.id === 'string' &&
            typeof srv.url === 'string' &&
            srv.url.trim()
          ) {
            urlMap.set(`${app.id}::${srv.id}`, srv.url.trim());
          }
        }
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

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeHttpUrl(rawUrl);
  if (!normalized) throw new Error('Blocked URL scheme');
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
  if (!records.length) throw new Error('Host lookup failed');
  const safe = records.every((rec) => !isBlockedIp(rec.address));
  if (dnsCache.size > 200) dnsCache.clear();
  dnsCache.set(host, {safe, expiresAt: now + DNS_CACHE_TTL_MS});
  if (!safe) throw new Error('Blocked private destination');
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

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const ANTI_COPY_SNIPPET = `<style id="ksl-anti-copy-css">
html, body {
  -webkit-user-select: none !important;
  user-select: none !important;
  -webkit-touch-callout: none !important;
}
input, textarea {
  -webkit-user-select: text !important;
  user-select: text !important;
}
@media print {
  body { display: none !important; }
}
</style>
<script id="ksl-anti-copy-js">
(function(){
  document.addEventListener('contextmenu', function(e){ e.preventDefault(); }, true);
  document.addEventListener('dragstart', function(e){ e.preventDefault(); }, true);
  document.addEventListener('copy', function(e){ e.preventDefault(); }, true);
  document.addEventListener('keydown', function(e){
    var k = (e.key || '').toLowerCase();
    if (k === 'printscreen' || k === 'f12') { e.preventDefault(); return false; }
    if ((e.ctrlKey || e.metaKey) && (k === 'u' || k === 's' || k === 'p')) { e.preventDefault(); return false; }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) { e.preventDefault(); return false; }
  }, true);
})();
</script>`;

const SOCIAL_BLOCKER_SNIPPET = `<style id="ksl-social-guard-css">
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
  function isBlockedEl(el){
    if (!el || !el.getAttribute) return false;
    var href = el.getAttribute('href') || '';
    if (isBlockedUrl(href)) return true;
    var onclick = el.getAttribute('onclick') || '';
    if (isBlockedUrl(onclick)) return true;
    var txt = (el.textContent || '').trim();
    if (txt.length <= 42 && TEXT_RE.test(txt)) return true;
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

function injectBaseTag(
  html: string,
  finalUrl: URL,
  blockSocialLinks: boolean,
  securityShieldEnabled: boolean
): string {
  const safeBase = escapeHtmlAttr(finalUrl.toString());
  const socialGuard = blockSocialLinks ? SOCIAL_BLOCKER_SNIPPET : '';
  const antiCopy = securityShieldEnabled ? ANTI_COPY_SNIPPET : '';
  const injection = `<base href="${safeBase}" /><meta name="referrer" content="no-referrer" />${antiCopy}${socialGuard}`;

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
  res.setHeader('Permissions-Policy', 'display-capture=()');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
}

export default async function handler(req: ReqLike, res: ResLike) {
  applySecurityHeaders(res);

  if (req.method !== 'GET') {
    res.status(405).json({error: 'Method not allowed'});
    return;
  }

  if (!isSameOriginViewerRequest(req)) {
    res.status(403).send(
      renderProxyNoticeHtml(
        'Access Blocked',
        'Direct external access or proxy scraping is strictly prohibited.'
      )
    );
    return;
  }

  const appId = getQueryParam(req, 'id');
  const serverId = getQueryParam(req, 'server');
  const checkOnly = getQueryParam(req, 'check') === '1';
  const fresh = getQueryParam(req, 'fresh') === '1';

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
    res.status(503).json({available: false, error: 'Proxy storage not configured'});
    return;
  }

  try {
    const {
      url: targetUrl,
      blockSocialLinks,
      securityShieldEnabled,
    } = await lookupTarget(config, appId, serverId, fresh);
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
            'This page is larger than the proxy limit.'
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
            'This page is larger than the proxy limit.'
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
      const rewritten = injectBaseTag(
        rawHtml,
        finalUrl,
        blockSocialLinks,
        securityShieldEnabled
      );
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
          'Protected Format',
          'This resource could not be rendered inside protected proxy view.'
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
          'Protected View Unavailable',
          'This website did not respond inside protected proxy mode. Tap Reload.'
        )
      );
  }
}
