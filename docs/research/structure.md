# Peak System: structure and life areas

> Written for the vanilla-JS prototype that preceded this app (see [../HISTORY.md](../HISTORY.md)). File names, paths and screenshots mentioned here are the prototype's, not this repository's.

Research note for restructuring the app's information architecture. Date: 30 Nov 2026. No app files were changed.

**Bottom line.** Keep the health core. Split "Mood and people". Turn "Focus and energy" into "Focus and work". Add Money as a light area. Dissolve "Skin and looks" into the other areas. That gives 8 areas in three groups:

- **Body:** Sleep, Training, Food and body, Limits
- **Mind:** Mood and stress, Focus and work
- **Life:** People, Money

Cut the tabs from 5 to 4: **Today · Week · You · Know**. Each tab is one cadence:

- Today holds the day.
- Week holds the plan and the review.
- You holds the 12-week season, the identity line and the areas.
- Know merges Library and Care.

The weekly review, already a card in the app (`reviewCard`), becomes the engine that writes next week's Today.

---

## 0. What the app already does (read from the code)

- **Areas are already split into listed and active.** Setup asks him to "pick two or three areas" (`state.areas`). Only active areas add check-in fields (`ciFields`) and coach rules. `dayPlan` adds some steps only when their area is on (`skin` needs looks, `social` needs mood, `drinks` needs limits). The restructure should keep this rule: **8 listed, 2 to 3 in focus.**
- **A weekly review already exists.** `reviewCard` appears from Sunday. It shows a ring per active area and one suggested fix from `coach()`, with three buttons: "Rewrite that plan", "Add [next area]" and "Keep my plans". It is a good seed but it is backward-looking only. Nothing in it sets next week's training days, drink nights or priorities.
- **The day already adapts.** `adapt()` does several things:
  - shifts bedtime toward his recent nights in 15-minute steps
  - caps weekend lie-ins
  - after a short night: moves coffee to noon, adds a nap and drops a training set
  - sets drink limits per weekday
  - adds a recovery day after 5 or more drinks
  - adds a protein breakfast when protein keeps falling short
  - shrinks steps he keeps skipping (`LITE`) and grows steps he never misses (`GROW`)
  - adds daylight and people after three low-mood days
  - proposes moving a training day he keeps missing

  This is the strongest part of the product. It works at the day level only and should feed the week.
- **Character duplicates other tabs.** Its rules carry metric keys (`CM`: wake, bed, phone, caf, drinks4, vice, protein, out, social, steps, blocks, sun, skin, train3). Most of them are the same measures as the area goals. The day timeline repeats Today and the week repeats a week view.

---

## 1. Areas: verdicts, evidence and the step each one drives

The test for an area is that it **drives his days**. That means a concrete step, a time it fires, and a way it gets ticked. Anything that fails the test becomes a step inside another area, a season goal, or reference content.

### Existing areas

