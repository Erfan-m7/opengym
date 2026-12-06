# Architecture

How Peak System is put together: where things are, the rules the code follows, and how to add
to it. File and function names here were checked against the code; where they disagree, the
code is right and this file needs a fix.

## Overview

```
browser                                      server (docker compose)
┌──────────────────────────────────┐         ┌────────────────────────────────────┐
│ React app (frontend/)            │  /api   │ web: nginx                         │
│  views ── components             │ ──────► │   static app, /img, /gif           │
│     │                            │         │   proxies /api to ▼                │
│  engine (src/peak): state, logic │         │ api: Node, no framework            │
│     │                            │         │   passkeys, sessions, /api/data    │
│  localStorage  "peak-system-v1"  │         │   /api/ai relay ──► Anthropic API  │
└──────────────────────────────────┘         │   ./data (JSON files)              │
                                             └────────────────────────────────────┘
```

- All product logic runs in the browser. The server stores each profile's state as an opaque
  JSON blob and never interprets it.
- The state lives in one module-level object in the engine, is persisted to `localStorage`, and
  for a signed-in profile is also pushed to the server.
- Claude is reached only through the server's relay, which holds the API key.

## Repository layout

```
frontend/
  index.html  vite.config.js  eslint.config.js  .env.development
  public/                 manifest.json, icons, sw.js (runtime cache; registered on HTTPS only)
  src/
    main.jsx  App.jsx     entry and shell: router, theme, tab bar, sheets, toast, rest timer
    index.css             the design system (tokens, cards, lists, buttons, sheets)
    styles/               peak.css (shared Peak building blocks, pk- prefix) and one file per
                          view slice: today week system simulate agents gym workout data
    views/                one file per route (see Routes), plus Library.jsx, PlanPrint.jsx,
                          gym-chunk.js
    components/           shared components: ui.jsx Header TabBar Icon LineChart Heatmap BodyMap
                          Media Modals Confirm Toast ErrorBoundary RestTimer
    components/peak/      Peak building blocks (Vis Shared Rich …) and per-slice folders:
                          today/ week/ system/ simulate/ agents/ gym/ workout/ data/
    lib/                  browser helpers that are not product logic: api.js (fetch + WebAuthn),
                          ai.js (Claude client), dictation.js, nav.js, format.js, sound.js,
                          wakelock.js, plan-share.js, import-csv.js, exercise-sheet.jsx, and the
                          exercise data: exercises-data.js exercises.js muscles.js muscle-map.js
                          body-paths.js media-src.js
    peak/                 the engine (see below), with a *.test.js beside each module
    peak/testing/         fixture.js (seeded states), fixture-v14.json
    store/                useStore.js (session + sync), useUI.js (sheets, toast, timers)
  e2e/                    kit.mjs, shot.mjs, smoke.mjs (Playwright)
api/
  server.js               config, routes for health/config/data, the request handler
  auth.js                 passkey registration and sign-in, signed session cookies, invite codes
  ai.js                   the Claude relay
  storage.js  http.js     JSON-file storage with atomic writes; body reader and JSON responses
  test/                   node --test suites and helpers (stubbed Anthropic client)
web/                      Dockerfile (builds the frontend, serves it with nginx), nginx.conf
scripts/fetch-media.sh    manual download of the exercise media
docker-compose.yml  .env.example
docs/                     this file, SELF_HOSTING.md, HISTORY.md, research/
```

## Routes

The app uses a `HashRouter`. Routes are declared in `frontend/src/App.jsx`.

| Route | View | Engine view id (`ui.route`) |
| --- | --- | --- |
| `/today` | `Today.jsx` (the setup form until `state.setup`) | `today` |
| `/week` | `Week.jsx` | `week` |
| `/gym` | `Gym.jsx`: Today, For you, Library, History | `gym` |
| `/gym/workout` | `Workout.jsx`: the guided workout | `gym` |
| `/system` | `System.jsx`: overview | `system` |
| `/system/simulate` | `Simulate.jsx`: quick model and AI twin | `simulate` |
| `/system/character` | `Character.jsx`: "Him" | `character` |
| `/system/areas` | `Areas.jsx` | `areas` |
| `/area/:id` | `Area.jsx`; ids `sleep train fuel focus mood people limits looks` | the area id |
| `/know` | `Protocol.jsx` | `protocol` |
| `/know/claims` | `Claims.jsx` | `verdicts` |
| `/settings` | `Settings.jsx` | `settings` |

