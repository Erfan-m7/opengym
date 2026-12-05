# Peak System: from working to production-grade

> Written for the vanilla-JS prototype that preceded this app (see [../HISTORY.md](../HISTORY.md)). File names, paths and screenshots mentioned here are the prototype's, not this repository's.

Research and review notes. Scope: `peak/style.css`, `peak/part_run.js`, `peak/part_vis.js`, `peak/app_z.js`, `peak/body.html`, `peak/build.py`, and the screenshots in `review-kit/run/`. No app files were edited.

## How to read the sources

Each value or claim carries one of four tags:

- **[fetched]**: I read the primary source text myself. These were GitHub-hosted spec sources, the only host that resolved in this session.
- **[search]**: the value comes from a web-search result snippet of the named page. I could not open the page itself.
- **[convention]**: standard practice, or a value I chose. No source text backs it here.
- **[measured]**: I measured it on this app with `contrast.py` or a read-only Playwright probe, using the `review-kit/kit.js` fixture `{seed:'3weeks', at:'07:40'}` at 390×844.

**Blocked hosts.** The session's network did not resolve these, so none of their text was read directly: m3.material.io, www.w3.org, web.dev, design-system.service.gov.uk, joshwcomeau.com, inclusive-components.design, vercel.com and unpkg.com. Apple HIG, Linear, Every Layout and Refactoring UI were reached only through search snippets. To verify the [search] items, allow those hosts in the environment's network settings.

Requested but **not covered** in depth, because the pages were unreachable: Apple HIG layout, typography and feedback pages; GOV.UK form and error-message components; Every Layout's modular-scale and measure rudiments. The guidance on those topics here is [convention].

Primary sources read in full:

- M3 motion tokens: https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md
- M3 state, typescale, shape and elevation tokens: https://github.com/material-components/material-web/tree/main/tokens/versions/v0_192 (`_md-sys-state.scss`, `_md-sys-typescale.scss`, `_md-sys-shape.scss`, `_md-sys-elevation.scss`)
- M3 Snackbar (Android): https://github.com/material-components/material-components-android/blob/master/docs/components/Snackbar.md
- WCAG 2.2 Understanding docs (source on GitHub):
  - https://github.com/w3c/wcag/blob/main/understanding/22/target-size-minimum.html
  - https://github.com/w3c/wcag/blob/main/understanding/22/focus-appearance.html
  - https://github.com/w3c/wcag/blob/main/understanding/22/focus-not-obscured-minimum.html
  - https://github.com/w3c/wcag/blob/main/understanding/21/non-text-contrast.html
  - https://github.com/w3c/wcag/blob/main/understanding/20/timing-adjustable.html
- GOV.UK Frontend measurements: https://github.com/alphagov/govuk-frontend/blob/main/packages/govuk-frontend/src/govuk/settings/_measurements.scss

---

## 0. What the code tells me today

These are the facts the recommendations rest on.

| Area | Today | Evidence |
|---|---|---|
| Font sizes | 14 distinct sizes: .6875, .75, .8125, .875, .9375, 1, 1.0625, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75, 2rem | grep of `style.css` [measured] |
| Font weights | 400, 500, 600, 650, 700. 600 is used 67 times. | [measured] |
| Spacing values | 17 distinct px values, including 3, 5, 7, 10, 11, 14 and 18 | [measured] |
| Radius | `--r-xs` and `--r-sm` are both 8px, so the scale has only 2 real steps | `style.css` :root |
| Elevation | None. All surfaces are flat with 1px `--line` borders, and `box-shadow` is used only for rings. | `style.css` |
| Motion | Hard-coded `.1s`, `.15s` and `.2s` with the default `ease`. No tokens. The reduced-motion rule kills *all* transitions with `*{transition:none!important}`. | `style.css` |
| Control boundary | `--edge` measures 2.29:1 on `--surface` in light and 2.19:1 in dark. It draws the unticked `.chk::before`, `.inp`, `.stepper`, `.c` and `.icb`. WCAG 1.4.11 needs 3:1. | [measured] |
| Toast focus ring | `.tbtn:focus-visible` draws accent on ink: 2.30:1 in light, 2.06:1 in dark. | [measured] |
| Rendering | Every tick, and a 60-second `setInterval`, rebuilds `#view.innerHTML`. Nodes are replaced, not patched. | `app_z.js render()` |
| Tick effect on layout | At 07:40, ticking the *later* step "Focus block" replaced the "Now: Breakfast" hero with "Next: Lunch". Every section below moved up 26px, and Breakfast fell into the collapsed "Earlier today" group. The `layout-shift` PerformanceObserver reported **nothing**, because replaced nodes are new nodes and CLS does not see them. | [measured]: probe; `part_run.js dayRun()` `stale` rule |
| Focus after tick | **Focus is lost to `<body>`** when you press the hero's Done, and when you tick a row inside an opened "Earlier today" group. In both cases the step moves into the *closed* "Done or skipped" `<details>`. `focusBack()` finds the button there, so the `.now .btn` fallback never runs, but `.focus()` on a hidden element silently does nothing. Focus is only kept when the ticked row stays visible (for example, the first row of "Your day"). | [measured]: `probe2.js`; `app_z.js` `a === "tick"` branch |
| iOS zoom | `select.inp{font-size:.9375rem}` is 15px. iOS Safari zooms into any field below 16px. | `style.css` [convention] |
| Hierarchy | The page `h1` (date) and the hero `h2` are both 1.5rem on mobile, so the most important card does not out-rank the date. | `style.css` h1 @860px, `.now h2` |
| Live region | `#toast` has `role=status`, but `hidden` is toggled on it, so it leaves the accessibility tree between messages. | `body.html`, `toastU()` |

---

## 1. Token spec (paste over the `:root` block)

The existing names are kept (`--bg`, `--surface`, `--sunk`, `--line`, `--ink`, `--ink2`, `--ink3`, `--edge`, `--accent`, `--ok`, `--mid`, `--bad`, `--no` and their `-soft` variants), so current selectors keep working. New tokens are additive.

