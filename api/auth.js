/* Passkey (WebAuthn) accounts and signed session cookies. */
import crypto from 'node:crypto';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';
import { json, readBody, HttpError } from './http.js';

const COOKIE = 'peaksid';
const CHALLENGE_TTL = 5 * 60000;

export function createAuth({ config, storage }) {
  const { rpId, rpName, origin, sessionDays, inviteOnly, inviteCodes, maxBody } = config;
  const { db, saveDb, secret } = storage;
  // Secure cookies require HTTPS; over plain http://localhost the flag would drop the cookie.
  const secure = /^https:/i.test(origin) ? ' Secure;' : '';

  /* ---------- sessions (signed cookie) ---------- */
  const mac = payload => crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  function verifySig(token) {
    const i = token.lastIndexOf('.');
    if (i < 0) return null;
    const payload = token.slice(0, i);
    try {
      if (!crypto.timingSafeEqual(Buffer.from(token.slice(i + 1)), Buffer.from(mac(payload)))) return null;
    } catch { return null; }
    return payload;
  }
  // Session payload is `<uid>:<expiry>:<version>`, where the version is the user's `sv` counter.
  // Bumping `sv` (POST /api/logout/all) makes every cookie ever handed out for that account stop
  // verifying. A cookie without the third field is read as version 0.
  const sessionVersion = user => user.sv || 0;
  function sessionCookie(user) {
    const exp = Date.now() + sessionDays * 86400000;
    const payload = user.id + ':' + exp + ':' + sessionVersion(user);
    return `${COOKIE}=${payload}.${mac(payload)}; Path=/; Max-Age=${sessionDays * 86400}; HttpOnly;${secure} SameSite=Lax`;
  }
  const clearCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly;${secure} SameSite=Lax`;

  function readSession(req) {
    let tok = null;
    for (const c of (req.headers.cookie || '').split(';')) {
      const i = c.indexOf('=');
      if (i > 0 && c.slice(0, i).trim() === COOKIE) tok = c.slice(i + 1).trim();
    }
    if (!tok) return null;
    const payload = verifySig(tok);
    if (!payload) return null;
    const [uid, exp, ver] = payload.split(':');
    if (!uid || !(+exp >= Date.now())) return null;
    const user = db.users.find(u => u.id === uid);
    if (!user) return null;
    const claimed = ver === undefined ? 0 : Number(ver);
    if (!Number.isInteger(claimed) || claimed !== sessionVersion(user)) return null;
    return user;
  }
  function requireUser(req) {
    const user = readSession(req);
    if (!user) throw new HttpError(401, 'not signed in', 'not_granted');
    return user;
  }

  /* ---------- invite code ---------- */
  // Codes are compared as keyed digests so the comparison is fixed-length and constant-time,
  // and every configured code is checked whether or not an earlier one matched.
  const digest = code => crypto.createHmac('sha256', secret).update(String(code).trim().toUpperCase()).digest();
  const inviteDigests = inviteCodes.map(digest);
  function inviteAccepted(code) {
    const given = digest(code);
    let ok = false;
    for (const d of inviteDigests) ok = crypto.timingSafeEqual(given, d) || ok;
    return ok;
  }

  /* ---------- challenge store (in-memory, 5 min TTL) ---------- */
  const challenges = new Map(); // cid -> {challenge, name?, uid?, exp}
  function putChallenge(data) {
    const cid = crypto.randomBytes(16).toString('base64url');
    challenges.set(cid, { ...data, exp: Date.now() + CHALLENGE_TTL });
    return cid;
  }
  function takeChallenge(cid) {
    const c = challenges.get(cid);
    challenges.delete(cid);
    if (!c || c.exp < Date.now()) return null;
    return c;
  }
  const sweep = setInterval(() => {
    for (const [k, v] of challenges) if (v.exp < Date.now()) challenges.delete(k);
  }, 60000);
  sweep.unref();

  const publicUser = user => ({ id: user.id, name: user.name });

  const routes = {
    'GET /api/me': async (req, res) => json(res, 200, { user: publicUser(requireUser(req)) }),

    'POST /api/register/options': async (req, res) => {
      const body = await readBody(req, maxBody);
      const name = String(body.name || '').trim().slice(0, 40);
      if (!name) return json(res, 400, { error: 'name required' });
      if (inviteOnly && !inviteAccepted(body.code || '')) return json(res, 403, { error: 'a valid invite code is required' });
      const uid = crypto.randomBytes(12).toString('base64url');
      const options = await generateRegistrationOptions({
        rpName, rpID: rpId,
        userID: Buffer.from(uid), userName: name, userDisplayName: name,
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        excludeCredentials: []
      });
      // The challenge is only ever issued past the invite check, so verify needs no second one.
      const cid = putChallenge({ challenge: options.challenge, name, uid });
      json(res, 200, { cid, options });
    },

    'POST /api/register/verify': async (req, res) => {
      const body = await readBody(req, maxBody);
      const c = takeChallenge(body.cid);
      if (!c || !c.uid) return json(res, 400, { error: 'challenge expired, try again' });
      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response: body.credential,
          expectedChallenge: c.challenge,
          expectedOrigin: origin,
          expectedRPID: rpId,
          requireUserVerification: false
        });
      } catch (e) { return json(res, 400, { error: 'verification failed: ' + e.message }); }
      if (!verification.verified) return json(res, 400, { error: 'not verified' });
      const { credential } = verification.registrationInfo;
      if (db.creds.find(x => x.id === credential.id)) return json(res, 409, { error: 'credential already registered' });
      const user = { id: c.uid, name: c.name, created: new Date().toISOString() };
      db.users.push(user);
      db.creds.push({
        id: credential.id, userId: user.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter || 0,
        transports: body.credential?.response?.transports || []
      });
      saveDb();
      json(res, 200, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(user) });
    },

    'POST /api/login/options': async (req, res) => {
      const options = await generateAuthenticationOptions({ rpID: rpId, userVerification: 'preferred', allowCredentials: [] });
      const cid = putChallenge({ challenge: options.challenge });
      json(res, 200, { cid, options });
    },

    'POST /api/login/verify': async (req, res) => {
      const body = await readBody(req, maxBody);
      const c = takeChallenge(body.cid);
      if (!c) return json(res, 400, { error: 'challenge expired, try again' });
      const cred = db.creds.find(x => x.id === body.credential?.id);
      if (!cred) return json(res, 404, { error: 'unknown passkey, create a profile first' });
      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response: body.credential,
          expectedChallenge: c.challenge,
          expectedOrigin: origin,
          expectedRPID: rpId,
          requireUserVerification: false,
          credential: {
            id: cred.id,
            publicKey: Buffer.from(cred.publicKey, 'base64url'),
            counter: cred.counter,
            transports: cred.transports
          }
        });
      } catch (e) { return json(res, 400, { error: 'verification failed: ' + e.message }); }
      if (!verification.verified) return json(res, 400, { error: 'not verified' });
      cred.counter = verification.authenticationInfo.newCounter;
      saveDb();
      const user = db.users.find(u => u.id === cred.userId);
      if (!user) return json(res, 500, { error: 'user missing' });
      json(res, 200, { user: publicUser(user) }, { 'Set-Cookie': sessionCookie(user) });
    },

    'POST /api/logout': async (req, res) => json(res, 200, { ok: true }, { 'Set-Cookie': clearCookie }),

    // "Sign out everywhere": invalidates every cookie ever issued for the account, on every
    // device. Passkeys are untouched, so signing back in works immediately.
    'POST /api/logout/all': async (req, res) => {
      const user = requireUser(req);
      user.sv = sessionVersion(user) + 1;
      saveDb();
      json(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
    },
  };

  return { routes, readSession, requireUser, sessionCookie, close: () => clearInterval(sweep) };
}
