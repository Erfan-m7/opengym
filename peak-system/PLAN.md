
## v24 — Skin check agent
- part_skin.js: up to 4 photos (front, sides, hair) + a note -> sample.json at the complex tier with tools lookup_evidence / get_skin_history / get_lifestyle (inlined when tools are unavailable). Output: skin type, 6 scored traits with deltas vs last check, AM/PM routine, products by active ingredient with evidence verdicts, lifestyle links, prescription options folded under "ask a doctor".
- Photos stay in memory only; only results saved (state.skin, last 12).
- Tests: skintest (stub), adapttest/fix24test now pin weekdays via kit dayOffset (seed shifts with it); copy trimmed so UI lint is 60/60.

## v25 — People, claims agent, water; Care removed
- part_people.js: who to see. Types of people your data calls for (training partner from missed sessions, someone a step ahead on your goal, close friend when mood is low or no in-person days, new connections when the circle is small), a circle map, ranked people with how/when tied to training days, capacity and drinking pattern; the Today step names the person and ticking it logs who; Claude plans the week (first names and roles only) with openers.
- part_claim.js: Claims is now a text box. An agent (complex tier) checks the claim with tools lookup_guide (the internal graded list) and get_my_data; verdict scale, effect size, evidence types, "for you", risk, sources to look up; "Simulate it for me" hands off to the twin. History of last 20. No Claude: closest guide match.
- Care page, help-line lists and Lifeline pill removed by request. Kept: the crisis message if a day note says he doesn't want to be here.
- part_water.js: glasses target (30 ml/kg, +2 training, +1 after 3+ drinks), pace bar on Today with a behind nudge, check-in stepper, parser ("2 litres", "six glasses", "a bottle"), water as a lever in the link engine, Food coach rule, 3 daily Google Calendar water reminders.
