/**
 * Vercel Serverless Function for Khatu Shyam Learning.
 * Hardened security model:
 *  - Admin mutations REQUIRE a valid server-issued HMAC-SHA256 Bearer token
 *    (issued via `action: 'adminLogin'` with timing-safe passcode verification).
 *  - Public GET responses NEVER expose `adminCode`, raw target app URLs,
 *    server URLs, or other students' screenshots / full phone numbers.
 *  - Same-origin CORS check (no wildcard `*`).
 *  - Real-time active members presence via lightweight `heartbeat`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STATE_KEY = 'edunova_cloud_state_v1';
const PRESENCE_KEY = 'ksl_active_presence_v1';
const ACTIVE_WINDOW_MS = 3 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEFAULT_ADMIN_PASSCODE = 'Shivkumari872@';

const DEFAULT_FALLBACK_SETTINGS: Record<string, unknown> = {
  appName: 'Khatu Shyam Learning',
  entryTitle: 'Khatu Shyam Learning',
  entrySubtitle: 'Education Must Be Free For Everyone',
  popupText:
    'Khatu Shyam Learning Official Portal · Complete verification to unlock all study sections',
  limitedOfferText: 'LIMITED OFFER',
  referRewardText: 'Refer & Earn ₹50',
  referNote:
    'Apne dosto ko Khatu Shyam Learning share karein aur har verified join par reward paayein. Support ke liye Telegram par message karein.',
  showPopupCheckmark: true,
  gateEnabled: true,
  deviceLockEnabled: true,
  blockSocialLinks: true,
  securityShieldEnabled: true,
  watermarkEnabled: false,
  accessCode: 'KSL2026',
  adminCode: DEFAULT_ADMIN_PASSCODE,
  paymentAmount: '199',
  upiId: 'khatushyam@upi',
  upiPayeeName: 'Khatu Shyam Learning',
  telegramText:
    'Latest Batch Alerts & Daily Notes ke liye Telegram join karein · Khatu Shyam Learning Official Updates',
  telegramLink: 'https://t.me/Cheatestbatchwallah',
  telegramSupportLink: 'https://t.me/Cheatestbatchwallah',
  showTelegramStrip: true,
  webDownloadUrl: '',
  ownerName: 'Khatu Shyam Learning',
  ownerNote:
    'Official approval help, device reset requests, and daily batch updates directly on Telegram.',
  footerText: 'Khatu Shyam Learning · Official Education Hub',
  maintenanceMode: false,
  maintenanceTitle: 'App Under Maintenance',
  maintenanceMessage:
    'Hum app ko aur fast aur better bana rahe hain. Kripya thodi der baad wapas check karein — latest updates ke liye Telegram join karein.',
  maintenanceEta: '',
};

function createDefaultState(): StoredState {
  return {
    settings: {...DEFAULT_FALLBACK_SETTINGS},
    apps: [],
    submissions: [],
    auditLogs: [],
    appStats: {totals: {}, daily: {}},
  };
}

// Session signing key: uses SESSION_SECRET, KV token derivative, or persisted server-only secret
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const SECRET_KV_KEY = 'ksl_server_secret_v1';
let cachedSigningSecret = '';

function getStaticSigningSecret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET.trim();
  const kvToken =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (kvToken) {
    return crypto
      .createHash('sha256')
      .update(`ksl-admin-secret-v1:${kvToken}`)
      .digest('hex');
  }
  return '';
}

async function getSigningSecret(
  config: {url: string; token: string} | null,
  forceRefresh = false,
  adminPassHint = ''
): Promise<string> {
  if (!forceRefresh && cachedSigningSecret) return cachedSigningSecret;
  const staticSecret = getStaticSigningSecret();
  if (staticSecret) {
    cachedSigningSecret = staticSecret;
    return cachedSigningSecret;
  }
  // On multi-instance serverless platforms without Redis/SESSION_SECRET, derive a
  // deterministic HMAC key from the server passcode + host so sibling Lambdas agree.
  if (process.env.VERCEL === '1' && config?.url === '__local__') {
    const passSeed = (adminPassHint || process.env.ADMIN_PASSCODE || DEFAULT_ADMIN_PASSCODE).trim();
    const hostSeed = (
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.VERCEL_URL ||
      'ksl-vercel'
    ).trim();
    cachedSigningSecret = crypto
      .createHash('sha256')
      .update(`ksl-serverless-admin-v1:${hostSeed}:${passSeed}`)
      .digest('hex');
    return cachedSigningSecret;
  }
  if (config) {
    try {
      const existing = await redisCommand(config, ['GET', SECRET_KV_KEY]);
      if (typeof existing.result === 'string' && existing.result.length >= 32) {
        cachedSigningSecret = existing.result;
        return cachedSigningSecret;
      }
      const generated = crypto.randomBytes(32).toString('hex');
      await redisCommand(config, ['SET', SECRET_KV_KEY, generated]);
      cachedSigningSecret = generated;
      return cachedSigningSecret;
    } catch {
      // Fallback to in-memory random secret if KV write fails
    }
  }
  cachedSigningSecret = EPHEMERAL_FALLBACK_SECRET;
  return cachedSigningSecret;
}

function invalidateViewCache() {
  try {
    (
      globalThis as unknown as {__KSL_VIEW_CACHE_INVALIDATE__?: () => void}
    ).__KSL_VIEW_CACHE_INVALIDATE__?.();
  } catch {
    // Ignore cache invalidation errors
  }
}

function normalizeServerUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function normalizeAppRecord(app: Record<string, unknown>): Record<string, unknown> {
  const rawServers = Array.isArray(app.servers) ? app.servers : [];
  const servers = rawServers
    .map((srv, idx) => {
      const s = (srv ?? {}) as Record<string, unknown>;
      const url = normalizeServerUrl(s.url);
      return {
        ...s,
        id:
          typeof s.id === 'string' && s.id.trim()
            ? s.id.trim()
            : `srv-${idx + 1}`,
        label:
          typeof s.label === 'string' && s.label.trim()
            ? s.label.trim()
            : `Server ${idx + 1}`,
        url,
      };
    })
    .filter((s) => s.url.length > 0);
  const directUrl = normalizeServerUrl(app.url);
  const primaryUrl = servers[0]?.url || directUrl;
  const finalServers =
    servers.length > 0
      ? servers
      : primaryUrl
        ? [{id: 'srv-1', label: 'Server', url: primaryUrl}]
        : [];
  return {
    ...app,
    url: primaryUrl,
    servers: finalServers,
    openType: 'webview',
    viewerMode: 'proxy',
    useProxy: true,
  };
}

interface ReqLike {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ResLike {
  status: (code: number) => ResLike;
  json: (payload: unknown) => void;
  end?: () => void;
  setHeader: (name: string, value: string) => void;
}

interface AuditLogRecord {
  id: string;
  action: string;
  category: 'auth' | 'members' | 'apps' | 'settings' | 'broadcast' | 'backup';
  target?: string;
  detail?: string;
  at: string;
}

interface AppStatsRecord {
  totals: Record<string, number>;
  daily: Record<string, number>;
}

interface StoredState {
  settings: Record<string, unknown>;
  apps: Array<Record<string, unknown>>;
  submissions: Array<Record<string, unknown>>;
  deletedSubmissionIds?: string[];
  auditLogs?: AuditLogRecord[];
  appStats?: AppStatsRecord;
}

const MAX_AUDIT_LOGS = 150;
const MAX_DAILY_STATS = 60;
const MAX_DELETED_IDS = 200;

function appendDeletedIds(state: StoredState, ids: string[]): string[] {
  const prev = Array.isArray(state.deletedSubmissionIds)
    ? state.deletedSubmissionIds
    : [];
  const merged = [...ids.filter(Boolean), ...prev];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of merged) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
    if (out.length >= MAX_DELETED_IDS) break;
  }
  return out;
}

function appendAudit(
  state: StoredState,
  entry: Omit<AuditLogRecord, 'id' | 'at'>
): AuditLogRecord[] {
  const prev = Array.isArray(state.auditLogs) ? state.auditLogs : [];
  const nextEntry: AuditLogRecord = {
    id: `log_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    ...entry,
    at: new Date().toISOString(),
  };
  return [nextEntry, ...prev].slice(0, MAX_AUDIT_LOGS);
}

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const h = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h === '0.0.0.0' ||
    h === '::' ||
    h === '::1'
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (/^(fc|fd|fe80)/i.test(h) && h.includes(':')) return true;
  return false;
}

function classifyMediaHost(u: URL): boolean {
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.toLowerCase();
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com' ||
    host === 'vimeo.com' ||
    host === 't.me' ||
    host === 'telegram.me' ||
    host === 'drive.google.com' ||
    host === 'docs.google.com' ||
    host === 'open.spotify.com' ||
    host === 'canva.com'
  ) {
    return true;
  }
  return /\.(mp4|webm|m3u8|mp3|wav|ogg|m4a|pdf|png|jpe?g|webp|gif)(\?|$)/i.test(path);
}

function isFrameBlocked(headers: Headers): boolean {
  const xfo = (headers.get('x-frame-options') || '').toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) return true;
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  const fa = csp.match(/frame-ancestors\s+([^;]+)/);
  if (fa?.[1]) {
    const val = fa[1].trim();
    if (val === "'none'" || val === "'self'" || !val.includes('*')) return true;
  }
  return false;
}

async function pingServerLink(
  rawUrl: string
): Promise<{
  status: number;
  ok: boolean;
  latencyMs: number;
  mode: 'SAFE-INNER' | 'SPA-PROXY' | 'MEDIA' | 'BLOCKED' | 'ERROR';
  error?: string;
  urlHost?: string;
}> {
  const start = Date.now();
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {status: 0, ok: false, latencyMs: 0, mode: 'ERROR', error: 'Invalid URL'};
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      status: 0,
      ok: false,
      latencyMs: 0,
      mode: 'BLOCKED',
      error: 'Unsupported protocol',
      urlHost: parsed.hostname,
    };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      status: 0,
      ok: false,
      latencyMs: 0,
      mode: 'BLOCKED',
      error: 'Blocked internal host',
      urlHost: parsed.hostname,
    };
  }
  if (classifyMediaHost(parsed)) {
    return {
      status: 200,
      ok: true,
      latencyMs: Math.max(1, Date.now() - start),
      mode: 'MEDIA',
      urlHost: parsed.hostname,
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    let resp = await fetch(parsed.toString(), {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
      },
    });
    if (resp.status === 405 || resp.status === 403 || resp.status === 400) {
      resp = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'user-agent':
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
        },
      });
    }
    const latencyMs = Date.now() - start;
    const mode = isFrameBlocked(resp.headers) ? 'SPA-PROXY' : 'SAFE-INNER';
    const ok = resp.status >= 200 && resp.status < 400;
    return {
      status: resp.status,
      ok: ok || (resp.status === 403 && mode === 'SAFE-INNER'),
      latencyMs,
      mode,
      urlHost: parsed.hostname,
      error: !ok ? `HTTP ${resp.status}` : undefined,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Timeout (>5.5s)'
          : err.message.slice(0, 60)
        : 'Unreachable';
    return {
      status: 0,
      ok: false,
      latencyMs,
      mode: 'ERROR',
      urlHost: parsed.hostname,
      error: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

function headerValue(
  req: ReqLike,
  name: string
): string {
  const headers = req.headers ?? {};
  const raw = headers[name.toLowerCase()] ?? headers[name];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

function getExpectedOriginHost(req: ReqLike): string {
  return (
    headerValue(req, 'x-forwarded-host') || headerValue(req, 'host') || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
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

function isSameOriginAllowed(req: ReqLike): boolean {
  // Custom header sent by our app client — cross-site <iframe>/<img>/<form> hotlinks cannot set this
  if (headerValue(req, 'x-ksl-client') === '1') {
    return true;
  }
  const secFetchSite = headerValue(req, 'sec-fetch-site').toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site') {
    return true;
  }
  const referer = headerValue(req, 'referer');
  if (referer) {
    try {
      const refHost = new URL(referer).host.toLowerCase();
      if (isTrustedPreviewHost(refHost)) return true;
    } catch {
      // Ignore invalid referer
    }
  }
  if (secFetchSite === 'cross-site') {
    return false;
  }
  const origin = headerValue(req, 'origin');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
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

    if (candidates.includes(originHost)) return true;

    // Allow reverse-proxy setups where Host is rewritten to loopback while Origin is the app's *.run.app domain
    if (
      candidates.some(
        (h) => h.startsWith('127.0.0.1') || h.startsWith('localhost')
      ) &&
      (originHost.endsWith('.run.app') || originHost.startsWith('localhost'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function setSecurityHeaders(req: ReqLike, res: ResLike) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const origin = headerValue(req, 'origin');
  if (origin && isSameOriginAllowed(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, X-KSL-Client'
  );
}

function signAdminToken(secret: string): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({role: 'admin', exp, nonce})).toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(req: ReqLike, secret: string): boolean {
  const auth = headerValue(req, 'authorization');
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const token = auth.slice(7).trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as {role?: string; exp?: number};
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function timingSafeStringMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function sanitizeStateForPublic(state: StoredState | null): StoredState | null {
  if (!state) return null;
  const {adminCode: _hiddenAdmin, ...safeSettings} = state.settings ?? {};
  const safeApps = (state.apps ?? []).map((app) => {
    const servers = Array.isArray(app.servers)
      ? app.servers.map((srv, idx) => {
          const s = (srv ?? {}) as Record<string, unknown>;
          return {
            id: typeof s.id === 'string' ? s.id : `srv-${idx + 1}`,
            label: typeof s.label === 'string' ? s.label : `Server ${idx + 1}`,
            // Secret link stays strictly on the server and is resolved only by /api/view
            url: '',
          };
        })
      : [{id: 'srv-1', label: 'Server', url: ''}];
    return {
      ...app,
      url: '',
      servers,
    };
  });
  return {
    settings: safeSettings,
    apps: safeApps,
    // Do not dump other students' screenshots, phone numbers, audit logs, or analytics publicly
    submissions: [],
  };
}

function sanitizeSubmissionForOwner(sub: Record<string, unknown>): Record<string, unknown> {
  const {screenshotDataUrl: _hiddenShot, adminNote: _hiddenNote, ...safe} = sub;
  return {
    ...safe,
    screenshotDataUrl: '',
  };
}

interface LocalKvAdapter {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
}

const FALLBACK_DATA_FILES = [
  path.resolve(process.cwd(), '.ksl-cloud-state.json'),
  path.join(os.tmpdir(), 'ksl-cloud-state.json'),
];

function createBuiltInFallbackKv(): LocalKvAdapter {
  const memory = new Map<string, string>();
  let activeFile: string | null = null;
  let lastMtimeMs = 0;
  let lastSize = -1;
  let lastIno = -1;

  const rememberStat = (filePath: string) => {
    try {
      const s = fs.statSync(filePath);
      lastMtimeMs = s.mtimeMs;
      lastSize = s.size;
      lastIno = s.ino;
    } catch {
      // Ignore stat errors
    }
  };

  const loadFromDisk = (force = false) => {
    const candidates = activeFile
      ? [activeFile, ...FALLBACK_DATA_FILES]
      : FALLBACK_DATA_FILES;
    for (const filePath of candidates) {
      try {
        if (!fs.existsSync(filePath)) continue;
        const stat = fs.statSync(filePath);
        if (
          !force &&
          filePath === activeFile &&
          stat.mtimeMs === lastMtimeMs &&
          stat.size === lastSize &&
          stat.ino === lastIno
        ) {
          return;
        }
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<
          string,
          unknown
        >;
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          memory.clear();
          for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'string') memory.set(k, v);
          }
          activeFile = filePath;
          lastMtimeMs = stat.mtimeMs;
          lastSize = stat.size;
          lastIno = stat.ino;
          return;
        }
      } catch {
        // Try next storage path
      }
    }
  };

  loadFromDisk(true);

  const persist = () => {
    const serialized = JSON.stringify(Object.fromEntries(memory.entries()));
    const targets = activeFile
      ? [activeFile, ...FALLBACK_DATA_FILES]
      : FALLBACK_DATA_FILES;
    for (const filePath of targets) {
      const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      try {
        fs.writeFileSync(tmpPath, serialized, 'utf8');
        fs.renameSync(tmpPath, filePath);
        activeFile = filePath;
        rememberStat(filePath);
        return;
      } catch {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // Ignore cleanup errors
        }
        try {
          fs.writeFileSync(filePath, serialized, 'utf8');
          activeFile = filePath;
          rememberStat(filePath);
          return;
        } catch {
          // Read-only filesystem path; try next fallback (e.g. os.tmpdir())
        }
      }
    }
  };

  if (!memory.has(STATE_KEY)) {
    memory.set(STATE_KEY, JSON.stringify(createDefaultState()));
    persist();
  }

  return {
    async get(key: string) {
      loadFromDisk(false);
      return memory.get(key) ?? null;
    },
    async set(key: string, value: string) {
      loadFromDisk(false);
      memory.set(key, value);
      persist();
    },
  };
}

// FIFO async lock so concurrent read-modify-write mutations (e.g. submitPayment + adminLogin)
// never overwrite each other in the same server process.
let stateLockTail: Promise<void> = Promise.resolve();
function withStateLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = stateLockTail;
  let release: () => void = () => {};
  stateLockTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(fn).finally(() => release());
}

function getOrCreateFallbackKv(): LocalKvAdapter {
  const g = globalThis as unknown as {__KSL_LOCAL_KV__?: LocalKvAdapter};
  if (!g.__KSL_LOCAL_KV__) {
    g.__KSL_LOCAL_KV__ = createBuiltInFallbackKv();
  }
  return g.__KSL_LOCAL_KV__;
}

function getRedisConfig(): {url: string; token: string} {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) return {url: url.replace(/\/+$/, ''), token};
  getOrCreateFallbackKv();
  return {url: '__local__', token: ''};
}

function safeParseJson<T>(raw: unknown): T | null {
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
  return current as T;
}

function safeParseObject(raw: unknown): StoredState | null {
  const obj = safeParseJson<Partial<StoredState>>(raw);
  if (!obj) return null;
  return {
    settings:
      obj.settings && typeof obj.settings === 'object' ? obj.settings : {},
    apps: Array.isArray(obj.apps) ? obj.apps : [],
    submissions: Array.isArray(obj.submissions) ? obj.submissions : [],
    deletedSubmissionIds: Array.isArray(obj.deletedSubmissionIds)
      ? obj.deletedSubmissionIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_DELETED_IDS)
      : [],
    auditLogs: Array.isArray(obj.auditLogs) ? obj.auditLogs : [],
    appStats:
      obj.appStats &&
      typeof obj.appStats === 'object' &&
      !Array.isArray(obj.appStats)
        ? {
            totals:
              obj.appStats.totals && typeof obj.appStats.totals === 'object'
                ? obj.appStats.totals
                : {},
            daily:
              obj.appStats.daily && typeof obj.appStats.daily === 'object'
                ? obj.appStats.daily
                : {},
          }
        : {totals: {}, daily: {}},
  };
}

async function redisCommand(
  config: {url: string; token: string},
  command: string[]
): Promise<{result?: unknown; error?: string}> {
  if (config.url === '__local__') {
    const localKv = getOrCreateFallbackKv();
    const [op, key, val] = command;
    if (op === 'GET') {
      return {result: await localKv.get(key)};
    }
    if (op === 'SET') {
      await localKv.set(key, val);
      return {result: 'OK'};
    }
    return {result: null};
  }
  const resp = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  const data = (await resp.json()) as {result?: unknown; error?: string};
  if (!resp.ok || data.error) {
    throw new Error(data.error || `Redis command failed (${resp.status})`);
  }
  return data;
}

async function redisGet(config: {url: string; token: string}, key: string) {
  const data = await redisCommand(config, ['GET', key]);
  return safeParseObject(data.result);
}

async function redisSet(
  config: {url: string; token: string},
  key: string,
  value: unknown
) {
  await redisCommand(config, ['SET', key, JSON.stringify(value)]);
}

function prunePresence(
  rawMap: Record<string, number> | null,
  now: number
): Record<string, number> {
  const next: Record<string, number> = {};
  if (!rawMap) return next;
  const cutoff = now - ACTIVE_WINDOW_MS;
  for (const [k, ts] of Object.entries(rawMap)) {
    if (typeof ts === 'number' && ts >= cutoff && /^[a-zA-Z0-9_-]{3,64}$/.test(k)) {
      next[k] = ts;
    }
  }
  return next;
}

async function getActiveMembersCount(
  config: {url: string; token: string},
  state: StoredState | null
): Promise<number> {
  const now = Date.now();
  const data = await redisCommand(config, ['GET', PRESENCE_KEY]);
  const map = prunePresence(safeParseJson<Record<string, number>>(data.result), now);
  const approvedCount = Array.isArray(state?.submissions)
    ? state.submissions.filter((s) => s.status === 'approved' && !s.blocked).length
    : 0;
  return Math.max(Object.keys(map).length, approvedCount);
}

function normalizePhone(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '').slice(-10);
}

export default async function handler(req: ReqLike, res: ResLike) {
  setSecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    if (!isSameOriginAllowed(req)) {
      res.status(403).json({error: 'Cross-origin request blocked'});
      return;
    }
    res.status(200).json({ok: true});
    return;
  }

  if (!isSameOriginAllowed(req)) {
    res.status(403).json({error: 'Cross-origin request blocked'});
    return;
  }

  const config = getRedisConfig();
  let signingSecret = await getSigningSecret(config);
  let isAdmin = verifyAdminToken(req, signingSecret);
  // If a Bearer header was provided but failed against cached secret (e.g. after
  // secret sync across workers), refresh from storage once before rejecting.
  if (!isAdmin && headerValue(req, 'authorization').toLowerCase().startsWith('bearer ')) {
    let passHint = '';
    if (process.env.VERCEL === '1' && config.url === '__local__') {
      const existingForSecret = await redisGet(config, STATE_KEY).catch(() => null);
      passHint =
        typeof existingForSecret?.settings?.adminCode === 'string'
          ? existingForSecret.settings.adminCode.trim()
          : '';
    }
    signingSecret = await getSigningSecret(config, true, passHint);
    isAdmin = verifyAdminToken(req, signingSecret);
  }

  try {
    if (req.method === 'GET') {
      let state = await redisGet(config, STATE_KEY);
      if (!state) {
        state = createDefaultState();
        try {
          await redisSet(config, STATE_KEY, state);
        } catch {
          // Return default state even if read-only storage skips seed write
        }
      }
      let activeMembers = 0;
      try {
        activeMembers = await getActiveMembersCount(config, state);
      } catch {
        activeMembers = Array.isArray(state?.submissions)
          ? state.submissions.filter((s) => s.status === 'approved' && !s.blocked).length
          : 0;
      }
      res.status(200).json({
        configured: true,
        isAdmin,
        state: isAdmin ? state : sanitizeStateForPublic(state),
        activeMembers,
      });
      return;
    }

    if (req.method === 'POST') {
      const rawBody =
        typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const body = (rawBody ?? {}) as {
        action?: string;
        passcode?: string;
        phone?: string;
        state?: StoredState;
        submission?: Record<string, unknown>;
        id?: string;
        deviceId?: string;
        status?: string;
        patch?: Record<string, unknown>;
        settings?: Record<string, unknown>;
        app?: Record<string, unknown>;
        apps?: Array<Record<string, unknown>>;
      };

      // Admin login issuing signed in-memory Bearer token
      if (body.action === 'adminLogin') {
        const entered = typeof body.passcode === 'string' ? body.passcode.trim() : '';
        await withStateLock(async () => {
          const existing = await redisGet(config, STATE_KEY);
          const envPass = (process.env.ADMIN_PASSCODE || '').trim();
          const storedPass =
            typeof existing?.settings?.adminCode === 'string'
              ? existing.settings.adminCode.trim()
              : '';
          const expected = envPass || storedPass || DEFAULT_ADMIN_PASSCODE;

          if (!expected || !timingSafeStringMatch(entered, expected)) {
            res.status(401).json({configured: true, error: 'Invalid admin passcode'});
            return;
          }
          const tokenSecret =
            process.env.VERCEL === '1' && config.url === '__local__'
              ? await getSigningSecret(config, true, expected)
              : signingSecret;
          const token = signAdminToken(tokenSecret);
          const baseState = existing ?? createDefaultState();
          const updated: StoredState = {
            ...baseState,
            settings: {
              ...DEFAULT_FALLBACK_SETTINGS,
              ...baseState.settings,
              adminCode: storedPass || DEFAULT_ADMIN_PASSCODE,
            },
            auditLogs: appendAudit(baseState, {
              action: 'Admin Login',
              category: 'auth',
              detail: 'Verified passcode session started',
            }),
          };
          await redisSet(config, STATE_KEY, updated);
          res.status(200).json({configured: true, token, state: updated});
        });
        return;
      }

      // Public privacy-safe app open counter (validates appId exists)
      if (body.action === 'trackOpen') {
        const appId = typeof (body as {appId?: unknown}).appId === 'string'
          ? (body as {appId: string}).appId.trim()
          : '';
        if (appId) {
          await withStateLock(async () => {
            const existing = await redisGet(config, STATE_KEY);
            if (existing && existing.apps.some((a) => a.id === appId)) {
              const today = new Date().toISOString().slice(0, 10);
              const prevStats = existing.appStats ?? {totals: {}, daily: {}};
              const nextTotals = {...(prevStats.totals || {})};
              nextTotals[appId] = (Number(nextTotals[appId]) || 0) + 1;
              const nextDaily = {...(prevStats.daily || {})};
              nextDaily[today] = (Number(nextDaily[today]) || 0) + 1;
              const dayKeys = Object.keys(nextDaily).sort();
              while (dayKeys.length > MAX_DAILY_STATS) {
                const oldest = dayKeys.shift();
                if (oldest) delete nextDaily[oldest];
              }
              await redisSet(config, STATE_KEY, {
                ...existing,
                appStats: {totals: nextTotals, daily: nextDaily},
              });
            }
          });
        }
        res.status(200).json({configured: true, ok: true});
        return;
      }

      // Public lightweight live presence ping
      if (body.action === 'heartbeat') {
        const now = Date.now();
        const rawDev = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
        const safeDev = /^[a-zA-Z0-9_-]{3,64}$/.test(rawDev) ? rawDev : '';
        const presData = await redisCommand(config, ['GET', PRESENCE_KEY]);
        const nextMap = prunePresence(
          safeParseJson<Record<string, number>>(presData.result),
          now
        );
        if (safeDev) {
          nextMap[safeDev] = now;
          await redisSet(config, PRESENCE_KEY, nextMap);
        }
        const existing = await redisGet(config, STATE_KEY);
        const approvedCount = Array.isArray(existing?.submissions)
          ? existing.submissions.filter((s) => s.status === 'approved' && !s.blocked).length
          : 0;
        const activeMembers = Math.max(Object.keys(nextMap).length, approvedCount);
        res.status(200).json({configured: true, ok: true, activeMembers});
        return;
      }

      // Public student status lookup by id or 10-digit phone (returns ONLY that owner's record without screenshot)
      if (body.action === 'checkStatus') {
        const rawId = typeof body.id === 'string' ? body.id.trim() : '';
        const safeId = /^[a-zA-Z0-9_-]{4,80}$/.test(rawId) ? rawId : '';
        const digits = normalizePhone(body.phone);
        if (!safeId && digits.length !== 10) {
          res.status(400).json({configured: true, error: 'Invalid mobile number or request ID'});
          return;
        }
        const existing = await redisGet(config, STATE_KEY);
        const list = existing?.submissions ?? [];
        const matchedById = safeId
          ? list.find((s) => String(s.id) === safeId)
          : undefined;
        // Fallback to phone if ID changed (e.g. admin re-approved or quick-added same phone)
        const matched =
          matchedById ??
          (digits.length === 10
            ? list.find((s) => normalizePhone(s.phone) === digits)
            : undefined);
        const deletedIds = Array.isArray(existing?.deletedSubmissionIds)
          ? existing.deletedSubmissionIds
          : [];
        const deleted = Boolean(!matched && safeId && deletedIds.includes(safeId));
        res.status(200).json({
          configured: true,
          submission: matched ? sanitizeSubmissionForOwner(matched) : null,
          deleted,
        });
        return;
      }

      // Public payment submission (always forces status='pending' and blocked=false for non-admin callers)
      if (body.action === 'submitPayment') {
        await withStateLock(async () => {
          const existing: StoredState =
            (await redisGet(config, STATE_KEY)) ?? createDefaultState();
          const sub = body.submission;
          if (!sub || typeof sub.id !== 'string' || !sub.id.trim()) {
            res.status(400).json({configured: true, error: 'Invalid submission'});
            return;
          }
          const safeId = sub.id.trim().slice(0, 80);
          const phoneDigits = normalizePhone(sub.phone);
          if (phoneDigits.length !== 10) {
            res.status(400).json({configured: true, error: 'Valid 10-digit mobile number required'});
            return;
          }
          const deviceId = typeof sub.deviceId === 'string' ? sub.deviceId.trim() : '';
          const prior = existing.submissions.find(
            (s) => normalizePhone(s.phone) === phoneDigits
          );
          // Prevent hijacking another device's locked approved account
          if (
            !isAdmin &&
            prior &&
            prior.status === 'approved' &&
            prior.deviceLocked !== false &&
            existing.settings?.deviceLockEnabled !== false &&
            prior.deviceId &&
            prior.deviceId !== deviceId
          ) {
            res.status(403).json({
              configured: true,
              error: 'This mobile number is already locked to another device.',
            });
            return;
          }

          const rawShot = typeof sub.screenshotDataUrl === 'string' ? sub.screenshotDataUrl : '';
          if (rawShot && (!rawShot.startsWith('data:image/') || rawShot.length > 2_500_000)) {
            res.status(400).json({
              configured: true,
              error: 'Invalid or oversized payment screenshot. Please upload a smaller JPG/PNG.',
            });
            return;
          }
          if (!isAdmin && !rawShot) {
            res.status(400).json({
              configured: true,
              error: 'Payment screenshot is required.',
            });
            return;
          }

          const nowIso = new Date().toISOString();
          const resolvedStatus =
            isAdmin &&
            (sub.status === 'approved' || sub.status === 'rejected' || sub.status === 'pending')
              ? sub.status
              : 'pending';
          const safeName = String(sub.name ?? '').trim().slice(0, 80) || 'Student';

          const effectiveShot =
            rawShot ||
            (isAdmin && typeof prior?.screenshotDataUrl === 'string'
              ? prior.screenshotDataUrl
              : '');
          const effectiveDeviceId =
            deviceId ||
            (isAdmin && typeof prior?.deviceId === 'string' ? prior.deviceId : '');
          const effectiveDeviceLabel =
            String(sub.deviceLabel ?? '').trim() ||
            (isAdmin && typeof prior?.deviceLabel === 'string'
              ? prior.deviceLabel
              : '');

          const safeSub: Record<string, unknown> = {
            id: safeId,
            name: safeName,
            phone: phoneDigits,
            telegramUsername: String(sub.telegramUsername ?? '').trim().slice(0, 60),
            screenshotDataUrl: effectiveShot,
            status: resolvedStatus,
            submittedAt:
              isAdmin && typeof prior?.submittedAt === 'string' && prior.submittedAt
                ? prior.submittedAt
                : nowIso,
            ...(isAdmin && resolvedStatus === 'approved'
              ? {
                  reviewedAt:
                    typeof sub.reviewedAt === 'string' && sub.reviewedAt
                      ? sub.reviewedAt
                      : nowIso,
                }
              : {}),
            deviceId: effectiveDeviceId.slice(0, 64),
            deviceLabel: effectiveDeviceLabel.slice(0, 80),
            deviceLocked: true,
            blocked: false,
          };
          const nextDeleted = Array.isArray(existing.deletedSubmissionIds)
            ? existing.deletedSubmissionIds.filter((x) => x !== safeId)
            : [];
          const next: StoredState = {
            ...existing,
            submissions: [
              safeSub,
              ...existing.submissions.filter(
                (s) => normalizePhone(s.phone) !== phoneDigits && s.id !== safeId
              ),
            ].slice(0, 300),
            deletedSubmissionIds: nextDeleted,
            auditLogs: appendAudit(existing, {
              action:
                isAdmin && resolvedStatus === 'approved'
                  ? 'Admin Quick Approve'
                  : 'Payment Request',
              category: 'members',
              target: `${safeName} (${phoneDigits})`,
              detail:
                isAdmin && resolvedStatus === 'approved'
                  ? 'Pre-approved directly by admin'
                  : 'New payment screenshot submitted',
            }),
          };
          await redisSet(config, STATE_KEY, next);
          const activeMembers = await getActiveMembersCount(config, next).catch(() => 0);
          res.status(200).json({
            configured: true,
            isAdmin,
            state: isAdmin ? next : sanitizeStateForPublic(next),
            submission: sanitizeSubmissionForOwner(safeSub),
            activeMembers,
          });
        });
        return;
      }

      // First-time device binding for an approved UNBOUND submission
      if (body.action === 'bindDevice') {
        await withStateLock(async () => {
          const existing = await redisGet(config, STATE_KEY);
          if (!existing || !body.id || !body.deviceId) {
            res.status(400).json({configured: true, error: 'Invalid bind request'});
            return;
          }
          const safeDev = String(body.deviceId).trim().slice(0, 64);
          const target = existing.submissions.find((s) => s.id === body.id);
          if (!target || target.status !== 'approved' || target.blocked) {
            res.status(403).json({configured: true, error: 'Not authorized'});
            return;
          }
          if (target.deviceId && target.deviceId !== safeDev && !isAdmin) {
            res.status(403).json({configured: true, error: 'Device already locked'});
            return;
          }
          const next: StoredState = {
            ...existing,
            submissions: existing.submissions.map((s) =>
              s.id === body.id
                ? {...s, deviceId: safeDev, deviceLocked: true}
                : s
            ),
          };
          await redisSet(config, STATE_KEY, next);
          res.status(200).json({configured: true, ok: true});
        });
        return;
      }

      // All remaining actions REQUIRE verified Admin Bearer token
      if (!isAdmin) {
        res.status(401).json({configured: true, error: 'Admin authorization required'});
        return;
      }

      await withStateLock(async () => {
        const existing: StoredState =
          (await redisGet(config, STATE_KEY)) ?? createDefaultState();
        let next: StoredState = existing;

      switch (body.action) {
        case 'updateSubmissionStatus': {
          const validStatus =
            body.status === 'pending' ||
            body.status === 'approved' ||
            body.status === 'rejected';
          if (!body.id || !validStatus) {
            res.status(400).json({configured: true, error: 'Invalid member ID or status'});
            return;
          }
          const targetSub = existing.submissions.find((s) => s.id === body.id);
          if (!targetSub) {
            res.status(404).json({
              configured: true,
              error: 'Member request not found. Please press Sync and retry.',
            });
            return;
          }
          next = {
            ...existing,
            submissions: existing.submissions.map((s) =>
              s.id === body.id
                ? {
                    ...s,
                    status: body.status,
                    ...(body.status === 'approved' ? {blocked: false} : {}),
                    reviewedAt: new Date().toISOString(),
                  }
                : s
            ),
            auditLogs: appendAudit(existing, {
              action: `Member ${body.status}`,
              category: 'members',
              target: String(targetSub.name || targetSub.phone || body.id),
              detail: `Status changed to ${body.status}`,
            }),
          };
          break;
        }
        case 'updateSubmission': {
          if (!body.id || !body.patch || typeof body.patch !== 'object') {
            res.status(400).json({configured: true, error: 'Invalid member update payload'});
            return;
          }
          const targetSub = existing.submissions.find((s) => s.id === body.id);
          if (!targetSub) {
            res.status(404).json({
              configured: true,
              error: 'Member request not found. Please press Sync and retry.',
            });
            return;
          }
          const rawPatch = body.patch as Record<string, unknown>;
          const allowedKeys = new Set([
            'status',
            'blocked',
            'deviceId',
            'deviceLabel',
            'deviceLocked',
            'adminNote',
            'expiresAt',
            'reviewedAt',
          ]);
          const safePatch: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(rawPatch)) {
            if (!allowedKeys.has(k)) continue;
            if (k === 'status' && v !== 'pending' && v !== 'approved' && v !== 'rejected') {
              continue;
            }
            safePatch[k] = v;
          }
          if (Object.keys(safePatch).length === 0) {
            res.status(400).json({configured: true, error: 'No valid fields to update'});
            return;
          }
          next = {
            ...existing,
            submissions: existing.submissions.map((s) =>
              s.id === body.id ? {...s, ...safePatch} : s
            ),
            auditLogs: appendAudit(existing, {
              action: 'Member Updated',
              category: 'members',
              target: String(targetSub.name || targetSub.phone || body.id),
              detail: `Fields: ${Object.keys(safePatch).join(', ')}`,
            }),
          };
          break;
        }
        case 'deleteSubmission': {
          if (body.id) {
            const targetSub = existing.submissions.find((s) => s.id === body.id);
            next = {
              ...existing,
              submissions: existing.submissions.filter((s) => s.id !== body.id),
              deletedSubmissionIds: appendDeletedIds(existing, [body.id]),
              auditLogs: appendAudit(existing, {
                action: 'Member Deleted',
                category: 'members',
                target: String(targetSub?.name || targetSub?.phone || body.id),
              }),
            };
          }
          break;
        }
        case 'bulkUpdateSubmissions': {
          const b = body as {ids?: unknown; op?: unknown};
          const idSet = new Set(
            Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string') : []
          );
          const op = typeof b.op === 'string' ? b.op : '';
          if (idSet.size > 0 && op) {
            const nowIso = new Date().toISOString();
            const plus30d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
            let nextSubs = existing.submissions;
            let nextDeleted = existing.deletedSubmissionIds ?? [];
            if (op === 'delete') {
              nextSubs = existing.submissions.filter((s) => !idSet.has(String(s.id)));
              nextDeleted = appendDeletedIds(existing, Array.from(idSet));
            } else {
              nextSubs = existing.submissions.map((s) => {
                if (!idSet.has(String(s.id))) return s;
                switch (op) {
                  case 'approve':
                    return {...s, status: 'approved', blocked: false, reviewedAt: nowIso};
                  case 'reject':
                    return {...s, status: 'rejected', reviewedAt: nowIso};
                  case 'block':
                    return {...s, blocked: true};
                  case 'unblock':
                    return {...s, blocked: false};
                  case 'unlockDevice':
                    return {...s, deviceId: '', deviceLabel: '', deviceLocked: false};
                  case 'extend30d': {
                    const currentExp =
                      typeof s.expiresAt === 'string' ? Date.parse(s.expiresAt) : 0;
                    const base = currentExp > Date.now() ? currentExp : Date.now();
                    return {
                      ...s,
                      expiresAt: new Date(base + 30 * 24 * 60 * 60 * 1000).toISOString(),
                    };
                  }
                  case 'clearExpiry':
                    return {...s, expiresAt: ''};
                  default:
                    return s;
                }
              });
            }
            next = {
              ...existing,
              submissions: nextSubs,
              deletedSubmissionIds: nextDeleted,
              auditLogs: appendAudit(existing, {
                action: `Bulk Members: ${op}`,
                category: 'members',
                target: `${idSet.size} members`,
                detail: op === 'extend30d' ? `Extended to ${plus30d.slice(0, 10)}` : undefined,
              }),
            };
          }
          break;
        }
        case 'updateSettings': {
          if (body.settings) {
            const keys = Object.keys(body.settings);
            const isBroadcast = keys.length === 1 && keys[0] === 'broadcast';
            next = {
              ...existing,
              settings: {...existing.settings, ...body.settings},
              auditLogs: appendAudit(existing, {
                action: isBroadcast ? 'Broadcast Updated' : 'Settings Updated',
                category: isBroadcast ? 'broadcast' : 'settings',
                detail: `Changed: ${keys.slice(0, 5).join(', ')}${keys.length > 5 ? ` +${keys.length - 5}` : ''}`,
              }),
            };
          }
          break;
        }
        case 'updateApp': {
          if (body.id && body.app) {
            const appPatch = body.app;
            const targetApp = existing.apps.find((a) => a.id === body.id);
            next = {
              ...existing,
              apps: existing.apps.map((a) => {
                if (a.id !== body.id) return a;
                const merged = {...a, ...appPatch} as Record<string, unknown>;
                const touchesUrl =
                  'url' in appPatch || 'servers' in appPatch;
                return touchesUrl ? normalizeAppRecord(merged) : merged;
              }),
              auditLogs: appendAudit(existing, {
                action: 'App Updated',
                category: 'apps',
                target: String((appPatch as Record<string, unknown>).name || targetApp?.name || body.id),
                detail: `Fields: ${Object.keys(appPatch).slice(0, 5).join(', ')}`,
              }),
            };
          }
          break;
        }
        case 'addApp': {
          if (body.app) {
            const normalizedApp = normalizeAppRecord(body.app);
            const appId = normalizedApp.id;
            const filteredApps = appId
              ? existing.apps.filter((a) => a.id !== appId)
              : existing.apps;
            next = {
              ...existing,
              apps: [...filteredApps, normalizedApp],
              auditLogs: appendAudit(existing, {
                action: 'App Added',
                category: 'apps',
                target: String(normalizedApp.name || appId || 'New App'),
                detail: String(normalizedApp.category || 'Apps'),
              }),
            };
          }
          break;
        }
        case 'deleteApp': {
          if (body.id) {
            const targetApp = existing.apps.find((a) => a.id === body.id);
            next = {
              ...existing,
              apps: existing.apps.filter((a) => a.id !== body.id),
              auditLogs: appendAudit(existing, {
                action: 'App Deleted',
                category: 'apps',
                target: String(targetApp?.name || body.id),
              }),
            };
          }
          break;
        }
        case 'bulkUpdateApps': {
          const b = body as {ids?: unknown; op?: unknown; value?: unknown};
          const idSet = new Set(
            Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === 'string') : []
          );
          const op = typeof b.op === 'string' ? b.op : '';
          const value = typeof b.value === 'string' ? b.value.trim() : '';
          if (idSet.size > 0 && op) {
            let nextApps = existing.apps;
            if (op === 'delete') {
              nextApps = existing.apps.filter((a) => !idSet.has(String(a.id)));
            } else {
              nextApps = existing.apps.map((a) => {
                if (!idSet.has(String(a.id))) return a;
                switch (op) {
                  case 'enable':
                    return {...a, enabled: true};
                  case 'disable':
                    return {...a, enabled: false};
                  case 'feature':
                    return {...a, featured: true};
                  case 'unfeature':
                    return {...a, featured: false};
                  case 'setCategory':
                    return value ? {...a, category: value} : a;
                  case 'setBadge':
                    return {...a, badgeText: value};
                  case 'forceProxy':
                    return {...a, viewerMode: 'proxy', useProxy: true};
                  default:
                    return a;
                }
              });
            }
            next = {
              ...existing,
              apps: nextApps,
              auditLogs: appendAudit(existing, {
                action: `Bulk Apps: ${op}`,
                category: 'apps',
                target: `${idSet.size} apps`,
                detail: value || undefined,
              }),
            };
          }
          break;
        }
        case 'detectMode': {
          const b = body as {url?: unknown};
          const rawUrl = typeof b.url === 'string' ? b.url.trim() : '';
          if (!rawUrl) {
            res.status(400).json({configured: true, error: 'URL is required'});
            return;
          }
          const ping = await pingServerLink(rawUrl);
          const recommendedLabel =
            ping.mode === 'SAFE-INNER'
              ? 'Safe Hidden Frame (Recommended)'
              : ping.mode === 'SPA-PROXY'
                ? 'SPA Proxy Bridge (Recommended)'
                : ping.mode === 'MEDIA'
                  ? 'Native Media / Embed Player (Recommended)'
                  : ping.mode === 'BLOCKED'
                    ? 'Blocked / Internal Host'
                    : 'Unreachable / Timeout';
          const recommendedViewerMode =
            ping.mode === 'MEDIA'
              ? /\.pdf(\?|$)/i.test(rawUrl)
                ? 'pdf'
                : /\.(mp4|m3u8|webm|mp3)|youtube|youtu\.be|vimeo/i.test(rawUrl)
                  ? 'video'
                  : 'proxy'
              : 'proxy';
          res.status(200).json({
            configured: true,
            modeResult: {
              ...ping,
              recommendedLabel,
              recommendedViewerMode,
            },
          });
          return;
        }
        case 'checkLinks': {
          const b = body as {appIds?: unknown};
          const filterIds =
            Array.isArray(b.appIds) && b.appIds.length > 0
              ? new Set(b.appIds.filter((x): x is string => typeof x === 'string'))
              : null;
          const targetApps = filterIds
            ? existing.apps.filter((a) => filterIds.has(String(a.id)))
            : existing.apps;
          const jobs: Array<{
            appId: string;
            appName: string;
            serverId: string;
            serverLabel: string;
            url: string;
          }> = [];
          const urlCount = new Map<string, number>();
          for (const app of targetApps) {
            const appId = String(app.id || '');
            const appName = String(app.name || appId);
            const servers = Array.isArray(app.servers) && app.servers.length > 0
              ? app.servers
              : app.url
                ? [{id: 'srv-1', label: 'Server', url: String(app.url)}]
                : [];
            for (const s of servers) {
              const srv = (s ?? {}) as Record<string, unknown>;
              const url = String(srv.url || '').trim();
              if (!url) continue;
              const norm = url.toLowerCase().replace(/\/+$/, '');
              urlCount.set(norm, (urlCount.get(norm) || 0) + 1);
              jobs.push({
                appId,
                appName,
                serverId: String(srv.id || 'srv-1'),
                serverLabel: String(srv.label || 'Server'),
                url,
              });
            }
          }
          const checkedAt = new Date().toISOString();
          const results: Array<Record<string, unknown>> = [];
          const CONCURRENCY = 6;
          for (let i = 0; i < jobs.length; i += CONCURRENCY) {
            const slice = jobs.slice(i, i + CONCURRENCY);
            const batch = await Promise.all(
              slice.map(async (job) => {
                const resPing = await pingServerLink(job.url);
                const norm = job.url.toLowerCase().replace(/\/+$/, '');
                return {
                  appId: job.appId,
                  appName: job.appName,
                  serverId: job.serverId,
                  serverLabel: job.serverLabel,
                  status: resPing.status,
                  ok: resPing.ok,
                  latencyMs: resPing.latencyMs,
                  mode: resPing.mode,
                  error: resPing.error,
                  urlHost: resPing.urlHost,
                  isDuplicate: (urlCount.get(norm) || 0) > 1,
                  checkedAt,
                };
              })
            );
            results.push(...batch);
          }
          const loggedState: StoredState = {
            ...existing,
            auditLogs: appendAudit(existing, {
              action: 'Link Health Scan',
              category: 'apps',
              target: `${results.length} servers`,
              detail: `${results.filter((r) => r.ok).length} healthy / ${results.filter((r) => !r.ok).length} issues`,
            }),
          };
          await redisSet(config, STATE_KEY, loggedState);
          res.status(200).json({
            configured: true,
            healthResults: results,
            checkedAt,
            state: loggedState,
          });
          return;
        }
        case 'clearAuditLogs': {
          next = {
            ...existing,
            auditLogs: appendAudit({...existing, auditLogs: []}, {
              action: 'Audit Log Cleared',
              category: 'backup',
              detail: 'History reset by admin',
            }),
          };
          break;
        }
        case 'resetApps': {
          if (Array.isArray(body.apps)) {
            next = {
              ...existing,
              apps: body.apps,
              auditLogs: appendAudit(existing, {
                action: 'Apps Reset to Default',
                category: 'backup',
                target: `${body.apps.length} default apps`,
              }),
            };
          }
          break;
        }
        case 'replaceAll': {
          const parsedIncoming = safeParseObject(body.state);
          if (parsedIncoming) {
            next = {
              ...parsedIncoming,
              auditLogs: appendAudit(parsedIncoming, {
                action: 'Backup Restored',
                category: 'backup',
                detail: `${parsedIncoming.apps.length} apps, ${parsedIncoming.submissions.length} members`,
              }),
            };
          }
          break;
        }
        default: {
          res.status(400).json({configured: true, error: 'Unknown action'});
          return;
        }
      }

        await redisSet(config, STATE_KEY, next);
        invalidateViewCache();
        const activeMembers = await getActiveMembersCount(config, next).catch(() =>
          next.submissions.filter((s) => s.status === 'approved' && !s.blocked).length
        );
        res.status(200).json({configured: true, state: next, activeMembers});
      });
      return;
    }

    res.status(405).json({configured: true, error: 'Method not allowed'});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Storage error';
    res.status(500).json({configured: true, error: message});
  }
}
