# Premium-but-simple life-system apps: patterns to borrow

> Written for the vanilla-JS prototype that preceded this app (see [../HISTORY.md](../HISTORY.md)). File names, paths and screenshots mentioned here are the prototype's, not this repository's.

Research date: 2026-11-30. Purpose: inform the redesign of the Today, Character, Areas, Library and Care screens.

## Read this first: limits on what was captured

- **Every product host was blocked by the session's network proxy.** That covers ouraring.com, whoop.com, apps.apple.com, the Apple image CDN (mzstatic), bevel.health, gentler.app, structured.app, sunsama.com, culturedcode.com, linear.app, finchcare.com, opal.so, risescience.com, hevyapp.com, mobbin, dribbble, behance, medium, and the webflow, framer, sanity and contentful CDNs. WebFetch also could not resolve ouraring.com or blakecrosley.com.
- **The product text below therefore comes from the web search tool.** Search returns summaries of the official pages, App Store listings and reviews. I fetched one page directly, Apple's developer.apple.com "Behind the Design" article on Gentler Streak.
- **The sample images are open-source analogues, not the named products.** The only image host that answered was raw.githubusercontent.com. The PNGs are real App Store or README screenshots of open-source apps that follow the same patterns. For example, "Edge" is a Whoop-style recovery/strain/sleep app and "Kadō" is a Streaks/Things-style habit list. None of them is Oura, Whoop and so on.
- **Each bullet has a tag.** **[src]** means the point is stated in the linked source. **[gk]** means it comes from my general knowledge of the product. I did not see that product's pixels in this session, so treat [gk] as likely, not measured. No px or hex values are attributed to any product. All numbers in the 15 rules are my own recommendations.

## Baseline (current app, from `review-kit/run/adapt-mon-baseline.png`, `w1720.png`, `dark.png`)

- **Too many sections at equal weight.** Today stacks about 10 sections at roughly the same visual weight: Now, Adjusted, Focus/coach, Session, Your day, Review last week, Anything else, chips, This week and Your areas. The page runs to about 2,500px, which is three viewports or more.
- **The largest text is the date, not the day's state.** The date is about 22px bold. The day score is a small "0" in a 36px circle with two lines of 14-15px text, so it reads as a footnote.
- **The Now card works, and it is the one to keep as the hero.** It is the only tinted and bordered element. But Done and Skip are near-equal boxes, and "Why" is a link.
- **Blue is the only accent and it does everything.** It is used for the Now border, the primary button, the Skip outline, and every link ("His day", "All areas", "3 more from the coach", "Prefer tapping?", "Later · 7 more"). As a result nothing signals "this is the one thing to press".
- **Every section is its own bordered card.** Area tiles use orange "N things to fix" text, which frames everything as a problem. The input chips use dashed borders, which adds noise.
- **The tab bar only appears to overlap content.** In the full-page captures it sits mid-page because a fixed bar renders at the 844px viewport bottom in a full-page screenshot; `dark.png` shows it docked normally. This is a capture artifact, not a layout bug.

---

## Product observations

### 1. Oura (Today / Vitals / My Health)
Sources: https://ouraring.com/blog/new-oura-app-experience/ (via search)
- **[src]** The redesign cut five tabs (Home, Readiness, Sleep, Activity, Resilience) to three: Today, Vitals and My Health. That is fewer destinations, each with a clear job.
- **[src]** The Sleep, Readiness and Activity scores sit at the top of Today. The PM framed Today as a news app's "Top Stories" front page, meaning only what is timely now.
- **[src]** The "why" is progressive. Each score shows a baseline range. A down-arrow reveals the top contributors inline, and a side-arrow opens full detail. Explanation is two taps deep, never on the surface.
- **[src]** Slow-moving metrics live on Vitals as graphs. They are kept off Today.
- **[gk]** Scores are large numerals inside thin rings on a dark, low-saturation background. The colour states are muted (pay attention / good / optimal) rather than traffic-light red and green. Insight cards hold one headline sentence plus a "Learn more" link.

