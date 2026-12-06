# Peak System

Peak System is a self-hosted personal life-system app. It runs your day as a timeline, reviews
your week, shows how sleep, training, food, focus, mood and people affect each other in your own
logs, and keeps a gym section with a program, guided workouts and an exercise library. It is one
React app and a small Node API that you run with `docker compose`; data is stored as JSON files
on your server, sign-in is by passkey, and it also works without an account, on one device. The
Claude features are optional and need your own Anthropic API key.

It is built on [openGym](https://github.com/DuarteSantos8/openGym), which survives here as the
Gym section. See [Licence and attribution](#licence-and-attribution).

<p>
  <img src="assets/screenshots/today.png" alt="Today: the day as a timeline with the next step open" width="195">
  <img src="assets/screenshots/week.png" alt="Week: the scorecard and next week's plan" width="195">
  <img src="assets/screenshots/system.png" alt="System: the system score, the season and scores per domain" width="195">
  <img src="assets/screenshots/simulate.png" alt="Simulate: the quick what-if model" width="195">
</p>

The screenshots are the app at 390 × 844 with the seeded three-week test state
(`frontend/src/peak/testing/fixture.js`), not a real person's data.

## What is in it

The tab bar has five sections. Settings is behind the gear in every page header.

| Tab | What it does |
| --- | --- |
| **Today** | The first visit is the setup form: pick two or three life areas, enter weight, height, bedtime and wake time. After that it is the day as a timeline with the current step open (Done, Skip, Why), a ring counting steps done, and a Recover / Steady / Push label worked out from last night's sleep, today's energy and mood, last night's drinks, yesterday's stress and back-to-back training. Below: a water counter, today's lifting targets with a button into the guided workout, adjustments proposed for today with their reasons, and a close-the-day box where you type (or dictate) a note that is turned into check-in values. Picking an earlier day shows that day's log instead. |
| **Week** | A scorecard of the last seven days per area, next week's plan (training days and time, bedtime, drinks, one priority) prefilled for one-tap confirmation, one 7-day experiment measured against your previous two weeks, the weekly review, the plan as a downloadable calendar file (`.ics`) and an optional weekly money check. |
| **System** | Four pages. **Overview**: a system score, the current season and its three priorities, a map of links found in your own days ("goes with, not causes"), a score per domain, experiments, energy rhythm, sleep, then-versus-now and a balance radar. **Simulate**: a quick what-if model with research-based ranges at 30, 90 or 180 days, and the AI twin. **Him**: who you are becoming, the rules you live by and how many you kept over 14 days. **Areas**: the eight life areas (Sleep, Training, Food, Focus and energy, Mood and stress, People, Alcohol and vices, Skin and looks), each with a goal, coaching insights from your logs, an if-then plan, a chart and its evidence. People adds "who to see"; Skin and looks adds the photo skin check. |
| **Gym** | The training program and everything from openGym that serves it. See [Gym](#gym). |
| **Know** | **Protocol**: the habits ranked by return, what sits outside the ranking and what to stop spending on. **Claims**: type something you heard ("cold showers raise testosterone") and get it checked against the built-in guide and your data. |

Settings holds the profile numbers, theme, accent colour and body diagram, the account, whether
Claude is available, and the data tools: full backup and restore, plan sharing, training-history
import and reset.

The guide content and the wording were written for the app's first user, a man in his early
twenties. That shows in places: the character page is called "Him", and the AI prompts describe
the user as a young man.

## Gym

The Gym tab has four parts: Today, For you, Library and History.

- **Program with double progression.** Two full-body sessions, A (squat, bench press, row) and B
  (Romanian deadlift, overhead press, pull-up), alternate on your lifting days. Each main lift has a
  rep range. The next target comes from the last logged session of that lift: one more rep at the
  same weight until the top of the range, then more weight and back to the bottom; 10% lighter
  after two sessions below the range or three stalled sessions. With no history the first weight
  is estimated from body weight. A Recover day drops a set, a Push day adds a rep to the first lift.
- **Guided workouts.** `/gym/workout` walks the session exercise by exercise with the animated
  demo on screen, set rows to tick, a rest timer and the screen kept awake (Wake Lock API, where
  the browser has it). Finishing writes the session to the Gym history and to the lift log that
  the progression reads.
- **Goal-based recommendations.** "For you" asks for a goal (build muscle, get stronger, lose fat
  and keep muscle, general fitness, move better), equipment (full gym, dumbbells and a bench,
  bodyweight and bands) and level, and returns groups of two or three exercises each with a
  prescription and a reason. Muscles with no sets in the last seven days get their own group, a
  Recover day puts lighter options first, and a stalled lift brings in close variations. Picks
  can be added to session A or B.
- **Exercise library.** 1,324 exercises, each with a still image, an animated demo, step
  instructions and the muscles it works drawn on a body map. Every program lift links to its
  tutorial.
- **History import.** Training history from FitNotes, Strong, Hevy or a generic CSV, and body
  weight from an Apple Health export. Imported sessions go to the Gym history and, for days that
  have no lift row yet, to the lift log; nothing already logged is overwritten.

## AI features

With `ANTHROPIC_API_KEY` set on the server, signed-in users get:

| Feature | Where | Without Claude |
| --- | --- | --- |
| Day-note parsing | Today, close-the-day box | A rule-based reader in the browser logs the fields it reads reliably |
| AI twin (a profile built from text or screenshots you choose to give it) | System → Simulate | A "Needs Claude" note in its place |
| "Simulate anything" on the twin | System → Simulate | The quick model still works; free-text simulation needs Claude |
| Claim check with tools | Know → Claims | The closest entries in the built-in guide are shown |
| Skin check from photos | Area → Skin and looks | A "Needs Claude" note in its place |
| "Plan with Claude" for the week's people | Area → People | Not shown; the rule-based "who to see" list still works |

Claude is unavailable when the server has no key, when the server cannot be reached, and always
in guest mode (the relay only answers signed-in users). In those cases every feature above falls
back as listed and the rest of the app is unaffected. Settings → Assistant shows which case
applies. Dictation is separate: it uses the browser's own speech recognition (Web Speech API)
and the microphone button is hidden where the browser has none.

## Quick start

Needs Docker with the Compose plugin.

```bash
git clone https://github.com/Erfan-m7/opengym peak-system
cd peak-system
cp .env.example .env
docker compose up -d --build
```

Open <http://localhost:8080>. The first run downloads about 140 MB of exercise images and
animations into `./media`, once. Create a profile with a passkey, or choose "Continue without an
account".

Passkeys only work on `http://localhost` or over HTTPS on a real hostname. To use the app from a
phone, to turn on invite-only signup or to enable the AI features, read
[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md).

## Local development

```bash
# API on :3000
cd api && npm i && DATA_DIR=./data node server.js

# frontend with hot reload on :5173, proxying /api to :3000
cd frontend && npm i && npm run dev
```

- In development the exercise media comes from a CDN (`frontend/.env.development` sets
  `VITE_IMG_BASE` and `VITE_GIF_BASE`), so the 140 MB media folder is not needed.
- Guest mode needs no API at all.
- To create a passkey profile against the dev server, start the API with
  `ORIGIN=http://localhost:5173` (the origin is checked on every passkey ceremony and defaults to
  `http://localhost:8080`).
- To try the AI features, also pass `ANTHROPIC_API_KEY=…` to the API.

## Tests

```bash
cd frontend
npm test          # vitest: the engine (src/peak), the libs and the session store
npm run lint      # eslint src
npm run build     # production build into dist/

cd api
npm test          # node --test: auth, storage, the Claude relay and the browser AI client
```

The API tests stub the Anthropic client and need no key and no network.

There is also a browser smoke run in `frontend/e2e/`. It needs Playwright with Chromium, which is
not a dependency in `package.json`: the kit loads it with `require()`, so install it where Node
can resolve it, for example `npm i --no-save playwright && npx playwright install chromium` in
`frontend/`.

```bash
cd frontend
npm run build && npm run e2e                       # e2e/smoke.mjs: every route, seeded state
node e2e/shot.mjs --route /week --seed 3weeks --out /tmp/week.png   # one screenshot (needs a dev server on :5173)
```

The smoke run loads every route with the seeded three-week state (dark at phone width, light at
1280 px), plus a fresh state and a stubbed signed-in profile on a few routes, and fails on a
console error, an error screen, a nearly empty page, a wrong route or sideways overflow.
`e2e/kit.mjs` is the same thing as a library: it seeds a state, can freeze the clock, and can
stub the API as a signed-in profile with a canned Claude reply.

## Data and privacy

- **Where data lives.** A signed-in profile's state is one JSON file on your server,
  `data/state-<user id>.json`, next to `data/db.json` (profile names and passkey public keys) and
  `data/secret` (the session-signing key). Nothing in that folder is encrypted. A copy of the
  state also sits in the browser's `localStorage`; signing out removes that copy.
- **Guest mode stays on the device.** Without an account the state exists only in that browser's
  `localStorage`. Nothing is sent to the server, and the AI features are off.
- **No telemetry.** The app makes no requests to third parties, with two exceptions you control:
  the Claude relay below, and exercise media if you point `VITE_IMG_BASE` / `VITE_GIF_BASE` at a
  CDN (the development default; the Docker build serves media from your own server).
- **Backup.** Settings → "Back up everything" downloads the whole state as JSON; "Restore a
  backup" replaces what is there.
- **Plan sharing.** Settings → "Share your plan" writes a small file (or a printable page) meant
  for someone else. It contains what you intend to do: the who-statement, rules, wake, bed and
  training times and days, the areas, the goal chosen per area, if-then plans, the season and its
  priorities, this week's priority, the lifting goal, and the Gym goal, equipment, level and
  picked exercises. It leaves out everything that records what you did or who you are: all logs
  and measurements (check-ins, sleep, weight, waist, lifts, notes), workout history, weight and
  height, the AI twin, skin checks, people's names, claims history, experiment dates and
  results, and preferences. Importing a plan merges it into yours without changing anything you
  already have. The full table is at the top of `frontend/src/peak/share.js`.

### What is sent to Claude

Requests go from the browser to your server's relay (`/api/ai/messages`), which adds your API
key and forwards them to Anthropic. The server logs the user id, model, token counts and timing
of each call, never the prompt or the answer (when Anthropic rejects a request, the first 200 characters of its error message are logged). What each feature puts in the prompt:

| Feature | Sent |
| --- | --- |
| Day-note parsing | The note you typed (up to 2,000 characters), the date, your usual bed and wake times and the targets derived from your profile; if you already wrote a note that day, that earlier note and the values logged for the day. |
| AI twin, build | The text you paste or the files you pick (posts are trimmed to about 90,000 characters, newest first) and any screenshots, plus a summary of your app data: areas, plan times, 14-day averages (sleep, energy, mood, drinks, sessions, body weight), estimated maxes, the system score, your links and up to eight of your rules. Only the resulting profile, the posting-time statistics and the source counts are saved; the source text and images are not. |
| Simulation | Your question (up to 500 characters), the saved twin profile, the same data summary, the research ranges the app computed for matching changes and matching entries from the built-in guide. |
| Claim check | The claim (up to 300 characters). Claude can then call two tools that run in your browser: a search of the built-in guide, and a summary of your numbers (goal text, areas, weight, training days and sessions per week, your strongest personal link, sleep hours, drinks per week, sunscreen and skincare days, protein days, high-stress days, water). Without tool support the same two things are put in the prompt directly. |
| Skin check | The photos (up to four slots; redrawn in the browser at about 1.2 megapixels, which drops the file's metadata, where the browser supports it) and your note (up to 600 characters). Through tools: guide entries, your earlier skin-check results and the 14-day lifestyle summary above. The photos are sent for analysis and are not saved, in the browser or on the server; the result and the number of photos are. |
| People planner | For each person in your circle: first name only, their role, how often you aim to see them, days since you last did, and whether plans with them usually involve drinks. Plus your goal text, season name, who-statement, areas, training days and time, a 14-day social and mood summary, today's capacity label, and parts of the twin profile if you built one. Surnames are not sent. |

What Anthropic does with API requests is governed by its own terms, not by this app.

## Known limits

- The Docker images were not built in the environment this version was developed in. The compose
  file, Dockerfiles and nginx config are adapted from openGym's; the CI workflow
  (`.github/workflows/test.yml`) has a job that builds both images.
- No call has been made to the real Anthropic API. The relay and every AI feature are tested
  against a stubbed client and stubbed replies only. The default model ids and request options in
  `api/ai.js` have therefore not been exercised against the live service.
- The importers are tested with fixtures that use the documented column headers of FitNotes,
  Strong, Hevy and Apple Health, not with real exports from those apps.
- The passkey ceremonies themselves (registering and signing in with a real authenticator) are
  not covered by automated tests; sessions, invite codes and error paths are.
- English only.
- One passkey per profile and no account recovery: losing the passkey loses access to the
  profile (the data stays in `./data`).
- The engine keeps 400 days of daily logs (check-ins, weight, sleep, lifts); older days are pruned
  on save. Workout history in the Gym section is kept.

## Documentation

- [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md): HTTPS and passkeys, every setting, invite-only
  signup, enabling AI, backups, updating.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): layout, routes, the engine, state, the backend
  contract, how to add things.
- [SECURITY.md](SECURITY.md): the security model and how to report a problem.
- [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md).
- [docs/HISTORY.md](docs/HISTORY.md) and [docs/research/](docs/research/): the prototype that
  preceded this app and the research behind its layout.

## Licence and attribution

Peak System is free software under the [GNU AGPL v3.0](LICENSE).

It is a fork of [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos, a
self-hosted gym tracker. The fork first added an "AI Coach" to openGym; a Peak System prototype
(one vanilla-JS page) was then developed alongside it, and this version rebuilt the prototype on
openGym's React components, API and deployment, keeping openGym's exercise library, guided
workout, importers and passkey accounts and removing the rest. [CHANGELOG.md](CHANGELOG.md)
lists what was kept, adapted and removed.

Exercise names, instructions, images and animations come from
[hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) and keep that
dataset's own terms. The body-map outlines derive from
[MuscleMap](https://github.com/melihcolpan/MuscleMap) by Melih Colpan (MIT). Details are in
[NOTICE.md](NOTICE.md).
