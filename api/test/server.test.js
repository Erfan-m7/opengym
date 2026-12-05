import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server.js';
import { startApp } from './helpers.js';

test('public routes: health, config, 404', async t => {
  const s = await startApp({ env: { RP_NAME: 'My Peak' } });
  t.after(s.close);
  assert.deepEqual((await s.request('GET', '/api/health')).body, { ok: true });
  assert.deepEqual((await s.request('GET', '/api/config')).body, { name: 'My Peak', inviteOnly: false, ai: false });
  assert.equal((await s.request('GET', '/api/nope')).status, 404);
  // Removed with the admin dashboard, push and presence.
  for (const route of ['/api/admin/users', '/api/push/public-key', '/api/coach/status']) assert.equal((await s.request('GET', route)).status, 404);
  assert.equal((await s.request('POST', '/api/activity', { body: {} })).status, 404);
});

test('config defaults and env parsing', () => {
  const c = loadConfig({});
  assert.equal(c.rpName, 'Peak System');
  assert.equal(c.sessionDays, 90);
  assert.equal(c.inviteOnly, false);
  assert.deepEqual(loadConfig({ INVITE_ONLY: '1', INVITE_CODE: ' alpha , beta ,, ' }).inviteCodes, ['alpha', 'beta']);
  assert.equal(loadConfig({ SESSION_DAYS: 'x' }).sessionDays, 90);
  assert.equal(loadConfig({ ANTHROPIC_API_KEY: '  ' }).ai.enabled, false);
  assert.equal(loadConfig({ ANTHROPIC_API_KEY: 'k' }).ai.enabled, true);
});

test('signed-out requests are refused', async t => {
  const s = await startApp();
  t.after(s.close);
  for (const [method, route] of [['GET', '/api/me'], ['GET', '/api/data'], ['PUT', '/api/data'], ['POST', '/api/logout/all'], ['GET', '/api/ai/limits'], ['POST', '/api/ai/messages']]) {
    const r = await s.request(method, route, method === 'GET' ? {} : { body: { state: {} } });
    assert.equal(r.status, 401, `${method} ${route}`);
  }
  assert.equal((await s.request('POST', '/api/logout')).status, 200);
});

test('session cookie: accepted, tamper-proof, expiring, revocable', async t => {
  const s = await startApp();
  t.after(s.close);
  const cookie = s.signIn('u1', 'Ada');
  assert.match(cookie, /^peaksid=/);
  assert.deepEqual((await s.request('GET', '/api/me', { cookie })).body, { user: { id: 'u1', name: 'Ada' } });

  // Any change to the payload invalidates the signature.
  const [payload, mac] = cookie.slice('peaksid='.length).split('.');
  const forged = 'peaksid=' + payload.replace('u1:', 'u2:') + '.' + mac;
  s.app.storage.db.users.push({ id: 'u2', name: 'Eve' });
  assert.equal((await s.request('GET', '/api/me', { cookie: forged })).status, 401);
  assert.equal((await s.request('GET', '/api/me', { cookie: 'peaksid=garbage' })).status, 401);
  assert.equal((await s.request('GET', '/api/me', { cookie: cookie.replace('peaksid=', 'gymsid=') })).status, 401);

  // An expired cookie signed with the real secret is still refused.
  const realNow = Date.now;
  Date.now = () => realNow() - 100 * 86400000;
  const old = s.signIn('u1');
  Date.now = realNow;
  assert.equal((await s.request('GET', '/api/me', { cookie: old })).status, 401);

  // "Sign out everywhere" kills every cookie issued before it, and a new one works again.
  const out = await s.request('POST', '/api/logout/all', { cookie });
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie'), /^peaksid=;.*Max-Age=0/);
  assert.equal((await s.request('GET', '/api/me', { cookie })).status, 401);
  assert.equal((await s.request('GET', '/api/me', { cookie: s.signIn('u1') })).status, 200);
});

test('data round-trip: per-user, stored as sent, survives a restart of storage', async t => {
  const s = await startApp();
  t.after(s.close);
  const ada = s.signIn('ada'), bob = s.signIn('bob');
  assert.deepEqual((await s.request('GET', '/api/data', { cookie: ada })).body, { state: null });

  const state = { v: 1, updated: 1765000000000, setup: true, profile: { wake: '07:00' }, log: { '2026-12-01': { mood: 4 } }, active: { kept: true }, prefs: { theme: 'dark' }, gym: {} };
  assert.deepEqual((await s.request('PUT', '/api/data', { cookie: ada, body: { state } })).body, { ok: true });
  assert.deepEqual((await s.request('GET', '/api/data', { cookie: ada })).body, { state });
  assert.deepEqual((await s.request('GET', '/api/data', { cookie: bob })).body, { state: null });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.dir, 'state-ada.json'), 'utf8')), state);

  for (const bad of [{ state: null }, { state: [] }, { state: 'x' }, {}]) {
    assert.equal((await s.request('PUT', '/api/data', { cookie: ada, body: bad })).status, 400);
  }
  assert.equal((await s.request('PUT', '/api/data', { cookie: ada, raw: '{not json' })).status, 400);
  assert.equal((await s.request('PUT', '/api/data', { cookie: ada, raw: '[1]' })).status, 400);
  assert.deepEqual((await s.request('GET', '/api/data', { cookie: ada })).body, { state });
});

