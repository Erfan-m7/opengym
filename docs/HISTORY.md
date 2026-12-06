# Prototype history (v14 → v25)

This file describes the prototype that preceded this app: one self-contained vanilla-JS page with no backend, versions 14 to 25 of which are logged below. Its logic and views were then ported into the React app in this repository ([ARCHITECTURE.md](ARCHITECTURE.md)).
It is kept as a record of how the product got its shape. File names in it (`review-kit/…`) are the prototype's, whose source is no longer in the tree; the research notes it cites are in [research/](research/). Two things it describes work differently here: Claude is reached through this server's relay, and the calendar events leave as an `.ics` file instead of going through a Google Calendar connector.

The prototype was UI and plan only: a single published page, no backend, no openGym server integration.
Rule throughout: publish only with every review check green; hedged, non-causal wording for anything learned from the user's own data.

## Phase 1: restructure (v14 → v18)
Inputs: research/design-patterns.md, research/ui-engineering.md, research/structure.md.

- **Stage 0** – fixture (review-kit/fixture-v14.json), 25-item checklist (review-kit/checklist.js).
- **Stage 1** (no visual change) – keyed DOM morph render (keeps focus, open folds, input values), focus after tick, toast as a persistent live region with 8 s undo, contrast fixes, scroll padding above the tab bar.
- **Stage 2** – tokens (type, space, radius, elevation, motion), CSS consolidation.
- **Stage 3** – Today: status strip, timeline with the current step open (Done full width, Skip as text), adjustments inline with reasons, training targets from the morning, one close-the-day box, Done above the tab bar at 390×844 at all times of day.
- **Stage 4** – tabs Today / Week / System / Know; areas grouped Body / Mind / Life; People area added.
- **Stage 5** – Week: scorecard, week plan from patterns with one-tap confirm, Sunday review.
- Two review rounds (design critic + first-time user), fixes applied, then stopped at the round cap.

## Phase 2: interconnected and personal (v19 → v23)
- **How you work** – link map from the user's logs (sleep, bedtime, drinks the night before, late caffeine, daylight, training, people, phone, stress, protein, water → energy, mood, sleep). Weekday/weekend stratified, ≥5 days a side, shown at t ≥ 2, keystone at t ≥ 3 with hysteresis; pooled fallback only for harmful levers, labelled "early sign".
- **Daily capacity** – Recover / Steady / Push from sleep, morning energy, drinks, stress and training streak; changes the day (easier session, earlier bed, caffeine by noon, or a push target).
- **Experiments** – 7-day self-trials matched to the keystone; adherence checked before a verdict; "Keep it" adds a rule to Him.
- **Calendar** – repeating Google Calendar events through the connector (training, focus, phone down, bed).
- **System overview** – adopted the "Life System" reference: dark panel, human system, rhythm, experiments.
- **Gym program** – A/B full body, double progression from body weight, stall = same kg 3 sessions with no rep gain → 10% deload keeping reps; Recover drops a set, Push adds a rep.
- **Simulator** – quick model with research ranges, then the AI twin: built from the user's own posts or exports, only the profile saved; "simulate anything" gives a timeline, metric ranges and knock-on effects.
- **Visual pass** – same information with far less text (if→then plans, range bars, ripple diagram, rings, folded explanations).

## Phase 3: agents and life coverage (v24 → v25)
- **Skin check** – up to 4 photos and a note; Claude reads them with sleep, drink and food data and the graded guide (tools: lookup_evidence, get_skin_history, get_lifestyle). Scores tracked over checks, AM/PM routine, products by active ingredient and strength, prescription options only as "ask a doctor". Photos never saved.
- **People: who to see** – types of people the user's data calls for (training partner from missed sessions, someone a step ahead on the goal, close friend when mood is low, new connections when the circle is small), a circle map, ranked people with how and when, the Today step names the person, and Claude plans the week with opener messages (first names and roles only).
- **Claims** – a text box instead of a fixed list. An agent grades the claim (tools: lookup_guide, get_my_data): verdict scale, effect size, evidence types, "for you", risk, sources to look up, and a hand-off to the simulator.
- **Water** – target from weight (≈30 ml/kg, +2 glasses on training days, +1 after 3+ drinks), pace bar and nudge on Today, check-in, day-note parsing, a lever in the link engine, a coach rule and three daily calendar reminders.
- **Removed by request** – the Care page, help-line lists and the Lifeline button. Kept: a crisis message if a day note says the user doesn't want to be here.

## Not verified
- AI features are tested with a stubbed Claude only; no real model run yet.
- Google Calendar event creation has never been run for real (it would create events).

## Backlog
- Monthly look-back ritual.
- Less text on Protocol and on the Sleep and Food area pages.
- Editable lift rows on the training card.
