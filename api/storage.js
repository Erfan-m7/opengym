/* JSON-file storage: one db.json (users + passkeys), one state-<uid>.json per user, and the
   session-signing secret. Every write goes through a temp file + rename. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function atomicWrite(file, content) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

export function openStorage(dir) {
  fs.mkdirSync(dir, { recursive: true });
  // Keeps other local users out of the passkeys, state files and session secret. Best-effort:
  // a bind-mounted host directory may refuse the chmod, which is no reason to refuse to boot.
  try { fs.chmodSync(dir, 0o700); } catch { /* host filesystem says no */ }

  const secretFile = path.join(dir, 'secret');
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  const secret = fs.readFileSync(secretFile, 'utf8').trim();

  const dbFile = path.join(dir, 'db.json');
  const db = { users: [], creds: [] };
  if (fs.existsSync(dbFile)) {
    let stored;
    // Starting with an empty db here would overwrite every account on the next save.
    try { stored = JSON.parse(fs.readFileSync(dbFile, 'utf8')); }
    catch (e) { throw new Error(`${dbFile} is not valid JSON; refusing to start rather than overwrite it (${e.message})`); }
    if (Array.isArray(stored?.users)) db.users = stored.users;
    if (Array.isArray(stored?.creds)) db.creds = stored.creds;
  }

  const stateFile = uid => path.join(dir, 'state-' + String(uid).replace(/[^a-zA-Z0-9_-]/g, '') + '.json');

  return {
    secret,
    db,
    saveDb: () => atomicWrite(dbFile, JSON.stringify(db, null, 2)),
    readState(uid) {
      try { return JSON.parse(fs.readFileSync(stateFile(uid), 'utf8')); } catch { return null; }
    },
    writeState: (uid, state) => atomicWrite(stateFile(uid), JSON.stringify(state)),
  };
}
