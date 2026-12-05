
## v24 — Skin check agent
- part_skin.js: up to 4 photos (front, sides, hair) + a note -> sample.json at the complex tier with tools lookup_evidence / get_skin_history / get_lifestyle (inlined when tools are unavailable). Output: skin type, 6 scored traits with deltas vs last check, AM/PM routine, products by active ingredient with evidence verdicts, lifestyle links, prescription options folded under "ask a doctor".
- Photos stay in memory only; only results saved (state.skin, last 12).
- Tests: skintest (stub), adapttest/fix24test now pin weekdays via kit dayOffset (seed shifts with it); copy trimmed so UI lint is 60/60.
