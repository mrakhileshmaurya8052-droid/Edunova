import fs from 'node:fs';
import path from 'node:path';
import express, {type Request, type Response} from 'express';
import storeHandler from './api/store.ts';
import viewHandler from './api/view.ts';
import {DEFAULT_STATE} from './src/data/defaults.ts';

const STATE_KEY = 'edunova_cloud_state_v1';
const DATA_FILE = path.resolve(process.cwd(), '.ksl-cloud-state.json');

interface LocalKvAdapter {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
}

function createLocalKvAdapter(): LocalKvAdapter {
  const memory = new Map<string, string>();
  let lastMtimeMs = 0;
  let lastSize = -1;
  let lastIno = -1;

  const rememberStat = () => {
    try {
      const s = fs.statSync(DATA_FILE);
      lastMtimeMs = s.mtimeMs;
      lastSize = s.size;
      lastIno = s.ino;
    } catch {
      // Ignore stat errors
    }
  };

  const loadFromDisk = (force = false) => {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const stat = fs.statSync(DATA_FILE);
      if (
        !force &&
        stat.mtimeMs === lastMtimeMs &&
        stat.size === lastSize &&
        stat.ino === lastIno
      ) {
        return;
      }
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as Record<
        string,
        unknown
      >;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        memory.clear();
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'string') memory.set(k, v);
        }
        lastMtimeMs = stat.mtimeMs;
        lastSize = stat.size;
        lastIno = stat.ino;
      }
    } catch {
      // Keep current in-memory state if JSON file is transiently busy/corrupted
    }
  };

  loadFromDisk(true);

  const persist = () => {
    const serialized = JSON.stringify(Object.fromEntries(memory.entries()));
    const tmpPath = `${DATA_FILE}.tmp.${process.pid}.${Date.now()}.${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    try {
      fs.writeFileSync(tmpPath, serialized, 'utf8');
      fs.renameSync(tmpPath, DATA_FILE);
      rememberStat();
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup errors
      }
      try {
        fs.writeFileSync(DATA_FILE, serialized, 'utf8');
        rememberStat();
      } catch {
        // Read-only filesystem fallback stays in memory
      }
    }
  };

  if (!memory.has(STATE_KEY)) {
    memory.set(STATE_KEY, JSON.stringify(DEFAULT_STATE));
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

// Enable persistent local backend store when external Redis/KV env vars are not set
const hasExternalRedis = Boolean(
  (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
    (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
);

if (!hasExternalRedis) {
  (globalThis as unknown as {__KSL_LOCAL_KV__?: LocalKvAdapter}).__KSL_LOCAL_KV__ =
    createLocalKvAdapter();
}

function adaptRequest(req: Request) {
  return {
    method: req.method,
    body: req.body,
    query: req.query as Record<string, string | string[] | undefined>,
    headers: req.headers as Record<string, string | string[] | undefined>,
    url: req.originalUrl || req.url,
  };
}

function adaptResponse(res: Response) {
  const wrapped = {
    status(code: number) {
      res.status(code);
      return wrapped;
    },
    json(payload: unknown) {
      res.json(payload);
    },
    send(body: Buffer | string) {
      res.send(body);
    },
    end() {
      res.end();
    },
    setHeader(name: string, value: string) {
      res.setHeader(name, value);
    },
  };
  return wrapped;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({limit: '4mb'}));

  app.all('/api/store', async (req, res) => {
    try {
      await storeHandler(adaptRequest(req), adaptResponse(res));
    } catch {
      if (!res.headersSent) {
        res.status(500).json({configured: false, error: 'Server error'});
      }
    }
  });

  app.all('/api/view', async (req, res) => {
    try {
      await viewHandler(adaptRequest(req), adaptResponse(res));
    } catch (err) {
      console.error('[api/view]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        if (String(req.query?.format || '') === 'json') {
          res.status(200).json({
            mode: 'error',
            title: 'Page Unavailable',
            message: 'Unable to open this app right now. Please tap Reload.',
          });
        } else {
          res.status(500).send('Unable to open page');
        }
      }
    }
  });

  const FIREBASE_AUTH_ORIGIN = 'https://gen-lang-client-0442544308.firebaseapp.com';
  app.use(/^\/__\/(auth|firebase)(\/.*)?$/, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
      res.status(405).send('Method not allowed');
      return;
    }
    try {
      const upstreamUrl = new URL(req.originalUrl, FIREBASE_AUTH_ORIGIN);
      if (upstreamUrl.origin !== FIREBASE_AUTH_ORIGIN) {
        res.status(400).send('Invalid auth path');
        return;
      }

      const fwdHeaders: Record<string, string> = {};
      const passHeaders = ['accept', 'accept-language', 'content-type', 'cookie', 'user-agent'];
      for (const h of passHeaders) {
        const v = req.headers[h];
        if (typeof v === 'string' && v) fwdHeaders[h] = v;
      }

      let body: string | undefined;
      if (req.method === 'POST' && req.body) {
        body =
          typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      }

      const upstreamRes = await fetch(upstreamUrl.toString(), {
        method: req.method,
        headers: fwdHeaders,
        body,
        redirect: 'manual',
      });

      res.status(upstreamRes.status);
      const copyHeaders = ['content-type', 'cache-control', 'pragma', 'expires'];
      for (const h of copyHeaders) {
        const v = upstreamRes.headers.get(h);
        if (v) res.setHeader(h, v);
      }
      const location = upstreamRes.headers.get('location');
      if (location) {
        res.setHeader(
          'location',
          location.replace(
            new RegExp(`^${FIREBASE_AUTH_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/__/`),
            '/__/'
          )
        );
      }
      const setCookies =
        typeof (upstreamRes.headers as unknown as {getSetCookie?: () => string[]})
          .getSetCookie === 'function'
          ? (upstreamRes.headers as unknown as {getSetCookie: () => string[]}).getSetCookie()
          : [];
      if (setCookies.length > 0) {
        res.setHeader('set-cookie', setCookies);
      }

      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      res.send(buf);
    } catch (err) {
      console.error('[auth-proxy]', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.status(502).send('Unable to reach authentication service');
      }
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get(/^(?!\/(?:api|__)\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Always prefer port 3000 for the AI Studio dev/preview app server
  const port = Number(process.env.APP_PORT || process.env.DEFAULT_APP_PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Khatu Shyam Learning running on http://0.0.0.0:${port}`);
  });
}

void startServer();
