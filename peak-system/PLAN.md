# Peak restructure plan (staged; publish + all suites green between stages)
Inputs: research/design-patterns.md, research/ui-engineering.md, research/structure.md. Backup of v14 source: backup-v14/.

Stage 0: backup, fixture (review-kit/fixture-v14.json), checklist script (review-kit/checklist.js), PLAN.md.
Stage 1 (no visual/IA change): DOM morph render (patch not rebuild; keep focus, details open, input values; skip alert re-insert), focus after tick, toast as persistent live region w/ 8s undo, pause on hover/focus, Esc; contrast (--edge, focus-inverse); scroll-padding-bottom; neutral score ring.
Stage 2: tokens (type/space/radius/elevation/motion) + CSS consolidation; screenshots before/after.
Stage 3: Today layout: status strip, timeline with the current step expanded inline (Done full-width, Skip text), adjustments inline+visible with reasons, training targets visible from morning, close-the-day stays ONE box (evening), Done above tab bar at 390x844 at all pinned times.
Stage 4: tabs Today / Week / You / Know. You = Character (his day, rules, won't — first-class) + areas grouped Body/Mind/Life. Know = Library + Care, helplines one tap. Areas: sleep, train(+movement), fuel(Food and body, absorbs looks fields/rules), limits, mood(Mood and stress), focus(Focus and work), people(new, social moves here), money: Week step only (no area read). Additive migration: looks->fuel in state.areas, old routes map to new. Sweep hard-coded ids.
Stage 5: Week tab: scorecard grid (area x day), week plan prefilled from patterns w/ one-tap confirm, Sunday review (existing), do-once checkups.
Stop rule: checklist passes; suites green; per-complaint checks (train-heavy, tracker, text-heavy, too many inputs, logging-first); 2 fresh reviewers find no blocking issue. Max 2 review rounds.
User wins over reports: Character first-class; adaptations visible; targets visible from morning; one describe box; work/money light, tagged Added.
Patching rule: never mix in-memory s edits with sub()/repl_fn in one script.

## Progress
- Stage 0 done. Stage 1+2+3 done, published v15 (checklist 25/25, suites green, lint 46/52).
- Next: Stage 4 (tabs Today/Week/You/Know; areas people; looks->fuel merge), Stage 5 (Week).
- Stage 4+5 done, published v16 (tabs Today/Week/You/Know, People area, Week scorecard+plan+priority+money, Know nav w/ Lifeline). Checklist 25/25, suites green, lint 52-54/60 (density only).
- Review round 1 running (design critic + first-time user). Do NOT rebuild harness-dev.html until they report.
- Round 1 fixes applied, published v17 (checklist 25/25, suites green, lint 52/60). Round 2 reviewers running; don't rebuild harness-dev until they report.
- Round 2 fixes applied, published v18. Checklist 25/25, suites green. Stopped at the 2-round cap.

# PHASE 2 (user: "continue 5h; interconnected; optimal for me as an individual; not cluttered")
Started 2026-12-02. Published baseline v18. Backup: backup-v18/.
Features (priority order):
 F1 "How you work" (You > Patterns): personal link map from his own logs (sleep h, bedtime, energy, mood, stress, drinks prev night, late caffeine, daylight, training, people, phone). Effect = mean diff hi/lo days, >=5 per side, hedged wording ("goes with"), n shown. SVG node graph + ranked levers + KEYSTONE lever (largest summed effect on energy/mood/sleep). Keystone feeds Today "For today" + experiment suggestion.
 F2 Daily capacity (Push/Steady/Recover) from last night sleep vs need, morning energy (1-tap chips in cur card while energy unset in morning), drinks last night, stress yesterday, consecutive training days. Mode chip in Today header (reason on tap). Mode changes plan via adapt: Recover = easier session, 45-min focus, caf by noon, bed -30; Push = PR attempt / 2 focus blocks. Replaces/absorbs short-night rule.
 F3 Experiments (Week tab): 7-day n-of-1 trials (cafnoon, phoneout, morninglight, lunchwalk, weekdaydry, inperson2, earlybed). Suggest one matched to keystone/weak link. Changes the plan while running (tagged step). Result vs 14-day baseline with n; "Keep it" adds a rule to Him (Character loop).
 F4 Calendar export .ics via downloads capability (declare capabilities incl. downloads:true; keep db,user,sample,dictation). Weekly training, weekday focus, daily phone down + in bed.
 F5 Polish/clutter + review rounds (fresh design + user agents), checklist 25/25, suites green.
Constraints: additive state (state.exp, state.capacity none needed), never mix in-memory s with sub(); Today must stay uncluttered (mode = a chip, not a section); hedged non-causal wording; publish between features.
- Phase 2: F1-F4 + reference theme + System overview done; published v19 (caps db,dictation,sample,user,mcp GoogleCalendar create_event). Pushed 0bf58ca. Review round P2 uses frozen/ copy.
- User asked (mid-phase): simulator + gym program. DONE in source: part_gym.js (A/B program, double progression, starts from BW, recover -1 set, push +1 rep, Training page "Your program"), part_sim.js (System > Simulate: scenarios, horizon, tiles, chart, supplement verdicts, Try-for-7-days). Evening mood tap in Close the day. System review fixes (map hidden when empty, daily sparkline, momentum weeks, sleep axis, status colours, exp table under human system, underline tabs, dark panel border).
- P2 user review TODO (in order): (1) day-0 empty when setup before wake [dayRun from]; (2) ONE bedtime: single final bed note with reasons, clamp, Him warning uses template, Week row from tonight's plan; (3) pooled fallback for harmful levers (dry/caf/phone/calm) flagged early sign; (4) experiment adherence -> 'inconclusive, followed X of Y'; (5) keystone hysteresis + dedupe identical link rows; (6) Today: props to Week only, For today max 3 rows; Focus score needs blocks; Week grid row 'Steps'->'Plan'; Week extras (one-offs, calendar, money) into one 'More' fold; System panel experiments -> count only; (7) tonight->tomorrow chain on drinks step from links. Later: monthly look-back, people loop.
- v20 published: gym program, simulator, P2 user-review fixes (pre-wake setup, single bedtime, pooled harmful links, adherence, keystone hysteresis, Today trims, Week More fold), Since-you-started. Checklist 25/25, suites green, linktest ok. Remaining ideas: people loop (who you haven't seen), monthly review ritual, editable lift rows on Train card.
- v21: final-review fixes (stall definition = same kg 3 sessions no rep gain; stall reset keeps reps; program card flips after done; log different numbers / edit lifts; Sleep shows tonight; simulator honesty; movement pattern penalty). Checklist 25/25, all suites green, linktest 8/8 noise none, 3/3 planted, 3/3 confound none.
- v22: AI twin (part_twin.js): build profile from pasted text/exports/screenshots via sample.json (complex), only profile saved; Simulate anything for you -> timeline/metrics/ripple/derailers/plan; unsafe guard; caps sample images:true. NEXT (user): platform is text heavy -> visual pass showing same info.
- v23: visual pass 1 (when->then plans, range bars, ripple flow diagram, adherence ring, timeline icons, domain bars, folded explanations, folded second session). Simulate 369->241 words, System 282->244, Train 234->181. Remaining heavy: Claims/Protocol lists, Sleep/Food area pages, Care.