| Current area | Verdict | New home | One-line evidence | Daily / weekly step |
|---|---|---|---|---|
| Sleep | **Keep** | Body: Sleep | Rank 1 in the guide. Regularity predicted health better than duration (guide). | Daily: wake, phone down, in bed, last caffeine. Weekly: average and spread of bedtimes. |
| Training | **Keep, widen** to "Training and movement" | Body: Training | Each extra 1 MET of cardio fitness went with about 13% lower all-cause mortality (Kodama 2009, 33 studies). Lifting is the direct route to his muscle goal. | Daily: train on planned days, or 7k steps. Weekly: 3 sessions plus 1 cardio or sport. Every season: a fitness check (e.g. a timed 2.4 km run). |
| Food | **Keep, merge in body composition** as "Food and body" | Body: Food and body | One weekly weight trend drives every eating decision (guide: under-eating is the likeliest stall). Splitting nutrition from body composition would duplicate the same signal. | Daily: protein, veg, creatine and a morning weigh-in. Weekly: weight average vs last week, plus waist. |
| Focus and energy | **Restructure** as "Focus and work" | Mind: Focus and work | Caffeine timing and daylight are really inputs to sleep and mood. The behaviour that is about focus is the focus block, which is work or study. | Daily (workdays): one focus block, notifications off. Weekly: name and finish one priority. |
| Mood and people | **Split** into Mood and stress plus People | Mind: Mood and stress; Life: People | Social ties had 50% higher odds of survival across 148 studies (Holt-Lunstad, already in the app). 42% of Australians aged 18 to 24 report persistent loneliness (Ending Loneliness Together 2023). Combined, people gets one tick hidden inside a mood area. | See the Mood and stress and People rows in the candidate table. |
| Alcohol and vices | **Keep, widen** as "Limits" (alcohol, nicotine, cannabis, betting, sun) | Body: Limits | Peer-normal drinking, vaping and betting are all above guideline (guide rank 7). Sunscreen is the cheapest harm-reducer for an Australian 22-year-old (guide rank 9). Betting stays here because it has guide content and an existing goal; Money shows it read-only. | Fri and Sat: set a drink limit before going out. Daily close: drinks (zero counts) and any nicotine. UV 3 or above: SPF on. |
| Skin and looks | **Drop as an area** | sun → Limits; build and BMI → Food and body; skin routine → optional custom step; "look better" → a season goal | Its three goals are SPF, a skin routine and 7 hours of sleep, which duplicates Sleep. The evidence-backed parts (SPF, sleep, protein and veg for skin colour, muscle) already live elsewhere. Looks is an *outcome* he wants, not a behaviour area. | Looks becomes a season goal that pulls steps from Sleep, Food and body, Training and Limits. |

### Candidate additions

| Candidate | Verdict | Home | Evidence and how strong it is | Step |
|---|---|---|---|---|
| Work, study and career | **Add**, merged with focus | Mind: Focus and work (full area) | NEET status went with OR 1.28 for mental ill-health across 24 studies (Gariépy 2021). That is modest and says little about an employed person or student. Competence is one of SDT's three needs, supported by a 2023 meta-review of 60 meta-analyses. It is also Newport's "craft" bucket. **Mostly framework-based; the guide has no content on it.** | Daily: focus block on workdays (the existing `blocks` field). Weekly: "one thing that moves work or study forward", ticked done or not. |
| Money | **Add as a light area** (weekly cadence only, no ring at first) | Life: Money | A systematic review of 40 studies found financial stress linked to depression; it is observational. In the RAND cohort, lower financial wellbeing predicted later depression and anxiety, but debt alone had no independent effect. In the Monash Youth Barometer 2025, financial stress among 18 to 24s held steady. BNPL use is reported as 27% or 53% depending on the source and year, so treat both as unconfirmed. Wheel of Life's only empirical test found financial and career factors shaped the score–happiness link. **Weak to moderate, and there is no guide content**, so the area starts without coach rules. | Weekly (5 min, during the review): check the balance, spent vs plan, one bill or saving move. Betting stays tracked in Limits; Money shows that line read-only. |
| Relationships and romance | **Merge** into People | Life: People | Romantic relationship *quality* is linked to mental health in young adults, but modestly (r ≈ 0.23 in a meta-analysis). Longitudinal data show the arrow also runs from mental health to relationships. Partnered vs single is not established as causal. **Do not build a dating tracker.** | Daily (when active): one message, call or meet-up. Weekly: one specific plan with a person (the existing "Sunday evening, message two people" if-then). |
| Learning and skills | **Merge** into Focus and work | Mind | Adult learning is associated with life satisfaction and resilience, but the studies are observational and reverse causation is likely (BIS review). | Weekly: one skill session (course, instrument, language), which can be the weekly priority. |
| Purpose and meaning | **Not an area.** It lives in You as the identity line and the season "why" | You | Purpose went with lower mortality (RR 0.83; Cohen 2016). Reanalysis suggests reverse causation: the link shrinks when current health is controlled. There is no daily behaviour to tick. | Each season: "What do I want this season to be about?" One line. |
| Recovery and stress | **Merge** into Mood and stress | Mind | High life stress slowed training recovery (n = 31, small). Exercise had the largest stress-reduction effect, then mindfulness and slow breathing (guide). | When stress is logged High: 5 minutes of slow breathing or a walk. Weekly: count of high-stress days. |
| Movement beyond lifting (cardio fitness) | **Merge** into Training | Body | Kodama 2009: each extra 1 MET went with about 13% lower mortality and 15% fewer CVD events. Most of the step benefit comes by about 7k steps a day (guide). | Weekly: 1 cardio or sport session (the goal already exists). Daily: steps. Each season: fitness check. |
| Environment and digital use | **Distribute; not an area** | Sleep (phone out of the bedroom); Focus and work (notifications off during blocks); Mood (optional social-media cap) | Removing constant phone access improved attention and wellbeing in a 467-person trial (guide). Cutting social media reduced depressive symptoms in a 2025 meta-analysis of 10 RCTs, but another preregistered meta-analysis found no effect on affect or life satisfaction. **Mixed evidence.** | Phone-down step (exists). Notifications-off is part of the focus-block step. |
| Nutrition vs body composition split | **Do not split** | Body: Food and body | The same weekly weight and waist trend decides whether he eats more. Two areas would double-count. | As in the Food row above. |