### 2. WHOOP (Home: Sleep / Recovery / Strain dials)
Sources: https://www.whoop.com/thelocker/the-all-new-whoop-home-screen · https://www.whoop.com/thelocker/app-update-navigation-bar · https://the5krunner.com/2023/03/28/new-whoop-home-screen-looks-pretty-but-is-it-as-intuitive/
- **[src]** The home screen leads with three dials: Sleep, then Recovery, then Strain. They are ordered to match the day: how you slept, how ready you are, how much you have done. The user can check them at a glance or tap in for depth.
- **[src]** Recommendations are time-aware. In the morning the advice comes from Recovery; later in the day it switches to sleep advice based on exertion. The coaching line changes with the clock, and the layout does not.
- **[src]** The bottom tabs got text labels for faster navigation. **[gk]** A 2025 update also redesigned the dials to make daily trends easier to read, according to WHOOP's 2025 year-in-review, which is not cited here (https://www.whoop.com/thelocker/everything-whoop-launched-in-2025).
- **[src]** An independent review found the redesign prettier but less intuitive. Beauty alone does not make a screen readable.
- **[gk]** WHOOP uses near-black backgrounds, one semantic colour scale (green / yellow / red) for Recovery only, a single blue for Strain and sleep, and big condensed numerals. Text is minimal: the number is the message.

### 3. Apple Fitness / Health (Summary)
Sources: https://www.macstories.net/stories/the-new-fitness-app-in-ios-14/ · https://developer.apple.com/design/human-interface-guidelines/activity-rings
- **[src]** iOS 14 merged History, Trends, Workouts and Awards into one Summary dashboard of brief cards. Today's rings sit at the top, and a tap goes to history. Trends shows eight averages. Workouts shows only the last three.
- **[src]** The HIG says rings "provide information; they don't just embellish". Use rings only for real progress-against-goal.
- **[gk]** iOS 18 lets the user reorder and hide Summary cards. This keeps the default short and lets power users customise.
- **[gk]** A ring closing triggers a one-time, celebratory animation and a haptic. Ordinary progress animates quietly. The Health app's Summary is a grouped inset list: a coloured category label on top, a value at about 22pt, and a small sparkline.

### 4. Gentler Streak (Apple Design Award winner, 2024)
Sources: https://developer.apple.com/news/?id=3m0ht22s (fetched) · https://apps.apple.com/us/app/gentler-streak-fitness-tracker/id1576857102 (via search) · https://bgr.com/tech/gentler-streak-gets-a-major-redesign-focused-on-your-wellbeing/
- **[src]** Its stated philosophy is that it "guided but it didn't push", and it was "not based on numbers; more explanatory". The tone is encouraging: "If a 15-minute walk is what your body can do… that's great." The Monthly Summary is "less on comparison and more on progress".
- **[src]** The core visual is the Activity Path, a band showing the user's optimal activity zone, shown over 1, 10 or 30 days ([gk]: the user's line runs inside or outside the band). Swiping reveals predicted days ahead. It is a single chart that does the explaining.
- **[src]** A redesign cut the tabs from four to three. The main page (Streak) sits directly under the Activity Path.
- **[src]** Suggestions live behind one "Go Gentler" entry point in the top-right, not inline everywhere. A mascot (Yorhart) delivers verdicts in one line: "Good news from Yorhart…".
- **[src]** Accessibility options include "Differentiate Without Colour" and Reduced Motion. State is never carried by colour alone.

### 5. Bevel
Sources: https://apps.apple.com/us/app/bevel-all-in-one-health-app/id6456176249 (via search)
- **[src]** Each domain collapses to "a single number": a Recovery score, a Sleep score, and a Strain target personalised from recovery and sleep. "Energy Bank" combines four scores into one.
- **[src]** The Watch dashboard was rebuilt as a scrollable view that "matches your phone's Home Dashboard", so the information architecture is the same on every surface.
- **[src]** A negative review cancelled over "vague, unhelpful guidance". Coaching copy has to be specific ("+1 rep on bench") or it is noise.
- **[gk]** The look is Apple-native: grouped inset cards on a system grey background, SF Pro Rounded numerals, and one colour per domain.

