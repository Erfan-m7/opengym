/* Shared scaffolding: a real HTTP server around createApp() with a temp data directory and a
   stubbed Anthropic client, so no test touches the network. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp, loadConfig } from '../server.js';

export const silent = { log() {}, error() {}, warn() {} };

/** A stand-in for the Anthropic SDK client. `replies` are consumed in order: a message object
 *  is returned, an Error is thrown, a function is called with (params, options). */
export function stubAnthropic(replies = []) {
  const calls = [];
  const create = endpoint => async (params, options) => {
    calls.push({ endpoint, params, options });
    const reply = replies.shift();
    if (reply === undefined) throw new Error('stubAnthropic: no reply queued');
    if (reply instanceof Error) throw reply;
    return typeof reply === 'function' ? reply(params, options) : reply;
  };
  return { calls, replies, messages: { create: create('messages') }, beta: { messages: { create: create('beta.messages') } } };
}

export const message = (content, extra = {}) => ({
  model: 'claude-test', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 },
  content: typeof content === 'string' ? [{ type: 'text', text: content }] : content, ...extra,
});

export async function startApp({ env = {}, anthropic, log = silent } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-api-test-'));
  const app = createApp({ config: loadConfig({ DATA_DIR: dir, ...env }), anthropic, log });
  const server = http.createServer(app.handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  /** Creates an account directly in storage and returns its session cookie. */
  function signIn(id = 'user1', name = 'Tester') {
    let user = app.storage.db.users.find(u => u.id === id);
    if (!user) { user = { id, name }; app.storage.db.users.push(user); }
    return app.auth.sessionCookie(user).split(';')[0];
  }
  async function request(method, route, { cookie, body, raw } = {}) {
    const res = await fetch(url + route, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
  }
  async function close() {
    app.auth.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { app, dir, url, signIn, request, close };
}
