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

const STATE_KEY = 'edunova_cloud_state_v1';
const PRESENCE_KEY = 'ksl_active_presence_v1';
const ACTIVE_WINDOW_MS = 3 * 60 * 1000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Session signing key: reads process.env.SESSION_SECRET with in-memory random fallback
const RUNTIME_SIGNING_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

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

interface StoredState {
  settings: Record<string, unknown>;
  apps: Array<Record<string, unknown>>;
  submissions: Array<Record<string, unknown>>;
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

function isSameOriginAllowed(req: ReqLike): boolean {
  const secFetchSite = headerValue(req, 'sec-fetch-site').toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site') {
    return true;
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
    'Content-Type, Authorization, X-Requested-With'
  );
}

function signAdminToken(): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(JSON.stringify({role: 'admin', exp, nonce})).toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(req: ReqLike): boolean {
  const auth = headerValue(req, 'authorization');
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const token = auth.slice(7).trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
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
    // Do not dump other students' screenshots or phone numbers publicly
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

function getLocalKv(): LocalKvAdapter | null {
  return (
    (globalThis as unknown as {__KSL_LOCAL_KV__?: LocalKvAdapter})
      .__KSL_LOCAL_KV__ ?? null
  );
}

function getRedisConfig(): {url: string; token: string} | null {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (url && token) return {url: url.replace(/\/+$/, ''), token};
  if (getLocalKv()) return {url: '__local__', token: ''};
  return null;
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
  };
}

