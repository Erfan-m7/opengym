/* peak-system-api: passkey accounts, per-user state sync and a Claude relay for Peak System.
   No framework, JSON-file storage, signed session cookies. */
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { json, readBody, HttpError, isPlainObject } from './http.js';
import { openStorage } from './storage.js';
import { createAuth } from './auth.js';
import { createAI, loadAIConfig } from './ai.js';

const MAX_BODY = 5 * 1024 * 1024;
const flag = v => /^(1|true|yes|on)$/i.test((v || '').trim());

export function loadConfig(env = process.env) {
  return {
    port: +(env.PORT || 3000),
    dataDir: env.DATA_DIR || '/data',
    rpId: env.RP_ID || 'localhost',
    origin: env.ORIGIN || 'http://localhost:8080',
    rpName: env.RP_NAME || 'Peak System',
    // 90 days keeps a daily user signed in without a stolen cookie staying good for a year.
    // The expiry is baked into each cookie, so changing this only affects new sign-ins.
    sessionDays: Math.max(1, +(env.SESSION_DAYS || 90) || 90),
    inviteOnly: flag(env.INVITE_ONLY),
    inviteCodes: (env.INVITE_CODE || '').split(',').map(s => s.trim()).filter(Boolean),
    maxBody: MAX_BODY,
    ai: loadAIConfig(env),
  };
}

/** Builds the request handler. `anthropic` replaces the real Claude client in tests. */
export function createApp({ config = loadConfig(), anthropic, log = console } = {}) {
  const storage = openStorage(config.dataDir);
  const auth = createAuth({ config, storage });
  const ai = createAI({ config: config.ai, requireUser: auth.requireUser, client: anthropic, log });

  const routes = {
    'GET /api/health': async (req, res) => json(res, 200, { ok: true }),

    // Public: what the login screen and the AI features need to know before any request.
    'GET /api/config': async (req, res) => json(res, 200, { name: config.rpName, inviteOnly: config.inviteOnly, ai: ai.enabled }),

    'GET /api/data': async (req, res) => {
      const user = auth.requireUser(req);
      json(res, 200, { state: storage.readState(user.id) });
    },

    // The state is the user's own Peak blob; it is stored as sent and never interpreted here.
    'PUT /api/data': async (req, res) => {
      const user = auth.requireUser(req);
      const body = await readBody(req, config.maxBody);
      if (!isPlainObject(body.state)) return json(res, 400, { error: 'state must be an object' });
      storage.writeState(user.id, body.state);
      json(res, 200, { ok: true });
    },

    ...auth.routes,
    ...ai.routes,
  };

  async function handler(req, res) {
    const key = req.method + ' ' + new URL(req.url, 'http://x').pathname;
    const route = routes[key];
    if (!route) return json(res, 404, { error: 'not found' });
    try { await route(req, res); }
    catch (e) {
      if (res.headersSent) return;
      if (e instanceof HttpError) {
        // A refused upload may still be arriving; close the connection instead of reading it all.
        const headers = e.status === 413 ? { Connection: 'close' } : undefined;
        return json(res, e.status, { error: e.message, ...(e.code ? { code: e.code } : {}) }, headers);
      }
      log.error(key, e);
      json(res, 500, { error: 'server error' });
    }
  }

  return { handler, config, storage, auth, ai };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createApp();
  const { config } = app;
  http.createServer(app.handler).listen(config.port, () => {
    console.log(`peak-system-api on :${config.port} (rpID=${config.rpId}, origin=${config.origin}, inviteOnly=${config.inviteOnly}, ai=${app.ai.enabled ? 'on' : 'off'})`);
    if (config.inviteOnly && !config.inviteCodes.length) console.warn('INVITE_ONLY is set but INVITE_CODE is empty: nobody can create a profile.');
    if (app.ai.enabled && !config.inviteOnly) console.warn('AI is on and signup is open: anyone who can reach this server can create a profile and spend your Anthropic API key (up to AI_DAILY_LIMIT_TOTAL calls a day). Set INVITE_ONLY=1 and INVITE_CODE to restrict signup.');
  });
}
