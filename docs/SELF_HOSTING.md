# Self-hosting Peak System

Peak System is two small containers (nginx serving the app, and a Node API) plus a one-time
download of exercise media and a folder of your data. This guide goes from a fresh clone to using
it from your phone over HTTPS, and covers every setting.

The Docker images were not built in the environment this version was written in (see "Known
limits" in the [README](../README.md)). If a step here does not behave as described, please open
an issue.

## 1. Run it locally

Requirements: [Docker](https://docs.docker.com/get-docker/) with the Compose plugin.

```bash
git clone https://github.com/Erfan-m7/peak-system
cd peak-system
cp .env.example .env
docker compose up -d --build
```

- There are no prebuilt images. `--build` builds both from source; Node is not needed on the host.
- The first start runs the `media` service once. It clones
  [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) and copies
  about 140 MB of images and GIFs into `./media/img` and `./media/gif`. Later starts skip it.
- Open <http://localhost:8080> and create a profile with a passkey, or continue without an account.

Check it:

```bash
docker compose ps
curl http://localhost:8080/api/health      # {"ok":true}
curl http://localhost:8080/api/config      # {"name":"Peak System","inviteOnly":false,"ai":false}
```

Logs: `docker compose logs -f`. Stop: `docker compose down`.

## 2. HTTPS and passkeys

Sign-in is by passkey (WebAuthn). Browsers enforce two rules:

1. A passkey is bound to one exact hostname. That is `RP_ID`.
2. Passkeys only work over HTTPS. The one exception is `http://localhost`.

So `http://localhost:8080` works on the machine running Docker, and another device cannot sign
in at `http://<LAN-ip>:8080`. (It can still use guest mode there, which keeps data in that
browser only.) To use the app from a phone you need an HTTPS hostname.

Put something that terminates TLS in front of the `web` container and point it at `WEB_PORT`:

- **Cloudflare Tunnel**: route `peak.example.com` to `http://<docker-host>:8080`.
- **Caddy**:

  ```caddy
  peak.example.com {
      reverse_proxy localhost:8080
  }
  ```

- **Traefik, nginx, Nginx Proxy Manager**: route `peak.example.com` (HTTPS) to
  `<docker-host>:8080`.

Then set the hostname in `.env` and restart:

```bash
RP_ID=peak.example.com
ORIGIN=https://peak.example.com
```

```bash
docker compose up -d
```

`ORIGIN` must be exactly what the browser's address bar shows (scheme, host and, if not the
default, port). The API checks it on every registration and sign-in, and it marks the session
cookie `Secure` only when `ORIGIN` starts with `https:`.

> Changing `RP_ID` later invalidates every existing passkey: they were bound to the old
> hostname. The data stays in `./data`, but nobody can sign in to their profile, and there is no
> way to attach a new passkey to an existing profile. Choose the hostname before anyone registers.

### What the reverse proxy has to allow

The bundled nginx (`web/nginx.conf`) already does the following for the hop from `web` to `api`.
A proxy you put in front has to allow at least the same, or AI requests fail with a 413 or 504
from the proxy:

| Path | Request body | Read timeout |
| --- | --- | --- |
| `/api/ai/` | about 20 MB. Photos travel as base64 inside the request; the API itself refuses bodies over 18 MB. | 600 s. The API gives one attempt to Claude 280 s and retries once. |
| everything else | 6 MB. The API refuses bodies over 5 MB on `/api/data`. | the proxy's default is fine |

Without AI enabled only the second row applies. With web lookup on (`AI_WEB_SEARCH`, section 5)
one relay call can make up to three requests to Anthropic in a row (a search that pauses is
continued twice at most), so such a call can run past the 600 s sized for one attempt and a retry;
the request then fails at the proxy. Check your proxy's own body-size and timeout
settings against this table; a hosted proxy or tunnel may enforce limits of its own that you
cannot change.

TLS, HSTS and other security headers are the reverse proxy's job; `web/nginx.conf` sets none.

## 3. Settings

Everything is set in `.env`, which only the `api` container reads (plus `WEB_PORT`, which
Compose reads). Restart with `docker compose up -d` after a change.

| Variable | Default | What it does |
| --- | --- | --- |
| `RP_ID` | `localhost` | The hostname passkeys are bound to. |
| `ORIGIN` | `http://localhost:8080` | The exact origin the app is served from. Checked on every passkey ceremony; decides whether the cookie is `Secure`. |
| `WEB_PORT` | `8080` | Host port the `web` container publishes. If you change it for local use, change `ORIGIN` to match. |
| `RP_NAME` | `Peak System` | The name shown in the passkey prompt and returned by `/api/config`. |
| `SESSION_DAYS` | `90` | How long a sign-in lasts. The expiry is written into each cookie, so a change only affects new sign-ins. Minimum 1. |
| `INVITE_ONLY` | off | `1` (or `true`, `yes`, `on`): creating a profile needs an invite code. Existing accounts keep working. |
| `INVITE_CODE` | empty | The accepted code or codes, separated by commas. See section 4. |
| `ANTHROPIC_API_KEY` | empty | Turns the AI features on. See section 5. |
| `AI_MODEL_FAST` | `claude-haiku-5-5` | Model for the "fast" tier (day-note parsing). |
| `AI_MODEL_COMPLEX` | `claude-opus-5-5` | Model for the "complex" tier (everything else, the Mentor's conversation included). |
| `AI_DAILY_LIMIT` | `200` | Relay calls each user may make per day. |
| `AI_DAILY_LIMIT_TOTAL` | 5 × `AI_DAILY_LIMIT` | Relay calls all users together may make per day. |
| `AI_EFFORT_FAST` | `low` | Effort for the fast tier: `low`, `medium`, `high`, `xhigh`, `max`, or `none` to send no effort setting. |
| `AI_EFFORT_COMPLEX` | `medium` | Effort for the complex tier, same values. |
| `AI_REFUSAL_FALLBACK` | on | `0` (or `false`, `no`, `off`) stops the relay from asking Anthropic to retry a declined request on its fallback model. |
| `AI_WEB_SEARCH` | off | `1` (or `true`, `yes`, `on`) lets the Mentor's course conversations use Anthropic's web search tool: at most 3 searches per relay call, billed by Anthropic per search on top of tokens. See section 5 for what it needs on the Anthropic side. |

`PORT` (3000) and `DATA_DIR` (`/data`) are set by `docker-compose.yml`; leave them alone under
Compose. A value that does not parse (a malformed model id, an unknown effort, a limit that is
not a positive whole number) is ignored and the default is used.

## 4. Who can sign up

By default signup is open: anyone who can reach the URL can create a profile. Each profile's
data is separate. There is no admin role and no user management screen.

To restrict signup:

```bash
INVITE_ONLY=1
INVITE_CODE=3f9c1e0b7a2d4c8e5f6a9b1c
```

- Several codes: separate them with commas. Each is accepted.
- Codes are compared without regard to case, and surrounding spaces are ignored.
- With `INVITE_ONLY=1` and an empty `INVITE_CODE`, every signup is refused. The API prints a
  warning about this at startup.
- Codes are shared secrets, not single-use: anyone who has one can create any number of
  profiles until you change it. To revoke a code, remove it from `.env` and restart.
- **There is no throttling on invite-code attempts.** The registration endpoint answers whether
  a code is valid, as often as it is asked. Use a long random code
  (`openssl rand -hex 12` gives 24 hex characters) and, on a public server, consider a rate
  limit on `/api/register/` in your reverse proxy.

Signing in with an existing passkey never needs a code.

To keep the whole app off the open internet, a VPN or an auth proxy in front also works.

## 5. Enabling AI

```bash
ANTHROPIC_API_KEY=sk-ant-…
```

With a key set, signed-in users get the Claude features: day-note parsing, the Mentor's
conversation, the AI twin and its simulations, the claim check, the skin check and the people
planner. Without a key, and always in guest mode, the app works and those features fall back or
show a "Needs Claude" note. The engine itself (building, rehearsing and running a plan, the weekly
review, proposals) never needs Claude; without it the Mentor works through its forms and buttons.
`/api/config` reports `"ai": true` when a key is set, and Settings → Assistant in the app shows
the same.

What to know before turning it on:

- **You pay.** Every call is billed to the Anthropic account the key belongs to. The key stays
  in the `api` container and is never sent to the browser.
- **Turn on invite-only signup.** With AI on and signup open, anyone who can reach the server
  can create a profile and spend your key, up to the instance-wide daily limit. The API prints a
  warning at startup in that configuration.
- **Budgets count relay calls, not uses.** `AI_DAILY_LIMIT` is per user and
  `AI_DAILY_LIMIT_TOTAL` is for the whole server. A feature that uses tools (the Mentor's
  conversation, the claim check and the skin check) makes several calls for one use: one per tool
  round, up to seven. A Mentor reply that reads the plan, simulates and proposes typically takes
  several rounds. A call that
  fails upstream is not counted. Each user can have two calls in flight at once. The counters
  are held in memory: they reset at 00:00 UTC and whenever the API restarts.
- **Budgets are not a spending cap.** They limit the number of calls, not tokens. The relay
  fixes the maximum output per call (8,000 tokens on the fast tier, 16,000 on the complex tier)
  and caps input size, but set a spending limit on the Anthropic side as well.
- **Models and effort.** The two tiers default to `claude-haiku-5-5` and `claude-opus-5-5`.
  Override them with `AI_MODEL_FAST` / `AI_MODEL_COMPLEX`. The relay sends an effort setting per
  tier; if you choose a model that does not accept one, set that tier's `AI_EFFORT_*` to `none`.
- **Refusal fallback.** By default the relay uses Anthropic's beta Messages endpoint with the
  server-side fallback option, so a request the model declines is retried on the fallback model
  Anthropic chooses. `AI_REFUSAL_FALLBACK=0` switches this off and uses the plain Messages
  endpoint.
- **Web lookup is a separate switch.** `AI_WEB_SEARCH=1` lets a call that asks for it use
  Anthropic's web search tool (`web_search_20260318`). Only the Mentor's course conversations ask,
  to check a current price, dates and accreditation; the relay writes the tool definition itself
  (three searches at most per call, called directly) and a search tool sent by a browser is refused
  whatever this is set to. Each search is billed by Anthropic on top of tokens, and a web call
  counts against the same daily budgets as any other. With the switch off, which is the default,
  nothing is looked up and those details stay with the person as "what to verify before paying".
  On the Anthropic side, web search may have to be enabled for your organisation in the Claude
  Console, and this tool version may need a recent model on the complex tier; neither has been
  checked against the live API (see below), and neither has what the Mentor does when the tool is
  not available to your key.
- **Nothing here has been run against the real API.** The relay is tested with a stubbed client
  only. If the first real request fails, `docker compose logs api` shows an `ai uid=… failed: …` line that
  names the error class, status and (for a rejected request) the start of Anthropic's message, which is enough to tell a bad key from a bad model id. A successful call
  logs the user id, tier, model, stop reason, token counts and duration, and with web lookup the
  number of searches. Prompts and answers are never logged.
- **The reverse proxy matters.** See the table in section 2.

What is sent to Claude by each feature is listed in the README under "Data and privacy".

## 6. Backups

Everything is in `./data`:

| File | Contents |
| --- | --- |
| `db.json` | Profiles (id, name, creation time, session version) and passkey public keys. |
| `state-<user id>.json` | One per profile: that person's whole Peak System state. |
| `secret` | The key that signs session cookies. Created on first start. |

```bash
tar czf peak-system-backup-$(date +%F).tar.gz data/
```

Restore by unpacking it back into the project folder and starting the containers. Nothing in
`./data` is encrypted, and `secret` lets its holder mint a session for any profile, so treat the
backup like the data itself.

Notes:

- Deleting `secret` and restarting signs everybody out; a new one is generated. Passkeys keep
  working.
- If `db.json` is not valid JSON the API refuses to start instead of overwriting it.
- A restored backup only lets people sign in if `RP_ID` is the hostname their passkeys were
  created for.
- Each user can also download their own state from Settings → "Back up everything" and restore
  it with "Restore a backup". Guest-mode data exists only in the browser and is not part of any
  server backup.
- `./media` does not need backing up; it is downloaded again if missing.

## 7. Updating

```bash
git pull
docker compose up -d --build
```

`./data` and `./media` are untouched. The app shell is served with `Cache-Control: no-cache`, so
browsers pick up a new build on the next load.

## 8. Exercise media

Images and animations are not in the repository. The `media` service fetches them on first
start; `./scripts/fetch-media.sh` does the same by hand (it needs `git` and `bash`). nginx serves
them from `./media/img` and `./media/gif` at `/img/` and `/gif/` with a 30-day cache.

To serve them from somewhere else, build the frontend with `VITE_IMG_BASE` and `VITE_GIF_BASE`
set to the base URLs (this is what `frontend/.env.development` does for local development).
Those are build-time variables of the frontend, not `.env` settings of the API, and
`web/Dockerfile` does not pass them through; you would need to add them to the build yourself.

The media keeps the dataset's own terms; see [NOTICE.md](../NOTICE.md).

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| No passkey prompt on the phone | The page is on `http://` or an IP address. Passkeys need HTTPS on a hostname (section 2). |
| "verification failed" on sign-up or sign-in | `RP_ID` / `ORIGIN` do not match the address bar exactly. Fix them and restart. |
| "a valid invite code is required" | `INVITE_ONLY` is on. Check `INVITE_CODE`; if it is empty nobody can sign up. |
| Exercise images are missing | `docker compose logs media`. Run `docker compose up -d` again, or `./scripts/fetch-media.sh`. |
| Port 8080 is taken | Set `WEB_PORT` in `.env`, and `ORIGIN` to match for local use. |
| AI features say "Needs Claude" | No key on the server, or you are in guest mode. `curl <origin>/api/config` shows `"ai"`. |
| AI requests fail after about a minute, or photos are refused | The reverse proxy's timeout or body limit (section 2). |
| "Claude is busy for you right now" | The relay answered 429: a daily budget (`AI_DAILY_LIMIT`, `AI_DAILY_LIMIT_TOTAL`) is used up, more than two calls were in flight for that user, or Anthropic itself is rate limiting. When it is one of the relay's own limits the 429 response carries `reason` (`daily_limit`, `instance_limit` or `concurrency`); an upstream rate limit shows as a `failed:` line in the API log. Budgets reset at 00:00 UTC. |
| Sign everyone out | Each user: Settings → "Sign out everywhere". Whole server: delete `data/secret` and restart. |