### Final list (8 areas)

| Group | Area (id) | Type | Daily ticks on Today? |
|---|---|---|---|
| Body | Sleep (`sleep`) | Full | Yes |
| Body | Training and movement (`train`) | Full | Yes, on training days, plus steps |
| Body | Food and body (`fuel`) | Full | Yes |
| Body | Limits (`limits`) | Full | Fri and Sat drink limit; SPF on UV days; drinks at close of day |
| Mind | Mood and stress (`mood`) | Full | Mood, energy and stress at close of day; daylight step |
| Mind | Focus and work (`focus`) | Full but light coaching (no guide content beyond focus blocks) | Workdays only |
| Life | People (`people`, new) | Full | One reach-out step when active or after low mood |
| Life | Money (`money`, new) | **Light: weekly only** | **No.** It lives in the weekly review |

**Rules:**

- At most 3 areas are in **focus** at once (full coaching and daily steps). People counts toward the cap. Money does not, because it has no daily steps: it is always on as one weekly step. The rest are **on hold**: one standard each, tracked with 14-day dots and shown only in the weekly review. This follows the guide's "moderate number of changes" finding.
- The cost of adding People, Money and Focus and work is real. The guide and Library have no graded claims for work, money or romance. Either add a short evidence section for each before shipping coach rules, or ship them as light areas with a single weekly step and no coach.

### Field migration (for implementation)

| Field / CM key | Today | Moves to |
|---|---|---|
| `phone`, `wake`, `bed`, `sleep7` | Sleep | Sleep (unchanged) |
| `caf` | Sleep + Focus | Sleep only (its job is protecting sleep). Remove from Focus goals. |
| `out` | Focus | Mood and stress (the day-plan step stays at wake+10 with its body-clock reason) |
| `energy` | Focus goal | Global check-in (it already is one). Chart it in Mood and stress. |
| `blocks` | Focus | Focus and work |
| `mood`, `stress` | Mood | Mood and stress |
| `social` | Mood | People. The Sunday "message two people" if-then moves with it. |
| `drinks`, `drinks4`, `dry` | Limits | Limits |
| `vice` (multi) | Limits | Stays in Limits, betting included, so the `vice` rule key stays in one area. Money reads the betting value (2) read-only for its weekly view. |
| `sun` | Looks | Limits |
| `skin` | Looks | Optional custom step (`state.xf`), off by default |
| BMI/build `extra` | Looks | Food and body |
| `train`, `steps`, `train3` | Training | Training and movement |
| `protein`, `veg`, `crea`, weight, waist | Food | Food and body |
| `state.areas` containing `looks` | — | Replace with `limits` (where `sun` now lives). If `limits` is already active, add `fuel` when fewer than 3 areas are active. |
| `state.areas` containing `mood` | — | Keep `mood` (now Mood and stress). Also add `people` if fewer than 3 areas are active, because the `social` step used to come with `mood`. |
| Character `rules` and `wont` | Character | Each one becomes the **standard** of the area its CM key maps to. Untracked ones (`m: "none"`, e.g. "No driving tired or drunk") go to a short "Standards" list in You. |
| New: `prio` (weekly) | — | Focus and work: weekly priority done, yes or no |
| New: `money` (weekly) | — | Money: weekly check done, plus an optional "spent vs plan" (under / on / over) |
| New: season fitness check | — | Training: once per season |

