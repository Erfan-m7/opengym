# Peak System

A single-page personal life system (Today / Week / You / Know) built from the owner's Peak Performance Guide.
Published as a claude.ai Artifact. `peak-system.html` is the built page.

- `src/` – page source. Build: `cd src && python3 build.py` (writes `peak-system.html` and a test harness; set `HARNESS=harness-dev.html`).
- `review-kit/` – Playwright checks (`checklist.js` 25-item UI checklist, `selfcheck.js`, `saytest.js`, `flowtest.js`, `runflow.js`, `fix24test.js`, `adapttest.js`, `uilint.js`). They expect the harness at `../peak/harness-dev.html` relative to the kit; adjust `URL` in `kit.js`.
- `research/` – design, UI-engineering and life-structure research used for the redesign.
- `PLAN.md` – staged plan and progress log.