```css
:root{
  /* ---------- colour: neutrals (unchanged except --edge) ---------- */
  --bg:#F2F4F7; --surface:#FFFFFF; --sunk:#E9ECF1; --line:#D9DEE6;
  --surface-raised:#FFFFFF;            /* light mode raises with shadow, not tone */
  --ink:#131A26; --ink2:#465163; --ink3:#596476;
  --edge:#768190;                      /* was #A3ACBA (2.29:1). Now 3.95 on surface, 3.59 on bg, 3.34 on sunk, 3.26 on accent-soft */
  /* ---------- colour: brand + status ---------- */
  --accent:#1F46C8; --accent-ink:#FFFFFF; --accent-soft:#E3E9FB;
  --ok:#0F7A4D; --ok-soft:#DDF2E6; --mid:#8A5A00; --mid-soft:#FBEFD2;
  --bad:#B3261E; --bad-soft:#FBE3E1; --no:#566072; --no-soft:#E6E9EE;
  /* semantic aliases: components use these, never the raw ones */
  --success:var(--ok); --warning:var(--mid); --danger:var(--bad); --info:var(--accent);
  --progress:var(--accent);            /* in-progress rings/bars: neutral, not judgemental */
  --inverse-surface:var(--ink); --on-inverse:var(--bg);  /* toast */
  --focus:var(--accent);               /* 7.59:1 on surface, 6.25:1 on accent-soft */
  --focus-inverse:#9DB8FF;             /* 8.92:1 on --inverse-surface */
  --scrim:rgb(13 17 23 / .4);

  /* ---------- type ---------- */
  --display:"Bricolage Grotesque","Avenir Next","Segoe UI",system-ui,sans-serif;
  --body:"Instrument Sans","Segoe UI",system-ui,-apple-system,sans-serif;
  /*            size      / line-height  weight  tracking */
  --t-display: 650 2rem/2.25rem var(--display);       /* 32/36  big numerals (.big, .fn) */
  --t-h1:      650 1.75rem/2.125rem var(--display);   /* 28/34  page title, desktop */
  --t-h1-sm:   650 1.5rem/1.875rem var(--display);    /* 24/30  page title, ≤860px */
  --t-title-lg:600 1.375rem/1.75rem var(--display);   /* 22/28  hero card title */
  --t-title:   600 1.125rem/1.5rem var(--display);    /* 18/24  section h2, tile name */
  --t-body:    400 1rem/1.5rem var(--body);           /* 16/24  body, buttons (600), inputs */
  --t-body-sm: 400 .875rem/1.25rem var(--body);       /* 14/20  secondary copy, "Why" text */
  --t-label:   600 .875rem/1.25rem var(--body);       /* 14/20  chips, pills, small buttons */
  --t-caption: 500 .8125rem/1.125rem var(--body);     /* 13/18  times, meta, .tiny */
  --t-overline:600 .75rem/1rem var(--body);           /* 12/16  eyebrow, uppercase, +.06em */
  --t-tab:     500 .6875rem/1rem var(--body);         /* 11/16  bottom-tab label ONLY */
  --track-display:-.02em; --track-title:-.01em; --track-overline:.06em;

  /* ---------- space (4-based; steps widen as they grow) ---------- */
  --s-0:2px; --s-1:4px; --s-1h:6px; --s-2:8px; --s-3:12px; --s-4:16px;
  --s-5:20px; --s-6:24px; --s-8:32px; --s-10:40px; --s-12:48px; --s-16:64px;
  --pad-card:var(--s-4); --pad-row-y:var(--s-3); --gap-section:var(--s-8); --gap-stack:var(--s-3);

  /* ---------- radius ---------- */
  --r-xs:4px; --r-sm:8px; --r:12px; --r-lg:16px; --r-full:999px;
  /* nested rule: inner radius = outer radius - padding (min 4px) */

  /* ---------- elevation (light): layered, hue-matched to --bg ---------- */
  --sh:220 30% 25%;
  --e0:none;
  --e1:0 1px 1px hsl(var(--sh)/.05),0 1px 3px hsl(var(--sh)/.06);
  --e2:0 1px 1px hsl(var(--sh)/.04),0 2px 4px hsl(var(--sh)/.05),0 6px 16px hsl(var(--sh)/.07);
  --e3:0 1px 2px hsl(var(--sh)/.05),0 4px 8px hsl(var(--sh)/.06),0 12px 24px hsl(var(--sh)/.08),0 24px 48px hsl(var(--sh)/.08);
  --e-up:0 -1px 0 var(--line),0 -6px 16px hsl(var(--sh)/.05); /* bottom tab bar */

  /* ---------- motion ---------- */
  --dur-1:100ms;  /* press, hover state layer */
  --dur-2:150ms;  /* colour/border changes, exits */
  --dur-3:200ms;  /* check fill, chevron rotate */
  --dur-4:250ms;  /* toast enter, ring sweep start */
  --dur-5:300ms;  /* hero swap, disclosure height */
  --dur-6:500ms;  /* score ring sweep */
  --ease-standard:cubic-bezier(.2,0,0,1);
  --ease-enter:cubic-bezier(.05,.7,.1,1);
  --ease-exit:cubic-bezier(.3,0,.8,.15);
  --ease-pop:cubic-bezier(.34,1.56,.64,1);   /* small overshoot for the check */

  /* ---------- state layers (opacity of currentColor / on-colour) ---------- */
  --sl-hover:8%; --sl-focus:12%; --sl-pressed:12%; --sl-dragged:16%;
  --disabled-content:.38; --disabled-container:.12;
  --focus-w:2px; --focus-off:2px;
  --tabbar-h:64px;
}
/* dark: repeat the block under both selectors already used in style.css */
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#0D1117; --surface:#151B24; --sunk:#1C2430; --line:#2A3443; --surface-raised:#1B2330;
  --ink:#E9EDF4; --ink2:#AEB8C7; --ink3:#8E99AA; --edge:#6E7B90;
  --accent:#78A6FF; --accent-ink:#08111F; --accent-soft:#16294A;
  --ok:#5FD39A; --ok-soft:#12301F; --mid:#F0BE5A; --mid-soft:#33270B;
  --no:#A3ADBD; --no-soft:#222B38; --bad:#FF8A80; --bad-soft:#3A1614;
  --focus-inverse:#1F46C8; --sh:220 60% 2%;
  --e1:0 1px 2px hsl(var(--sh)/.5);
  --e2:0 1px 2px hsl(var(--sh)/.5),0 4px 12px hsl(var(--sh)/.4),inset 0 1px 0 rgb(255 255 255/.04);
  --e3:0 2px 4px hsl(var(--sh)/.5),0 12px 32px hsl(var(--sh)/.5),inset 0 1px 0 rgb(255 255 255/.05);
  --e-up:0 -1px 0 var(--line);
  color-scheme:dark}}
:root[data-theme="dark"]{   /* identical to the media block above; keep the two in sync */
  --bg:#0D1117; --surface:#151B24; --sunk:#1C2430; --line:#2A3443;
  --surface-raised:#1B2330;            /* dark raises with tone: ink 13.45:1, ink3 5.48:1 on it */
  --ink:#E9EDF4; --ink2:#AEB8C7; --ink3:#8E99AA;
  --edge:#6E7B90;                      /* was #465265 (2.19:1). Now 4.03 surface, 4.41 bg, 3.64 sunk, 3.38 accent-soft */
  --accent:#78A6FF; --accent-ink:#08111F; --accent-soft:#16294A;
  --ok:#5FD39A; --ok-soft:#12301F; --mid:#F0BE5A; --mid-soft:#33270B;
  --no:#A3ADBD; --no-soft:#222B38; --bad:#FF8A80; --bad-soft:#3A1614;
  --focus-inverse:#1F46C8;             /* 6.46:1 on the light toast */
  --sh:220 60% 2%;
  --e1:0 1px 2px hsl(var(--sh)/.5);
  --e2:0 1px 2px hsl(var(--sh)/.5),0 4px 12px hsl(var(--sh)/.4),inset 0 1px 0 rgb(255 255 255/.04);
  --e3:0 2px 4px hsl(var(--sh)/.5),0 12px 32px hsl(var(--sh)/.5),inset 0 1px 0 rgb(255 255 255/.05);
  --e-up:0 -1px 0 var(--line);
  color-scheme:dark;
}
```