---

## 2. Navigation and cadence

### Tabs: Today · Week · You · Know (4)

| Tab | Cadence | Contains | Comes from |
|---|---|---|---|
| **Today** | Day | Now step (Done/Skip); the rest of today's steps; plan adjustments with their reasons; one coach tip; close-the-day box (mood, energy, stress, drinks, anything else not yet ticked). A one-line identity header. A compact week strip that links to Week. | Today now. Area tiles are removed (they move to You). |
| **Week** | Week | This week's plan: training days and time, drink nights and limits, one social plan, one work priority, the money check. A scorecard per active area (rings) and 14-day dots for on-hold standards. The Sunday review ritual. Proposals such as "Move Wednesday training to Thursday?". One-off Care items due this week ("Book a skin check"). | The week view from Character, `reviewCard`, `adapt().props` |
| **You** | Season (12 weeks) | The identity line ("who you're becoming"); the season: 1 outcome goal, 2 to 3 focus areas and a start/end date; the 8 areas grouped Body / Mind / Life, each with its goal ring, if-then plan, chart, standard and an evidence snippet; the untracked standards list; profile and settings. | Character plus Areas |
| **Know** | Reference | Two sections: **Evidence** (about 150 graded claims plus the ranked 10-habit protocol) and **Help** (helplines, GP warning signs, one-off checkups). A persistent "Need help now" link in the header or footer goes straight to the helplines from any tab. | Library plus Care |

### Why this structure

- **One cadence per tab** (day, week, season, reference). This is how leading products converged:
  - Oura folded five tabs (Home, Readiness, Sleep, Activity, Resilience) into three (Today, Vitals, My Health), moving from metric tabs to time and purpose tabs.
  - Whoop has a home screen with dials, a Plan tab with a **Weekly Plan**, and a Monday Weekly Performance Assessment.
  - Sunsama separates daily planning from a guided weekly review and planning ritual. It sets **weekly objectives, not tasks**, and carries over what is unfinished.
  - Fabulous structures change as multi-week "journeys", which is the same idea as a season.
- **Merge Character and Areas.**
  - Character's tracked rules are mostly the same metrics as area goals, so he currently sees the same behaviour twice with two different scores.
  - The parts with the best evidence are self-monitoring (d = 0.40, Harkin 2016) and if-then plans. If-then plans scored d = 0.65 in the 2006 Gollwitzer and Sheeran meta-analysis; later health-behaviour estimates are closer to g ≈ 0.3. Both live naturally in areas.
  - Identity framing is weakly supported: self-identity correlated about 0.33 with past behaviour (Rise 2010, correlational), and Wood found no habit–identity link in students. Keep it as **one line** at the top of You and on Today. Don't give it its own tab.
- **Merge Library and Care into Know.** Both are reference material he visits rarely. One tab for "look things up" keeps the tab bar to four. Apple's guidance is to use the minimum number of tabs; third-party guides suggest 3 to 5 on iPhone.
  - Care's *actions* (checkups to do once) should not stay buried in reference. Surface them as one-off items in Week and in the season checklist.
  - The helplines stay one tap away everywhere.