async function redisCommand(
  config: {url: string; token: string},
  command: string[]
): Promise<{result?: unknown; error?: string}> {
  if (config.url === '__local__') {
    const localKv = getLocalKv();
    if (!localKv) throw new Error('Local KV unavailable');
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
  if (!config) {
    res.status(200).json({configured: false, state: null, activeMembers: null});
    return;
  }

  const isAdmin = verifyAdminToken(req);

  try {
    if (req.method === 'GET') {
      const state = await redisGet(config, STATE_KEY);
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
        const existing = await redisGet(config, STATE_KEY);
        const envPass = (process.env.ADMIN_PASSCODE || '').trim();
        const storedPass =
          typeof existing?.settings?.adminCode === 'string'
            ? existing.settings.adminCode.trim()
            : '';
        const expected = envPass || storedPass;

        if (!expected || !timingSafeStringMatch(entered, expected)) {
          res.status(401).json({configured: true, error: 'Invalid admin passcode'});
          return;
        }
        const token = signAdminToken();
        res.status(200).json({
          configured: true,
          token,
          state: existing,
        });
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

      // Public student status lookup (returns ONLY that student's record without screenshot)
      if (body.action === 'checkStatus') {
        const digits = normalizePhone(body.phone);
        if (digits.length !== 10) {
          res.status(400).json({configured: true, error: 'Invalid mobile number'});
          return;
        }
        const existing = await redisGet(config, STATE_KEY);
        const matched = (existing?.submissions ?? []).find(
          (s) => normalizePhone(s.phone) === digits
        );
        res.status(200).json({
          configured: true,
          submission: matched ? sanitizeSubmissionForOwner(matched) : null,
        });
        return;
      }

      // Public payment submission (always forces status='pending' and blocked=false server-side)
      if (body.action === 'submitPayment') {
        const existing: StoredState = (await redisGet(config, STATE_KEY)) ?? {
          settings: {},
          apps: [],
          submissions: [],
        };
        const sub = body.submission;
        if (!sub || typeof sub.id !== 'string') {
          res.status(400).json({configured: true, error: 'Invalid submission'});
          return;
        }
        const phoneDigits = normalizePhone(sub.phone);
        const deviceId = typeof sub.deviceId === 'string' ? sub.deviceId.trim() : '';
        const prior = existing.submissions.find(
          (s) => normalizePhone(s.phone) === phoneDigits
        );
        // Prevent hijacking another device's locked approved account
        if (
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

        const safeSub: Record<string, unknown> = {
          id: sub.id,
          name: String(sub.name ?? '').slice(0, 80),
          phone: phoneDigits,
          telegramUsername: String(sub.telegramUsername ?? '').slice(0, 60),
          screenshotDataUrl:
            typeof sub.screenshotDataUrl === 'string' &&
            sub.screenshotDataUrl.startsWith('data:image/')
              ? sub.screenshotDataUrl
              : '',
          status: isAdmin && typeof sub.status === 'string' ? sub.status : 'pending',
          submittedAt: new Date().toISOString(),
          deviceId: deviceId.slice(0, 64),
          deviceLabel: String(sub.deviceLabel ?? '').slice(0, 80),
          deviceLocked: true,
          blocked: false,
        };
        const next: StoredState = {
          ...existing,
          submissions: [
            safeSub,
            ...existing.submissions.filter(
              (s) => normalizePhone(s.phone) !== phoneDigits && s.id !== sub.id
            ),
          ].slice(0, 300),
        };
        await redisSet(config, STATE_KEY, next);
        const activeMembers = await getActiveMembersCount(config, next).catch(() => 0);
        res.status(200).json({
          configured: true,
          state: isAdmin ? next : sanitizeStateForPublic(next),
          submission: sanitizeSubmissionForOwner(safeSub),
          activeMembers,
        });
        return;
      }

      // First-time device binding for an approved UNBOUND submission
      if (body.action === 'bindDevice') {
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
        return;
      }

      // All remaining actions REQUIRE verified Admin Bearer token
      if (!isAdmin) {
        res.status(401).json({configured: true, error: 'Admin authorization required'});
        return;
      }

      const existing: StoredState = (await redisGet(config, STATE_KEY)) ?? {
        settings: {},
        apps: [],
        submissions: [],
      };
      let next: StoredState = existing;

      switch (body.action) {
        case 'updateSubmissionStatus': {
          if (body.id && body.status) {
            next = {
              ...existing,
              submissions: existing.submissions.map((s) =>
                s.id === body.id
                  ? {...s, status: body.status, reviewedAt: new Date().toISOString()}
                  : s
              ),
            };
          }
          break;
        }
        case 'updateSubmission': {
          if (body.id && body.patch && typeof body.patch === 'object') {
            next = {
              ...existing,
              submissions: existing.submissions.map((s) =>
                s.id === body.id ? {...s, ...body.patch} : s
              ),
            };
          }
          break;
        }
        case 'deleteSubmission': {
          if (body.id) {
            next = {
              ...existing,
              submissions: existing.submissions.filter((s) => s.id !== body.id),
            };
          }
          break;
        }
        case 'updateSettings': {
          if (body.settings) {
            next = {
              ...existing,
              settings: {...existing.settings, ...body.settings},
            };
          }
          break;
        }
        case 'updateApp': {
          if (body.id && body.app) {
            next = {
              ...existing,
              apps: existing.apps.map((a) =>
                a.id === body.id ? {...a, ...body.app} : a
              ),
            };
          }
          break;
        }
        case 'addApp': {
          if (body.app) {
            const appId = body.app.id;
            const filteredApps = appId
              ? existing.apps.filter((a) => a.id !== appId)
              : existing.apps;
            next = {...existing, apps: [...filteredApps, body.app]};
          }
          break;
        }
        case 'deleteApp': {
          if (body.id) {
            next = {
              ...existing,
              apps: existing.apps.filter((a) => a.id !== body.id),
            };
          }
          break;
        }
        case 'resetApps': {
          if (Array.isArray(body.apps)) {
            next = {...existing, apps: body.apps};
          }
          break;
        }
        case 'replaceAll': {
          const parsedIncoming = safeParseObject(body.state);
          if (parsedIncoming) next = parsedIncoming;
          break;
        }
        default: {
          res.status(400).json({configured: true, error: 'Unknown action'});
          return;
        }
      }

      await redisSet(config, STATE_KEY, next);
      const activeMembers = await getActiveMembersCount(config, next).catch(() =>
        next.submissions.filter((s) => s.status === 'approved' && !s.blocked).length
      );
      res.status(200).json({configured: true, state: next, activeMembers});
      return;
    }

    res.status(405).json({configured: true, error: 'Method not allowed'});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Storage error';
    res.status(500).json({configured: true, error: message});
  }
}
