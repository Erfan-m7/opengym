# Life areas: what "all aspects of life" means for the engine

The engine's job is to run a person's whole life, not their training. This note works out which
areas that covers, checks the list against established frameworks so nothing important is missing,
and defines each area in the terms the engine needs: what it holds, what it controls, what time it
claims, what it watches, how it is simulated and where it must not go.

## 1. Frameworks used

No single framework is "the" list of life areas, so the engine's list is built from five that
approach the question from different sides, and then checked against each.

| Framework | What it is | Its areas |
| --- | --- | --- |
| **WHOQOL-BREF** (World Health Organization) | Quality-of-life instrument, 24 facets in four domains | Physical health (sleep and rest, energy, mobility, daily activities, pain, work capacity) · Psychological (feelings, self-esteem, body image, thinking and learning, personal beliefs) · Social relationships (relationships, support, sex life) · Environment (money, home, safety, health care, information and skills, leisure, physical surroundings, transport) |
| **OECD Better Life Index** | What matters for a good life, 11 topics | Housing · Income · Jobs · Community · Education · Environment · Civic engagement · Health · Life satisfaction · Safety · Work-life balance |
| **Gallup's five elements of wellbeing** | Five factors from a global study | Career · Social · Financial · Physical · Community |
| **PERMA** (Seligman) | Elements of psychological wellbeing | Positive emotion · Engagement · Relationships · Meaning · Accomplishment |
| **American Time Use Survey** (US Bureau of Labor Statistics) | Where the hours of a day actually go, 17 major categories | Personal care (sleep, grooming, health self-care) · Household activities · Caring for others · Work · Education · Purchases · Eating and drinking · Socialising, relaxing and leisure · Sports and exercise · Religious and spiritual · Volunteering · Calls and mail · Travel |

The first four say what a good life consists of. The fifth is different and matters more to an
engine: it is an accounting of time. A person has 168 hours a week, and an engine that schedules
some of them has to know what the rest are for.

Facets of WHOQOL beyond those returned by the search (the psychological and social lists, and part
of the environment list) are given from general knowledge of the instrument and should be checked
against the WHOQOL-BREF manual before being quoted anywhere user-facing.

## 2. The engine's areas

Eighteen areas in six groups. Eight exist in the app today (marked ●); ten are new (○). The
**Edge** group and the widening of Looks into Presentation come from the engine's aim, set out in
`high-performer.md`: a person who is well above average, with the benefits arriving early.

