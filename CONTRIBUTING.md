# Contributing to Peak System

Peak System is small and dependency-light on purpose: easy to read, easy to self-host. Changes
that keep it that way are welcome.

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. It describes the layout, the rules the
code follows and how to add a view, an engine module or an AI feature.

## Project layout

```
frontend/  React + Vite app. src/peak is the engine (state and all product logic),
           src/views and src/components render it, src/lib holds browser helpers.
api/       Node API with no framework: passkeys, sessions, per-user state, the Claude relay.
web/       Dockerfile (builds the frontend, serves it with nginx) and nginx.conf.
scripts/   fetch-media.sh.
docs/      architecture, self-hosting, prototype history and research notes.
media/     exercise images and GIFs (gitignored, fetched at runtime).
data/      runtime data (gitignored).
```

## Running for development

```bash
# API on :3000 (ORIGIN lets passkeys work against the Vite dev server)
cd api && npm i && ORIGIN=http://localhost:5173 DATA_DIR=./data node server.js

# frontend with hot reload on :5173
cd frontend && npm i && npm run dev
```

Guest mode ("Continue without an account") needs no API. Exercise media comes from a CDN in
development (`frontend/.env.development`). To run the whole thing as it is deployed:
`cp .env.example .env && docker compose up -d --build`, then <http://localhost:8080>.

## Before you open a pull request

```bash
cd frontend && npm run lint && npm test && npm run build
cd api && npm test
```

CI runs the same commands and builds both Docker images. If you changed a view, also run the
browser smoke test (`npm run build && npm run e2e` in `frontend/`; it needs Playwright with
Chromium, see the README) and look at the page at phone width in both themes.

## Guidelines

- **Logic goes in the engine, with a test.** Anything that decides a number, a threshold, a
  wording or what happens next belongs in `frontend/src/peak/` as a `…Model()` or `act…()`
  function, with a test beside it that asserts concrete values. Components render models and
  call actions; they do not derive anything.
- **No DOM in the engine.** See the rules in the architecture document, including the note on
  the import cycle around `core.js`.
- **Behaviour of ported logic is deliberate.** Thresholds, rounding and product copy in the
  engine came from many review rounds of the prototype. Change them on purpose, say why, and
  update the tests.
- **Reuse before writing.** Controls, charts, sheets and icons already exist in
  `src/components/`. Use CSS variables so both themes work.
- **Keep the exercise dataset out of the first chunk.** Anything that imports
  `lib/exercises.js` is loaded with `import()`.
- **Keep it dependency-light.** The frontend's runtime dependencies are React, React Router and
  Zustand. The API has two: `@simplewebauthn/server` and `@anthropic-ai/sdk`. A new dependency
  needs a good reason.
- **The AI relay is an allowlist.** Do not widen what `api/ai.js` accepts or forwards without a
  test and a reason. Never log prompt content. When a feature sends something new to Claude,
  update "What is sent to Claude" in the README.
- **Health wording.** Text learned from the user's own data is hedged and non-causal ("goes
  with", not "causes"). The app does not diagnose; AI prompts route anything prescription-only
  to "ask a doctor".
- **Don't commit** `media/`, `data/` or `.env`.

## Reporting bugs and asking questions

Open an [issue](https://github.com/Erfan-m7/peak-system/issues) with what you did, what you expected,
what happened, and your browser and OS. For sign-in problems include your `RP_ID` and `ORIGIN`
(never the contents of `data/`); most of them are an origin mismatch. For anything
security-related, follow [SECURITY.md](SECURITY.md) instead.

## Licence

By contributing you agree that your work is licensed under the project's
[GNU AGPL v3.0](LICENSE).