Anything else redirects to `/today`. The tab bar (`components/TabBar.jsx`) shows Today, Week,
System, Gym and Know, all equal; area pages count as System, and Settings is reached from the gear in the
page header (`components/Header.jsx`).

The engine was ported from a prototype that named its views with ids, and engine code still
navigates by id. `lib/nav.js` is the bridge: `go(view, to)` maps an id to a route (`ROUTES`) and
remembers an element id to scroll to; `routeId(pathname)` goes the other way and the shell writes
the result to `ui.route` during render; `nav(path)` navigates by path from non-component code.

`Gym` and `Workout` are loaded lazily as one chunk (`views/gym-chunk.js`). See
[The exercise dataset and chunks](#the-exercise-dataset-and-chunks).

## The engine (`frontend/src/peak/`)

The engine is plain ES modules holding the state and every rule of the product. It was ported
from the prototype with behaviour kept, so thresholds, wording and rounding in it are deliberate.

### Module map

| Module | Holds |
| --- | --- |
| `util.js` | Pure helpers: dates as `YYYY-MM-DD` keys, clock maths, `esc`, `avg`, `plural`, lift text. No state. |
| `store.js` | The state object, persistence, change notification, the `usePeak` hook, and the raw data readers (`L`, `series`, `sleepStats`, `liftHist`, `nums`, …). |
| `data.js` | Content: the ranked protocol, life-area notes, graded claims (`VERDICTS`), nutrient gaps. |
| `core.js` | Life areas (`LIFE`, `AREA`), goals, the coach rules, Today/Areas/Area models. Re-exports everything from `util.js`, `data.js` and `store.js`. |
| `vis.js` | Numbers behind the small charts and the lifting-goal reader. |
| `char.js` | The character page: who-statement, rules, day plan (`dayPlan`). |
| `run.js` | Running the day: the timeline, steps, `runKey()` (which day "today" is). |
| `log.js` | Check-ins, the day-note reader (rule-based `localParse`, Claude via `llmPrompt`), dictation wiring. |
| `cap.js` | Daily capacity: Recover / Steady / Push. |
| `adapt.js` | Adjustments to the day from recent behaviour. |
| `water.js` | Water target, pace and nudge. |
| `gym.js` | The gym program as data (`DEFAULT_PROGRAM`, `program()`, `normProgram`, `actProgram`), the rotation (`sessionFor`), double progression on any main lift (`exTarget`), session targets, lift log actions. The shapes are documented at the top of the file. |
| `engine/` | The engine (docs/ENGINE_PLAN.md): the person, the definition and its schema, the schedule, the commands and the projection. See [The engine core](#the-engine-core-frontendsrcpeakengine). |
| `engine/program.js` | The program generator: `buildProgram(config.train)` → a program for the split, goal, equipment, level and minutes; `SPLITS`, `splitFor`, `sessionDays`. Ids only, no dataset. |
| `gymmap.js` | Peak lift names ↔ exercise-library ids. Ids only, no dataset. |
| `gymrec.js` | Goal-based exercise recommendations and the user's picks. Ids only, no dataset. |
| `workout.js` | The guided-workout lifecycle and the bridge from a finished workout to the lift log. |
| `importer.js` | Merging an imported training history or body-weight log into the state. |
| `share.js` | The plan-share bundle: build, parse, preview, merge, and the printable-page model. |
| `week.js` | Scorecard, next week's plan, weekly review. |
| `exp.js` | 7-day experiments. |
| `cal.js` | The plan as calendar events and the `.ics` text (`calICS`). |
| `links.js` | Links between habits and outcomes in the user's own days. |
| `system.js` | System overview: scores, season, since-you-started. |
| `sim.js` | The quick what-if model. |
| `twin.js` | The AI twin and simulations; also holds the shared Claude handle (`SAMPLE`, `SAMPLE_LIMITS`, `twinInit`). |
| `skin.js`, `people.js`, `claim.js` | The skin check, "who to see" and its Claude planner, the claim check. |
| `lib.js` | The Protocol page model; turning an area on or off. |

List a module's API with `grep -n "^export" frontend/src/peak/<name>.js`.

### The engine core (`frontend/src/peak/engine/`)

One person, one definition, one door. `state.engine = {v, person, status: 'default' | 'rehearsal' | 'live', config, draft, model, changes, runs}`; `state.mentor = {chat}`.

| Module | Holds |
| --- | --- |
| `person.js` | The person model (`normProfile` / `normPerson`, `profileFromState`), the stored shape of `state.engine` and `state.mentor` (`normEngine`, `engineFromMentor`, `normMentor`) and the policy defaults (`policyOf`). Imports `util.js` only: `store.js` imports it. |
| `bounds.js` | `PLAN_BOUNDS`. Imports nothing. |
| `plan.js` | `buildPlan(person)`: the planner's part of a definition (food, sleep, train, day, identity, layout, why). |
| `config.js` | The schema: `PATHS[path] = {label, group, hint, fmt, check}`, `checkChanges`, `getPath`, `setPath`, `buildConfig` (plan + areas + policy), `normConfig`, `registerPaths`. The single safety gate. |
| `areas/` | The eighteen areas behind one interface (`base.js` has the typedef and the registry; one file per area; `index.js` loads them). Eight wrap the `LIFE` entries, ten are stubs. |
| `clock.js`, `schedule.js` | A definition laid out in time: `scheduleFor(config, person, dow, {day})`, `weekSchedule`, `weekBudget` (the 168 hours, clashes reported). Pure. |
| `commands.js` | The only door: `setPerson`, `draft`, `setDraftSim`, `goLive`, `stop`, `propose`, `accept`, `decline`, `revert`, `edit`, `editAll`, and the models `engineHomeModel`, `changesModel`, `definitionModel`. |
| `project.js` | `project()`: the live definition written onto `state.profile`, `char`, `areas`, `season`, `targets`, `gym.goal/equip/level/program` and `layout`. Idempotent; does nothing unless the engine is live. |
| `review.js`, `layout.js`, `todaycard.js` | The weekly review rules; layout as data; the targets card model. |
| `index.js` | The facade views import. |

While the engine is `default` (or only rehearsing) the app behaves exactly as it did before the engine: `dayPlan` uses its fixed offsets and the actions write their fields directly. While it is `live`, the projected fields are written only by `project()`; every action that used to write one of them (`actProfile`, `actCday`, `actTday`, `actWho`, `actClist`, `actProp`, `actAreaOn/Off`, `actSeason`, `actGymPrefs`, `actLayout*`, `actProgram*`, `mergePlan`) calls `edit()` instead, which records a change with source `you`; and `dayPlan` takes the focus blocks, the reading step, the meals and a traded bedtime from `scheduleOn()`.

The engine modules and `core.js` import each other, so rule 6 below applies to all of them: nothing is called across modules while a module is being evaluated. Area modules register themselves in `areas/base.js`, which imports nothing; `store.test.js` loads every module first in turn to keep this true.

### The store (`peak/store.js`)

```js
export const LS = 'peak-system-v1'   // the localStorage key
export let state                     // live binding; mutated in place, reassigned only in store.js
export const ui                      // transient UI state the engine reads; never persisted
fresh()                 // a blank state
normalize(raw)          // repairs and migrates any stored shape into the current one
save()                  // stamp state.updated, prune, write localStorage, re-render, run onSave hooks
touch()                 // re-render without saving (after a ui.* change)
subscribe(fn) / getRev()            // change notification; getRev() is bumped by save/touch/replaceState
usePeak()               // React hook (useSyncExternalStore); returns state, re-renders on every bump
replaceState(raw, {persist})        // swap in a whole state (sync pull, backup restore, tests)
exportState()           // deep JSON copy
resetState()            // back to fresh(), persisted
onSave(fn)              // called after every save(); the session store uses it to schedule a push
toast(msg, {undo}) / setToast(fn)   // the engine's toast; the shell registers the real one
L(day) / setL(day, field, value)    // one day's check-in
```

Two things to know:

- `save()` prunes `log`, `w`, `sleep` and `lifts` entries older than 400 days.
- `replaceState()` and `resetState()` do not run the `onSave` hooks, so a state pulled from the
  server is not pushed straight back. Call `save()` afterwards when the new state should win the
  next sync (backup restore and reset do).

### Rules

1. **No DOM in the engine.** No `document`, `window`, navigation or focus handling in
   `src/peak/*.js`. The only React import is `useSyncExternalStore` in `store.js`. An engine
   function that wants a re-render calls `touch()`; one that wants a message calls `toast()`; one
   that wants to navigate returns or carries an action object (below).
2. **No logic in components.** A view does not derive numbers, pick wording or apply a
   threshold. If a model lacks something, add a field to the model in the engine and test it.
3. **Models and actions.** For each piece of a page the engine exports a `<name>Model()`
   function returning plain data (numbers, labels, flags, action objects), for example
   `vWeekModel()`, `programCardModel()`, `skinSectionModel()`. For each control it exports an
   `act<Name>()` function that mutates the state and calls `save()` or `touch()`, for example
   `actLift`, `actSeason`, `actClaim`. Components render models and call actions.
4. **Action objects.** Where engine data carries a button (a coach insight, an alert), the
   button is a plain object such as `{act: 'go', v: 'train', to: 'k-squat'}` or
   `{act: 'plan', id: 'sleep'}`. Views run it with `runAct()` from `components/peak/Shared.jsx`.
5. **Markup in engine text.** Short engine strings may contain `<b>`, `<i>` or
   `<span class>`; they are rendered with `<Rich html={…}/>`. Anything the user typed that goes
   into such a string must pass through `esc()`.
6. **Import cycle.** `core.js` and the modules it imports (`char`, `run`, `people`, `water`)
   import each other. That is safe only because nothing calls across the cycle while a module is
   being evaluated. So: no top-level code in an engine module may call a function from, or read
   a constant defined in, `core.js` itself (`LIFE`, `AREA`, `H`, `GROUPS`, `TONE`, `VLABEL`).
   Use them inside functions. `util.js` and `store.js` import nothing from the rest of the engine
   and are always safe at top level; that is why state-shape tables such as `FIELDS` and `SLOTS`
   live in `store.js`.
7. **Platform access goes through `lib/`.** Claude is `getAI()` from `lib/ai.js`; dictation is
   `getDictation()` from `lib/dictation.js`. Both resolve to `null` when unavailable, and every
   caller handles that.

## State

`fresh()` in `store.js` is the base shape:

```js
{
  v: 3, updated: 0, setup: false, started: 'YYYY-MM-DD',
  profile: {kg, cm, bed: 'HH:MM', wake: 'HH:MM'},
  char: {who, trainAt, trainDays: [1, 3, 5], rules: [{t, m, own}], wont: [...]},
  areas: ['sleep', …],            // the life areas being worked on
  goals: {}, plans: {},           // per area: chosen goal id, if-then plan
  log: {},                        // log[day] = that day's check-in fields (FIELDS in store.js)
  w: {}, waist: {}, sleep: {},    // w[day] = kg; sleep[day] = {b, w}
  lifts: {},                      // lifts[day][slot] = {ex, kg, reps, sets}; slots: squat hinge push pull press
  ex: {}, done: {}, moved: {}, dismiss: {}, week: {}, once: [],
  goal: '', reviewed: '',
  prefs: {theme: 'dark' | 'light', accent: 'lime' | …, body: 'male' | 'female'},
  gym: {}
}
```

Features add their own keys when first used: `exps`, `season`, `notes`, `twin`, `twinRuns`,
`skin`, `claims`, `people`, `pplAI`, `money`, `cal` and a few flags. `normalize()` keeps unknown
keys, so they survive a round trip. The comment at the top of `peak/share.js` lists every key and
says whether it is part of a shared plan.

`state.prefs` also carries `sound` (timer beeps, on unless `false`). The shell applies `theme`
and `accent` to `<html>` as `data-theme` and `data-accent`.

### `state.gym`

Owned by the Gym slice (`gymrec.js`, `workout.js`, `importer.js`):

```js
state.gym = {
  goal, equip, level,                           // recommendation inputs
  program: {v: 1, split, name, sessions, order},   // the program in force; absent = the default A/B (gym.js)
  picks: {A: [{id, sets, reps}], B: [...]},     // exercises added to a session, keyed by the program's session ids
  restSec: 90,
  workouts: [                                   // finished and imported sessions, oldest first
    {id, d: 'YYYY-MM-DD', start, end, name, session: /* a program session id */ 'A' | null, imported?: 'strong' | …,
     auto?: 1,                                  // filed by "Done, as planned" on Today, replaced by a real session
     entries: [{id /* library id or null */, name?, slot?, lift? /* a program lift without a slot */, sets: [{w, r, sec?, done}]}]}
  ],
  active: null                                  // the workout in progress, plus {cur, k}
}
```

### The workout → lift-log bridge

The rest of the engine reads lifting from `state.lifts[day][slot]` and `state.log[day].train`.
It never reads `state.gym.workouts`. The bridge is one-way and lives in `peak/workout.js`:

- **Start.** `beginWorkout(k)` calls `buildSession(k)`, which turns the day's session
  (`sessionFor`, `sessionTargets`), its accessories and the user's picks into workout entries.
  Library ids come from `gymmap.js`.
- **Finish.** `finishWorkout()` appends the workout to `state.gym.workouts` and calls
  `workoutToLifts(workout, {overwrite: true})`, which writes one `state.lifts[day][slot]` row per
  program lift that has a slot, in the convention double progression expects, and marks the day as
  trained. A program lift without a slot (a second pull, an incline press) is not written to the
  lift log: `exTarget` reads its history back from `state.gym.workouts` by library id.
- **Import.** `importer.js` appends imported sessions to `state.gym.workouts` and calls
  `workoutToLifts(…, {overwrite: false})`, so a lift row that already exists is kept. It sets
  `log[day].train` only where unset and writes body weight to `state.w[day]` only where the day
  has none.

`workoutToLifts` mutates the state and does not `save()`; its callers do.

### Sync (`store/useStore.js`)

- `boot()` asks `/api/config` and `/api/me`, then `pullState()`.
- Newest wins, by `state.updated`. A pull replaces the local state only when the server's copy
  is newer (or this device was never set up) and there are no unsynced local changes.
- Every `save()` schedules a push 1.5 s later; hiding the tab flushes it. A failed push sets a
  "dirty" flag in `localStorage` so the next pull pushes instead of overwriting.
- Signing out pushes, clears the local copy and resets the state. Creating a profile while in
  guest mode pushes the guest data into the new profile.
- Guest mode is the flag `peak_guest` in `localStorage`; nothing is sent to the server.

There is no merge: two devices editing offline at the same time resolve to whichever saved last.

## Views

- A view starts with `usePeak()` (so it re-renders on every bump), asks the engine for its
  model while rendering, and lays it out. Handlers call `act…()` functions; pure UI toggles use
  React state, or a `ui.*` field plus `touch()` when the engine reads that field.
- Views that return a "not set up" model (`vWeekModel().setup === false`, `vSystemModel()` and
  `vSimModel()` returning `null`) render `<Setup/>`.
- Views that can be the target of `go(view, to)` call `useArrive()` once and keep the element
  ids engine actions point at (`k-<slot>`, `lifts`, `program`, `plan-<area>`, …).

### Shared components

| File | Exports |
| --- | --- |
| `components/ui.jsx` | `Button`, `NumberField`, `TextField`, `TextArea`, `SearchField`, `Switch`, `Segmented`, `Stepper`, `Slider`, `Check`, `Section`, `Row`, `SelectRow` |
| `components/Header.jsx` | `Header({title, subtitle, back, onBack, gear, children})` |
| `components/LineChart.jsx`, `Heatmap.jsx`, `BodyMap.jsx`, `Media.jsx` | `LineChart`; `Heatmap`; `BodyMap`, `BodyMapLegend`; `Media`, `Thumb` |
| `components/Icon.jsx` | `<Icon name>`; every tab id and area id is a valid name |
| `store/useUI.js` | `openSheet(render, {kind})`, `confirmSheet({…})`, `toast(msg, {undo})`, the rest and work timers |
| `components/peak/Vis.jsx` | `PIcon`, `Ring`, `Fact`, `Facts`, `Tile`, `ARow`, `BedChart`, `StrengthChart`, `Dots14`, `IfThen`, `RangeBar`, `FlowMap`, `Days14` |
| `components/peak/Shared.jsx` | `runAct`, `useArrive`, `flash`, `InsRow`, `Bars`, `Spark`, `AreaChart`, `GoalBar`, `CiRow` |
| `components/peak/Rich.jsx` | `<Rich html>` for engine markup |
| `components/peak/` (cross-slice) | `Setup`, `ReviewCard`, `LogForms` (`LogCard`, `SleepForm`, `WeightForm`, `LiftQuick`, `Pills`), `TargetList`, `WaterStrip`, `ExpCard`, `CalRow`, `Links` (`LinkMap`, `LinkRows`, `DrinkChain`), `Twin` (`TwinSection`), `Skin` (`SkinSection`), `People` (`PplSection`, `PplAISection`) |

Reuse these before writing a new control or chart.

### Styling

`index.css` is the design system and is loaded first; `styles/peak.css` holds shared Peak blocks
with a `pk-` prefix. Each slice has its own file in `styles/` with its own prefix (`td-`, `wk-`,
`sy-`, `sm-`, `ag-`, `gy-`, `wo-`, `da-`), imported by the views that use it. Use the CSS
variables, never literal colours, so both themes work. Status letters used as classes: `w` on
track, `l` partly, `a` act now, `s` no data, `p` accent.

## The exercise dataset and chunks

`lib/exercises-data.js` is 888 KB (1,324 exercises). It must stay out of the first chunk.

- These modules import it, directly or indirectly: `lib/exercises.js`, `lib/muscles.js`,
  `lib/exercise-sheet.jsx`, `lib/import-csv.js`, the Gym and Workout views and the components
  under `components/peak/gym/`, `components/peak/workout/` and `components/peak/data/ImportSheet.jsx`.
- Anything outside the Gym chunk reaches them with `import()` only. Examples in the code:
  `App.jsx` (`views/gym-chunk.js`), `TargetList.jsx` (`exercise-sheet.jsx`), `Settings.jsx`
  (`ImportSheet.jsx`), `lib/plan-share.js` (`exercises.js`).
- Modules that are safe anywhere because they hold ids or tables only: `peak/gymmap.js`,
  `peak/gymrec.js`, `peak/workout.js`, `lib/muscle-map.js`, `lib/media-src.js`.
- `lib/body-paths.js` (about 90 KB of SVG paths) is loaded by `BodyMap` on first use.

After a change near these files, run `npm run build` and check that the `exercises-*.js` chunk
is still separate from `index-*.js`.

Media URLs come from `lib/media-src.js`: `img/` and `gif/` next to the app by default, or
`VITE_IMG_BASE` / `VITE_GIF_BASE` at build time.

## Backend

```
GET  /api/health                      { ok: true }
GET  /api/config                      { name, inviteOnly, ai }           public
GET  /api/me                          { user: { id, name } }             401 when signed out
POST /api/register/options            { name, code? } → { cid, options }  403 without a valid invite code
POST /api/register/verify             { cid, credential } → { user }      sets the session cookie
POST /api/login/options               → { cid, options }
POST /api/login/verify                { cid, credential } → { user }      sets the session cookie
POST /api/logout                      clears the cookie in this browser
POST /api/logout/all                  ends every session of the profile
GET  /api/data                        { state }                          the caller's state, or null
PUT  /api/data                        { state } → { ok }                 stored as sent; 5 MB limit
GET  /api/ai/limits                   { tools, maxTools, maxPromptBytes, images, tiers, daily }
POST /api/ai/messages                 the Claude relay
```

- **Storage** (`storage.js`): `db.json` (`users`, `creds`), one `state-<uid>.json` per profile,
  and `secret`. Every write goes to a temp file and is renamed into place.
- **Sessions** (`auth.js`): the cookie `peaksid` holds `<uid>:<expiry>:<version>` and an
  HMAC-SHA256 tag. `/api/logout/all` bumps the user's version, which invalidates every cookie
  issued before.
- **Errors**: routes throw `HttpError(status, message, code)`; the handler turns it into
  `{error, code?}`. Unknown routes answer 404.
- `createApp({config, anthropic, log})` in `server.js` builds the handler without listening,
  which is how the tests run it.

### The AI relay (`api/ai.js`)

The relay spends the instance owner's key, so it is not a pass-through proxy.

- Signed-in users only (401 otherwise); 503 `unavailable` when the server has no key.
- The request body may contain only `tier` (`fast` | `complex`), `system`, `messages`, `tools`,
  `tool_choice` (`auto` | `none`) and `output_schema`. Anything else is a 400. The model,
  `max_tokens`, effort and beta flags are chosen by the server from the tier.
- `validateRequest()` rebuilds the request field by field from an allowlist of block types
  (user: `text`, `image`, `tool_result`; assistant: `text`, `tool_use`, `thinking`,
  `redacted_thinking`, `fallback`). Messages must start and end with a user turn, so the caller
  cannot prefill the answer.
- Limits (`AI_LIMITS`): 24 messages, 8 tools, 640 KB of text per request, 18 MB per body, up to
  6 images of 2 MB each in JPEG, PNG, WebP or GIF.
- Tools are custom function schemas only and are never executed on the server. The tool loop
  runs in the browser (`lib/ai.js`): tools read local state, and their results go back as the
  next request, for at most six tool rounds.
- Budgets (`createLimiter`): per user per day, all users per day, and two concurrent calls per
  user, held in memory. A call that fails upstream is refunded.
- The response is reduced to `content`, `stop_reason` and token counts (`shapeResponse`).
  Upstream errors are mapped to the client codes `rate_limited`, `prompt_too_large`,
  `unavailable` (`mapUpstreamError`).
- Prompt content is never logged.

### The browser AI client (`frontend/src/lib/ai.js`)

`getAI()` resolves to `null` (signed out, guest, no key, or server unreachable) or to
`{limits(), json(prompt, opts)}`. `json()` takes
`{modelTier, images, tools: [{name, description, inputSchema, execute}], signal, cache, schema}`,
shrinks images before upload, runs the tool loop, and returns the parsed JSON value. It rejects
with an `AIError` whose `code` is one of `not_granted`, `rate_limited`, `prompt_too_large`,
`images_unavailable`, `cancelled`, `unavailable`, `invalid_json`, `refused`, `invalid_request`.
The engine keeps the resolved client in `SAMPLE` (`peak/twin.js`); the shell calls `resetAI()`
and `twinInit()` whenever the signed-in user changes.

## How to add things

### A view

1. Write the model and actions in an engine module (new or existing) with tests.
2. Add `views/<Name>.jsx`: `usePeak()`, read the model, render with the shared components.
   Put slice-specific CSS in `styles/<slice>.css`.
3. Add the `<Route>` in `App.jsx`. If engine code needs to navigate to it by id, add the id to
   `ROUTES` and `ROUTE_ID` in `lib/nav.js` (and `tabOf` in `TabBar.jsx` if it belongs to a tab).
4. If it needs the exercise dataset, load it through the Gym chunk or with `import()`.
5. Add the route to `ROUTES` in `e2e/smoke.mjs`.

### An engine module

1. Create `peak/<name>.js`. Import what you need by name from `./core.js` (it re-exports
   `util.js`, `data.js` and `store.js`).
2. Export `…Model()` functions that return plain data and `act…()` functions that mutate
   `state` and call `save()` (or change `ui.*` and call `touch()`).
3. Keep rule 6 in mind: nothing at module top level may use `LIFE`, `AREA` and the other
   constants defined in `core.js`.
4. New persisted keys: make sure they survive `normalize()` (unknown keys are kept; validate in
   your own reader), and decide whether they belong in a shared plan. If they describe what the
   person did or who they are, they do not; either way add them to the table in `share.js`.
5. Write `peak/<name>.test.js` with `seed(threeWeeks())` from `peak/testing/fixture.js`, a frozen
   clock, and concrete expected values.

### An AI feature

1. In the engine, check `SAMPLE` (and `SAMPLE_LIMITS.tools` / `.images` if you need them) and
   decide what the feature does without Claude: a local fallback or a "Needs Claude" state.
   Expose that as `can` in the model.
2. Build the prompt in the engine. Mark user-typed text as data inside a tag, keep it bounded
   (`slice`), and send the minimum: summaries rather than raw logs, first names rather than full
   names.
3. Call `SAMPLE.json(prompt, {modelTier, signal, cache: false, tools?, images?})`. Tools are
   `{name, description, inputSchema, execute}` and run in the browser.
4. Never trust the reply: clamp every string and list before storing it (see `twinClean`,
   `skinClean`, `claimClean`).
5. Map errors with `TWIN_ERR[e.code]` and provide a Stop control through an `AbortController`.
6. Test with a stubbed client (see `twin.test.js`, `skin.test.js`), and in the browser with
   `open({signedIn: true, aiReply})` from `e2e/kit.mjs`.
7. If the request shape needs something the relay does not accept, change `validateRequest()`
   in `api/ai.js` and its tests; the relay is an allowlist.
8. Update "What is sent to Claude" in the README.

## Tests

| Command | What runs |
| --- | --- |
| `cd frontend && npm test` | vitest: `src/peak/*.test.js` (the engine), `src/lib/*.test.js`, `src/store/useStore.test.js` |
| `cd frontend && npm run lint` | eslint over `src` (unresolved identifiers, unused imports) |
| `cd frontend && npm run build` | the production build |
| `cd api && npm test` | `node --test`: `server.test.js` (routes, sessions, invites, storage), `ai.test.js` (config, limiter, validation, relay), `client.test.js` (the browser client in `frontend/src/lib/ai.js` against the real relay with a stubbed Anthropic client) |
| `cd frontend && npm run e2e` | `e2e/smoke.mjs`: Playwright loads every route with seeded state and fails on console errors, an error screen, an empty page or sideways overflow |

CI (`.github/workflows/test.yml`) runs lint, tests and build for the frontend, the API tests,
and a `docker build` of both images. It does not run the browser smoke test.

Engine tests freeze the clock (`vi.useFakeTimers(); vi.setSystemTime(…)`), seed a state with
`seed(threeWeeks())` or `seed(v14())`, and assert concrete numbers. `seed()` does not touch
`localStorage`.

Browser checks use `e2e/kit.mjs`:

```js
import { open, done } from './kit.mjs'
const { page, errors, close } = await open({
  port: 5173, route: '/know/claims', seed: '3weeks',      // 'fresh' | '3weeks' | a state object
  scheme: 'light', at: '08:30',                           // theme; freeze the clock
  signedIn: true, aiReply: { verdict: 'Partly' },         // stub the API and Claude's answer
})
```

`node e2e/shot.mjs --port 5173 --route /week --seed 3weeks --out week.png` takes one screenshot
and prints console errors. Playwright is not listed in `package.json`; see the README.

What the tests do not cover is listed under "Known limits" in the README.
