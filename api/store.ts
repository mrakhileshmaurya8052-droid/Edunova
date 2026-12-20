/**
 * Vercel Serverless Function for cross-device EduNova sync.
 * Compatible with BOTH Vercel KV and Upstash Redis REST env vars:
 *   KV_REST_API_URL & KV_REST_API_TOKEN
 *   OR
 *   UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN
 */

const STATE_KEY = 'edunova_cloud_state_v1';

interface ReqLike {
  method?: string;
  body?: unknown;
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

function getRedisConfig(): {url: string; token: string} | null {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return {url: url.replace(/\/+$/, ''), token};
}

function safeParseObject(raw: unknown): StoredState | null {
  if (!raw) return null;
  let current: unknown = raw;
  // Guard against double-encoded JSON strings from older writes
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
  const obj = current as Partial<StoredState>;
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
  value: StoredState
) {
  await redisCommand(config, ['SET', key, JSON.stringify(value)]);
}

function setCorsHeaders(res: ResLike) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export default async function handler(req: ReqLike, res: ResLike) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(200).json({ok: true});
    return;
  }

  const config = getRedisConfig();
  if (!config) {
    res.status(200).json({configured: false, state: null});
    return;
  }

  try {
    if (req.method === 'GET') {
      const state = await redisGet(config, STATE_KEY);
      res.status(200).json({configured: true, state});
      return;
    }

    if (req.method === 'POST') {
      const rawBody =
        typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const body = (rawBody ?? {}) as {
        action?: string;
        state?: StoredState;
        submission?: Record<string, unknown>;
        id?: string;
        status?: string;
        settings?: Record<string, unknown>;
        app?: Record<string, unknown>;
        apps?: Array<Record<string, unknown>>;
      };

      const existing: StoredState = (await redisGet(config, STATE_KEY)) ?? {
        settings: {},
        apps: [],
        submissions: [],
      };

      let next: StoredState = existing;

      switch (body.action) {
        case 'submitPayment': {
          if (body.submission && typeof body.submission.id === 'string') {
            const subId = body.submission.id;
            const filtered = existing.submissions.filter((s) => s.id !== subId);
            next = {
              ...existing,
              submissions: [body.submission, ...filtered].slice(0, 200),
            };
          }
          break;
        }
        case 'updateSubmissionStatus': {
          if (body.id && body.status) {
            next = {
              ...existing,
              submissions: existing.submissions.map((s) =>
                s.id === body.id
                  ? {
                      ...s,
                      status: body.status,
                      reviewedAt: new Date().toISOString(),
                    }
                  : s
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
            next = {
              ...existing,
              apps: [...filteredApps, body.app],
            };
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
          if (parsedIncoming) {
            next = parsedIncoming;
          }
          break;
        }
        default: {
          res.status(400).json({configured: true, error: 'Unknown action'});
          return;
        }
      }

      await redisSet(config, STATE_KEY, next);
      res.status(200).json({configured: true, state: next});
      return;
    }

    res.status(405).json({configured: true, error: 'Method not allowed'});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Storage error';
    res.status(500).json({configured: true, error: message});
  }
}
