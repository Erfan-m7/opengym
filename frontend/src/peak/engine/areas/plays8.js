// The plays of the eight core areas: the playbook's seed, drawn from the app's own ranked Protocol
// (HABITS in peak/data.js, the guide's habits in order of return) and the guide's graded claims
// (VERDICTS in peak/data.js). Nothing here is new advice: each play restates one habit of the
// guide as an investment with a cost, a first benefit, a duration and the guide's grade.
//
// This module imports the registry's helpers and util.js only, so the wrappers can read it at
// their top level whatever is imported first (the import-cycle rule in docs/ARCHITECTURE.md).
//
// Where each number comes from
//   cost.minutes  minutes a week, from the habit's own target or the step Today already has
//                 (a 10-minute walk after lunch, the 5-minute skin routine, a 15-minute reach-out).
//                 0 where the play changes how existing time is spent and adds none.
//   cost.money    0 where it is free; null where it costs something the guide does not price
//                 (creatine, sunscreen, a haircut): the person checks the price, the engine invents none.
//   cost.effort   1 easy to keep up, 2 takes planning, 3 hard. A judgement, stated as one.
//   size          how large the benefit is, 1 to 3, from the habit's place in the Protocol's
//                 ranking by return: ranks 1 to 3 → 3, 4 to 7 → 2, 8 to 10 → 1. A play from outside
//                 the ranking is 1, or 2 where the guide calls its effect the largest of its kind.
//   first         days to the first benefit a person would notice. The guide's own figure where it
//                 has one (marked `guide` below). Everywhere else it is one of the fixed values of
//                 FIRST, by the kind of play. That table is an assumption made for ordering, not
//                 evidence, and it is deliberately coarse: no per-play precision is claimed.
//   lasts         'compounds' only where the guide describes gains that build on earlier ones
//                 (progressive overload); 'fades' where the result wears off by itself (a haircut);
//                 otherwise 'holds': the benefit stays while the habit is kept.
//   evidence      the guide's verdict letter for the claim behind it (VLABEL in peak/core.js).
//                 Where no claim row covers the play exactly, the letter is read from the habit's
//                 own evidence lines and the comment says so.
import { key, addDays } from '../../util.js'

/** Days to a first noticeable benefit by kind of play, where the guide gives none. An assumption. */
export const FIRST = {
  same: 1,        // felt the same day or the next morning (a night's sleep, an evening's drinks)
  week: 7,        // a daily habit, after a week of repeating it
  fortnight: 14,  // a change in routine that takes a couple of weeks to settle
  month: 28,      // training and eating: a month of sessions before the numbers move
  season: 84,     // slow results: about three months
  years: 365,     // protection whose benefit is measured over years and is never felt
}

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
// is a core area being worked on? (state.areas is the projection of the live definition's identity.areas)
const areaOn = (state, id) => Array.isArray(obj(state).areas) && state.areas.includes(id)
// turning the area on is what starting a play changes in the definition, when it is off
const turnOn = id => def => (obj(obj(obj(def).areas)[id]).on === true ? [] : [{path: `areas.${id}.on`, to: true}])
// days in the last 7 where a check-in field passed
function logged(state, field, pass) {
  const log = obj(obj(state).log), now = new Date()
  let c = 0
  for (let i = 0; i < 7; i++) {
    const v = obj(log[key(addDays(now, -i))])[field]
    if (v !== undefined && pass(v)) c++
  }
  return c
}
// kept on at least 4 of the last 7 days: the habit is running, whatever the definition says
const kept = (field, pass) => (def, state) => logged(state, field, pass) >= 4