| Group | Area | In one line |
| --- | --- | --- |
| **Body** | ● Sleep | Enough sleep at regular times |
| | ● Training | Strength, conditioning, sport and daily movement |
| | ● Food | Enough energy and protein, mostly real food |
| | ○ Health | Looking after the body beyond training: check-ups, teeth, eyes, injuries, medication routines |
| | ● Presentation | Skin, grooming and outfits: how you are received (today's Looks, widened) |
| **Mind** | ● Focus | Attention, deep work, energy through the day |
| | ● Mood | How you feel, stress, and what to do when it dips |
| **Edge** | ○ Learning | What you study and, above all, how: the techniques that make learning fast |
| | ○ Communication | Writing, speaking, presenting, persuading, listening |
| | ○ AI leverage | Using AI well on real work, checking it, and building with it |
| **Work** | ○ Career | Your job, studies or business: the work itself and where it is going |
| | ○ Money | Earning, spending, saving, and the safety margin |
| | ○ Home | Where you live and the admin of a life: chores, cooking, errands, paperwork |
| **People** | ● People | Friends, family and a partner |
| | ○ Community | Belonging to and giving to something beyond your own circle |
| **Self** | ○ Direction | What you are aiming at and who you are becoming: values, goals, identity |
| | ○ Leisure | Play, hobbies, rest that actually restores |
| | ● Limits | Alcohol, vices, and the phone |

Two design choices worth stating:

- **Partner stays inside People**, as it is today, with partner as one of the roles. Splitting it out
  would make the engine plan a relationship as if it were a project.
- **The phone moves into Limits.** Today the phone rule lives under Sleep. Treated as a limit it also
  covers daytime attention, which Focus then relies on.

### Coverage check

Every area of every framework lands somewhere:

| Framework area | Engine area |
| --- | --- |
| WHOQOL physical | Sleep, Training, Health, Career (work capacity) |
| WHOQOL psychological | Mood, Presentation (body image), Learning, Direction (beliefs) |
| WHOQOL social | People |
| WHOQOL environment | Money, Home, Health (care), Learning (skills), Leisure |
| OECD housing, environment, safety | Home |
| OECD income | Money |
| OECD jobs, work-life balance | Career, Leisure |
| OECD education | Learning, Communication, AI leverage |
| OECD community, civic engagement | People, Community |
| OECD health | Body group |
| OECD life satisfaction | Direction, Mood |
| Gallup career / social / financial / physical / community | Career / People / Money / Body group / Community |
| PERMA positive emotion | Mood, Leisure |
| PERMA engagement | Focus, Leisure |
| PERMA relationships | People |
| PERMA meaning | Direction, Community |
| PERMA accomplishment | Career, Learning, Communication, AI leverage, Training |
| Time use: personal care | Sleep, Presentation, Health |
| Time use: household, purchases | Home |
| Time use: caring for others | People |
| Time use: work / education | Career / Learning, Communication, AI leverage |
| Time use: eating and drinking | Food |
| Time use: socialising, leisure | People, Leisure |
| Time use: sports and exercise | Training |
| Time use: religious and spiritual | Direction |
| Time use: volunteering | Community |
| Time use: travel | Counted with the area the trip is for |

## 3. What every area gives the engine

An area is not a screen. It is a part of the engine with the same eight faces, so that adding or
deepening an area never needs a new kind of code.

| Face | Question it answers | Example: Money |
| --- | --- | --- |
| **Model** | What does the engine know about the person here? | Income, fixed costs, savings, debts, a goal |
| **Definition** | What has been decided? (the changeable values, each with bounds) | Savings rate, weekly review day, spending cap |
| **Time** | What hours does it claim, and when? | 10 minutes on Sunday; one hour a month |
| **Steps** | What does Today ask for? | "Money check" on the review day |
| **Signals** | What does the person log, and how cheaply? | One tap: on budget this week? One number a month: savings |
| **Simulation** | What does the engine project, and what can go wrong? | Months of runway, time to goal; flag when fixed costs exceed income |
| **Plays** | What can be done here, ranked by return? (cost, benefit, first benefit, how long it lasts, evidence: see `high-performer.md` §4) | A weekly ten-minute check; a three-month safety margin; a self-investment budget |
| **Limits** | Where must the engine stop? | No investment advice, no product recommendations |

The time face is what makes the areas one system. The engine keeps a **weekly time budget**: every
planned block belongs to exactly one area, the total cannot exceed 168 hours, sleep is budgeted first
(and can be traded, at a price),
and what is left over is shown as free time rather than silently filled. Rehearsal fails a definition
whose areas ask for more hours than the week has.

## 4. The areas, defined

Depth differs on purpose. The eight existing areas are already deep (goals, coaching rules from the
person's own logs, evidence from the guide). The ten new ones start with the eight faces filled in
plainly, using the person's own numbers and arithmetic, and no claims the guide does not support.

### Body

**Sleep** ● — *Model:* sleep need, early or late type, fixed wake obligations, actual bed and wake
times. *Definition:* wake, bed, wind-down, caffeine cut-off. *Time:* the largest block of the week,
paid first. *Signals:* bed and wake time. *Simulation:* hours achieved against need; knock-on effects
on energy, mood and training already modelled. Sleep can be traded for time when the return beats the
priced cost and the person's own signals hold up (`high-performer.md` §5). *Limits:* a floor the
engine will not plan below; no driving tired; persistent insomnia is "see a doctor".

**Training** ● — *Model:* goal, experience, equipment, days available, injuries, lift history.
*Definition:* split, days, time, program, steps, conditioning. *Time:* sessions plus travel.
*Signals:* workouts and lifts. *Simulation:* weekly sets per muscle, strength trajectory, recovery
against sleep. *Limits:* pain and injury are "see a professional"; no training through injury.

**Food** ● — *Model:* body size, activity, eating pattern, foods avoided. *Definition:* calories,
protein, fat, carbohydrate, water, meal times. *Time:* meals, and cooking where Home plans it.
*Signals:* protein hit, vegetables, weight. *Simulation:* energy balance and weight trajectory with a
range. *Limits:* the calorie floor and deficit caps; no deficit for the young or underweight; signs of
disordered eating stop all cutting suggestions.

**Health** ○ — *Model:* dates of last check-ups (doctor, dentist, eyes), recurring appointments,
medication routines the person chooses to list, current injuries. *Definition:* which reminders are
on and how often. *Time:* appointments, a few minutes for routines. *Steps:* a medication or
physiotherapy routine at its time; "book the dentist" when overdue. *Signals:* done / not done.
*Simulation:* nothing is projected; overdue items are flags. *Limits:* this area **organises** care
and never gives it: no diagnosis, no doses, no interpretation of symptoms or results.

**Presentation** ● (today's Looks, widened) — *Model:* skin checks, routine; what the person wears
for work and for going out, and what they think is missing. *Definition:* morning and evening
routine, sunscreen rule; grooming cadence (haircut, shave); a short wardrobe list (what fits, what to
replace, what to add) with a budget drawn from Money. *Time:* minutes a day; an hour or two when the
wardrobe is sorted. *Signals:* routine done; items done. *Simulation:* adherence; the wardrobe as a
one-off cost. *Limits:* prescription options are "ask a doctor"; photos are never stored; no brands,
shops or products are recommended.

### Mind

**Focus** ● — *Model:* when the person's energy is high, work pattern, interruptions. *Definition:*
focus blocks (when, how long), caffeine timing. *Time:* inside work hours, which it shares with
Career. *Signals:* energy, focus block done. *Simulation:* deep-work hours a week. *Limits:* attention
problems that persist are "see a doctor".

**Mood** ● — *Model:* mood and stress history, what lifts and lowers them in this person's own data.
*Definition:* daylight, movement and contact rules; a stress routine. *Time:* small, spread through
the day. *Signals:* mood, stress. *Simulation:* the existing links and outcome ranges. *Limits:* low
mood for two weeks is "see a GP"; the crisis message stays as it is.

### Edge

**Learning** ○ — *Model:* what the person wants to learn and why, how they study now, time
available. *Definition:* a daily study or reading block and when; the method: recall before
rereading, sessions spaced out, practice with feedback, an AI tutor used to quiz and explain rather
than to hand over answers. *Time:* a daily block. *Steps:* study; a short recall of yesterday's
material; a weekly review of the week's. *Signals:* minutes, what was covered, one line recalled from
memory. *Simulation:* arithmetic: minutes a day → hours a year, and what starting now adds up to
against starting in a year. *Plays:* switch rereading for recall; space sessions; one hard problem a
day. *Limits:* nothing is claimed about results beyond what the techniques' own evidence supports.

**Communication** ○ — *Model:* where the person writes and speaks (work, study, online), what they
find hard, anything coming up (a talk, an interview, a negotiation). *Definition:* a small daily
writing habit, a weekly speaking repetition, feedback from a person or an AI on one piece a week.
*Time:* ten to twenty minutes a day. *Steps:* write; rehearse aloud before anything that matters.
*Signals:* did it; one thing changed after feedback. *Simulation:* repetitions accumulated; the time
budget. *Plays:* write one clear paragraph a day; record and replay one explanation a week; ask for
specific feedback. *Limits:* the engine gives structure and feedback on clarity; it does not write
the person's messages to other people for them unless they ask.

**AI leverage** ○ — *Model:* which AI tools the person uses and for what, what their work consists
of, what they would like to hand over. *Definition:* one real task a day done with AI and checked; a
weekly small build or automation; a list of tasks tried and what worked. *Time:* inside work or study
hours, plus an hour a week. *Steps:* today's task with AI; verify before using. *Signals:* tried,
worked, time saved by the person's own estimate. *Simulation:* hours a week freed by the person's own
estimates, shown as an estimate. *Plays:* use it daily on real work; always check; learn to state
the task precisely. *Limits:* output is the person's responsibility; confidential or other people's
personal data stays out of tools that are not approved for it.

### Work

**Career** ○ — *Model:* what the person does (job, study, business), hours, schedule, a goal for the
next six to twelve months, how satisfied they are, any course, degree or certificate they are taking
or weighing. *Definition:* work hours as fixed blocks; the one priority of the week (which the app
already has); hours a week on the goal. An education option is laid out as an investment: what it
costs in money and hours, how long it takes, and what the person says it unlocks. *Time:* the second
largest block of the week, and the one everything else is arranged around. *Steps:* start and stop
work; the focus block on the week's priority; a weekly review question. *Signals:* priority done;
hours over; satisfaction, monthly. *Simulation:* work hours against everything else (overwork shows
up as lost sleep or training); weeks of progress on the goal at the planned hours. *Plays:* specific
courses, certificates and qualifications, named, when they pass the worth-it test
(`high-performer.md` §6); **shots** (`high-performer.md` §7): a weekly number of low-cost,
long-odds attempts (applications, cold emails, pitches), counted as attempts whatever the answer. *Limits:* every named recommendation says what to verify before paying;
no promised outcomes.

**Money** ○ — *Model:* income, fixed costs, typical spending, savings, debts, one goal, all entered
by the person. *Definition:* savings rate or amount, a weekly check, a monthly review, and a
self-investment budget (courses, books, tools, clothes) that Learning, Presentation and Career draw on. *Time:* ten
minutes a week, an hour a month. *Steps:* the money check that Week already offers. *Signals:* on
budget this week; savings balance monthly. *Simulation:* arithmetic: months of expenses covered,
months to the goal at the planned rate; a flag when fixed costs exceed income. *Limits:* no
investment, tax, debt or product advice of any kind.

**Home** ○ — *Model:* living situation, who shares the chores, recurring tasks. *Definition:* a
cleaning and laundry rhythm, a shop-and-cook rhythm (which supports Food), an admin slot for
paperwork and errands. *Time:* fixed weekly blocks. *Steps:* the day's task. *Signals:* done.
*Simulation:* time budget only. *Limits:* none.

### People

**People** ● — *Model:* the circle (first names and roles only), last contact, what the person's data
says about contact and mood. *Definition:* who to see and how often. *Time:* evenings and weekends.
*Signals:* saw, messaged. *Simulation:* contact frequency; its link to mood where the person's data
shows one. *Limits:* first names and roles only; the engine suggests contact, never what to say
beyond an opener the person asked for.

**Community** ○ — *Model:* groups the person belongs to or wants to (club, team, faith, volunteering,
neighbourhood). *Definition:* one recurring commitment. *Time:* a weekly or monthly block.
*Signals:* attended. *Simulation:* time budget and attendance. *Limits:* none; this area is small on
purpose and optional.

### Self

**Direction** ○ — *Model:* the mission in the person's own words; the identity they chose; their
values; a small number of goals with dates, any of which may be marked a stretch goal that the
current plan does not yet reach. *Definition:* the mission, the who-statement, the rules and won'ts,
the season and its three priorities (the last four exist today); the daily KPIs, up to five, chosen
from the lead measures the on areas offer; a monthly look-back. *Time:* minutes a week, an hour a
month. *Steps:* the monthly look-back. *Signals:* the KPIs themselves (already logged by their own
areas), rules kept, a monthly rating of "is this the right direction". *Simulation:* KPIs kept;
for each goal, the gap between where the plan's arithmetic lands and the goal, and what would close
it. A goal is never lowered by the engine. *Plays:* write the mission; pick the KPIs; reverse-engineer
one goal with the Mentor. *Limits:* the engine holds the person's direction and reflects it back; it
does not supply one. A path reverse-engineered from people who succeeded is shown with the warning
that it leaves out those who did the same and did not.

**Leisure** ○ — *Model:* what the person does for fun and for rest, and what they have stopped doing.
*Definition:* protected time for at least one hobby and one full rest window a week. *Time:* whatever
the week has left after the fixed blocks, with a protected minimum. *Signals:* did it; was it
restoring. *Simulation:* free time left after everything else; a flag when a definition leaves none.
*Limits:* none.

**Limits** ● — *Model:* drinks, vices, phone use. *Definition:* the drink limit, vice rules, phone-down
time, daytime phone rules. *Time:* none; it constrains other areas. *Signals:* drinks, phone down,
vices. *Simulation:* the existing links to sleep, mood and training. *Limits:* dependence is "talk to
a doctor"; gambling harm points to a help line where the person's country has one.

## 5. How the areas work together

- **Shared time.** Career fixes the frame; Sleep is budgeted first and traded only at a price; Training, Learning, Home, People,
  Community and Leisure compete for what is left. The rehearsal shows the week as hours per area.
- **Shared causes.** The links the engine already finds in a person's own days (sleep → energy,
  drinks → next-day mood) extend to the new signals once they are logged (overwork → sleep, contact →
  mood, reading → nothing claimed until the data shows it).
- **One priority at a time.** The person's ranked objectives decide which areas the engine works on
  first. Areas that are off still occupy their time in the budget; they are just not coached.
- **Identity cuts across.** "Shredded and intellectual" is not an area: it switches on Food, Training
  and Learning, and sets their definitions.
- **Return decides the order.** Within and across areas the engine starts what costs least, pays
  soonest and keeps paying, and starts only a few things at a time (`high-performer.md` §4).

## 6. What this is not

The engine organises, schedules, measures and reflects. In Health, Money, Career and Mood it does not
advise: no diagnosis, no medication, no financial products, no therapy. Where a situation needs a
professional, the engine says so and stops.

## Sources

- [WHOQOL-BREF: development of the instrument (PubMed)](https://pubmed.ncbi.nlm.nih.gov/9626712/)
- [WHOQOL-BREF and scoring instructions (University of Washington)](https://depts.washington.edu/seaqol/docs/WHOQOL-BREF%20and%20Scoring%20Instructions.pdf)
- [OECD Better Life Index](https://www.oecd.org/en/data/tools/oecd-better-life-index.html) and [what the index is](https://oecdbetterlifeindex.org/about/better-life-initiative)
- [Gallup: the five essential elements of well-being](https://www.gallup.com/workplace/237020/five-essential-elements.aspx)
- [PERMA theory of well-being (University of Pennsylvania)](https://ppc.sas.upenn.edu/learn-more/perma-theory-well-being-and-perma-workshops)
- [American Time Use Survey: concepts](https://www.bls.gov/opub/hom/atus/concepts.htm) and [activity lexicon](https://www.bls.gov/tus/lexicons/lexiconnoex2024.pdf)
