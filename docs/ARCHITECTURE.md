# Architecture

How Peak System is put together: where things are, the rules the code follows, and how to add
to it. File and function names here were checked against the code; where they disagree, the
code is right and this file needs a fix. The requirement behind the engine (the "why") is
[ENGINE_PLAN.md](ENGINE_PLAN.md); this file describes what was built.

## Overview

```
browser                                      server (docker compose)
┌──────────────────────────────────┐         ┌────────────────────────────────────┐
│ React app (frontend/)            │  /api   │ web: nginx                         │
│  views ── components             │ ──────► │   static app, /img, /gif           │
│     │                            │         │   proxies /api to ▼                │
│  src/peak: state and logic       │         │ api: Node, no framework            │
│    engine/  the engine           │         │   passkeys, sessions, /api/data    │
│    mentor/  its interface        │         │   /api/ai relay ──► Anthropic API  │
│     │                            │         │   ./data (JSON files)              │
│  localStorage  "peak-system-v1"  │         └────────────────────────────────────┘
└──────────────────────────────────┘
```

- All product logic runs in the browser. The server stores each profile's state as an opaque
  JSON blob and never interprets it.
- The state lives in one module-level object (`peak/store.js`), is persisted to `localStorage`,
  and for a signed-in profile is also pushed to the server.