export const CORE_PLAYS = {
  sleep: [
    {
      // Protocol rank 1 (Sleep). Claim: "Regular bed and wake times", Holds up.
      id: 'sleep-regular', t: 'Same bed and wake time, 7 to 9 hours', habit: 'sleep', size: 3, multiplier: true,
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'Short sleep impairs thinking before you feel it, and the most regular sleepers did better in one large study: a hint at your age, not proof.',
      first: FIRST.week, lasts: 'holds', evidence: 'w',
      start: turnOn('sleep'),
      on: (def, state) => areaOn(state, 'sleep'),
    },
  ],
  train: [
    {
      // Protocol rank 2 (Lift). Claim: "10 or more hard sets per muscle a week", Holds up.
      // 180 minutes: three sessions (the habit's target) of 60 minutes (the planner's default length).
      id: 'train-lift', t: 'Lift three times a week', habit: 'lift', size: 3,
      cost: {minutes: 180, money: 0, effort: 3},
      benefit: 'The direct route to more muscle and strength, with a real, moderate benefit for mood.',
      first: FIRST.month, lasts: 'compounds', evidence: 'w',
      start: turnOn('train'),
      on: (def, state) => areaOn(state, 'train'),
      // hours under the bar accumulate: the definition's own days and session length
      accrues: def => {
        const t = obj(obj(def).train)
        return Array.isArray(t.days) && t.days.length && fin(t.minutes) ? {unit: 'minutes', per: 'week', amount: t.days.length * t.minutes} : null
      },
    },
    {
      // Protocol rank 5 (Move and get daylight). Claim: "Walking after meals", Holds up.
      // 70 minutes: the habit's own plan, a ten-minute walk after lunch, every day.
      id: 'train-move', t: '7,000 steps and a walk after lunch', habit: 'move', size: 2, field: 'steps',
      cost: {minutes: 70, money: 0, effort: 1},
      benefit: 'Most of the benefit from steps is reached by about 7,000 a day, and a walk after eating lowers the blood-sugar rise.',
      first: FIRST.week, lasts: 'holds', evidence: 'w',
      start: () => [],
      on: kept('steps', v => v >= 3),
    },
  ],
  fuel: [
    {
      // Protocol rank 3 (Eat enough). No claim row of its own: Holds up is read from the habit's
      // evidence line (1.6 g of protein per kg covers most people, 49 trials).
      id: 'fuel-protein', t: 'Eat enough, protein at every meal', habit: 'eat', size: 3, field: 'protein',
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'For a lean lifter, eating too little is the most likely reason for slow progress; about 1.6 g of protein per kg covers most people.',
      first: FIRST.month, lasts: 'holds', evidence: 'w',
      start: turnOn('fuel'),
      on: (def, state) => areaOn(state, 'fuel'),
    },
    {
      // Protocol rank 4 (Eat real food). Claim: "Cutting ultra-processed food", Holds up.
      // first: guide (the trial behind it ran two weeks).
      id: 'fuel-real', t: 'Build meals on whole foods', habit: 'food', size: 2, field: 'veg',
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'Covers the minerals and fibre many men your age miss; in a two-week trial adults ate about 500 more calories a day on ultra-processed food.',
      first: 14, lasts: 'holds', evidence: 'w',
      start: () => [],
      on: kept('veg', v => v >= 2),
    },
    {
      // Protocol rank 10 (Take creatine). Claim: "Creatine monohydrate", Holds up.
      // first: guide (3 to 5 g a day fills muscle stores in about 4 weeks). money: not priced by the guide.
      id: 'fuel-creatine', t: 'Creatine, 3 to 5 g a day', habit: 'creatine', size: 1, field: 'crea',
      cost: {minutes: 0, money: null, effort: 1},
      benefit: 'With training it added strength and about 1 kg of lean mass over placebo in pooled trials. Expect about 1 kg of water weight first.',
      first: 28, lasts: 'holds', evidence: 'w',
      start: () => [],
      on: kept('crea', v => v === 1),
    },
  ],
  focus: [
    {
      // Protocol rank 6 (Time your caffeine). Claim: "Coffee cut-off 9 hours before bed", Holds up.
      // first: guide (the measured effect is on that night's sleep).
      id: 'focus-caffeine', t: 'Last caffeine 9 hours before bed', habit: 'caffeine', size: 2, multiplier: true, field: 'caf',
      cost: {minutes: 0, money: 0, effort: 1},
      benefit: 'Caffeine cost about 45 minutes of sleep on average; a cut-off about 9 hours before bed protects it.',
      first: 1, lasts: 'holds', evidence: 'w',
      start: () => [],
      on: kept('caf', v => v === 0 || v === 1),
    },
    {
      // Protocol rank 8 (Control the phone), its daytime half: notifications off during focused work.
      // No claim row for a focus block itself, so Partly: the guide's support is one finding on notifications.
      // 0 minutes: the block sits inside work or study hours and adds none.
      id: 'focus-block', t: 'One focus block a day, notifications off', habit: 'phone', size: 1, multiplier: true, field: 'blocks',
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'A notification disrupted an attention task even when the phone was not checked; one block with them off removes that.',
      first: FIRST.same, lasts: 'holds', evidence: 'l',
      start: turnOn('focus'),
      on: (def, state) => areaOn(state, 'focus'),
      // deep-work minutes accumulate: the blocks the definition plans, on its work days
      accrues: def => {
        const d = obj(obj(def).day), f = Array.isArray(d.focus) ? d.focus : [], w = obj(d.work)
        const days = Array.isArray(w.days) && w.days.length ? w.days.length : 7
        const m = f.reduce((a, b) => a + (b && fin(b.minutes) ? b.minutes : 0), 0)
        return m ? {unit: 'minutes', per: 'week', amount: m * days} : null
      },
    },
    {
      // Outside the Protocol's ranking. Claim: "If-then plans", Holds up (d = 0.65 across 94 tests).
      // 5 minutes: writing or revising one plan a week.
      id: 'focus-ifthen', t: 'Write each habit as an if-then plan', size: 2,
      cost: {minutes: 5, money: 0, effort: 1},
      benefit: 'Plans with a cue had the largest effect of the habit techniques compared. Expect a habit to take two to five months to set.',
      first: FIRST.week, lasts: 'holds', evidence: 'w',
      start: () => [],
      on: (def, state) => Object.values(obj(obj(state).plans)).some(p => typeof p === 'string' && p.trim()),
    },
  ],
  mood: [
    {
      // Protocol rank 5 (Move and get daylight), its daylight half; the step Today already has
      // ("Get outside", 10 minutes: 70 a week). No claim row for morning daylight itself, so Partly:
      // the guide's support is one small trial and a large observational study.
      id: 'mood-daylight', t: 'Daylight outdoors every morning', habit: 'move', size: 2, multiplier: true, field: 'out',
      cost: {minutes: 70, money: 0, effort: 1},
      benefit: 'Each extra hour outdoors went with less tiredness and easier waking in a large observational study, and morning light shifts a late body clock earlier.',
      first: FIRST.week, lasts: 'holds', evidence: 'l',
      start: () => [],
      on: kept('out', v => v >= 1),
    },
    {
      // Outside the ranking. Claim: "Slow breathing", Holds up. 35 minutes: the area's own if-then
      // plan (5 minutes before bed), counted every day although it is for high-stress days.
      id: 'mood-breathing', t: 'Five minutes of slow breathing when stress is high', size: 1, field: 'stress',
      cost: {minutes: 35, money: 0, effort: 1},
      benefit: 'Slow breathing lowers self-rated stress and anxiety by a small-to-moderate amount.',
      first: FIRST.same, lasts: 'holds', evidence: 'w',
      start: turnOn('mood'),
      on: (def, state) => areaOn(state, 'mood'),
    },
  ],
  people: [
    {
      // Outside the ranking ("Keep up your friendships"). No claim row: Holds up is read from the
      // guide's line (stronger relationships went with longer life across 148 studies), which is
      // an association, as the benefit says. 120 minutes: one standing plan a week, taken as two hours.
      id: 'people-standing', t: 'One standing plan a week', size: 2,
      cost: {minutes: 120, money: 0, effort: 2},
      benefit: 'People with stronger relationships lived longer across 148 studies: an association, and one of the steadier ones.',
      first: FIRST.week, lasts: 'holds', evidence: 'w',
      start: turnOn('people'),
      on: (def, state) => areaOn(state, 'people'),
    },
    {
      // The step Today already has ("Reach out", 15 minutes: 105 a week). Partly: the guide's
      // support for daily contact and mood is the person's own data and observational studies.
      id: 'people-reach', t: 'Reach out to one person a day', size: 1, field: 'social',
      cost: {minutes: 105, money: 0, effort: 1},
      benefit: 'Regular contact with people is one of the stronger predictors of mood in the guide’s sources; your own check-ins show whether it holds for you.',
      first: FIRST.same, lasts: 'holds', evidence: 'l',
      start: () => [],
      on: kept('social', v => v >= 1),
    },
  ],
  limits: [
    {
      // Protocol rank 7 (Limit what undoes it). The guideline itself has no claim row; Holds up is
      // read from the habit's lines (107 cohorts on low-volume drinking; the trial on training).
      id: 'limits-drinks', t: 'At most 4 drinks in a day, 10 in a week', habit: 'limit', size: 2, field: 'drinks',
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'A heavy night after training cut muscle protein synthesis by a quarter or more in a small trial, and alcohol disrupts sleep even at about two drinks.',
      first: FIRST.same, lasts: 'holds', evidence: 'w',
      start: turnOn('limits'),
      on: (def, state) => areaOn(state, 'limits'),
    },
    {
      // Protocol rank 8 (Control the phone). Claim: "Phone off 30 minutes before bed", Partly.
      // first: guide (the two-week trial of blocking mobile internet; four weeks in the smaller one).
      id: 'limits-phone', t: 'Phone out of the bedroom', habit: 'phone', size: 1, multiplier: true, field: 'phone',
      cost: {minutes: 0, money: 0, effort: 2},
      benefit: 'No phone for 30 minutes before bed shortened the time to fall asleep in a small trial; a larger one found no overall benefit, so the evidence is mixed.',
      first: 14, lasts: 'holds', evidence: 'l',
      start: () => [],
      on: kept('phone', v => v === 1),
    },
  ],
  looks: [
    {
      // Protocol rank 9 (Protect the downside). Claim: "Daily sunscreen", Holds up.
      // 35 minutes: the five-minute morning routine Today already has. money: not priced by the guide.
      id: 'looks-sunscreen', t: 'Sunscreen when the UV index is 3 or more', habit: 'protect', size: 1, field: 'sun',
      cost: {minutes: 35, money: null, effort: 1},
      benefit: 'Daily sunscreen meant 24% less skin ageing over 4.5 years in an Australian trial. You will not feel it working.',
      first: FIRST.years, lasts: 'holds', evidence: 'w',
      start: turnOn('looks'),
      on: (def, state) => areaOn(state, 'looks'),
    },
    {
      // From docs/research/high-performer.md section 2 (grooming and presentation): one
      // observational study, so Partly. 10 minutes: a half-hour haircut every four weeks, rounded up.
      id: 'looks-grooming', t: 'A grooming rhythm: haircut and shave on a schedule', size: 1,
      cost: {minutes: 10, money: null, effort: 1},
      benefit: 'In one US study grooming accounted for much of the difference in how people were rated and paid: suggestive, not proof of cause.',
      first: FIRST.same, lasts: 'fades', evidence: 'l',
      start: def => turnOn('looks')(def).concat(obj(obj(obj(def).areas).looks).haircut ? [] : [{path: 'areas.looks.haircut', to: 4}]),
      on: (def, state) => areaOn(state, 'looks') && !!obj(obj(obj(def).areas).looks).haircut,
    },
    {
      // From docs/research/life-areas.md (Presentation): a short wardrobe list, sorted once.
      // 10 minutes: the "hour or two" it takes, spread over a twelve-week season. Same single study: Partly.
      id: 'looks-wardrobe', t: 'A short wardrobe list: what fits, what to replace, what to add', size: 1,
      cost: {minutes: 10, money: null, effort: 2},
      benefit: 'A one-off sort with a long tail: clothes that fit are the part of how you are received that you control. Paid from your self-investment budget.',
      first: FIRST.week, lasts: 'holds', evidence: 'l',
      start: () => [],
      on: def => { const w = obj(obj(obj(def).areas).looks).wardrobe; return Array.isArray(w) && w.length > 0 },
    },
  ],
}