### 6. Structured (visual day planner)
Sources: https://apps.apple.com/app/structured-daily-planner/id1499198946 (via search)
- **[src]** Tasks and calendar events sit on a single vertical timeline. Each block has a colour and an icon (there are hundreds of icons). An Inbox holds unscheduled items. Drag-and-drop is central.
- **[src]** Users ask for a bounded timeline (no empty hours before and after the day), a zoom-out view, and fixed anchors to build around. The day should be bounded to his wake-to-bed window.
- **[gk]** Each item is a pill or capsule on a 2px vertical rail. The time sits in a narrow left column. Long tasks are taller capsules. Completed items get a filled circle. The current time is a single accent line. There are almost no cards, because the timeline itself is the layout.

### 7. Sunsama (planning and shutdown rituals)
Sources: https://www.sunsama.com/features/daily-planning-and-shutdown · https://help.sunsama.com/docs/evening-daily-planning · https://roadmap.sunsama.com/changelog/daily-shutdown
- **[src]** Morning planning is a guided step-by-step flow: pull tasks in, estimate time, place them on the calendar. It is not one long page.
- **[src]** Shutdown is a separate ritual. It is triggered at a time the user chose, as an in-app prompt, and opens a review-and-reflect flow. (Evening planning, not shutdown, is the step that can be snoozed.)
- **[src]** Reviewers describe the tone as deliberately calm: "no gamification, no streak counters, no achievement badges".
- **[gk]** The UI is a serif-accented, airy desktop layout with big whitespace, tasks as simple cards with a time estimate, and one primary button per ritual step.

### 8. Things 3 (Cultured Code)
Sources: https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/ · https://blakecrosley.com/guides/design/things (via search)
- **[src]** "We believe simple is hard." The UI was made more "invisible" so the content leads.
- **[src]** Today is split into "Today" and "This Evening": two time-of-day groups, not a full hour grid.
- **[src]** The checkbox completes as fill, then checkmark, then sound, in about 500ms (third-party description). ([gk]: the item then stays briefly before animating out.)
- **[src]** A single floating "Magic Plus" is the one add action, and it can be dragged to where the item belongs.
- **[gk]** Things uses one blue accent, used sparingly. The large bold page title has a coloured icon. Each list is a heading plus hairline. There are no cards around rows, rounded-square checkboxes, a light grey secondary text tier, and generous 44pt+ row heights.

### 9. Linear (UI redesigns 2024 and 2026)
Sources: https://linear.app/blog/how-we-redesigned-the-linear-ui · https://linear.app/changelog/2024-03-20-new-linear-ui · https://linear.app/changelog/2026-03-12-ui-refresh
- **[src]** Themes are generated in LCH from three inputs (base, accent, contrast) instead of 98 hand-set variables. Surfaces such as background, panel, dialog and modal are lightness steps of one base, so elevation reads consistently in light and dark mode.
- **[src]** Linear simplified headers and filters and adopted Inter Display for headings. A third-party summary describes the goal as "reducing visual noise" and tightening alignment.
- **[src]** The 2026 refresh again targeted "easier to scan… stay focused". The work is continuous subtraction.
- **[gk]** Linear relies on low-contrast borders (about 6-8% white in dark mode), greyscale UI with colour reserved for status icons, 13-14px dense body text, and 150-200ms ease-out transitions on everything.

### 10. Finch (self-care pet)
Sources: https://ixd.prattsi.org/2024/09/design-critique-finch-ios-app · https://screensdesign.com/showcase/finch-self-care-pet (via search)
- **[src]** Home has three things: the pet room, an adventure progress bar, and the day's goals with completion buttons. Progress is a bar toward a reward, not a score.
- **[src]** Quests are sequential, so the user finishes the top one before the next unlocks. One thing at a time reduces overload. This is the same idea as the Now card.
- **[src]** Animated feedback marks completion. "Pause mode" keeps a streak alive through a hard week, a deliberately guilt-free choice.
- **[src]** The critique: onboarding shows too many options at once, which violates progressive disclosure.

