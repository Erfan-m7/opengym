# Security policy

Peak System is a self-hosted app: you run the server, you hold the data. This file says which
version gets fixes, how to report a problem, and what the app does and does not protect you from.

## Supported versions

Only the latest commit on the default branch. There are no release branches and no prebuilt
images; older commits are not patched. To update a self-hosted instance:

```bash
git pull && docker compose up -d --build
```

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository: the **Security** tab, then
**Report a vulnerability**:

<https://github.com/Erfan-m7/peak-system/security/advisories/new>

Private reporting has to be enabled in the repository settings for that link to work. If it is
not, open a normal [issue](https://github.com/Erfan-m7/peak-system/issues) that says only that you
need a private channel for a security report, with no details and no reproduction, and wait for a
reply there.

Please do not put a working exploit in a public issue if it could be used against other people's
instances. Anything that only affects your own machine (a crash, a scanner warning) is fine as a
normal issue.

Useful in a report: the commit, your `RP_ID` and `ORIGIN` and what sits in front of the app,
steps to reproduce, and what an attacker gains.

There is no bounty and no guaranteed response time.

If the problem is in code that is unchanged from upstream openGym (passkey handling, sessions,
storage), consider reporting it to [openGym](https://github.com/DuarteSantos8/openGym) as well.

## In scope

- **The API** (`api/`): forging or replaying a session cookie, bypassing passkey verification,
  reading or writing another profile's state through `/api/data`, creating a profile without a
  valid code while `INVITE_ONLY=1`.
- **The Claude relay** (`api/ai.js`): using it without a session, getting past the daily
  budgets, choosing the model or any API parameter the relay is meant to fix, making it execute
  something on the server, or making it log or return another user's content.
- **The frontend**: XSS, including through a crafted backup, shared-plan or import file, through
  text typed into the app, or through a reply from Claude; anything that lets a page on another
  origin read or change a signed-in user's data.
- **The shipped deployment config**: `docker-compose.yml`, `web/nginx.conf` and the two
  Dockerfiles exposing something a self-hoster would not expect.

## Out of scope

- Anything that assumes access to the host, to `./data`, to `.env` or to the Docker socket. The
  operator is trusted by design.
- Missing rate limiting on sign-in, registration and state writes (see below). A small request
  that causes unbounded work is in scope.
- Missing security headers (CSP, HSTS, X-Frame-Options). `web/nginx.conf` sets none; TLS and
  headers are the reverse proxy's job. A concrete attack that a header would have stopped is
  still worth reporting.
- Instances served over plain `http://` on a LAN address. Passkeys do not work there and the
  session cookie is not marked `Secure`.
- What Claude says. Wrong or unhelpful model output is a product issue, not a vulnerability,
  unless it leads to one of the things listed as in scope.
- Scanner output without a working exploit, and `npm audit` findings in build-time
  devDependencies that never reach a running instance.
- Third-party content: the exercise dataset and the place it is fetched from.

## Security model

Read this before hosting Peak System for anyone other than yourself.

### What it does

- **Passkeys only.** No passwords, no email addresses, no reset flow. Registration and sign-in
  are verified on the server by `@simplewebauthn/server` against `ORIGIN` and `RP_ID`, each
  challenge is single-use and expires after five minutes, and the authenticator's signature
  counter is stored and updated on every sign-in (`api/auth.js`).
- **Sessions are a signed cookie.** `peaksid` carries `<uid>:<expiry>:<version>` and an
  HMAC-SHA256 tag over it, compared in constant time. The key is 32 random bytes generated on
  first start and written to `./data/secret` with mode `0600`. The cookie is `HttpOnly` and
  `SameSite=Lax`, and `Secure` only when `ORIGIN` starts with `https:`.
- **Any user can end all their sessions.** `POST /api/logout/all` ("Sign out everywhere" in
  Settings) increments the profile's session version; every cookie issued before stops
  verifying, on every device. Passkeys are untouched.
- **State is isolated per user by the session's uid.** `GET` and `PUT /api/data` only touch
  `state-<uid>.json` of the caller. No route takes a user id from the request.
- **Invite codes are compared in constant time**, as keyed digests, and every configured code is
  checked whether or not an earlier one matched.
- **The API container does not run as root.** The entrypoint hands `/data` to the unprivileged
  `node` user and drops privileges. The data directory is set to mode `0700` where the host
  filesystem allows it.
- **Writes are atomic** (temp file, then rename), and the API refuses to start over a `db.json`
  it cannot parse rather than overwrite it.
- **Untrusted text is bounded.** A shared-plan file is parsed with size and length limits on
  every field; a restored backup goes through the same repair as stored state; replies from
  Claude are clamped field by field before they are stored. Engine strings that are rendered as
  HTML are built by the app, and user-entered text inside them is escaped.
- **No telemetry.** The app sends nothing to the project or to any analytics service.

### What it does not do

- **Nothing in `./data` is encrypted.** It holds `db.json` (profile names and passkey public
  keys), one `state-<uid>.json` per profile with everything that person has logged (sleep,
  mood, weight, alcohol and other substance use, notes, the names of people in their circle,
  skin-check results, their AI twin profile), and `secret`. Anyone who can read the folder or its
  backups can read all of it, and with `secret` can mint a session for any profile. People you
  host are trusting you as much as any server operator.
- **No admin role.** Nobody can list, disable or delete profiles from the app. Removing a
  profile means editing `./data` by hand.
- **Sessions cannot be revoked one device at a time.** Revocation is per profile. `POST
  /api/logout` only clears the cookie in that browser; a copy taken earlier keeps working until
  it expires (90 days by default, `SESSION_DAYS`) or the user signs out everywhere. Deleting
  `./data/secret` and restarting invalidates every session on the server.
- **CSRF protection is `SameSite=Lax` and nothing else.** There are no CSRF tokens.
- **User verification is preferred, not required.** A passkey released without a biometric or
  PIN is accepted, so an unlocked device is close to account access.
- **One passkey per profile, and no recovery.** Every registration creates a new profile; there
  is no way to add a second passkey to an existing one. Lose the passkey and the profile is
  unreachable without editing `./data`.
- **No rate limiting on sign-in, registration or state writes.** In particular
  `POST /api/register/options` answers whether an invite code is valid, as often as it is asked.
  Use a long random `INVITE_CODE` and, on a public server, put a rate limit in front. The only
  limits in the API are body sizes (5 MB, or 18 MB on the AI route) and the AI budgets below.
- **Open signup by default.** Anyone who can reach the server can create a profile unless
  `INVITE_ONLY=1`. Invite codes are shared and reusable, not single-use.
- **A few endpoints answer without a session:** `/api/health`, `/api/config` (the instance name,
  whether signup is invite-only, whether AI is on) and the registration and sign-in handshakes.
- **HTTPS is required and the app does not provide it.** The containers speak plain HTTP; TLS is
  your reverse proxy's job.
- **Changing `RP_ID` invalidates every passkey.** The data stays on disk but nobody can sign in
  to their profile again.
- **Guest mode and the local copy are unencrypted.** The state sits in the browser's
  `localStorage` in plain JSON, for guests and for signed-in users alike. Signing out removes the
  local copy; anyone with access to the unlocked browser before that can read it.

### The Claude relay

The AI features are off unless the operator sets `ANTHROPIC_API_KEY`.

- **The key stays on the server.** It is read from the environment by the `api` container and is
  never sent to the browser. Browsers talk to `/api/ai/messages`; the server talks to Anthropic.
- **Signed-in users only.** Guests and signed-out visitors get a 401.
- **It is a constrained relay, not a proxy.** The browser sends a tier (`fast` or `complex`), an
  optional system prompt, messages, custom tool schemas and an optional output schema. The
  server rebuilds the request from an allowlist and chooses the model, the output limit, the
  effort and the beta flags itself. Any other field is rejected. Requests must end with a user
  turn. Sizes are capped (text, number of messages and tools, number and size of images).
- **Tools never run on the server.** Tool calls are executed in the user's browser against
  their own local data and the results are sent back as the next request.
- **Budgets.** A per-user and an instance-wide daily call budget and a limit of two concurrent
  calls per user. They are held in memory and reset at 00:00 UTC and on restart. They count
  calls, not tokens, so they bound the bill only loosely; set a spending limit with Anthropic.
- **No prompt logging.** For each call the server logs the user id, tier, model, stop reason,
  token counts and duration. For a failed call it logs the error class and status and, when
  Anthropic rejected the request, the first 200 characters of Anthropic's error message. Request
  and response bodies are never logged or stored on the server.
- **What the relay does not restrict.** Within those limits a signed-in user can send any
  prompt, not only the app's own. Everyone with a profile can spend the operator's key up to the
  budget. That is the reason to enable `INVITE_ONLY` whenever AI is on.
- **Model output is treated as data.** The prompts mark user-typed text as data, and replies
  are parsed as JSON and clamped before use. The tools the app gives Claude only read (guide
  entries, summaries of the user's own logs); none of them changes state.
- **Not verified against the live service.** The relay has only been tested with a stubbed
  Anthropic client.

### What leaves the device

| What | Goes where | When |
| --- | --- | --- |
| The whole state | Your server (`/api/data`) | Signed in; after every change |
| Prompts for the AI features | Your server's relay, then Anthropic | Only when the user uses an AI feature on a server with a key |
| Speech audio | Whatever the browser's speech recognition uses | Only while dictating; this is the browser's Web Speech API, and some browsers process speech on their vendor's servers |
| Requests for exercise images | Your server, or the CDN a custom build points at | Gym pages |

In guest mode none of the first two rows applies. What each AI feature puts in its prompt is
listed in the [README](README.md#what-is-sent-to-claude): in short, summaries of the user's logs
rather than the logs themselves, first names and roles for people, the text or screenshots the
user chooses to give the twin, and skin-check photos, which are sent for analysis and saved
neither in the browser nor on the server. Photos are redrawn in the browser before upload where
the browser supports it, which drops embedded metadata such as location. What Anthropic does
with API requests is governed by its own terms.