test('body-size limit', async t => {
  const s = await startApp();
  t.after(s.close);
  const cookie = s.signIn();
  const big = { state: { blob: 'x'.repeat(5 * 1024 * 1024) } };
  const r = await s.request('PUT', '/api/data', { cookie, body: big });
  assert.equal(r.status, 413);
  assert.deepEqual((await s.request('GET', '/api/data', { cookie })).body, { state: null });
});

test('invite-only signup is driven by INVITE_ONLY + INVITE_CODE', async t => {
  const open = await startApp();
  t.after(open.close);
  const o = await open.request('POST', '/api/register/options', { body: { name: 'Ada' } });
  assert.equal(o.status, 200);
  assert.ok(o.body.cid && o.body.options.challenge);
  assert.equal(o.body.options.rp.name, 'Peak System');
  assert.equal((await open.request('POST', '/api/register/options', { body: { name: '  ' } })).status, 400);

  const s = await startApp({ env: { INVITE_ONLY: '1', INVITE_CODE: 'peak-7Q2M-rise, second-code' } });
  t.after(s.close);
  assert.equal((await s.request('GET', '/api/config')).body.inviteOnly, true);
  for (const code of [undefined, '', 'wrong', 'peak-7Q2M-ris', 'peak-7Q2M-rise2', 'peak-7Q2M-rise,second-code']) {
    const r = await s.request('POST', '/api/register/options', { body: { name: 'Ada', code } });
    assert.equal(r.status, 403, `code ${JSON.stringify(code)}`);
  }
  // Codes are trimmed and matched case-insensitively (the form may upper-case what is typed).
  for (const code of ['peak-7Q2M-rise', ' PEAK-7Q2M-RISE ', 'second-code']) {
    assert.equal((await s.request('POST', '/api/register/options', { body: { name: 'Ada', code } })).status, 200, code);
  }
  // Signing in stays open to existing accounts.
  assert.equal((await s.request('POST', '/api/login/options', { body: {} })).status, 200);

  // INVITE_ONLY without a code fails closed.
  const closed = await startApp({ env: { INVITE_ONLY: 'true' } });
  t.after(closed.close);
  assert.equal((await closed.request('POST', '/api/register/options', { body: { name: 'Ada', code: '' } })).status, 403);
});

test('passkey verify routes reject unknown challenges and credentials', async t => {
  const s = await startApp();
  t.after(s.close);
  assert.equal((await s.request('POST', '/api/register/verify', { body: { cid: 'nope', credential: {} } })).status, 400);
  assert.equal((await s.request('POST', '/api/login/verify', { body: { cid: 'nope', credential: {} } })).status, 400);
  const { body } = await s.request('POST', '/api/login/options', { body: {} });
  assert.equal((await s.request('POST', '/api/login/verify', { body: { cid: body.cid, credential: { id: 'unknown' } } })).status, 404);
  // A challenge is single-use.
  assert.equal((await s.request('POST', '/api/login/verify', { body: { cid: body.cid, credential: { id: 'unknown' } } })).status, 400);
});

test('storage: keeps an existing db.json and refuses to boot over a corrupt one', async t => {
  const s = await startApp();
  s.signIn('keep', 'Keeper');
  s.app.storage.saveDb();
  const saved = JSON.parse(fs.readFileSync(path.join(s.dir, 'db.json'), 'utf8'));
  assert.deepEqual(saved, { users: [{ id: 'keep', name: 'Keeper' }], creds: [] });
  assert.equal(fs.readFileSync(path.join(s.dir, 'secret'), 'utf8').length, 64);
  await s.close();

  const { openStorage } = await import('../storage.js');
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'peak-api-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // A db.json from before the slim-down: push subscriptions and invites are dropped on load.
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: [{ id: 'a', name: 'A' }], creds: [{ id: 'c', userId: 'a' }], subs: [{ endpoint: 'x' }], invites: [] }));
  const st = openStorage(dir);
  assert.deepEqual(st.db, { users: [{ id: 'a', name: 'A' }], creds: [{ id: 'c', userId: 'a' }] });
  fs.writeFileSync(path.join(dir, 'db.json'), '{"users": [');
  assert.throws(() => openStorage(dir), /refusing to start/);
});