### 11. Opal (screen time)
Sources: https://apps.apple.com/app/opal-screen-time-for-focus/id1497465230 · https://makeheadway.com/blog/opal-app-review/ (via search)
- **[src]** One headline "Focus Score" splits the day into Focus time and Distracted time. It is a single number with a two-part breakdown.
- **[src]** Gems, streaks and milestones are a light gamification layer. The developer's planned home focused on "better score, gems and recommendations": three things only.
- **[gk]** Opal uses a dark, gradient-lit hero with a large score and very little chrome. Its premium feel comes from one rich hero over a flat, quiet rest of the screen.

### 12. Rise Science (sleep debt and energy)
Sources: https://apps.apple.com/us/app/rise-sleep-tracker/id1453884781 · https://sleepopolis.com/?p=117913 (via search)
- **[src]** The app is built around Sleep Debt and a melatonin window, and it tells you when to go to bed. **[gk]** The home screen leads with the Sleep Debt number plus a circadian energy curve for the day (peaks, dips, bedtime). The search found no source on the home layout.
- **[src]** Guidance is tied to clock times ("when to schedule your heaviest projects"), which turns the chart into a plan.
- **[gk]** The energy curve is a single smooth line on a 24h axis with a "now" marker. Labels sit directly on the peaks and dips, so there is no legend.