- **The quarter becomes a 12-week "season".** Long enough for habits to form: the median was 59 to 66 days in the guide's meta-analysis, and Lally's average was 66 days with a range of 18 to 254.
  - Start seasons on a temporal landmark (a Monday, the 1st of a month, a birthday, the start of semester). The fresh-start effect (Dai, Milkman and Riis 2014) is **observational**, from gym check-ins and Google searches.
  - At the end of a season: re-rate the 8 areas 1 to 10, Wheel-style. Use the ratings **only as a prompt for choosing the next focus areas, never as a score**: the Wheel of Life has essentially no psychometric validation.
  - Also at season end: the fitness check, weight and waist, an optional photo, and the next season's goal.

---

## 3. The weekly loop (5 minutes, Sunday evening; Monday morning as fallback)

The current `reviewCard` already covers parts of steps 1 and 3. Steps 2, 4 and 5 are new.

1. **Look back (about 60 s, no typing).** The app fills it in:
   - a ring per focus area vs last week
   - dots for on-hold standards
   - this week's best and worst day by step completion
   - one personal pattern from his data, such as "Nights after 4+ drinks: 1 h 10 less sleep" or "Focus blocks happened 4 of 5 days you were up by 7:30"
2. **Rate and name the obstacle (about 30 s).**
   - "How was the week?" on a 1 to 5 scale.
   - "What got in the way most?" with chips pre-ranked from his data: late nights, drinking, work or study load, low mood, travel, nothing.
   - This is the obstacle step of mental contrasting (WOOP). Health-behaviour meta-analysis: g ≈ 0.28 at up to 4 weeks.
3. **Keep one, fix one (about 60 s).**
   - The app proposes the fix from `coach()` and `adapt()` patterns, e.g. "Weekend bedtimes are 75 minutes late".
   - He accepts it or picks another, then edits or accepts **one if-then plan** aimed at the named obstacle.
   - Steps he hit 6 or 7 times out of 7 get offered a level-up. Steps he hit under 50% get offered a shrink (the `GROW`/`LITE` logic, raised to the week).
4. **Place the week (about 2 min).** Tap through:
   - training days and time (pre-filled; accept any proposal to move a missed day)
   - drink nights and the limit for each
   - one social plan (who and when)
   - one work or study priority
   - the 30-second money check, done right there
   - any one-off Care item due
5. **Commit (5 s).** A "Start the week" button. On Monday, Today is built from this plan: which days carry Train, which nights carry "Set your drink limit", when "Reach out" fires, the focus-block day pattern. Unfinished priorities carry over (as in Sunsama). Every 4th week the review adds the season check-in line ("4 of 12 weeks; on track?").

**How strong the evidence is for this loop.** No trial has tested a weekly review on its own. The support is indirect: self-monitoring, stronger when written down or shared (d = 0.40, Harkin 2016); implementation intentions for physical activity (g ≈ 0.31; the action/coping-planning review linked below returned no pooled effect in the text retrieved); mental contrasting (g ≈ 0.28); and fresh-start timing (observational). Whoop, Sunsama and Fabulous all built a weekly or multi-week ritual, which is product convergence, not proof.

---

## 4. What keeps a 22-year-old using it after week 3

Real-world retention is the core problem. The median mental-health app kept **3.3% of users at day 30** (Baumel 2019, 93 apps). Up to 80% of mHealth participants log in fewer than twice (2020 meta-analysis). Week 3 is when novelty has gone and the first bad weekend has happened.

### The five that matter most

1. **The weekly plan-and-review ritual, with a Monday fresh start** (section 3).
   - It turns a pile of daily ticks into a story ("this week I fixed X") and is the natural re-entry point after a bad week.
   - Evidence: monitoring d = 0.40; if-then plans for physical activity g ≈ 0.31; fresh-start (observational); product convergence (Whoop WPA and Weekly Plan, Sunsama).
2. **Lapse-proof design: no hard streaks, plus a re-entry flow.**
   - Show "14-day dots" and "never miss twice" rather than a streak counter.
   - After 2 or more days away, open with a **restart day**: 2 to 3 steps only, no red, no backlog to clear.
   - Use self-compassionate copy after misses.
   - Evidence:
     - Lally 2010: missing one day did not materially affect habit formation, though long gaps did.
     - Silverman et al. 2023 (JCR): broken streaks reportedly lead people to quit the platform. This is described by secondary sources; the paper itself was not checked.
     - Breines and Chen 2012: self-compassion after failure increased effort to improve. The reported percentages are second-hand.