/** The plays of one core area (copies, so a registration cannot alter the table). */
export function corePlays(id) { return (CORE_PLAYS[id] || []).map(p => ({...p, cost: {...p.cost}})) }

/* ---------- the core areas' lead measures ---------- */

// One or two per area, from what each already logs. Each is something the person does today,
// never a result: "in bed on time", not "slept well". Most read a character measure of
// peak/char.js CM (`from: {measure}`), which is how the app has always defined "in bed on time",
// "protein hit" and the rest; a session is its step, and drinks are the logged number against
// the guide's line of four a day.
const yes = () => true
export const CORE_KPIS = {
  sleep: [
    {id: 'sleep-bed', t: 'In bed on time', unit: '', from: {measure: 'bed'}, target: yes},
    {id: 'sleep-wake', t: 'Up on time', unit: '', from: {measure: 'wake'}, target: yes},
  ],
  train: [
    {id: 'train-session', t: 'Session done', unit: '', from: {step: 'train'}, target: yes},
    {id: 'train-steps', t: '7,000 steps', unit: '', from: {measure: 'steps'}, target: yes},
  ],
  fuel: [
    {id: 'fuel-protein', t: 'Protein hit', unit: '', from: {measure: 'protein'}, target: yes},
    {id: 'fuel-veg', t: '4 serves of veg and fruit', unit: '', from: {measure: 'veg'}, target: yes},
  ],
  focus: [
    {id: 'focus-block', t: 'Focus block done', unit: '', from: {measure: 'blocks'}, target: yes},
    {id: 'focus-caffeine', t: 'Caffeine before the cut-off', unit: '', from: {measure: 'caf'}, target: yes},
  ],
  mood: [
    {id: 'mood-daylight', t: 'Outside in daylight', unit: '', from: {measure: 'out'}, target: yes},
  ],
  people: [
    {id: 'people-contact', t: 'Saw or called someone', unit: '', from: {measure: 'social'}, target: yes},
  ],
  limits: [
    {id: 'limits-drinks', t: 'Drinks within the limit', unit: 'drink', from: {field: 'drinks'}, target: () => 4, atMost: true},
    {id: 'limits-phone', t: 'Phone down on time', unit: '', from: {measure: 'phone'}, target: yes},
  ],
  looks: [
    {id: 'looks-routine', t: 'Skin routine done', unit: '', from: {measure: 'skin'}, target: yes},
  ],
}
/** The lead measures of one core area. */
export function coreKpis(id) { return (CORE_KPIS[id] || []).map(k => ({...k, from: {...k.from}})) }