### 13. Hevy (workout logging)
Sources: https://www.hevyapp.com/features/track-workouts/ · https://www.hevyapp.com/features/workout-rest-timer/ (via search)
- **[src]** Each set is one row: SET, then PREVIOUS (last time's numbers, shown only while a workout is live), then kg, then reps, then a check at the end. Tapping the check completes the set and auto-starts the rest timer.
- **[src]** The rest timer sits per exercise under its note and can be adjusted in ±15s steps. It also runs as a Live Activity.
- **[gk]** A completed set row turns green-tinted, which is the feedback. Numbers use tabular figures, and the entry fields are borderless grey wells.

### Open-source analogues captured as samples (real UI, not the named products)
- **Edge** (github.com/OpenStrap/edge, Whoop-style)
  - Home leads with three rings (Recovery, Strain, Sleep) in one card, each with a 13px uppercase label, a ~22px value and "of 21" meta.
  - Then "At a glance" tiles, then "Today's plan".
  - The Sleep screen leads with a ~56px "9h 07m", then one chart, then two sentences.
  - The Health tab uses metric rows with trend arrows instead of prose.
- **Kadō** (github.com/scastiel/kado, Streaks/Things-style)
  - Serif "Today" title, a muted "Scheduled" label, then one grouped inset card holding all rows.
  - Each row: a coloured 40px icon, a name, small streak and percentage meta, and the completion control on the right (check, ± stepper, "+5m", or a "Slipped" pill).
  - A floating 3-tab capsule bar. The Overview is a habit × day colour grid.
- **LiftLog** (github.com/LiamMorrow/LiftLog)
  - One card per plan with a single filled "Start workout" button.
  - The active workout uses set tiles that fill solid on completion, with a pinned rest-timer bar.
- **Planify** (github.com/alainm23/planify, Things-style)
  - Today shows today's events as a compact time strip above the task list.
  - Overdue and Today are hairline-separated groups.
- **Caffeine Health** (github.com/ohuc/CaffeineHealth)
  - The hero chart carries the big number plus a one-line verdict ("Sleep should be unaffected") on the chart itself.

---

## 15 rules to apply

1. **Three zones, in this order, at 390×844.**
   - **Status strip, 88px or less:** a 13px muted date eyebrow, the day ring, and a one-line verdict.
   - **Now card:** the only elevated or tinted element on the screen.
   - **One timeline list.**
   - The first viewport must show the status strip, the Now card and the first three timeline rows.
   - Cap the Now card at about 360px. On training days, show a session summary ("5 lifts · ~50 min") with a "Start session" button, and open the set list in a sheet or on its own screen. In `w1720.png` the inline set list makes the card about 600px tall.
   - Move "Review last week", the input chips and the area tiles below a single "More" divider, or onto other tabs.
   - Target a page of 2 viewports or less (currently about 3).
2. **Type scale: five sizes and three weights only.**
   - Sizes: 11 (pills and badges only), 12 (eyebrow, uppercase, `letter-spacing:.06em`), 13 (meta), 15 (secondary), 17 (row/body), 20 (ring numeral only), and 28 (page title and the Now card title).
   - Weights: 400, 500 and 600. Remove 700 from body rows.
   - Hero numerals of 48-64px appear only on Area detail screens, for example "7h 12m" for Sleep. Allow one per screen.
   - Use `font-variant-numeric: tabular-nums` on every time, weight and score.
3. **Section labels are quiet.** Use 13px/600 in `--text-2`, sentence case, with 8px below them, and no "see all" link beside every heading. Replace "His day", "All areas" and the like with a whole-row tap target ending in a 12px chevron.
4. **Group rows; don't box every section.**
   - Use one grouped inset container per list: radius 16px, no border in light mode, and 1px hairline dividers inset 52px from the left so they start after the icon.
   - Each row is at least 52px tall with 16px horizontal padding.
   - Today should have three containers at most.
5. **Spacing runs on an 8pt rhythm.** Page gutter 16px. 8px between a label and its group. 24px between groups inside a zone. 40px between zones. Card padding 16-20px.
6. **Use one accent and three semantic colours.**
   - `--accent` appears only on the primary button, the current-time marker and the selected tab.
   - `--good` (green) means done. `--attn` (amber) means adjusted or needs attention. `--risk` (red) is reserved for Care and safety.
   - Links become `--text-1` with a chevron, not blue.
   - Area hues appear only as 2-3px ring strokes and 20px icons, never as text colour.
7. **Show elevation with surface steps, not borders.** Derive surfaces from one base, Linear-style. Use `color-mix(in oklch, …)`, or define them by hand:

   | Mode | Background | Card | Raised | Borders |
   |---|---|---|---|---|
   | Light | `#F4F4F6` | `#FFFFFF` | — | none |
   | Dark | `#0C0C10` | `#16161C` | `#1E1E26` | `rgb(255 255 255 / .07)` only |

   - Dark text: `#EDEDF0`, then 64% and 42% alpha tiers. Never use pure white text or pure black backgrounds.
   - The Now card background is `color-mix(in oklch, var(--accent) 10%, var(--card))`, with no border.
8. **Give the Now card exactly one primary action.**
   - Done is a full-width filled button: 48px tall, radius 12, 17px/600.
   - Skip becomes a 15px text button below it or at the right, not an equal outlined box.
   - "Why" becomes a row of evidence pills (rule 10).
   - The eyebrow reads "NOW · 7:30" in 12px uppercase, with "Adjusted" as an amber 11px pill.
9. **The day score is a ring, not a chip.**
   - A 64px ring with a 6px stroke, `stroke-linecap:round`, and a track at 12% opacity.
   - "4/12" sits centred at 20px/600 tabular. A 15px verdict sits beside it ("On track — 2 before noon").
   - **Empty state:** never show a lone "0". At the start of the day show the empty ring with "12 steps · first at 7:30". On day 1, replace the ring with "Your first day — start with breakfast".
10. **Explain "why" with chips and arrows, not paragraphs.**
    - Show at most 90 characters (one sentence) on the surface.
    - Evidence is 2-3 pills of 13px text, 28px tall, radius 14, for example "Slept 6h10 ↓" or "No hinge · 7d". Tapping a pill opens a bottom sheet with the chart.
    - Trend arrows are coloured with `--good` or `--attn`, so the claim is a glyph, not a phrase.
11. **Fold "Adjusted for you" into the timeline.**
    - An adjusted step gets an amber 6px dot plus an inline diff, "40 → 42.5 kg", in 13px.
    - Drop the separate list.
    - Show one coach tip at most on Today. It can be dismissed, and it is two lines at most.
12. **Timeline layout (Structured / Things).**
    - Left time column 52px wide, 13px muted tabular, right-aligned.
    - A 2px rail. A current-time accent line with an 8px dot.
    - Past steps collapse to one row, "✓ 3 done · 1 skipped".
    - The next three steps are expanded. The rest collapse to "Later · 7" (a row, not a blue link).
    - Bound the timeline to his wake-to-bed window.
    - Completion uses a 26px circle on the right of the row (Hevy/Kadō).
13. **Completion motion: small, quick, once.**
    - The checkbox fills over 160ms with `cubic-bezier(.2,.8,.2,1)` and scales .9 → 1.04 → 1. The check path draws in over 200ms.
    - The row fades to 50% and collapses after 400ms. The ring arc animates its `stroke-dashoffset` over 600ms ease-out. Call `navigator.vibrate?.(10)`.
    - The only bigger celebration is closing the ring. Under `prefers-reduced-motion`, use a plain opacity change.
14. **Close-the-day is a ritual, not a permanent textarea (Sunsama).**
    - From 20:00, or after the last step, show a single row: "Close the day · 2 min".
    - It opens a full-height sheet with three steps: tick or skip the leftovers, quick-log chips, and one sentence.
    - Before then, the Today screen shows no text box.
15. **Keep navigation and the bottom of the page calm.**
    - Use 4 tabs, as Oura, Gentler and Kadō trimmed to 3-4: Today, Areas, Character, More (Library and Care).
    - Trade-off: this puts the helplines two taps away. Either keep Care as its own tab, or put a permanent "Need help now" row at the top of More and in Character.
    - The tab bar is fixed: `backdrop-filter: blur(20px)` over a 85% opaque background, a 1px top hairline, 49px plus `env(safe-area-inset-bottom)`.
    - Confirm the page has `padding-bottom: calc(49px + env(safe-area-inset-bottom) + 24px)` (likely already fine).
    - The week strip shows 7 columns with an 8px dot per day: filled = done, half = partial, ring = today. Drop the underline bars.
    - Area rows read "On track" or "1 change" neutrally, never "N things to fix".

---

## Sample PNGs
Folder: `/tmp/claude-0/-home-user-opengym/c869b7bf-3bcb-548f-83cc-b9b5a70991c8/scratchpad/research/samples/`. All are open-source analogues taken from GitHub READMEs and App Store screenshot assets.

- `analogue-edge-whoop-style-home-three-rings-dark.png`: Whoop-style home. A greeting, three rings with label/value/"of" meta in one card, "At a glance" metric tiles, and "Today's plan" rows.
- `analogue-edge-sleep-hero-number-then-chart-dark.png`: one hero number ("9h 07m", about 56px), two supporting stats, one hypnogram, then two plain sentences of "why".
- `analogue-edge-health-metric-rows-trend-arrows-dark.png`: grouped metric rows with a right-aligned value and a coloured trend arrow in place of prose, plus a segmented sub-nav.
- `analogue-kado-today-single-grouped-list-light.png`: serif "Today" title, a muted section label, one inset grouped list, a per-row completion control (check, stepper, "Slipped" pill), and a floating 3-tab capsule.
- `analogue-kado-today-dark-mode.png`: the same screen in dark mode. A soft charcoal card on near-black, with hues kept only in the icons and checks.
- `analogue-kado-overview-habit-week-grid.png`: habit × day colour grid. A dense "week strip" done with colour tiles instead of text.
- `analogue-liftlog-plan-cards-one-cta-each.png`: plan cards, each listing exercises with right-aligned sets × reps and a single filled primary button.
- `analogue-liftlog-active-workout-set-tiles-rest-timer.png`: live workout. Set tiles fill solid when done, and a pinned rest-timer bar sits at the bottom.
- `analogue-planify-things3-style-today-dark.png`: Things-style desktop Today. A compact time strip of events above hairline-grouped "Overdue" and "Today" lists, with coloured smart-list tiles.
- `analogue-caffeine-home-chart-hero-with-plain-verdict.png`: a chart as the hero, with the big number plus a one-line verdict printed on the chart.