3. **Logging that takes about 30 seconds a day, with passive data where possible.**
   - One-tap steps (exists), a single close-the-day box (exists).
   - Import steps and sleep from Apple Health or Google Fit when available. Ask nothing that can be inferred.
   - Evidence: burden is a named driver of disengagement (MiWaves JITAI pilot, qualitative); minimal-use rates are very high (as above); Rise and Whoop lean on passive data. The causal size of the effect is not established.
4. **Visible progress on what he actually cares about, plus personal findings.**
   - Lift PRs ("Squat 60 → 72.5 kg"), the weekly weight trend, a monthly waist and optional photo.
   - Short "what works for you" findings from his own logs (like Whoop's Journal behaviour → recovery view).
   - Evidence: progress monitoring d = 0.40; the guide notes that personalisation did significantly better than generic apps. Photos as a motivator are **untested**. Make the photo opt-in and monthly at most, with the Butterfly line already in Food: the guide links viewing muscularity content to probable muscle dysmorphia.
5. **One or two well-timed nudges a day, plus a home-screen widget showing the Now step.**
   - Evidence: HeartSteps (Klasnja 2019) was a micro-randomised trial in 44 adults over 6 weeks that tested contextually tailored activity suggestions. Its design papers chose about 2 suggestions a day to limit habituation, and a later paper cites evidence that the effect declines over time (Klasnja 2018). **The size of the short-term step effect was not confirmed here** (PubMed was blocked).
   - Finch's widget is credited with driving D1/D7 retention of 54%/37%. **Those figures are unverified (Sensor Tower via a blog).**
   - Implementation note: the app is a single web page, so this needs it to work as an installable web app (PWA) with notification permission.

### Three things not to add

1. **More areas, metrics or trackers** (hydration, meditation minutes, HRV, journaling word counts, supplements beyond creatine, a dating tracker). A moderate number of changes beat very many (guide), and every extra field adds logging burden. Streaks caps users at 24 tasks shown as pages of six; Peak should be far tighter.
2. **Streak counters, points, leaderboards or a public feed.** Broken streaks predict quitting (see feature 2). A meta-analysis of mHealth social features found a **non-significant** effect on physical activity, and comparison feeds work against the guide's warning on appearance content and muscle dysmorphia. Peer *support* is different: peer-support apps had the highest 30-day retention in Baumel 2019 (8.9% vs a 3.3% median). So a single opt-in share of the weekly card with one or two mates is worth testing. A ranked feed is not.
3. **A composite "life score" or readiness number.**
   - The Wheel of Life is essentially unvalidated.
   - PERMA correlated r = 0.98 with ordinary subjective wellbeing (Goodman 2018), so multi-domain wellbeing scores mostly measure one general factor.
   - Without a wearable, a "readiness" number would be false precision.
   - Keep the day completion count ("6 of 9 steps") and per-area rings. Do not roll them into one grade.

---

## 5. Frameworks considered (what was taken from each)

| Framework | What it says | What it gave this design | Evidence strength |
|---|---|---|---|
| WHOQOL-BREF | 4 domains: physical, psychological, social relationships, environment (which includes **financial resources**) | Body / Mind / Life grouping; money belongs in a life model | Validated instrument (WHOQOL Group 1998) |
| Self-determination theory | Autonomy, competence and relatedness needs predict wellbeing | People (relatedness), Focus and work (competence), self-chosen focus areas and goals (autonomy) | Strong: meta-review of 60 meta-analyses (Ryan 2023). The needs do not always act independently (Van den Broeck 2016). |
| PERMA | Positive emotion, engagement, relationships, meaning, accomplishment | Meaning goes in the season "why", not an area | r = 0.98 overlap with subjective wellbeing (Goodman 2018) |
| Wheel of Life | 8-ish domains rated 1 to 10 | A seasonal prompt only | Essentially unvalidated; one 2026 study |
| Newport's deep life | Constitution, craft, community, contemplation | Body+Mind ≈ constitution, Focus and work ≈ craft, People ≈ community, season reflection ≈ contemplation; 30-day experiments ≈ seasons | Opinion and framework |
| Attia and Huberman "pillars" | Exercise, nutrition, sleep, emotional health (+ drugs and supplements); Huberman's lists vary (sleep, light, movement, nutrition, relationships) | Confirms the Body core plus Mood and People | Expert framing, not a validated model |
| Tiny Habits (Fogg) | Make it tiny, anchor it, celebrate | The `LITE` shrink and the restart day | **No randomised trial found** |
| Implementation intentions | If-then plans | One if-then per area, rewritten weekly | d = 0.65 (2006); later about 0.3 |
| Lally habit timing | 66 days on average, range 18 to 254 | 12-week seasons; one miss is fine | Small study (82 completers), confirmed by a later meta-analysis (guide) |

### Products referenced

- **Oura:** 5 tabs to 3, by purpose and time.
- **Whoop:** home dials, Plan tab with Weekly Plan, Journal behaviour → recovery, Monday WPA, and "missing goals is normal" copy.
- **Sunsama:** guided daily and weekly rituals, weekly objectives, carry-over.
- **Finch:** user-chosen goals and a widget; retention figures unverified.
- **Fabulous:** multi-week journeys (incubated at Duke's Center for Advanced Hindsight).
- **Streaks:** at most 24 tasks, in pages of 6.
- **Rise:** sleep debt drives a daily energy schedule, the same idea as `adapt()`.
- **Ultrahuman:** searched, no usable source found. **Not used.**

---

## Sources

- WHOQOL Group (1998), WHOQOL-BREF development — https://pubmed.ncbi.nlm.nih.gov/9626712/ ; scoring manual https://depts.washington.edu/seaqol/docs/WHOQOL-BREF%20and%20Scoring%20Instructions.pdf
- Ryan et al. (2023), SDT meta-review of 60 meta-analyses — https://selfdeterminationtheory.org/wp-content/uploads/2023/01/2023_RyanDuineveldDiDomenicoEtAl_Meta.pdf
- Goodman et al. (2018), PERMA vs subjective wellbeing r = 0.98 — https://scottbarrykaufman.com/wp-content/uploads/2017/10/Measuring-well-being-A-comparison-of-subjective-well-being-and-PERMA.pdf
- Wheel of Life empirical test (2026) — https://doaj.org/article/afb10087376f4c319cd5fbe6bca15613 ; practitioner overview https://positivepsychology.com/wheel-of-life/
- Newport, The Deep Life — https://calnewport.com/the-deep-life-some-notes/
- Attia's pillars — https://www.outsideonline.com/health/training-performance/peter-attia-longevity
- Kodama et al. (2009), cardiorespiratory fitness and mortality — https://read.qxmd.com/read/19454641/
- Cohen, Bavishi and Rozanski (2016), purpose and mortality — https://www.midus.wisc.edu/findings/pdfs/2243.pdf ; reverse-causation critique https://medrxiv.org/content/10.1101/2022.03.13.22272312v1.full.pdf
- Gariépy et al. (2021), NEET and mental health meta-analysis — https://pmc.ncbi.nlm.nih.gov/articles/PMC8687877
- Guan et al. (2022), financial stress and depression systematic review — https://pubmed.ncbi.nlm.nih.gov/35192652/ ; RAND emerging adults — https://www.rand.org/pubs/external_publications/EP71437.html
- Monash Australian Youth Barometer 2025 — https://lens.monash.edu/2025/11/14/1388010/housing-insecure-work-and-mental-health-australias-young-people-are-losing-faith-in-the-future
- Ending Loneliness Together 2023 (42% of 18 to 24s) — https://www.thedailyaus.com.au/health/two-in-five-young-aussies-are-persistently-lonely
- Romantic relationships and mental health meta-analysis — https://cambridge.org/core/journals/european-psychiatry/article/how-much-does-love-really-hurt-psychopathology-and-romantic-relationships-a-metaanalysis/F0A60DD19551A27AC4914E06AA080CE7 ; direction of effects https://pmc.ncbi.nlm.nih.gov/articles/PMC4567900
- Adult learning and wellbeing (BIS) — https://assets.publishing.service.gov.uk/media/5a79add7e5274a684690b4c4/12-1243-review-wider-benefits-of-adult-learning.pdf
- Social media reduction and depression, meta-analysis of RCTs — https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12651081/ ; abstinence null on affect https://pubmed.ncbi.nlm.nih.gov/40038410/
- Lally et al. (2010), habit formation — https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit ; https://bps.org.uk/research-digest/how-form-habit
- Tiny Habits (no trial found) — https://bjfogg.com/tiny-habits
- Rise et al. (2010) and habit–identity evidence (via Verplanken and Sui 2019) — https://pmc.ncbi.nlm.nih.gov/articles/PMC6635880
- Implementation intentions and MCII — https://www.frontiersin.org/articles/10.3389/fpsyg.2021.565202/full ; mental contrasting for health https://pubmed.ncbi.nlm.nih.gov/30879403/ ; planning for physical activity https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9223740/
- Dai, Milkman and Riis (2014), fresh-start effect — https://faculty.wharton.upenn.edu/wp-content/uploads/2014/06/Dai_Fresh_Start_2014_Mgmt_Sci.pdf
- Silverman et al. (2023), broken streaks (secondary) — https://thedecisionlab.com/insights/consumer-insights/streak-creep-the-perils-of-too-much-gamification
- Breines and Chen (2012), self-compassion — https://pubmed.ncbi.nlm.nih.gov/22645164/
- Baumel et al. (2019), app retention — https://pmc.ncbi.nlm.nih.gov/articles/PMC6785720
- mHealth minimal use and self-monitoring retention — https://pmc.ncbi.nlm.nih.gov/articles/PMC7556375 ; https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6062090/ ; burden (MiWaves) https://arxiv.org/pdf/2502.17645
- Perski et al. (2017), engagement framework — https://pmc.ncbi.nlm.nih.gov/articles/PMC5526809
- Klasnja et al. (2019), HeartSteps micro-randomised trial — https://pubmed.ncbi.nlm.nih.gov/30192907/
- mHealth social features meta-analysis (non-significant) — https://www.nature.com/articles/s41746-018-0051-3.pdf
- Apple HIG, tab bars — https://developer.apple.com/design/human-interface-guidelines/tab-bars
- Oura app redesign — https://www.engadget.com/wearables/ouras-new-app-brings-enhanced-health-insights-and-longer-fertility-window-predictions-171329174.html (ouraring.com was blocked by the network)
- Whoop home screen, Weekly Plan and WPA — https://www.whoop.com/thelocker/the-all-new-whoop-home-screen ; https://www.whoop.com/thelocker/set-and-reach-your-goals-with-weekly-plan ; https://whoop.com/thelocker/new-weekly-performance-assessment
- Sunsama weekly planning and review — https://help.sunsama.com/docs/weekly-planning ; https://roadmap.sunsama.com/changelog/weekly-planning-ritual
- Finch widget and retention (unverified figures) — https://www.deconstructoroffun.com/blog/x0hd2ssr80y5n7gv0w967pg7hwd7tl
- Fabulous (Duke incubation, journeys) — https://design.google/library/engagement-is-fabulous-health-app
- Streaks (24-task cap) — https://apps.apple.com/app/id963034692
- Rise (sleep debt, energy schedule) — https://apps.apple.com/app/id1453884781
- The source guide and the app code in the scratchpad (`guide.md` "Making it stick"; `app_a.js` LIFE, FIELDS, reviewCard; `part_adapt.js`; `part_char.js`; `part_run.js`)
