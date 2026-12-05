# Peak System

A personal life-system page built from the owner's Peak Performance Guide: it runs the day (Today), reviews the week (Week), shows how the parts of life connect (System) and checks claims and protocol (Know).

**Scope: UI and plan only.** This folder is a single self-contained HTML page plus its source, review scripts, research notes and plan. It has **no backend and no integration with the OpenGym server or database**. Nothing here is wired into the rest of this repository.

The page is published as a claude.ai Artifact. When it runs there, it uses only what the Artifact runtime provides:

| Runtime capability | Used for |
| --- | --- |
| `db` / `user` | Saving the user's own state (falls back to `localStorage`) |
| `sample` (Claude) | AI twin, simulations, skin check, people planner, claims checker, parsing the day note |
| `dictation` | Speaking the day note |
| `mcp` → Google Calendar `create_event` | Optional repeating reminders (training, focus, phone down, bed, water) |

Outside claude.ai every AI feature degrades to a local fallback or a "needs Claude" message; the rest works offline.

## What's in the page

- **Today** – the day as a timeline (one step open, Done/Skip), adapted to last night's sleep, drinks, stress and capacity (Recover / Steady / Push); gym session targets with double progression; water pace bar; day note and check-in.
- **Week** – scorecard, week plan, one priority, 7-day experiments with "keep it as a rule", Sunday review.
- **System** – overview panel, personal link map and keystone lever from the user's own logs, simulator (quick model + AI twin), Him (character, rules), areas: Sleep, Training, Food, Focus, Mood and stress, People (who to see), Alcohol and vices, Skin and looks (photo check).
- **Know** – Protocol (ranked habits) and Claims (type a claim; an agent grades it against the guide and the user's data).

## Layout

```
peak-system/
  peak-system.html   built page (what gets published)
  src/               source: app_a.js (core, areas, state), part_*.js (features), app_z.js (shell, events),
                     data.js (guide tables), style.css, body.html, build.py
  review-kit/        Playwright checks against a test harness, with stubbed Claude for AI features
  research/          design, UI-engineering and life-structure research behind the layout
  PLAN.md            the plan, decisions and progress log
```

## Build

```
cd src && python3 build.py                          # writes src/peak-system.html
cd src && HARNESS=harness-dev.html python3 build.py # also writes the test harness
cp src/peak-system.html .                           # the published copy
```

`build.py` optionally reads `../guide.md` (the owner's guide export, not committed) to add source links to claims.

## Review checks

Needs Node and Playwright with Chromium. The kit loads `src/harness-dev.html` (override with `PEAK_HARNESS=/path/to/harness.html`).

```
cd review-kit
node checklist.js   # 25-item UI checklist (focus, undo, tap targets, type scale, Done above tab bar, …)
node uilint.js      # words per screen, inputs, contrast, tap size, light and dark
node linktest.js    # link engine: noise finds nothing, planted links found, weekend confound rejected
node ppltest.js claimtest.js skintest.js twintest.js watertest.js   # feature tests (Claude stubbed)
```

Screenshots go to `review-kit/run/` and other local folders that are ignored.