### Justification

**Type.**

- M3's type roles pair each size with a line height on a 4px grid. These are [fetched] from `_md-sys-typescale.scss`:
  - body-large 1rem/1.5rem
  - body-medium .875/1.25
  - title-large 1.375/1.75
  - title-medium 1/1.5 at weight medium
  - label-large .875/1.25 at weight medium
  - label-small .6875/1rem
  - headline-small 1.5/2
  - headline-large 2/2.5
- The scale above keeps that pairing discipline and cuts 14 sizes to 9 body sizes plus 1 tab-only size.
- Refactoring UI argues for a *hand-picked* scale, not a modular one, because a ratio gives "too few values" and fractional pixels [search: https://rjseymour66.github.io/webdev/refactoring-ui/, summary of https://www.refactoringui.com/].
- Line heights are fixed rems, not unitless numbers, so rows and the score block keep predictable heights. That matters for the "no shift on tick" test.

Mapping from the current sizes:

| Old | New |
|---|---|
| .6875 | `--t-overline` (.75), or `--t-tab` in `.tab` only |
| .75 | overline / caption |
| .8125 | `--t-caption` |
| .875 | `--t-body-sm` / `--t-label` |
| .9375 | `--t-body-sm`. Use 1rem for inputs (iOS zoom) |
| 1, 1.0625 | `--t-body` |
| 1.125 | `--t-title` |
| 1.25, 1.375 | `--t-title-lg` |
| 1.5, 1.625 | `--t-h1-sm` |
| 1.75 | `--t-h1` |
| 2 | `--t-display` |

- Weights: 400, 500, 600 and 650 (display face only). Drop 700.
- Keep `font-variant-numeric:tabular-nums` on every number that can change: score, times, kg×reps.

**Spacing.**

- The scale is 4-based, and the steps widen as values grow. Refactoring UI's point is that "a plain multiple-of-4 scale isn't enough; values need to step further apart as they grow" [search, same summary].
- 6px is kept as `--s-1h` because chip and dot clusters use it 27 times.
- 3, 5, 7, 10, 11, 14 and 18 are retired. 14px card padding becomes 16px, and 10px row padding becomes 12px.

**Radius.**

- M3 corner tokens [fetched, `_md-sys-shape.scss`]: xs 4, sm 8, md 12, lg 16, xl 28, full 9999.
- The fix: `--r-xs` must be 4px, not a duplicate of `--r-sm`.
- The hero card moves up to `--r-lg` (16px), so the one primary card is the roundest.

**Elevation.**

- M3 uses six levels: 0, 1, 3, 6, 8 and 12dp [fetched, `_md-sys-elevation.scss`]. An app this calm needs four: e0 cards, e1 hero, e2 tab bar and sticky bars, e3 toast and sheets.
- Josh Comeau's method is a consistent light source, several layered shadows, and shadow colour hue-matched to the background with lower saturation and lightness, not grey [search: https://www.joshwcomeau.com/css/designing-shadows/, and the generator https://www.joshwcomeau.com/shadow-palette/].
- Dark mode raises surfaces by *tone* (`--surface-raised`) plus a faint top highlight, because shadows are nearly invisible on #0D1117 [convention]. Linear builds its surface elevations the same way, from a perceptually uniform (LCH) generator [search: https://linear.app/blog/how-we-redesigned-the-linear-ui].

**Motion.**

- M3 durations run from 50 to 1000ms in 50ms steps. Easings [fetched, Motion.md]:
  - standard `cubic-bezier(.2,0,0,1)`
  - emphasized-decelerate `(.05,.7,.1,1)` for things that *enter*
  - emphasized-accelerate `(.3,0,.8,.15)` for things that *exit*
- The tokens above use six durations of these. Exits are shorter than entries [convention, consistent with M3's accelerate/decelerate split].
- `--ease-pop` is the only overshoot. Use it for the check glyph and nothing else.

**State layers.**

- M3 opacities [fetched, `_md-sys-state.scss`]: hover .08, focus .12, pressed .12, dragged .16.
- Disabled content at 38% comes from M2, and M3 is reported to keep it [search: https://m2.material.io/go/design-states]. The 12% disabled container is [convention], unverified.
- Implement these as an overlay, not `filter:brightness()`. Brightening the light dark-mode accent (#78A6FF) under dark text *reduces* contrast.

**Focus.**

- WCAG 2.4.13 Focus Appearance: the indicator area must be at least "a 2 CSS pixel thick perimeter" and must have "a contrast ratio of at least 3:1 between the same pixels in the focused and unfocused states" [fetched]. That criterion is AAA [convention]. Meeting it is cheap here.
- GOV.UK uses a 3px focus width [fetched, `_measurements.scss`]. A 2px outline with a 2px offset meets 2.4.13. Use 3px only if you want GOV.UK-level prominence.

**Colour roles.**

- Geist's model is a good mental check [search: https://vercel.com/geist/colors]: steps 1–3 for component backgrounds (default/hover/active), 4–6 for borders, 7–8 for high-contrast fills, and 9–10 for secondary and primary text.
- Here that maps to `--surface`/`--sunk`/`--accent-soft` → `--line`/`--edge` → `--accent` → `--ink2`/`--ink`. The one broken rung was the border rung (`--edge`).

Two [measured] contrast notes:

- `--ink2` (8.0:1) and `--ink3` (6.0:1) are too close to read as two levels. Either merge them, or push `--ink3` toward about 4.6:1 to make a real tertiary level.
- In light mode, the unticked check ring on the hero's `--accent-soft` must still reach 3:1. The new `--edge` reaches 3.26.

---

## 2. Component rules

### 2.1 Primary hero card (`.now`)

- **One per screen.** It is the only `--e1` card on Today and the only one with `--r-lg`. Drop the gradient plus the 1.5px accent border. Elevation and size carry emphasis, so the border colour can carry *state* alone: accent for now, `--warning` for missed, `--success` for complete.
- **Anatomy, in order:**
  1. Overline: `--t-overline`, uppercase, giving state and time ("NOW · 7:30 AM")
  2. Icon badge
  3. Title: `--t-title-lg`, visually larger than every section h2. The date h1 should not out-rank it. Refactoring UI calls this separating visual hierarchy from document hierarchy [convention; not re-verified].
  4. One line of instruction: `--t-body`, at most 2 lines at 390px
  5. Actions
  6. "Why" disclosure
- **Actions.** The primary is a filled button and the secondary a tonal or ghost button. They sit side by side at ≥44px tall, and each is at least 120px wide or `flex:1` on phones. Primary is always first or left. Labels are verbs that name the outcome. GOV.UK says to front-load key words and drop unnecessary ones [search: https://www.gov.uk/service-manual/design/writing-for-user-interfaces]. "Done" and "Skip" are fine; "Done, as planned" is good.
- **Stable size.** Reserve the min-height of the tallest normal state (about 220px mobile), so swapping between now, next and done does not move the page. The training variant is allowed to grow.
- **Transitions.**
  - When the hero changes step, cross-fade plus 8px slide: old content exits in `--dur-2` with `--ease-exit`, new content enters in `--dur-5` with `--ease-enter`. Use the View Transitions API where present, wrapping only the DOM write, with a plain swap as the fallback [convention].
  - Never swap the hero because a *different* row was ticked unless the user's action caused it (see change #3).
- **Announce** the new hero through the shared live region ("Next: Lunch, then a walk at 12:30"). Do not move focus.

### 2.2 List rows with trailing control (`.steps .srow`, `.adjr`, `.arow`, `.rvrow`)

- **Grid:** `[time 64px][icon 24px][label 1fr][control 44px]`, row min-height 52px, vertical padding `--s-2` with a `--s-3` gap. The label wraps and never truncates. A 1px `--line` divider sits inset from the left edge by the leading column width; it should not run full-bleed [convention].
- **One hit target per row.** The trailing control is the only interactive element, unless the whole row is a link. Either way, at most one tap target per row. That avoids the stacked `::after` expanders now on `.link`, `.wkchip`, `.pill2`, `.f`, `.c` and `.gch`.
- **States:**
  - Done: label in `--ink2` with a strikethrough in `--edge`, control filled `--success`.
  - Skipped: label `--ink3`, control dashed ring plus ×.
  - Overdue: `--warning` time text plus a word, not colour alone.
- **Rows never move when their state changes.** A ticked row stays in place for the session. Regroup into "Done or skipped" only on the next natural render: next visit, or the next hero change.
- **Hover:** `--sl-hover` layer on the row only if the whole row is clickable. Otherwise the layer goes on the control.

### 2.3 Check / complete control (`.chk`)

- **Hit area** 44×44, which is Apple's minimum [search: https://developer.apple.com/design/human-interface-guidelines/accessibility] and well above WCAG 2.5.8's 24×24 [fetched]. The visual circle is 26px with a 2px `--edge` ring, so ≥3:1 against `--surface`, as WCAG 1.4.11 requires for "visual information required to identify user interface components" [fetched; its example says a grey checkbox border at 2.7:1 fails].
- **Semantics:** `<button aria-pressed>`, or `role=checkbox aria-checked`, with the name "Focus block". Do not bake state into the name the way "Focus block: Mark done" does. Let `aria-pressed` carry state, so the screen reader reads "Focus block, toggle button, pressed".
- **Feedback sequence.** Total ≤300ms, first visible change within the same frame as the input. web.dev's INP guidance: update the UI first in the handler, then defer other work; good INP is ≤200ms [search: https://web.dev/articles/optimize-inp].
  1. 0ms: `aria-pressed=true` set synchronously, plus a `--sl-pressed` layer.
  2. 0–200ms: ring fills with `--success` via `background-color` in `--dur-3`, `--ease-standard`.
  3. 50–250ms: check glyph draws in with `stroke-dashoffset` from path length to 0, `--dur-3`, plus a scale from .6 to 1 with `--ease-pop`.
  4. 150ms: label colour and strikethrough fade in at `--dur-2`.
  5. 0–500ms: the score ring arc sweeps to its new value with `stroke-dashoffset`, `--dur-6`, `--ease-standard`, and the number ticks.
  6. Optional: `navigator.vibrate?.(10)` on Android, behind a setting [convention].
  7. Then `save()`, then the toast, after a frame: `requestAnimationFrame` plus `setTimeout(0)`.
- **Reduced motion:** keep the colour change, and replace the scale and draw with an instant glyph. Do *not* blanket-kill transitions.
- **No layout effects.** Only `transform`, `opacity`, `background-color` and `stroke-dashoffset` animate. Nothing changes size.

### 2.4 Segmented control / tab navigation (`.rail .tab`, `.seg`, `.f` filters)

- **Bottom tab bar** (≤860px):
  - 5 destinations, which is the commonly cited maximum for tab bars [search; HIG tab-bar page not retrieved].
  - Each tab is ≥48px tall.
  - The label is `--t-tab`. The icon is 24px, swapped to a *filled* variant when active.
  - Active = filled icon, plus weight 600, plus a pill indicator. Today the active state is a hue change (accent #1F46C8 vs ink2 #465163, both dark) plus a pill at 1.18:1. That is weak for anyone who can't tell blue from slate. Add the filled icon and the weight.
  - `aria-current="page"` (already present).
  - The bar is elevated with `--e-up` and `--surface-raised`, and padded with `env(safe-area-inset-bottom)` (already present).
  - Add `html{scroll-padding-bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 16px)}`, so keyboard focus never lands under the bar. WCAG 2.4.11 lists "sticky footers" as the typical cause of obscured focus, and scroll padding as the fix [fetched].
- **Segmented control** (`.seg`): a track in `--sunk`. The selected segment is `--surface` with `--e1` and an `--r-sm` radius inside a track of `--r-sm + 3px` (concentric). Text weight does not change between states, so widths stay fixed. Slide the selection pill with a transform in `--dur-3` if you animate it.
- **Filter chips** (`.f`): 40px visual, 44px hit. Selected = inverse fill (already present) *plus* a check glyph, so selection is not just a colour swap.

### 2.5 Progress ring / score (`ring()`, `.score`)

- **Neutral while the day runs.** `--progress` (accent) during the day; `--success` once ≥80% at close, `--warning` only at close. Today, 1 of 8 done at 17:20 paints the ring `--mid`, which reads as a failing grade. That is the wrong emotional signal for a habit app [convention; see `aftertick.png`].
- **Size and content.**
  - Size 56px (`--s-12` + 8), stroke 5px, track in `--sunk`, round caps.
  - The centre shows the fraction or the count, not both.
  - The adjacent text gives *one* denominator. Today "0 of 3 done so far" sits next to "12 steps today". Use "0 of 12 · 3 due by now".
- **Animate** `stroke-dashoffset`, not `stroke-dasharray`, so the transition interpolates. Today the arc is omitted when `v=0`, which makes the first tick pop instead of sweep. Always render the arc, at an offset equal to the full circumference.
- **Accessibility.** The SVG is `aria-hidden` (already) and the text carries the meaning. Apple's chart guidance is that clear descriptions make charts accessible [search: https://developer.apple.com/design/human-interface-guidelines/charts]. Mini charts like `.bedc` and `.sl` already have `role=img` plus a label; keep that pattern.
- **Colour plus shape.** The training-days chart already pairs pattern with colour; apply the same to status pills (already shaped). Never encode status by colour alone.

### 2.6 Disclosure ("Why", `.why`, `.moreins`, `.adjr`)

- Use native `<details>/<summary>` (already). The summary is ≥44px tall, `--t-label` in accent, with a chevron at 20px that rotates 180° in `--dur-3`.
- **Content animation:** `interpolate-size:allow-keywords` plus a `::details-content` height transition where supported, with a plain toggle elsewhere [convention, progressive].
- **Copy:**
  - The summary says what you get ("Why 7:30?", "3 more from the coach"), not just "Why".
  - Answer in at most 2 sentences, written for the user ("you").
  - Sources go in a trailing link.
- **Persist open state** across re-renders. Today `ui.so` covers only `data-dk` groups. The 60-second timer re-renders and closes every other open `<details>`, except that it skips when `.why[open]`.

### 2.7 Toast with undo (`#toast`, `toastU()`)

- **Live region that never leaves the tree.**
  - `#toast` is always rendered. Do not toggle `hidden` on the `role=status` element.
  - Put the announcement in a visually hidden child `<span>` whose text you replace.
  - Show or hide the visible pill with `opacity` and `transform`.
  - Inclusive Components recommends `role=status` or `aria-live=polite`, and both together for compatibility [search: https://inclusive-components.design/notifications/]. Scott O'Hara frames toasts as status messages injected into a `role=status` region [search: https://www.scottohara.me/blog/2019/07/08/a-toast-to-a11y-toasts.html].
- **Undo button:**
  - The button is a real `<button>` placed *outside* the live region, so it isn't re-read. Keyboard path: Tab reaches it after the triggering control (DOM order), or use a global shortcut (`z`, or Ctrl/Cmd+Z) while the toast is visible.
  - Focus ring uses `--focus-inverse`. The current 2.3:1 fails.
  - Undo must restore state *and* return focus to the control that triggered it.
  - "Undone" confirmation: replace the text in place, auto-hide after 2s.
- **Timing:**
  - An action toast stays ≥8s, *pauses on hover and focus-within*, closes on Escape, and is replaced, not stacked, by the next toast.
  - Flutter changed its Material snackbar so a snackbar with an action no longer auto-dismisses, citing M3 and accessibility [search: https://docs.flutter.dev/release/breaking-changes/snackbar-with-action-behavior-update].
  - WCAG 2.2.1 prefers "disabling time limits" over adjusting them [fetched]. Here Undo is also reachable by un-ticking the row, which is an equivalent path. Keep it that way.
- **Placement:**
  - Bottom-centre, above the tab bar: `bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 12px)`. M3 Android anchors snackbars above bottom navigation [fetched: Snackbar.md].
  - On desktop, bottom-left of the content column or bottom-centre of `main`, not of the viewport, which includes the rail.
  - The toast must never cover the control just activated (WCAG 2.4.11) [fetched].
- **Look:** `--inverse-surface` with `--e3`, `--r-full` (or `--r-sm` if two lines), max width `min(92vw, 420px)`, text in `--t-body-sm`.
- **Motion:** enter with translateY(16px) to 0 plus opacity, `--dur-4`, `--ease-enter`. Exit with opacity, `--dur-2`, `--ease-exit`.
- **Copy:** "Focus block done" (outcome first, no colon), action "Undo". GOV.UK: front-load the important words [search].

### 2.8 Empty states (`.empty`, "N more nights to draw…")

- Every empty card has three things:
  1. A one-line reason: what will appear here
  2. The *specific* next action as a button
  3. A muted illustration or icon at 40px in `--ink3`
- No blank cards, and no lone headings over nothing.
- **Progressive empty:** "2 more nights to draw your bedtimes" (already good). Show the skeleton of the chart with the first dot plotted, not a grey note.
- **Fresh install** (fixture `seed:'fresh'`): Today shows the hero plus a 3-step "first day" checklist, not 6 sections of zeros.
- **Library search with no results:** echo the query, and offer "Clear filters" (already present as `data-act="clear"`) as a button, not a link.

### 2.9 Skeleton / loading (`.spin`, "Reading your day…")

- **Under 300ms:** show nothing. 300ms to 2s: spinner *inside* the button that started the work, with the label kept and the button width locked (`min-inline-size` set to its pre-load width), `aria-busy=true` and `aria-disabled=true`. Over 2s: add a status line ("Reading your day… usually 3–5s") [convention].
- **Skeletons** only for content whose *shape* is known: area tiles, the step list. Use the same box sizes as the real content, so the swap causes 0px shift. Fill with `--sunk`, plus a 1.2s shimmer that is disabled under reduced motion.
- **Fonts.** Google Fonts with `display=swap` swaps metrics after first paint. web.dev lists web fonts among common CLS causes [search: https://web.dev/articles/optimize-cls]. Add `<link rel=preconnect href=https://fonts.gstatic.com crossorigin>`, plus fallback `@font-face` rules with `size-adjust` and `ascent-override` tuned so Segoe UI or system-ui matches Instrument Sans [convention].

---

## 3. Senior review checklist (25 items, Playwright-testable)

**Fixture for all:** `kit.open({seed:'3weeks', at:'07:40'})` at 390×844, in light and dark (`scheme`). Items marked † also run at 1440×900.

- Because the hero is clock-driven, every test pins time with `page.clock`.
- For the 60-second timer, use `page.clock.install({time})` and `page.clock.runFor(61_000)` instead of `setFixedTime`.
- "Contrast" means the WCAG relative-luminance ratio. The helper is `contrast.py`, ported to JS. Effective background = the first non-transparent `background-color` walking up the ancestors.
- `kit.open`'s `setFixedTime` still lets timers run, and `page.clock.runFor()` works with it (verified).
- The **Now** column gives current status: **M** = measured by probe or contrast script; **C** = read from the code, not yet run.

| # | Check | How to test | Now |
|---|---|---|---|
| 1 | Every focusable element in `.rail`, `#view` and `#toast` shows a focus ring ≥2px that contrasts ≥3:1 against its effective background, in both themes. | Press `Tab` repeatedly, real key presses (`:focus-visible` needs keyboard). For each `document.activeElement`: `outlineStyle!='none'`, `parseFloat(outlineWidth)>=2`, contrast(outlineColor, effective bg) ≥3. | **Fails** M: `.tbtn` 2.30 light, 2.06 dark |
| 2 | Control boundaries reach 3:1 (WCAG 1.4.11). | For `.chk` take `::before` `border-top-color`. For `.inp`, `.stepper`, `.c` and `.icb` take `border-color`. Contrast vs effective bg ≥3. | **Fails** M: 2.29 / 2.19 |
| 3 | Every interactive target contains a 24×24 box (WCAG 2.5.8). Primary controls (`.btn`, `.chk`, `.tab`, `.day`, `summary`, `.tbtn`) reach 44×44. No two hit areas overlap. | `boundingBox()` ≥24 for all. For primary controls, `elementFromPoint(cx±21, cy±21)` resolves to the element or a descendant, which counts `::after` expanders. For every control, `elementFromPoint` at its centre and 2px inside each corner returns itself or a descendant. | 24px passes M; overlap untested |
| 4 † | No horizontal overflow at any width. | At widths 320, 390, 768 and 1440 on every view: `document.documentElement.scrollWidth <= innerWidth`. | C: likely passes |
| 5 | Ticking a list step causes **no movement outside the steps card**. | Record `getBoundingClientRect().top+scrollY` of every `#view section > header` and `.now`. Tick the first *visible* `.steps .chk`, wait 400ms, re-measure. Δ must be 0. Do **not** use a `layout-shift` observer: replaced nodes don't register. | **Fails** M: −26px for every section below the hero (hero swapped) |
| 6 | Ticking a step patches, not replaces, the view. | Before tick, set `el.__mark=1` on `.now`, the first `section`, and `.week`. After tick, every mark must survive. | **Fails** C: full `innerHTML` rebuild |
| 7 | The ticked row stays in place for the session. | Read the ticked row's index among visible `.srow` before and after. Same index, same group. | **Fails** M: the row moves into the closed "Done or skipped" group |
| 8 | Visual feedback lands in the same frame. | Install a `MutationObserver` on the button. Measure from `keydown` (via `performance.now()` in a capturing listener) to the `aria-pressed` mutation: ≤50ms. | check |
| 9 | Interaction latency ≤200ms on a throttled CPU. | CDP `Emulation.setCPUThrottlingRate {rate:4}`. Observe `PerformanceObserver({type:'event', durationThreshold:16})` and click `.chk`. Max `duration` ≤200 (web.dev "good" INP). | check |
| 10 | After a keyboard tick, focus is on that step's control, visible, and not covered. | `activeElement` accessible name starts with the step label, has no `details:not([open])` ancestor, and `elementFromPoint(centre)` is itself, not `#toast` and not `.rail` (WCAG 2.4.11). Run for all three paths: hero Done, a visible row, and a row inside an opened "Earlier today". | **Fails** M: focus goes to `BODY` on hero Done and on an "Earlier today" row |
| 11 | Tabbing through Today never puts focus under the tab bar. | At 390px, for each Tab stop in `#view`: `rect.bottom <= document.querySelector('.rail').getBoundingClientRect().top`. | C: likely **fails**, no `scroll-padding-bottom` |
| 12 | The live region is never hidden when its text changes. | `MutationObserver` on `#toast` (subtree, characterData, childList). At each text change, assert that `#toast` has no `hidden` attribute and computed `display!='none'`. | **Fails** C: `hidden` is toggled |
| 13 | The action toast persists while in use. | After tick, focus `.tbtn` and `page.clock.runFor(10_000)`: the toast is still visible. Blur, `runFor(9_000)`: hidden. `Escape` hides it immediately. | **Fails** C: 5s, no pause |
| 14 | Undo restores state and focus. | Snapshot `localStorage['peak-system-v1']`, tick, click Undo. Storage is deep-equal to the snapshot (ignoring `updated`), and `activeElement` is the original step control. | C: focus likely **fails** (Undo re-renders with no `focusBack`) |
| 15 | The toast sits above the tab bar and does not overlap the activated control. | `toast.bottom <= rail.top - 8` at 390px, and the toast rect does not intersect the triggering button's rect. | Passes M: 756 vs 783 |
| 16 | The type scale is closed. | Over every element in `#view`, `.rail` and `#toast` with text: the set of computed `font-size` px ⊆ {11 (`.tab` only), 12, 13, 14, 16, 18, 22, 24, 28, 32}. `font-weight` ⊆ {400, 500, 600, 650}. | **Fails** C: 14 sizes in CSS |
| 17 | The spacing scale is closed. | Computed `padding-*`, `margin-*`, `row-gap` and `column-gap` px of `#view *` ⊆ {0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64}. Allow negatives of the same set. | **Fails** C |
| 18 | The radius scale is closed. | Computed `border-*-radius` ⊆ {0, 4, 8, 12, 16, 50%, ≥999px}. | **Fails** C: 3px literals |
| 19 | Form fields are ≥16px (no iOS zoom). | `input, select, textarea`: computed `font-size >= 16`. | **Fails** C: `select.inp` 15px |
| 20 | The hero out-ranks everything else on Today. | `.now h2` font-size > every other `#view h2`. `.now h2` ≥ `h1` font-size on mobile. Exactly one `h1`, and heading levels never skip. | **Fails** C: h1 = hero = 24px |
| 21 | The 60-second timer doesn't disturb the user. | Open a `.moreins` and a `.why` `<details>`, focus a `.chk`, mark `.week.__mark=1`. `page.clock.runFor(61_000)`. Both details are still open, focus is unchanged, the mark survives, and no `[role=alert]` node was re-inserted (`MutationObserver` count ≤ the initial count). | **Fails** C: full re-render |
| 22 | Reduced motion keeps colour and drops movement. | `page.emulateMedia({reducedMotion:'reduce'})`, tick. `document.getAnimations()` has no animation or transition on `transform`. The `.chk::before` background still ends at `--ok`. | C: partial, all transitions are killed |
| 23 | Motion is tokenised. | Every computed `transition-duration` value ∈ {0, 100, 150, 200, 250, 300, 500ms}. No `transition-timing-function` equals `ease` (the default) on elements with a non-zero duration. | **Fails** C |
| 24 | No hard-coded colours outside tokens. | Iterate `document.styleSheets[*].cssRules`: no `#hex`, `rgb(` or `hsl(` literal in any rule outside `:root` / `:root[data-theme]` / the dark media block. Allow `transparent`, `currentColor` and `color-mix(var(...))`. | **Fails** C: `.scroll` mask `#000` |
| 25 | The progress ring is neutral during the day. | Precondition: tick one step first (with 0 done, `ring()` renders no `.ra`). At 07:40 and 17:20, the `.score .ra` computed `stroke` equals `--accent`, never `--mid` or `--bad`. | **Fails** M: `rgb(138,90,0)` = `--mid` after 1 tick |

---

## 4. The 10 highest-impact changes for this codebase (ordered)

### 1. Replace full re-renders with targeted patches on Today

- **Where:** `app_z.js` `render()` and the `setInterval(... render(1), 60000)`; `part_run.js` `doStep()` and `undoStep()`.
- **Why first:** every polish item depends on it: animation, stable rows, focus, open disclosures, and not re-announcing `role=alert`. Today every tick and every minute throws away `#view`.
- **How:**
  - Give each Today section a stable `id` (`#t-hero`, `#t-score`, `#t-steps`, `#t-adj`, `#t-week`).
  - In `doStep`, update the clicked button's `aria-pressed`, class and label first, synchronously. Then `requestAnimationFrame` → recompute `dayRun` → replace only `#t-score`'s text and ring offset, and swap `#t-hero` only if `R.hero.id` changed. Wrap that swap in `document.startViewTransition` when available.
  - The minute timer updates only time-dependent text: the hero overline, "in N min" and the week strip at midnight.
  - Keep `soft()`'s morph idea, but key it by `id`, not by child index.

### 2. Make ticking feel good: the check, ring and toast choreography (2.3, 2.5, 2.7)

- **Where:** `style.css` `.chk`, `.chk::before`, `.chk .ic`, `.srow.d .slab`, `.ra`, `.toast`.
- **How:**
  - Draw the check with `stroke-dasharray`/`stroke-dashoffset`.
  - In `part_vis.js` `ring()`, always render `.ra` and drive it with `stroke-dashoffset` plus `transition:stroke-dashoffset var(--dur-6) var(--ease-standard)`.
  - Toast enter and exit transforms.
  - Change the reduced-motion rule from `*{transition:none}` to `@media (prefers-reduced-motion:reduce){*{animation-duration:0s!important} :where(*){transition-property:color,background-color,border-color,opacity!important}}`.

### 3. Stop the hero from jumping, rows from relocating, and focus from being lost

- **Where:**
  - `part_run.js` `dayRun()`: the `stale = ... || items.some(x => x.r > win.r && x.st)` clause.
  - `part_run.js` `vRun()`: the `past` grouping into the closed "Done or skipped" `<details>`.
  - `app_z.js`: the `a === "tick"` and `undo` branches.
- **Problems** (all measured at 07:40):
  - Ticking "Focus block" demoted the live "Breakfast" hero into the collapsed "Earlier today" group and moved the whole page 26px.
  - Pressing the hero's **Done** with the keyboard, or ticking a row inside "Earlier today", moves the step into the *closed* "Done or skipped" group. **Focus falls to `<body>`.** `focusBack()` returns the hidden button, so its `.now .btn` fallback never runs.
  - Undo also re-renders without restoring focus (read from the code).
- **Fix:**
  - Only the user's action *on the hero*, or the clock, changes the hero.
  - Keep ticked rows in place until the next hero change or the next visit (`ui.pinRows`).
  - Make `focusBack` check visibility, for example `el.checkVisibility?.() !== false && !el.closest('details:not([open])')`, before accepting a target. After hero Done, focus the new hero's primary button.
  - Store the originating selector in `ui.undo.sel`, and focus it after Undo.
  - Give `.now` a `min-height` that fits the default variant.

### 4. Fix the two contrast failures

- **Where:** `style.css` `:root` and both dark blocks.
- **Change:**
  - `--edge:#768190` in light and `#6E7B90` in dark. That moves the `.chk` ring, `.inp`, `.stepper`, `.c` and `.icb` from about 2.2 to 3.6–4.4:1.
  - Add `.toast :focus-visible{outline-color:var(--focus-inverse)}` with `--focus-inverse:#9DB8FF` in light and `#1F46C8` in dark. That takes the Undo ring from 2.3 to 8.9 (light) and from 2.06 to 6.5 (dark).
- **Check:** `--line` stays for decorative dividers only. Verify that no control relies on `--line` alone.

### 5. Adopt the type scale and fix hierarchy

- **Where:** `style.css` `h1`, `h2`, `.now h2`/`.nowt h2`, `.tiny`, `.small`, `.big`, `.fn`, `.tab`, `select.inp`, `.sayt`, and all the `font-size:.9375rem`, `.8125rem` and `1.0625rem` literals.
- **How:**
  - Use the `--t-*` shorthands.
  - `.now h2 → var(--t-title-lg)`. On Today, render the date with `--t-title`: it stays an `h1` but is not visually dominant.
  - `select.inp` and `.sayt` go to 16px.
  - Retire weight 700 (`.sos b`).

### 6. Collapse the override layers into one rule per component

- **Where:** `style.css` sections "v4 fixes" through "adjusted for you". About 12 patch blocks redefine the same selectors:
  - `.ins` (2×)
  - `.tl summary` (4×)
  - `.pill2` (3×)
  - `.why summary` (2×)
  - `.ic`/`.ic.sm` (2×)
  - `.icb` (3×)
  - `.v p` (3×)
  - `.tiles>.tile:last-child:nth-child(odd)` (2×)
  - `.rule` (2×)
  - `.wkchip` (3×)
- **How:**
  - Wrap the file in `@layer tokens, base, layout, components, utilities;` and merge each component into a single block that uses the tokens.
  - Delete the `style="min-height:0"` and `style="outline:none"` inline styles in `part_run.js` and `body.html`, and turn them into modifiers.
  - This is what makes items 16–18 and 23–24 of the checklist pass and *stay* passing.

### 7. Rebuild the toast as a persistent region with a proper undo contract

- **Where:** `body.html` `#toast`; `part_run.js` `toastU()`; `app_z.js` `toast()`.
- **Structure:** `<div id=toast class=toast><span class=vh role=status aria-live=polite></span><span class=tmsg aria-hidden=true></span><button class=tbtn>Undo</button></div>`.
- **Behaviour:**
  - Never set `hidden` on the status span.
  - 8s for action toasts, with pause on `:hover` and `:focus-within`, plus `Escape` and Ctrl/Cmd+Z.
  - Position with `--tabbar-h`.
  - On Undo, `focusBack` to the originating control's selector, stored in `ui.undo.sel`.
- **Copy:** "Focus block done", not "Focus block: done".
- **Related:** the `role=alert` card in `vRun()` should render once per alert id, not on every re-render (track `ui.alerted`).

### 8. Introduce elevation and state layers; drop gradients and brightness filters

- **Where:** `style.css` `.now` (gradient plus 1.5px border), `.btn:hover{filter:brightness(1.1)}`, `.rail` at ≤860px, `.toast`, `.tile:hover`.
- **Change:**
  - `.now{box-shadow:var(--e1); border-radius:var(--r-lg); border:1px solid var(--line); background:var(--surface-raised)}`, with a state-colour 3px top inset or overline colour, not a gradient.
  - Buttons get a `::before` overlay at `color-mix(in srgb, currentColor var(--sl-hover), transparent)` on hover and `--sl-pressed` on `:active`, plus `transform:scale(.98)` over `--dur-1`.
  - Tab bar `box-shadow:var(--e-up)`. Toast `var(--e3)`. Tiles get `--e1` on hover instead of `translateY(-2px)`, which moves content under the cursor.

### 9. Make score and progress honest and calm

- **Where:** `part_run.js` `vRun()`, the `.score` block (`ring(pr, R.doneDue ? (pr >= .8 ? "w" : "l") : "s", …, 44)`); `part_vis.js` `ring()`; `style.css` `.ring.l .ra`.
- **Change:**
  - Use the `--progress` colour until evening. Status colours apply only in "Close the day" mode.
  - Ring size 56.
  - One denominator in the copy: "3 of 12 done · 5 due by now".
  - Consider a thin 12-segment bar instead, which reads better than a donut with two numbers.
  - The week-strip `.day .bar` likewise uses `--progress` for today and `--ok` for past days.

### 10. Keyboard focus never hidden; fonts never shift

- **Where:** `style.css` base, and `build.py` `head`.
- **Change:**
  - Add `html{scroll-padding-top:16px; scroll-padding-bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom) + 16px)}` at ≤860px. Also add `scroll-padding-top` equal to the `.qbar` height on the Library view. This is the WCAG 2.4.11 sticky-footer fix [fetched].
  - In `build.py`, add `<link rel=preconnect href="https://fonts.gstatic.com" crossorigin>` before the stylesheet link, and inline two fallback faces, for example `@font-face{font-family:"Instrument Fallback";src:local("Segoe UI"),local("Arial");size-adjust:…;ascent-override:…}`. Tune them with a metrics tool, and put them in `--body` after the real family, so the swap is metric-neutral. This keeps the single-file, Google-Fonts-only shipping model.

### Honourable mentions

- **Desktop at 1440px wastes the right half.** Use an Every Layout "Sidebar" (intrinsic, no media query) for Today: hero, close-the-day and focus in the main column (≥60%), with "Your day" steps and the week strip in a 320px side column that wraps under on narrow widths [search: https://every-layout.dev/layouts/sidebar/].
- **Time format is inconsistent.** It is uppercase "7:30 AM" in overlines (from `text-transform`) and "9:00 am" in rows. Pick one form and keep the overline from uppercasing it: wrap times in `<span class=num style=text-transform:none>`.
- **Check names.** Control names should not include state ("Wake up: Mark done"). Use the name "Wake up" and let `aria-pressed` carry state (2.3).