- The engine (`peak/engine/`) holds one definition per person and is changed only through its
  commands. The Mentor (`peak/mentor/` and its views) is the interface to it. With the engine not
  started (`state.engine.status === 'default'`) the app behaves as it did before the engine.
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
                          slice: today week system simulate agents gym workout data areas
                          mentor ask
    views/                one file per route (see Routes), plus Login.jsx, Library.jsx,
                          PlanPrint.jsx, gym-chunk.js
    components/           shared components: ui.jsx Header TabBar Icon LineChart Heatmap BodyMap
                          Media Modals Confirm Toast ErrorBoundary RestTimer
    components/peak/      Peak building blocks (Vis Shared Rich ChipNav …) and per-slice folders:
                          today/ week/ system/ simulate/ agents/ gym/ workout/ data/ mentor/
    lib/                  browser helpers that are not product logic: api.js (fetch + WebAuthn),
                          ai.js (Claude client), dictation.js, nav.js, format.js, sound.js,
                          wakelock.js, plan-share.js, import-csv.js, exercise-sheet.jsx, and the
                          exercise data: exercises-data.js exercises.js muscles.js muscle-map.js
                          body-paths.js media-src.js
    peak/                 state and product logic, with a *.test.js beside each module
    peak/engine/          the engine: person, definition, schema, schedule, commands, simulation
    peak/engine/areas/    the eighteen life areas behind one interface
    peak/mentor/          the Mentor's page models: intake, home, conversation
    peak/testing/         fixture.js (seeded states, a test person, startEngine), fixture-v14.json,
                          fakearea.js (an area with every face filled, for framework tests)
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
docs/                     this file, ENGINE_PLAN.md, SELF_HOSTING.md, HISTORY.md, research/
```

## Routes

The app uses a `HashRouter`. Paths are declared once, in `ROUTES` in `frontend/src/lib/nav.js`;
`App.jsx` mounts a `<Route>` for each.

| Route | View | Tab | View id (`ui.route`) |
| --- | --- | --- | --- |
| `/today` | `Today.jsx`; until `state.setup` it shows `Setup.jsx`: "Set up with your Mentor" and the quick-start form | Today | `today` |
| `/mentor` | `Mentor.jsx`: Mentor home | Mentor | `mentor` |
| `/mentor/profile` | `MentorProfile.jsx`: the intake (loaded lazily) | Mentor | `mentor` |
| `/mentor/week` | `Week.jsx` | Mentor | `week` |
| `/system` | `System.jsx`: overview | System | `system` |
| `/system/gym` | `Gym.jsx`: Today, For you, Library, History | System | `gym` |
| `/system/gym/workout` | `Workout.jsx`: the guided workout | System | `gym` |
| `/system/areas` | `Areas.jsx`: the eighteen areas in six groups | System | `areas` |
| `/area/:id` | `Area.jsx`; any of the eighteen area ids | System | the area id |
| `/system/playbook` | `Playbook.jsx` | System | `playbook` |
| `/system/simulate` | `Simulate.jsx`, titled Rehearsal: the rehearsal (or the running plan simulated from today), then the quick model and the AI twin | System | `simulate` |
| `/system/character` | `Character.jsx`: "Him" | System | `character` |
| `/system/know` | `Protocol.jsx` | System | `protocol` |
| `/system/know/claims` | `Claims.jsx` | System | `verdicts` |
| `/settings` | `Settings.jsx` | none | `settings` |

- **Tabs.** `components/TabBar.jsx` shows three equal tabs: Today, Mentor and System.
  `tabOf(pathname)` in `nav.js` decides which is current: `/mentor/*` is Mentor, `/system/*` and
  `/area/*` are System. Settings is reached from the gear in the page header
  (`components/Header.jsx`).
- **Pages inside a tab.** The Mentor's pages (Plan, Week, Profile) are `MENTOR_PAGES` in
  `peak/engine/layout.js`, shown by `components/peak/mentor/MentorNav.jsx`. System's pages
  (Overview, Gym, Areas, Playbook, Rehearsal, Him, Know) are `SYSTEM_PAGES` there; their order and
  which are hidden is `state.layout.nav`, shown by `components/peak/system/SysNav.jsx`.
- **Redirects.** `REDIRECTS` in `nav.js` maps the paths from before the three tabs (`/week`,
  `/gym`, `/gym/workout`, `/know`, `/know/claims`) to their new places; the shell renders a
  `<Navigate replace>` for each. Anything else unknown redirects to `/today`.
- **View ids.** The engine was ported from a prototype that named its views with ids, and engine
  code still navigates by id. `go(view, to)` maps an id to a route (`ROUTES`; an id not listed
  is an area id, `/area/<id>`) and remembers an element id to scroll to; `routeId(pathname)` goes
  the other way and the shell writes the result to `ui.route` during render; `nav(path)`
  navigates by path from non-component code. A `go()` to a lift target (`k-…`, `lifts`,
  `program`) lands on the Gym page.
- **Lazy chunks.** `Gym` and `Workout` load as one chunk (`views/gym-chunk.js`, see
  [The exercise dataset and chunks](#the-exercise-dataset-and-chunks)); `MentorProfile` loads on
  first visit.

## Product logic (`frontend/src/peak/`)

Plain ES modules holding the state and every rule of the product. The modules directly in
`peak/` were ported from the prototype with behaviour kept, so thresholds, wording and rounding
in them are deliberate. Where a live definition owns a value, they read it from the engine.

### Module map

| Module | Holds |
| --- | --- |
| `util.js` | Pure helpers: dates as `YYYY-MM-DD` keys, clock maths, `esc`, `avg`, `plural`, lift text. No state. |
| `store.js` | The state object, persistence, change notification, the `usePeak` hook, the field tables (`FIELDS`, `SLOTS`), and the raw data readers (`L`, `series`, `sleepStats`, `liftHist`, `nums`, …). Also `engineLive()`, `liveAreas()`, `extraFields()` and `policy()`, the few engine facts the older modules need. |
| `data.js` | Content: the ranked protocol (`HABITS`), life-area notes, graded claims (`VERDICTS`), nutrient gaps. |
| `core.js` | The eight original life areas (`LIFE`, `AREA`), goals, the coach rules, Today/Areas/Area models. Re-exports everything from `util.js`, `data.js` and `store.js`. |
| `vis.js` | Numbers behind the small charts and the lifting-goal reader. |
| `char.js` | The character page: who-statement, rules, day plan (`dayPlan`). While a definition is live, `dayPlan` takes the focus blocks, the reading block, the meals and a traded bedtime from `engine/schedule.js scheduleOn()`. |
| `run.js` | Running the day: the timeline, steps, `runKey()` (which day "today" is). |
| `log.js` | Check-ins, the day-note reader (rule-based `localParse`, Claude via `llmPrompt`), dictation wiring, the crisis phrases (`CRISIS`). |
| `cap.js` | Daily capacity: Recover / Steady / Push. |
| `adapt.js` | Adjustments to the day from recent behaviour. |
| `water.js` | Water target, pace and nudge. |
| `gym.js` | The gym program as data (`DEFAULT_PROGRAM`, `program()`, `normProgram`, `actProgram`), the rotation (`sessionFor`), double progression on any main lift (`exTarget`, reading `policy()` for the deload size and stall length), session targets, lift log actions. The shapes are documented at the top of the file. |
| `gymmap.js` | Peak lift names ↔ exercise-library ids. Ids only, no dataset. |
| `gymrec.js` | Goal-based exercise recommendations and the user's picks. Ids only, no dataset. |
| `workout.js` | The guided-workout lifecycle and the bridge from a finished workout to the lift log. |
| `importer.js` | Merging an imported training history or body-weight log into the state. |
| `share.js` | The plan-share bundle: build, parse, preview, merge, and the printable-page model. The table at the top lists every state key and whether it travels. |
| `week.js` | Scorecard, next week's plan, weekly review card. |
| `exp.js` | 7-day experiments. |
| `cal.js` | The plan as calendar events and the `.ics` text (`calICS`). |
| `links.js` | Links between habits and outcomes in the user's own days. |
| `system.js` | System overview: scores, season, since-you-started. |
| `sim.js` | The quick what-if model and the outcome curves (`simAt`) the engine's simulation reuses. |
| `twin.js` | The AI twin and simulations; also holds the shared Claude handle (`SAMPLE`, `SAMPLE_LIMITS`, `twinInit`) and the shared error sentences (`TWIN_ERR`). |
| `skin.js`, `people.js`, `claim.js` | The skin check, "who to see" and its Claude planner, the claim check. |
| `lib.js` | The Protocol page model; turning a core area on or off (an engine edit while live). |
| `engine/` | The engine. See [The engine](#the-engine-frontendsrcpeakengine). |
| `mentor/` | The Mentor's page models. See [The Mentor](#the-mentor). |

List a module's API with `grep -n "^export" frontend/src/peak/<path>.js`.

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

Three things to know:

- `save()` prunes `log`, `w`, `sleep` and `lifts` entries older than 400 days.
- `replaceState()` and `resetState()` do not run the `onSave` hooks, so a state pulled from the
  server is not pushed straight back. Call `save()` afterwards when the new state should win the
  next sync (backup restore and reset do).
- `FIELDS` holds the eighteen original check-in fields as own keys; the fields areas declare
  (`fieldDefs`) are reached through its prototype (`AREA_FIELDS` in `engine/areas/base.js`), so
  `FIELDS[id]` finds them once their area has registered while `Object.keys(FIELDS)` stays the
  eighteen. `areaFieldIds()` lists the declared ones.

### Rules

1. **No DOM in the engine.** No `document`, `window`, navigation or focus handling anywhere under
   `src/peak/` (`engine/` and `mentor/` included). The only React import is
   `useSyncExternalStore` in `store.js`. An engine function that wants a re-render calls
   `touch()`; one that wants a message calls `toast()` (commands return `{error}` instead and
   leave the message to the caller); one that wants to navigate returns or carries an action
   object (below).
2. **No logic in components.** A view does not derive numbers, pick wording or apply a
   threshold. If a model lacks something, add a field to the model in the engine and test it.
3. **Models and actions.** For each piece of a page the engine exports a `<name>Model()`
   function returning plain data (numbers, labels, flags, action objects), for example
   `vWeekModel()`, `mentorHomeModel()`, `rehearsalModel()`. For each control it exports an
   `act<Name>()` function that mutates the state and calls `save()` or `touch()`, for example
   `actLift`, `actAccept`, `actStartPlay`. Components render models and call actions.
4. **Action objects.** Where engine data carries a button (a coach insight, an alert), the
   button is a plain object such as `{act: 'go', v: 'train', to: 'k-squat'}` or
   `{act: 'plan', id: 'sleep'}`. Views run it with `runAct()` from `components/peak/Shared.jsx`.
5. **Markup in engine text.** Short engine strings may contain `<b>`, `<i>` or
   `<span class>`; they are rendered with `<Rich html={…}/>`. Anything the user typed that goes
   into such a string must pass through `esc()`, and so must text that came from Claude. The
   Mentor's replies are rendered as plain text (`chat.js` turns them into paragraphs and lists).
6. **Import cycle.** `core.js`, the modules it imports (`char`, `run`, `people`, `water`) and the
   engine modules import each other. That is safe only because nothing calls across the cycle
   while a module is being evaluated. So: no top-level code in a module under `src/peak/` may call
   a function from, or read a constant defined in, another module of the cycle (in particular
   `core.js`'s `LIFE`, `AREA`, `H`, `GROUPS`, `TONE`, `VLABEL`). Use them inside functions.
   A few modules are kept below the cycle and are always safe at top level:
   - `util.js` and `store.js`, which import nothing from the rest except `engine/person.js` and
     `engine/areas/base.js`; that is why state-shape tables such as `FIELDS` and `SLOTS` live in
     `store.js`;
   - `engine/areas/base.js` (the area registry) and `engine/bounds.js`, which import nothing;
   - `engine/person.js`, which imports `util.js` and `areas/base.js` only (`store.js` calls
     `normEngine()` and `policyOf()` from it during `normalize()`);
   - `engine/clock.js`, `engine/areas/kit.js` and `engine/areas/plays8.js`, which import only
     modules from this list.
   `store.test.js` loads every module first in turn to keep this true.
7. **Platform access goes through `lib/`.** Claude is `getAI()` from `lib/ai.js`; dictation is
   `getDictation()` from `lib/dictation.js`. Both resolve to `null` when unavailable, and every
   caller handles that.
8. **The engine's rules.** Everything that changes the person, the draft or the live definition
   goes through `engine/commands.js`; areas register themselves; rehearsal never changes a goal;
   the Mentor's tools cannot accept a change. These are described below and in
   [CONTRIBUTING.md](../CONTRIBUTING.md).

## The engine (`frontend/src/peak/engine/`)

One person, one definition, one door. The engine holds a model of the person
(`state.engine.person`), a **definition** of how their days, weeks and training go (the
"config"), and the history of every change to it. A definition is built by the planner,
rehearsed in simulation, and only then goes live; while it is live it is projected onto the
fields the older modules read, and changed only through commands.

```
person ──setPerson──► draft() ──► rehearse() ──► goLive() ──► live ──► project()
                       (status 'rehearsal')       (refused while a 'block' flag stands)
live: propose ──► accept / decline;  accepted ──► revert;  edit = propose + accept (source 'you')
      replan() files the planner's differences as proposals;  review() files up to three;  stop()
```

### Module map

| Module | Holds |
| --- | --- |
| `bounds.js` | `PLAN_BOUNDS`: every limit the planner and the schema's checks use. Imports nothing. |
| `person.js` | The person model (`normProfile` = `normPerson`, `profileMissing`, `profileFromState`, the answer vocabularies, `PROFILE_BOUNDS`), the stored shape of `state.engine` and `state.mentor` (`normEngine`, `engineFromMentor`, `normMentor`, `ENGINE_BOUNDS`) and the policy (`POLICY_BOUNDS`, `policyDefaults`, `normPolicy`, `policyOf`). |
| `plan.js` | The planner: `buildPlan(person)` → food, sleep, train, day, identity, layout and a reason per value. Deterministic, no Claude. Sources for every formula are in the header. |
| `program.js` | `buildProgram(train)` → a gym program for the split, goal, equipment, level and session length; `SPLITS`, `splitFor`, `sessionDays`. Ids only, no dataset. |
| `config.js` | The schema: `PATHS`, `CONFIG_GROUPS`, `checkChanges`, `getPath`, `setPath`, `settle`, `diffPaths`, `restorePaths`, `buildConfig` (plan + areas + policy), `normConfig`, `registerPaths`. The single safety gate. |
| `clock.js` | Clock arithmetic on a definition's day: `nightOf`, `tradeOn`, `mealsOf`, `focusOf`. |
| `schedule.js` | A definition laid out in time: `scheduleFor(config, person, dow, {day})`, `scheduleOn`, `weekSchedule`, `weekBudget` (the 168 hours), `areaOrder`, `KINDS`. Pure. |
| `commands.js` | The only door: `setPerson`, `draft`, `draftFromApp`, `setDraftSim`, `goLive`, `stop`, `propose`, `setChangeSim`, `accept`, `decline`, `revert`, `edit`, `editAll`, `amend`, `replan`, `noteRun`; readers `engineStatus`, `isLive`, `person`, `config`, `draftOf`; models `engineHomeModel`, `changesModel`, `definitionModel`. |
| `project.js` | `projection(config, person)` (pure) and `project()`, which writes it onto the projected fields. |
| `layout.js` | Layout as data: `TODAY_MODULES`, `SYSTEM_MODULES`, `SYSTEM_PAGES`, `MENTOR_PAGES`, `DEFAULT_LAYOUT`, `normLayout`, `layoutFor(person)`, and the "Arrange this page" actions (engine edits while live). |
| `simulate.js` | `simulate(config, person, model, opts)` (pure), `changeSim`, `readinessOf`, `isGoalPath`, `kpisOf`, `SIM_RULES`. |
| `tune.js` | Rehearsal: `tuneStep`, `tune` (pure), the `rehearse()` command, `simulateChange`, `rehearsalModel`; `REMEDIES`, `TUNE_ROUNDS`. |
| `calibrate.js` | Learning from the logs: `calibration`, `calibrate`, the `learn()` command, `observed`, `calibrationModel`, `CALIBRATE`. |
| `review.js` | The weekly engine review: `weeklyRules`, `driftOf`, `tradeReview`, `tradeExtension`, the `review()` command, `reviewModel`, `actEngineReview`. |
| `playbook.js` | `playScore`, `playbook`, `startPlay`, `stopPlay`, `waitingCost`, `playbookModel`, `areaPlaysModel`. |
| `kpi.js` | The daily KPI tracker: `kpiList`, `chosenKpis`, `kpiModel(day)`, `kpiWeekModel`, `kpiChooseModel`, `actKpis`, `actKpiToggle`. |
| `todaycard.js` | `targetsCardModel`: Today's food and step targets card, shown once there is a calorie target. |
| `tools.js` | The engine as tools for Claude: `engineTools()`, `toolsBrief()`. See [The Mentor's tools](#the-mentors-tools-enginetoolsjs). |
| `forms.js` | The editors of values that hold objects, from the `form` their path declares: `formOf`, `newRecord`, `newDraft`, `formModel`, `formValue`, `formLive`, `actForm`, `actFormClear`, `formActions`. See [Forms](#forms-formsjs). |
| `index.js` | The facade views import. It also registers the hook that simulates every new proposal (`afterPropose` → `simulateChange`). |
| `areas/` | The eighteen areas. See [Areas](#areas-engineareas). |

The modules in `peak/` that already did engine work (`adapt.js`, `cap.js`, `exp.js`, `links.js`,
`sim.js`, `twin.js`) stay where they are; some are re-exported from `index.js`, and they read
the policy or the definition where they used constants.

### The person

`state.engine.person` is `normProfile(answers)`, or `null` until the intake is first saved:

```js
{v: 1,
 body: {age, sex: 'm' | 'f' | '', cm, kg, bf},
 objectives: [id],                  // ranked, up to three: lean muscle strength fitness mind sleep mood social career
 identities: [id], who,             // up to three: athlete shredded strong intellectual builder calm social
 work: {kind: 'fixed' | 'flexible' | 'shift' | 'none', days: [dow], start, end, commute},
 training: {daysPerWeek, days: [dow], minutes, equip, level, at, avoid: [slot], injuries},
 food: {diet, meals, avoid},
 sleep: {chronotype, hours, wake},
 mind: {read, readAt, topics},
 pace: 'gentle' | 'steady' | 'hard',
 areas?: {[areaId]: {[fieldId]: value}}}   // each area's own answers (its modelDefs); absent until one is given
```

The required answers (`PROFILE_REQUIRED`) are age, sex, height, weight, at least one objective
and training days a week. There is no target weight. The person is never part of a shared plan
and goes to Claude only through the Mentor's tools.

### The definition and the schema (`config.js`)

A definition is what `buildConfig(person)` returns:

```js
{v: 1, built: 'YYYY-MM-DD',
 food:     {bmr, need, mode, pct, kcal, protein, fat, carbs, water, meals, rate},
 sleep:    {wake, bed, hours, caffeine, trade: {hours, until, play, why} | null},
 train:    {days, at, minutes, split, goal, equip, level, steps, cardio, avoid, program: null | program},
 day:      {work, focus: [{at, minutes}], read: {at, minutes} | null},
 identity: {who, rules, wont, areas, season: {name, prio}},
 areas:    {[areaId]: {on, ...that area's own values}},          all eighteen
 policy:   {deloadPct, stallSessions, adherence, newPerWeek, sleepFloor: {week, night}},
 layout:   {today, system, nav, hidden},
 why:      {[path]: 'one hedged sentence'}}
```

- **`PATHS`** lists every value that can be changed: `PATHS[path] = {label, group, hint, fmt,
  check, options?, area?, why?, form?}`. `check(value, config, person)` returns `{ok: true, value}`
  (the value normalised) or `{ok: false, why}`. Every edit, planner diff, tuning step, review
  proposal, imported plan and value returned by Claude passes through it.
- **Groups** (`CONFIG_GROUPS`): food, sleep, train, day, identity, areas, policy (shown as
  "Engine settings"), layout.
- **`checkChanges(ops, config, person)`** applies a list of `{path, to}` to a working copy in
  order, so each op is judged with the earlier ones applied, and gives a failed op one more try
  after the rest (a split and its days). It returns the passing ops, the dropped ones with their
  reasons, and the copy. It never touches the definition given.
- **`setPath`** keeps derived values in step: `settle()` recomputes `food.need`, `pct`, `rate`,
  `mode`, `carbs`, `sleep.hours` and `sleep.caffeine`; a reading block left inside the last 30
  minutes before a new bedtime moves; `identity.areas` and the eight core `areas.<id>.on`
  switches follow each other.
- **`normConfig(raw, person)`** makes a stored definition safe: a fresh draft for the person with
  every stored value that still passes its check laid over it. `commands.js config()` runs it
  once per stored object.
- **Sleep trades.** `sleep.trade` is `null` or `{hours, until, play, why}`. Its check refuses a
  trade under 18, below `policy.sleepFloor.week`, at or above the usual night, without an end
  date, or longer than 28 days. `policy.sleepFloor` defaults to 6 hours a night over a week and
  5 on one night, and cannot be set below 5 and 4 (`POLICY_BOUNDS.sleepFloor.*.hard`).
- **Policy** is the engine's own settings, changeable like any other value: deload size (5 to
  20%), stall length (2 to 5 sessions), follow-through assumed in simulation (0.5 to 1), new
  habits a week (1 to 5; default 1, 2 or 3 by pace) and the sleep floor. `policyOf(state.engine)`
  gives the live definition's policy, else the defaults, which equal the constants the app used
  before.
- **How areas register paths.** An area lists its own values in its `paths` face. When it
  registers, `config.js` (through `onArea`) adds each as `areas.<id>.<key>` in the group `areas`
  with the same wrapping as every other check. `areas.<id>.on` exists for all eighteen.
  `registerPaths(areaId, paths)` does the same by hand.

The planner's guardrails live in the checks: calories never below resting need or 1,500 kcal
(men) / 1,200 kcal (women); no deficit under 18 or at a BMI under 18.5; deficit and loss rate
capped (`PLAN_BOUNDS`); protein 1.2 to 2.2 g/kg; training ends two hours before bed; nights of 6
to 10 hours. `plan.js` lists the source of each number.

### Forms (`forms.js`)

ENGINE_PLAN section 1, rule 4: whatever the Mentor can do, a form or a button can do too. A value
that holds an object or a list of objects declares its editor as data, as `form` on its schema
entry (the planner's in `FORMS` in `config.js`; an area's beside the value in its `paths`). The
shape is the `Form` typedef in `areas/base.js`:

```js
form: {kind: 'record' | 'records',
       fields: [{id, t, kind, hint?, required?, unit?, min?, max?, step?, maxLen?, options?, def?,
                 fields?, add?, item?}],     // kind: text long number money date time choice bool days strings records
       max?, empty?, add?, none?, noneNote?, item?, propose?, proposal?(value), note?,
       def?(config, person), live?(value, config, person) → {lines?, records?}}
```

- The form only shapes the input. Its fields are the ones the path's `check` reads, with the same
  bounds; `forms.test.js` builds a record from each form's starting values and checks that the
  check accepts it and refuses it without each `required` field. Every save goes through the check.
- `min`, `max`, `def`, `options` and `hint` may be `(config, person) → value`; `formOf(path)`
  works them out for the definition in force. A number left empty is left out of the record (the
  check's own default applies); `strings` are edited as one line each.
- `editKind()` (`areas/page.js`) is `'form'` for such a path, and a list of weekdays under a key
  ending in "days" is `'days'`. `components/peak/FormEditor.jsx` draws any form in a sheet, on the
  area pages and in "Your plan" alike, with add, remove and move for a list, and the check's
  reason inline when a value is refused.
- `actForm(path, draft)` is `actDecide()` (an edit, source `you`, revertable). A form with
  `propose: true` is checked, then filed with `propose({source: 'you', …})` and simulated at once:
  that is how a sleep trade is made without Claude, and it waits on the Mentor page with its price
  and its Start button. `actFormClear(path)` saves the form's `empty` (end a trade, no admin slot).
- `live` is what the engine works out while the form is filled in: the course form shows
  `coursesWorth()` (`areas/career.js`: `worthIt` against the week and the self-investment budget);
  `note` is shown every time (the goal-path form carries `SURVIVORSHIP`, the goals form
  `STRETCH_HINT`). Taking a priced course still needs `confirmed`, asked in the words of
  `COURSE_CONFIRM` (`courses.js`), the same as the Mentor's course card.
- Forms now: `sleep.trade` (proposal), `train.cardio`, `day.focus`, `day.read`,
  `areas.health.routines`, `areas.comms.rehearse`, `areas.ai.tasks`, `areas.career.courses`,
  `areas.home.tasks`, `areas.home.admin`, `areas.direction.goals` (the intake's three fields and
  limits), `areas.direction.paths`. `formActions()` puts the three the conversation files (a
  trade, a course, a goal path) on Mentor home as buttons.

### Commands (`commands.js`)

The only way to change the person, the draft or the live definition. A command returns
`{ok: true, …}` or `{error: 'a sentence for the person'}`; it never shows anything itself.

| Command | What it does |
| --- | --- |
| `setPerson(patch)` | Merges answers into the person and normalises them. Marks a draft stale. While live, re-checks the definition against the new person (refused if it would leave a required answer empty). |
| `draft()` / `draftFromApp()` | Builds a definition from the person and holds it as the draft; status becomes `rehearsal` (a live engine stays live, the draft waits beside it). `draftFromApp` first seeds the person from what the state already knows (weight, height, sleep times, training days, Gym choices). |
| `rehearse()` (tune.js) | Learns from the logs, tunes the draft and stores the simulation, the adjustments and the readiness on it (`setDraftSim`). |
| `goLive()` | Commits the draft. Refused with no draft, a stale draft, or a `block` flag in its stored simulation. Replacing a running definition is recorded as an accepted change from the planner. Sets `state.setup` on first start. |
| `stop()` | Back to `default`: no definition. The projected fields keep their values; the app's own edits write them directly again. Person, history and runs stay. |
| `propose({source, title, why, ops})` | Files an open change after `checkChanges`; ops that fail are dropped, a change that moves nothing files nothing. Returns the id or `null`. Every proposal is then simulated (four weeks, before and after). |
| `accept(id)` | Re-checks the ops against the definition as it is now, applies the ones that pass, sets the reason beside each value, and records in `before` every path that moved, so a revert is exact. |
| `decline(id)` | Marks an open change declined; it stays in the history. |
| `revert(id)` | Puts every path an accepted change moved back. Refused when a later accepted change moved one of the same paths, or a restored value no longer passes its check. |
| `edit(path, to)` / `editAll(ops)` | The person's own change: propose and accept in one step, source `you`, all or nothing. |
| `amend(id, ops)` | Replaces the ops of an open change (the person corrects it, or confirms a course's price); re-checked and re-simulated. |
| `replan()` | Builds a fresh definition from the person as they are now and files the differences as planner proposals, one per schema group. Leaves alone: values the person set by hand that are still in force, every goal path, a sleep trade, the course and wardrobe lists, the program, and which newer areas are on. |
| `noteRun(kind, …)` | Records a run (rehearsal, change, review) in the last-ten list. |

`source` is one of `planner`, `mentor`, `review`, `you`. Everywhere the app let a person change a
field the definition now owns (Settings, the Him page, "Arrange this page", the Gym choices, the
season, area switches, an imported plan), the action calls `edit()`/`editAll()`/`propose()` while
the engine is live and writes the field directly otherwise.

### Projection (`project.js`)

While the engine is live, these fields are written only by `project()`:

| State field | From |
| --- | --- |
| `profile.bed`, `profile.wake`, `profile.kg`, `profile.cm` | `sleep.bed`, `sleep.wake`; the person's weight and height |
| `char.trainDays`, `char.trainAt` | `train.days`, `train.at` |
| `char.who`, `char.rules`, `char.wont` | `identity.who`, `identity.rules`, `identity.wont` |
| `areas` | `identity.areas` (the core eight that are on) |
| `season` (name, priorities) | `identity.season`; its start date is kept |
| `targets` | `food.kcal`, `protein`, `fat`, `carbs`, `water`, `meals`; `train.steps` |
| `gym.goal`, `gym.equip`, `gym.level`, `gym.program` | `train.goal`, `equip`, `level`; `train.program`, else `buildProgram(train)` |
| `layout` | `layout` |

`project()` is idempotent, writes a field only when it differs, never saves, and does nothing
unless the engine is live. `nums()` in `store.js` prefers `state.targets` when it holds numbers.

### Schedule and budget (`clock.js`, `schedule.js`)

- A **day** in the schedule is the waking day of one weekday: it starts at wake-up and runs 24
  hours, so the night is its last block and seven days make the 168 hours of a week.
- `scheduleFor(config, person, dow, {day})` returns that weekday's blocks
  `{id, kind, area, at: 'HH:MM' | null, minutes, fixed?, t}`. Every area contributes its own
  through its `blocks` face (work and the commute are Career's; the reading block is Focus time
  while Learning is off and Learning's once it is on). `at: null` means "anywhere free that
  day". `KINDS`: sleep, work, commute, train, meal, focus, read, routine, step.
- A running sleep trade shortens the nights up to and including its `until` date; pass `{day}`
  or `{from}` so a pure function knows the date.
- `weekBudget()` pays each day out in order: sleep first, then work, the commute and anything
  fixed, then the rest by `areaOrder()` (sleep, the areas of the person's ranked objectives, the
  areas being worked on, then the rest). A minute belongs to one block. It returns hours by area,
  hours asked, free hours, hours that did not fit (`over`) and the clashes, which are reported,
  not resolved. Focus, meals, reading and short steps inside work hours are not clashes.

### Areas (`engine/areas/`)

Eighteen areas in six groups (`docs/research/life-areas.md`):

| Group | Areas (id) |
| --- | --- |
| Body | Sleep (`sleep`) · Training (`train`) · Food (`fuel`) · Health (`health`) · Presentation (`looks`) |
| Mind | Focus (`focus`) · Mood (`mood`) |
| Edge | Learning (`learning`) · Communication (`comms`) · AI leverage (`ai`) |
| Work | Career (`career`) · Money (`money`) · Home (`home`) |
| People | People (`people`) · Community (`community`) |
| Self | Direction (`direction`) · Leisure (`leisure`) · Limits (`limits`) |

- **The registry** (`base.js`) imports nothing. It starts complete, with a blank entry for each
  of the eighteen ids, and `registerArea(def)` fills an entry in place, so it is safe to call at
  any module's top level. Unknown ids are ignored; `id`, `group` and `core` cannot be changed.
  `index.js` imports every area module (which registers itself) and re-exports the registry.
- **The eight core areas** (sleep, train, fuel, looks, focus, mood, people, limits) wrap their
  `LIFE` entries in `core.js`: `core8.js coreFaces(id)` delegates goals, coaching and steps to the
  existing code, and `plays8.js` restates the app's ranked Protocol as their plays and KPIs. Which
  core areas are on is `identity.areas`, and they keep working with the engine not started.
- **The ten newer areas** (health, learning, comms, ai, career, money, home, community,
  direction, leisure) are written against the interface, with shared helpers in `kit.js`. They
  run only on a live definition: without one their pages say to start a plan with the Mentor.
  A new definition starts each of them off. Courses are `courses.js` (shape, `courseCheck`,
  `worthIt`), stored in `areas.career.courses`.
- `page.js` turns any area into its page (`areasModel`, `areaPageModel`, `areaWeekModel`,
  `actAreaSwitch`, `actKnow`, `actDecide`), so an area that fills in the interface needs no view
  code. The phone rule is stored under Sleep and shown under Limits (`SHOWN_IN`).

**The interface.** The full typedef is at the top of `areas/base.js`. Every area has these faces
(a blank one does nothing):

| Face | What it is |
| --- | --- |
| `id`, `t`, `group`, `sub`, `core`, `built` | Identity, title, group, one line; `core` for the eight; `built` is false only for an entry never registered. |
| `model(person)` / `modelDefs` | What the engine knows about the person here. `modelDefs` declares the questions as data (`number`, `money`, `text`, `choice`, `time`, `bool`, `list`, at most 16): answers are stored in `person.areas[id]`, bounded by `person.js`, asked on the area page and the intake, and read with `known(person, id)`. Declaring `modelDefs` makes the `model` face. |
| `defaults(person)` | The area's part of a new definition: `{on, ...values}`. Each key must be one of its `paths`. For the core eight, `on` comes from the planner. |
| `paths` | Its changeable values, registered in the schema as `areas.<id>.<key>`: `{label, hint, fmt, check, options?, why?, form?}`. A value that holds objects declares its `form` ([Forms](#forms-formsjs)). |
| `blocks(def, dow, person, ctx)` | The hours it claims on a weekday. |
| `steps(def, day, ctx)` | What Today asks for on a date: `{id, at, label, do, why}`. Called only while the area is on and the engine is live. Step ids start with the area id. |
| `fields` / `fieldDefs` / `fieldEvery` | The check-in fields it logs. `fieldDefs` declares new ones (one tap, multi, or stepper), which join `FIELDS`; `fieldEvery` asks one weekly or monthly instead of daily. Asked while the area is on. |
| `done` | Step id → `{field, value, skip?}`: ticking the step writes the check-in field, and a logged value shows the step done or skipped. |
| `simulate(def, ctx)` | Its projections and what can go wrong: `{outcomes?, series?, gaps?, flags}`. Called only while the area is on. |
| `review(def, logs)` | Proposals from the person's own data, `[{title, why, ops}]`, gathered by the weekly review. |
| `plays` / `playsFor(def, person)` | What can be done here, priced (below). `playsFor` gives plays that depend on the definition (Career turns courses being weighed into plays). |
| `kpis` | Its lead measures: `{id, t, unit, from: {field} \| {step}, target(def), atMost?}`. |
| `limits` | Where the engine stops, as text shown to the person and to Claude. |

The core eight also carry `life()`, `goals()` and `coach()`, which reach their `LIFE` entries.

### Playbook (`playbook.js`)

A play is `{id, t, area, cost: {minutes, money, effort}, benefit, first, lasts, evidence,
start(def) → ops, on?, multiplier?, size?, field?, accrues?}`. `playScore()` ranks it:

```
score = 100 × size/3 × E × D × 28/(28 + first) × 300/(300 + minutes) × 100/(100 + money) × F × M
```

E is evidence (Holds up 1, Partly 0.6; anything graded lower is not ranked), D is how long it
lasts (compounds 1.25, holds 1, fades 0.75), F is effort (1, 0.85, 0.7), M is 1.5 for a play that
raises energy or attention. The weights are `PLAY_WEIGHTS`; they are judgement, stated so they
can be argued with.

`playbook()` ranks the plays of the areas that are on and staggers them by the policy's
`newPerWeek`: `now` (what is already proposed, then as many new plays as this week has room
for), `next`, `later`, plus `inPlace` and the best play of up to three areas that are off.
`startPlay(id)` files a proposal (source `planner`) when the play changes the definition, and
otherwise records it as started in `state.engine.plays` (its tracking field then joins the
check-in). `waitingCost()` is the arithmetic of a year's delay for a play that `accrues` hours or
an amount. The draft a person rehearses is built by the planner and the area defaults, not from
the playbook; the playbook is what is proposed one play at a time after that.

### KPI tracker (`kpi.js`)

Each area that is on offers its KPIs; the person keeps up to five (`areas.direction.kpis`), or by
default the first KPI of each of their top areas. `kpiModel(day)` reads each one for a day (from
a check-in field or a step, against the definition's target) as hit, miss or not logged, with the
last 14 days; it is the `kpi` card under the timeline on Today. `kpiWeekModel()` gives the last
seven days and the run still going, shown at the top of the Week page and read by the Mentor.

### Simulation, rehearsal and tuning (`simulate.js`, `tune.js`)

`simulate(config, person, model, {weeks = 12, from, base, loadOf, plays})` is pure and
deterministic. It returns the simulated first week, the budget, series (weight with a range, plan
kept, sleep, training load, KPIs, the areas' own), returns over time (with "if started a year
later"), outcomes at the horizon, first benefits inside two weeks, goal gaps, flags
`{id, level: 'block' | 'warn' | 'note', path, text, fix?}` and a readiness score. The header of
`simulate.js` lists where every number comes from: the schedule, the planner's energy formula
(plus the calibrated adjustment), `cap.js` for recovery, the program for sets, `sim.js` curves
for outcomes, and an adherence prior that falls by 0.05 for each area started beyond what the
pace allows (replaced by the person's own rates once calibrated). The newer areas' simulations
are arithmetic on the person's own numbers.

Readiness (`readinessOf`) is 100 less 8 per warning, 10 for a day with no free time, 10 when
nothing pays inside two weeks, and a point per point of expected follow-through under 80%; with a
`block` flag it is at most 40.

**Rehearsal** (`tune()`): take the flags in order (blocks first, then warnings); for each, try the
remedies in `REMEDIES` order and apply the first that passes `checkChanges` and makes the next
simulation strictly better (fewer blocks, or as many and higher readiness). One adjustment a
round, at most `TUNE_ROUNDS` (8) rounds. The remedies:

| Remedy | What it changes |
| --- | --- |
| `move` | the session to the nearest time that fits |
| `shorten` | the session, to the longest length for which a time exists |
| `drop-day` | the training days that fall on work days, with the split that fits |
| `raise-kcal` | calories toward need until the schema accepts them |
| `widen-sleep` | bedtime earlier until the night is what the person needs |
| `read` | the reading block, to end as the phone goes down (shortened if it must be) |
| `area-off` | the lowest-priority optional area that holds time is switched off |
| `phase` | the areas beyond what the pace allows start later (switched off for now) |
| `fix` | any other fix a flag carries (an area's own, ending a trade the schema refuses) |

**Goals are never tuned.** `isGoalPath(path)` is true for Direction's mission, goals, KPIs and
paths, the weekly number of career shots, and any value whose key starts with goal, target,
mission, shots, stretch or ambition. No remedy whose ops include such a path is tried, in either
direction; a flag on a goal is never more than a note; and Direction is never the area switched
off or phased. A gap between a goal and the plan is shown as arithmetic.

Every adjustment is stored on the draft with its reason and shown on the Rehearsal page. A draft
with a remaining `block` flag cannot go live. `simulateChange(id | {ops})` runs a change over
four weeks against the live definition and stores the before and after on an open proposal.

### Calibration (`calibrate.js`)

`learn()` writes `state.engine.model` from the logs. Nothing is learned from fewer than 14 logged
days. After that, over the last 28 days: per-step adherence (done ÷ answered, for a step answered
five times or more; bed, wake and training read from what was logged), the median minutes in bed
after the planned bedtime, lifting sessions logged against planned, an adjustment to energy need
from the weight trend while a deficit or surplus is planned (within ±300 kcal), and how energy and
mood the day after a short night compare with the rest (where `links.js` finds the link).
`calibrationModel()` says it in plain sentences; `observed()` is what a simulation takes from the
logs. `rehearse()` and `review()` call `learn()` first.

### Weekly review (`review.js`)

`review()` runs when the person presses its button (on the weekly review card, shown on the Week
page, or on the Rehearsal page with a plan running); nothing runs it on a schedule. It learns, simulates the live definition, measures last
week against what was simulated (`driftOf`), and files at most three proposals (source
`review`), each simulated: first ending a sleep trade that is not holding up (`tradeReview`: two
of the person's own signals below their usual level), then the rules of `weeklyRules()` (losing
too fast; too few sessions; late to bed; weight flat; reading block unused), then each on-area's
own `review` face. While the app's safety alert is up, no rule suggests eating less.
`reviewModel()` is the same picture without filing anything.

### Layout (`layout.js`)

Which cards Today shows and in what order, the sections of the System overview, and the order of
System's pages are `state.layout` (`{today, system, nav, hidden}`), a projection of the
definition's `layout`. `layoutFor(person)` brings forward what the person's objectives and
identities use; "Arrange this page" (`components/peak/mentor/Arrange.jsx`) moves and hides cards,
as engine edits while live. Locked cards (`timeline`, `close`, `score`, `overview`) cannot be
hidden, and the first of each list stays first.

## The Mentor

The Mentor is the interface to the engine. It has no powers of its own: every button is a
command, and the conversation can only read, simulate and file proposals.

| File | What it is |
| --- | --- |
| `peak/mentor/intake.js` | The intake as one page of questions (`intakeModel`, `INTAKE_SECTIONS`); answers save through `setPerson` (the mission and goals through `edit` once live); `actBuild` (draft + rehearse), `actReplan`, `actSeed` (start from what the app knows). |
| `peak/mentor/home.js` | `mentorHomeModel()`: the mission, the engine's state and readiness, what it has learned, the open proposals as cards with their simulated before and after (sleep trades and courses have their own layouts), "Plan it yourself" (`formActions()`), the plan by section, editable row by row while live (a value with a form through `FormEditor`), and the history with revert. `actAccept` (a priced course needs the person to confirm they checked the price first), `actDecline`, `actRevert`, `actPlanEdit`, `actEndTrade`, `actFloor`, `actFirstSeed`. |
| `peak/mentor/chat.js` | The conversation with Claude: `MENTOR_PROMPT`, `mentorMessage`, `mentorAsk`, `ASK_PRESETS`, `askModel`, the `actAsk…` actions. |
| `views/Mentor.jsx`, `views/MentorProfile.jsx` | Mentor home, and the intake. |
| `components/peak/mentor/` | `Ask` (the conversation box), `Proposal` (a proposal card), `PlanList` (the plan rows), `Fields` (intake controls), `KpiWeek` (the KPI week on the Week page), `MentorNav`, `Arrange`. |

The Mentor imports the engine; the engine never imports `peak/mentor/`.

**First run.** Today's setup screen offers "Set up with your Mentor" (the intake) above the quick
start form, which works as it always has. Mentor home with nothing started explains what it is
and offers Set up and, when there is history, "Start from what the app already knows". Build my
plan drafts and rehearses; the Rehearsal page has Start. Settings has an Engine section with the
status and Stop.

### The conversation (`mentor/chat.js`)

- Without Claude (`SAMPLE` is `null`) the ask box shows one line and everything else on the page
  works through forms and buttons.
- `mentorAsk(text)` checks the crisis phrases (`log.js CRISIS`) before anything is sent; on a
  match it stores the app's own crisis wording and sets the day's risk flag. Otherwise it calls
  `SAMPLE.json(mentorMessage(…), {modelTier: 'complex', cache: false, tools: engineTools(…)})`.
- The message is the instructions, the list of what can be changed (`toolsBrief()`), the
  engine's status in one line, whether web lookup is on, the last eight turns (as a record, not
  instructions), the new message (up to 1,500 characters) in a tagged block, and the reply format.
- The reply is JSON `{reply, crisis, cites}`, cleaned (`cleanReply`) and stored with the person's
  turn in `state.mentor.chat` (last 30), with the ids of proposals filed in the turn. A reply
  with `crisis: true` is replaced by the crisis wording.
- `ASK_PRESETS`: tailor my plan, reverse-engineer a goal, is this course worth it, what should I
  study, review my week, trade sleep for a deadline.
- **Web lookup.** Only a course conversation (the two course presets, or a message about a course
  or qualification, `isCourseTalk`) asks for it, and only where `GET /api/ai/limits` says `web`.
  The pages returned are kept as `cites` (https only). Without it, price, dates and accreditation
  stay in the course's `verify` list for the person.

### The Mentor's tools (`engine/tools.js`)

`engineTools({onPropose, maxProposals = 3})` returns 14 tools in the shape `lib/ai.js` runs in the
browser:

| Tool | Does |
| --- | --- |
| `get_person`, `get_definition`, `get_status`, `get_logs`, `get_playbook`, `get_kpis`, `list_options`, `lookup_guide`, `get_area` | Read the person model, the definition and reasons, the engine's status (readiness, flags, gaps, a running trade, calibration, drift, open proposals), up to 28 days of logs as numbers and ids, the playbook, the KPIs, what a path accepts, the guide, and one area (for People: first names and roles only). |
| `simulate_change` | Simulates ops over four weeks against the live definition; files nothing. |
| `propose_change` | Files a proposal through `propose()` (source `mentor`). |
| `propose_sleep_trade` | Files a sleep trade, priced first; refused below the floor. |
| `propose_course` | Files a course as "weighing" in `areas.career.courses`; a priced one needs `verify` items and an alternative. |
| `save_goal_path` | Files a reverse-engineered path for one goal in `areas.direction.paths`, with the survivorship caveat attached by the engine. |

The guarantee is structural: `tools.js` imports no command that accepts, declines, reverts,
edits, starts or stops anything (`propose` is the only writing command), at most three proposals
are filed per reply, a duplicate of an open proposal is not filed again, and every tool result is
capped at `TOOL_RESULT_MAX` (12,000 characters). `tools.test.js` pins the tool names and the
imports. Whatever text reaches the model, the most it can lead to is a proposal waiting for the
person.

## State

`fresh()` in `store.js` is the base shape:

```js
{
  v: 3, updated: 0, setup: false, started: 'YYYY-MM-DD',
  profile: {kg, cm, bed: 'HH:MM', wake: 'HH:MM'},
  char: {who, trainAt, trainDays: [1, 3, 5], rules: [{t, m, own}], wont: [...]},
  areas: ['sleep', …],            // the core areas being worked on
  goals: {}, plans: {},           // per area: chosen goal id, if-then plan
  log: {},                        // log[day] = that day's check-in fields (FIELDS in store.js)
  w: {}, waist: {}, sleep: {},    // w[day] = kg; sleep[day] = {b, w}
  lifts: {},                      // lifts[day][slot] = {ex, kg, reps, sets}; slots: squat hinge push pull press
  ex: {}, done: {}, moved: {}, dismiss: {}, week: {}, once: [],
  goal: '', reviewed: '',
  prefs: {theme: 'dark' | 'light', accent: 'lime' | …, body: 'male' | 'female'},
  gym: {},
  engine: {…},                    // below
  mentor: {chat: []},
  targets: null,                  // {kcal, protein, fat, carbs, water, steps, meals}: projected; null = derive from weight
  layout: null                    // {today, system, nav, hidden}: projected; null = the default
}
```

Features add their own keys when first used: `exps`, `season`, `notes`, `twin`, `twinRuns`,
`skin`, `claims`, `people`, `pplAI`, `money`, `cal`, `xf` and a few flags. `normalize()` keeps
unknown keys, so they survive a round trip. The comment at the top of `peak/share.js` lists every
key and says whether it is part of a shared plan.

`state.prefs` also carries `sound` (timer beeps, on unless `false`). The shell applies `theme`
and `accent` to `<html>` as `data-theme` and `data-accent`.

### `state.engine` and `state.mentor`

Bounded by `normEngine()` and `normMentor()` in `engine/person.js` (`ENGINE_BOUNDS`):

```js
state.engine = {
  v: 1,
  person,                                  // normProfile(…), or null
  status: 'default' | 'rehearsal' | 'live',
  config,                                  // the live definition; null unless status is 'live'
  draft: {config, sim, tuning: [{path, from, to, why}], readiness, stale?} | null,
  model: {n, at, adherence: {[stepId]: p}, bedDrift, trainRate, needAdj, short?: {energy?, mood?}},
  changes: [{id, at, source: 'planner' | 'mentor' | 'review' | 'you', title, why,
             ops: [{path, to}], sim: {before, after} | null,
             status: 'open' | 'accepted' | 'declined' | 'reverted',
             before?: [{path, from, why?}]}],          // last 60
  runs: [{id, at, kind: 'rehearsal' | 'change' | 'review', weeks, readiness, flags}],   // last 10
  plays?: {[playId]: 'YYYY-MM-DD'}         // plays started from the playbook that change nothing
}
state.mentor = {chat: [{role: 'you' | 'mentor', text, at, changes?: [changeId], cites?: [{url, title}]}]}   // last 30
```

A status the rest cannot support falls back on load: `live` needs a complete person and a
definition, `rehearsal` a draft. A state saved by the first Mentor build (person, plan and
proposals in `state.mentor`) is migrated by `engineFromMentor()`: its plan becomes the draft.

### `state.gym`

Owned by the Gym slice (`gymrec.js`, `workout.js`, `importer.js`); `goal`, `equip`, `level` and
`program` are projections while the engine is live:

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

The rest of the app reads lifting from `state.lifts[day][slot]` and `state.log[day].train`.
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
  model while rendering, and lays it out. Handlers call `act…()` functions or engine commands;
  pure UI toggles use React state, or a `ui.*` field plus `touch()` when the engine reads that
  field.
- Views that return a "not set up" model (`vWeekModel().setup === false`, `vSystemModel()` and
  `vSimModel()` returning `null`, with no draft or running plan on the Rehearsal page) render
  `<Setup/>`.
- Views that can be the target of `go(view, to)` call `useArrive()` once and keep the element
  ids engine actions point at (`k-<slot>`, `lifts`, `program`, `plan-<area>`, …).
- Which cards Today and the System overview render, and in what order, comes from
  `todayModules()` / `systemModules()` in `engine/layout.js`; a card with nothing to show returns
  `null`.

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
| `components/peak/ChipNav.jsx` | the row of chips that switches between a tab's pages (used by `SysNav`, `MentorNav`) |
| `components/peak/` (cross-slice) | `Setup`, `ReviewCard`, `LogForms` (`LogCard`, `SleepForm`, `WeightForm`, `LiftQuick`, `Pills`), `TargetList`, `WaterStrip`, `ExpCard`, `CalRow`, `Links` (`LinkMap`, `LinkRows`, `DrinkChain`), `Twin` (`TwinSection`), `Skin` (`SkinSection`), `People` (`PplSection`, `PplAISection`) |
| `components/peak/system/AreaParts.jsx` | the parts of an area page (what the engine knows, what has been decided, its week, plays, KPIs, limits) and `PlayCard` |
| `components/peak/FormEditor.jsx` | `FormEditor` and `openForm(path, {adding})`: the editor of any declared form; `DayChips`, `DaysSheet` |

Reuse these before writing a new control or chart.

### Styling

`index.css` is the design system and is loaded first; `styles/peak.css` holds shared Peak blocks
with a `pk-` prefix. Each slice has its own file in `styles/` with its own prefix (`td-`, `wk-`,
`sy-`, `sm-`, `ag-`, `gy-`, `wo-`, `da-`, `ar-` areas, `mn-` Mentor, `ak-` the ask box, `fm-` the form editor), imported
by the views that use it. Use the CSS variables, never literal colours, so both themes work.
Status letters used as classes: `w` on track, `l` partly, `a` act now, `s` no data, `p` accent.

## The exercise dataset and chunks

`lib/exercises-data.js` is 888 KB (1,324 exercises). It must stay out of the first chunk.

- These modules import it, directly or indirectly: `lib/exercises.js`, `lib/muscles.js`,
  `lib/exercise-sheet.jsx`, `lib/import-csv.js`, the Gym and Workout views and the components
  under `components/peak/gym/`, `components/peak/workout/` and `components/peak/data/ImportSheet.jsx`.
- Anything outside the Gym chunk reaches them with `import()` only. Examples in the code:
  `App.jsx` (`views/gym-chunk.js`), `TargetList.jsx` (`exercise-sheet.jsx`), `Settings.jsx`
  (`ImportSheet.jsx`), `lib/plan-share.js` (`exercises.js`).
- Modules that are safe anywhere because they hold ids or tables only: `peak/gymmap.js`,
  `peak/gymrec.js`, `peak/workout.js`, `peak/engine/program.js`, `lib/muscle-map.js`,
  `lib/media-src.js`. The engine's simulation counts sets per muscle only when a caller inside the
  Gym chunk passes `loadOf` from `lib/muscles.js`.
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
GET  /api/ai/limits                   { tools, maxTools, web, maxPromptBytes, images, tiers, daily }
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
  `tool_choice` (`auto` | `none`), `output_schema` and `web` (`true` | `false`). Anything else is a
  400. The model, `max_tokens`, effort and beta flags are chosen by the server from the tier.
- `validateRequest()` rebuilds the request field by field from an allowlist of block types
  (user: `text`, `image`, `tool_result`; assistant: `text`, `tool_use`, `thinking`,
  `redacted_thinking`, `fallback`, and with `web` the search blocks below). Messages must start
  and end with a user turn, so the caller cannot prefill the answer.
- Limits (`AI_LIMITS`): 24 messages, 16 tools, 640 KB of text per request, 48 KB per tool result,
  18 MB per body, up to 6 images of 2 MB each in JPEG, PNG, WebP or GIF.
- Tools are custom function schemas only and are never executed on the server. The tool loop
  runs in the browser (`lib/ai.js`): tools read local state (the Mentor's can also file a
  proposal), and their results go back as the next request, for at most six tool rounds.
- **Web search** is the one Anthropic-hosted tool, and only when the owner sets
  `AI_WEB_SEARCH=1` (`GET /api/ai/limits` reports it as `web`). The browser sends `web: true` and
  nothing else; `buildParams()` adds `{type: 'web_search_20260318', name: 'web_search',
  max_uses: 3, allowed_callers: ['direct']}` itself, and a tool in `tools` named `web_search` is a
  400. With `web` the reply's `server_tool_use` and `web_search_tool_result` blocks and the
  citations on its text are kept, rebuilt field by field, so the next tool round can send the turn
  back unchanged, and the response carries `sources: [{url, title, age?}]` (https only, at most
  20). `web` cannot be combined with `output_schema`. A turn the API pauses mid-search
  (`pause_turn`) is continued on the server, twice at most; still paused after that, the call
  answers 504.
- Budgets (`createLimiter`): per user per day, all users per day, and two concurrent calls per
  user, held in memory. A call that fails upstream is refunded.
- The response is reduced to `content`, `stop_reason` and token counts (`shapeResponse`), plus
  `sources` with `web`. Upstream errors are mapped to the client codes `rate_limited`,
  `prompt_too_large`, `unavailable` (`mapUpstreamError`).
- Prompt content is never logged.

### The browser AI client (`frontend/src/lib/ai.js`)

`getAI()` resolves to `null` (signed out, guest, no key, or server unreachable) or to
`{limits(), json(prompt, opts)}`. `json()` takes
`{modelTier, images, tools: [{name, description, inputSchema, execute}], signal, cache, schema, web, onSources}`,
shrinks images before upload, runs the tool loop, and returns the parsed JSON value. `web: true`
asks for web search where `limits().web` is true (it is dropped otherwise) and `onSources(list)`
receives the pages each reply drew on. It rejects with an `AIError` whose `code` is one of
`not_granted`, `rate_limited`, `prompt_too_large`, `images_unavailable`, `cancelled`,
`unavailable`, `invalid_json`, `refused`, `invalid_request`. The app keeps the resolved client in
`SAMPLE` (`peak/twin.js`); the shell calls `resetAI()` and `twinInit()` whenever the signed-in
user changes.

## How to add things

### A view

1. Write the model and actions in an engine module (new or existing) with tests.
2. Add `views/<Name>.jsx`: `usePeak()`, read the model, render with the shared components.
   Put slice-specific CSS in `styles/<slice>.css`.
3. Add its path to `ROUTES` and its view id to `ROUTE_ID` in `lib/nav.js`, and the `<Route>` in
   `App.jsx`. A path under `/mentor` or `/system` belongs to that tab (`tabOf`). To list it among
   a tab's pages, add it to `SYSTEM_PAGES` or `MENTOR_PAGES` in `engine/layout.js`. If it replaces
   an old path, add the old one to `REDIRECTS`.
4. If it needs the exercise dataset, load it through the Gym chunk or with `import()`.
5. Add the route to `ROUTES` in `e2e/smoke.mjs` (and a moved path to `MOVED`).

### A module in `peak/`

1. Create `peak/<name>.js`. Import what you need by name from `./core.js` (it re-exports
   `util.js`, `data.js` and `store.js`).
2. Export `…Model()` functions that return plain data and `act…()` functions that mutate
   `state` and call `save()` (or change `ui.*` and call `touch()`).
3. Keep rule 6 in mind: nothing at module top level may use `LIFE`, `AREA` and the other
   constants defined in `core.js`.
4. If it writes a field the engine projects (see [Projection](#projection-projectjs)), call
   `edit()` while `engineLive()` and write the field directly only otherwise.
5. New persisted keys: make sure they survive `normalize()` (unknown keys are kept; validate in
   your own reader), and decide whether they belong in a shared plan. If they describe what the
   person did or who they are, they do not; either way add them to the table in `share.js`.
6. Write `peak/<name>.test.js` with `seed(threeWeeks())` from `peak/testing/fixture.js`, a frozen
   clock, and concrete expected values.

### A changeable value

1. Add it to `PATHS` in `engine/config.js` (or, for an area's own value, to that area's `paths`)
   with a label, a hint that states the bounds, `fmt` and a `check` that returns the normalised
   value or a reason. Put any new limit in `bounds.js` or `POLICY_BOUNDS`.
2. Give a new definition its starting value (`plan.js`, `buildConfig`, or the area's `defaults`)
   and a reason in `why`.
3. If older code reads it, add it to `projection()` in `project.js`, or read it with
   `config()` / `policy()` where it is used.
4. Test the check at its bounds (`config.test.js`). The Mentor learns about it automatically:
   `toolsBrief()` and `list_options` are built from `PATHS`.
5. If it holds an object or a list of objects, declare its `form` beside it with exactly the
   fields and bounds its check reads ([Forms](#forms-formsjs)). `forms.test.js` checks every
   declared form against its check, and fails if a value that holds objects has no editor.

### An area

The registry holds a fixed list of eighteen ids (`LIST` in `areas/base.js`). Filling in one of
them needs only its own module; adding a nineteenth id also needs the list.

1. For a new id: add `[id, title, group, one line]` to `LIST` in `areas/base.js` (the id also
   needs an icon name in `components/Icon.jsx`, and the area-id list in the `get_area` tool's
   description in `engine/tools.js`, and the pinned lists in `areas/areas.test.js`). Consider
   `OBJ_AREAS` in `schedule.js` if an objective should rank it.
2. Create `engine/areas/<id>.js`, call `registerArea({id, ...faces})` at its top level, and import
   it from `areas/index.js`. At top level use only `registerArea` and what the modules below the
   cycle export (`base.js`, `kit.js`, `plays8.js` for `FIRST`, `person.js`, `clock.js`); anything
   from `schedule.js`, `config.js` or the rest of the engine is called inside the faces (rule 6).
3. Fill in the faces (see [Areas](#areas-engineareas)): `modelDefs` for what it asks the person,
   `defaults` and `paths` for its values (each with a `check`), `blocks` for the hours it claims,
   `steps` and `done` for Today, `fieldDefs`/`fields` for the check-in, `simulate`, `review`,
   `plays` (every fact `playOk()` needs, an honest evidence grade, `start(def)` returning ops),
   `kpis`, and `limits`. Start it `on: false`.
4. Keep goals out of reach of tuning: a value that is the person's aim should have a key starting
   with goal, target, mission, shots, stretch or ambition, or be added to `GOAL_PATHS` in
   `simulate.js`.
5. Nothing else is wired by hand: the schema, the area page, the check-in, Today's steps, the
   week budget, the playbook, the KPI list and the Mentor's tools pick it up from the registry.
6. Write `engine/areas/<id>.test.js` (see `learning.test.js` or `money.test.js`): its checks at
   the bounds, its blocks in `weekBudget`, its steps on a live definition (`startEngine()` from
   `peak/testing/fixture.js`), its review rules and plays. `areas.test.js` and
   `framework.test.js` check every registered area against the interface. Add `/area/<id>` to
   `AREAS` in `e2e/smoke.mjs`.

### An engine tool

1. Add a `tool(name, description, inputSchema, run)` entry to the list `engineTools()` returns in
   `engine/tools.js`. `run(input)` gets any input (validate it), never throws (the wrapper turns
   a fault into `{error}`), and returns compact JSON; results over `TOOL_RESULT_MAX` become an
   error, so bound your lists.
2. A tool may read the state and call read-only engine functions and `simulate`. If it files
   something, it goes through the local `file()` helper (which calls `propose()`, so the schema's
   checks, the per-reply limit and the duplicate check apply). Never import or call `accept`,
   `decline`, `revert`, `edit`, `editAll`, `amend`, `goLive`, `stop`, `setPerson`, `startPlay`,
   `setL`, `save` or `replaceState`.
3. Keep the total at or under the relay's 16 tools (`AI_LIMITS.maxTools`).
4. Update `tools.test.js` (the pinned `NAMES`, `READS` and `PROPOSE_TOOLS`), add a busy line to
   `ASK_BUSY` in `mentor/chat.js`, and mention the tool in `MENTOR_PROMPT` if Claude needs to know
   when to use it.
5. If it sends something new to Claude, update "What is sent to Claude" in the README and the
   table in SECURITY.md.

### An AI feature

1. In the engine, check `SAMPLE` (and `SAMPLE_LIMITS.tools` / `.images` / `.web` if you need
   them) and decide what the feature does without Claude: a local fallback or a "Needs Claude"
   state. Expose that as `can` in the model.
2. Build the prompt in the engine. Mark user-typed text as data inside a tag, keep it bounded
   (`slice`), and send the minimum: summaries rather than raw logs, first names rather than full
   names.
3. Call `SAMPLE.json(prompt, {modelTier, signal, cache: false, tools?, images?, web?})`. Tools are
   `{name, description, inputSchema, execute}` and run in the browser.
4. Never trust the reply: clamp every string and list before storing it (see `twinClean`,
   `skinClean`, `claimClean`, `cleanReply`). Anything that changes the plan goes through
   `propose()`.
5. Map errors to sentences (`TWIN_ERR[e.code]`, or a table like `ASK_ERR`) and provide a Stop
   control through an `AbortController`.
6. Test with a stubbed client (see `twin.test.js`, `skin.test.js`, `chat.test.js`), and in the
   browser with `open({signedIn: true, aiReply})` from `e2e/kit.mjs`.
7. If the request shape needs something the relay does not accept, change `validateRequest()`
   in `api/ai.js` and its tests; the relay is an allowlist.
8. Update "What is sent to Claude" in the README.

## Tests

| Command | What runs |
| --- | --- |
| `cd frontend && npm test` | vitest over every `*.test.js` under `src/`: `src/peak/` (including `engine/`, `engine/areas/` and `mentor/`), `src/lib/`, `src/store/useStore.test.js` |
| `cd frontend && npm run lint` | eslint over `src` (unresolved identifiers, unused imports) |
| `cd frontend && npm run build` | the production build |
| `cd api && npm test` | `node --test`: `server.test.js` (routes, sessions, invites, storage), `ai.test.js` (config, limiter, validation, web search, relay), `client.test.js` (the browser client in `frontend/src/lib/ai.js` against the real relay with a stubbed Anthropic client) |
| `cd frontend && npm run e2e` | `e2e/smoke.mjs`: Playwright loads every route with seeded state and fails on console errors, an error screen, an empty page, a wrong route or sideways overflow |

CI (`.github/workflows/test.yml`) runs lint, tests and build for the frontend, the API tests,
and a `docker build` of both images. It does not run the browser smoke test.

Engine tests freeze the clock (`vi.useFakeTimers(); vi.setSystemTime(…)`), seed a state with
`seed(threeWeeks())` or `seed(v14())`, and assert concrete numbers. `seed()` does not touch
`localStorage`. `startEngine(person)` seeds three weeks of logs and takes the engine live for the
test person `PERSON` (a draft that goes live without being rehearsed, which only tests do).
`registerFake(id)` from `testing/fakearea.js` fills one of the ten newer areas with every face, for
framework tests.

### The browser smoke run

`npm run build && npm run e2e` serves `dist/` itself; `node e2e/smoke.mjs --port 5173` uses a
running server and `--out <dir>` saves a screenshot per case. It loads every route (including all
eighteen area pages) with the seeded three-week state, dark at phone width and light at 1280 px;
a fresh state and a stubbed signed-in profile on a few routes; and checks that each old path in
`MOVED` lands on its new one.

Browser checks use `e2e/kit.mjs`:

```js
import { open, go, done } from './kit.mjs'
const { page, errors, close } = await open({
  port: 5173, route: '/system/know/claims', seed: '3weeks',   // 'fresh' | '3weeks' | a state object
  scheme: 'light', at: '08:30', dayOffset: 0,                  // theme; freeze the clock (and shift the day)
  width: 390, height: 844,                                     // viewport
  signedIn: true, aiReply: { verdict: 'Partly' },              // stub the API and Claude's answer
})
```

- `signedIn: true` stubs `/api/config`, `/api/me`, `/api/data`, `/api/ai/limits` and
  `/api/ai/messages` as a signed-in profile on a server with Claude. Without it the API answers
  as a guest would see it.
- `aiReply` is an object (sent back as Claude's JSON text) or `(requestBody, n) => object`, where
  `n` counts the calls, so a test can answer each round of a tool loop differently. A reply
  `{__tool: [{name, input}]}` answers with tool calls (`stop_reason: 'tool_use'`), which the app
  runs in the browser before the next call; this is how the Mentor's conversation is driven
  through its tools in a browser test.
- The stubbed limits do not include `web`, so web lookup is not exercised in the browser.

`node e2e/shot.mjs --port 5173 --route /mentor/week --seed 3weeks --out week.png` takes one
screenshot and prints console errors. Playwright is not listed in `package.json`; see the README.

What the tests do not cover is listed under "Known limits" in the README.
