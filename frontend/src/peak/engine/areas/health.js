// Health: looking after the body beyond training: check-ups, teeth, eyes, injuries, medication
// routines (docs/research/life-areas.md section 4).
//
// This area organises care and never gives it. It holds three dates and how often the person
// wants reminding, and the names and times of routines the person chooses to list. It never
// holds a dose (the check refuses one), never reads a symptom or a result, and nothing is
// projected: an overdue visit is a note, and a step to book it.
//
// The reminder intervals are the person's to set. The 12 months a new definition starts with is
// a reminder interval, not medical advice: the guide says nothing on how often to be seen.
import { registerArea } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, plural, part, isOn, turnOn, told, pick, inRange, yes, no, text, num, list, slot, isSlot, slotAt, slotTxt, hard, SLOTS,
  today, dowOf, monthsBetween, readDate, monthYear, past, logOf, ticksOf, ticked, reviewDay, personOf,
} from './kit.js'

export const HEALTH_BOUNDS = {
  every: {lo: 0, hi: 60},    // months between reminders; 0 turns one off
  routines: 5, routine: 60,  // routines listed, and the characters of a name
  minutes: 5,                // what a routine claims in the day
}
const B = HEALTH_BOUNDS
const CHECKS = [
  {id: 'doctor', what: 'check-up with a doctor', book: 'Book a check-up', who: 'doctor'},
  {id: 'dentist', what: 'dentist visit', book: 'Book the dentist', who: 'dentist'},
  {id: 'eyes', what: 'eye test', book: 'Book an eye test', who: 'optician'},
]
// a number with a unit of dose: the engine holds the name of a routine, never how much
const DOSE = /\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ug|g|ml|iu|units?|tablets?|tabs?|pills?|capsules?|caps?|drops?|puffs?|sprays?)\b/gi
const hasDose = t => { DOSE.lastIndex = 0; return DOSE.test(t) }

function routineCheck(r) {
  if (!isObj(r)) return no('A routine is a name and a time.')
  const t = text(r.t, B.routine)
  if (!t.ok) return t
  if (hasDose(t.value)) return no('Names only: leave the dose out. The engine reminds you; it never holds or gives a dose.')
  const at = slot(r.at === undefined ? 'morning' : r.at)
  return at.ok ? yes({t: t.value, at: at.value}) : at
}
// a line the person typed ("Physio stretches 07:30", "Inhaler, evening") → {t, at}: the time or
// the word for it is taken out of the name, and so is anything that reads as a dose
function parseRoutine(line) {
  let t = String(line), at = 'morning'
  const clock = /\b(\d{1,2}):(\d\d)\b/.exec(t)
  if (clock && +clock[1] < 24 && +clock[2] < 60) {
    at = clock[1].padStart(2, '0') + ':' + clock[2]
    t = t.replace(clock[0], ' ')
  } else {
    const word = /\b(morning|midday|lunch|noon|evening|night|bed(?:time)?)\b/i.exec(t)
    if (word) {
      const w = word[1].toLowerCase()
      at = w === 'morning' ? 'morning' : ['midday', 'lunch', 'noon'].includes(w) ? 'midday' : 'evening'
      t = t.replace(word[0], ' ')
    }
  }
  DOSE.lastIndex = 0
  t = t.replace(DOSE, ' ').replace(/[<>]/g, ' ').replace(/\b(at|in the|before|every)\s*$/i, ' ').replace(/[\s,;:@-]+$/, '').replace(/\s+/g, ' ').trim().slice(0, B.routine)
  return t ? {t, at} : null
}
const routinesFrom = person => told(person, 'health').routines.map(parseRoutine).filter(Boolean).slice(0, B.routines)

function read(def) {
  const m = part(def, 'health'), every = k => Math.round(pick(m[k], inRange(B.every.lo, B.every.hi), 12))
  return {
    on: m.on === true,
    doctor: every('doctorEvery'), dentist: every('dentistEvery'), eyes: every('eyesEvery'),
    routines: (Array.isArray(m.routines) ? m.routines : []).filter(r => isObj(r) && typeof r.t === 'string' && r.t && isSlot(r.at)).slice(0, B.routines),
  }
}
// the reminders that are due on a date: [{...check, last, months, every}] most overdue first;
// and the ones with no date to count from: [{...check, every}]
function due(mine, person, e) {
  const K = told(person, 'health'), late = [], unknown = []
  for (const c of CHECKS) {
    const every = mine[c.id], last = readDate(K[c.id])
    if (!every) continue
    if (!last) unknown.push({...c, every})
    else if (monthsBetween(last, e) >= every) late.push({...c, last, months: monthsBetween(last, e), every})
  }
  return {late: late.sort((a, b) => (b.months - b.every) - (a.months - a.every)), unknown}
}

function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = []
  if (!mine.on) return {flags}
  const D = due(mine, c.person, today(c)), injury = told(c.person, 'health').injury
  for (const x of D.late) flags.push({level: 'note', path: `areas.health.${x.id}Every`, text: `Your last ${x.what} was in ${monthYear(x.last)}, ${plural(x.months, 'month')} ago, and your reminder is every ${x.every}. Book the next one.`})
  for (const x of D.unknown) flags.push({level: 'note', path: `areas.health.${x.id}Every`, text: `There is no date for your last ${x.what}. Add it on the Health page, or set the reminder to 0 to turn it off.`})
  if (injury) flags.push({level: 'note', path: 'train.avoid', text: `You noted an injury: “${injury.slice(0, 80)}”. The engine does not assess it. Pain that goes on is one for a doctor or physio, and Training can leave movements out.`})
  return {flags}
}

function review(def, logs, opts) {
  const mine = read(def)
  if (!mine.on || !mine.routines.length) return []
  const e = reviewDay(logs, opts), ks = past(e, 7).filter(k => ticked(logs, k))
  const movable = i => mine.routines[i].at !== 'morning'
  const moved = set => [{path: 'areas.health.routines', to: mine.routines.map((r, i) => (set.includes(i) ? {t: r.t, at: 'morning'} : {t: r.t, at: r.at}))}]
  // 1. a routine ticked on one day or none, in a week with four days of ticking: tie it to getting up
  const kept = i => ks.filter(k => ticksOf(logs, k)[`health-r${i + 1}`] === 'd').length
  const slipping = mine.routines.map((r, i) => i).filter(i => movable(i) && kept(i) <= 1)
  if (ks.length >= 4 && slipping.length) {
    const names = slipping.map(i => `“${mine.routines[i].t}”`).join(' and ')
    return [{
      title: slipping.length === 1 ? `${mine.routines[slipping[0]].t} in the morning` : 'Your routines in the morning',
      why: `${names} ${slipping.length === 1 ? 'was' : 'were'} ticked on ${slipping.map(kept).join(' and ')} of the ${plural(ks.length, 'day')} you ticked steps last week. Tied to getting up, a routine has a fixed cue. If the time of day matters for it, keep the time you were given and decline this.`,
      ops: moved(slipping),
    }]
  }
  // 2. no ticks to go by: the check-in answered "missed" on most days
  const answers = past(e, 7).map(k => logOf(logs, k).care).filter(v => v === 0 || v === 1 || v === 2), missed = answers.filter(v => v === 0).length
  const all = mine.routines.map((r, i) => i).filter(movable)
  if (answers.length >= 4 && missed * 2 > answers.length && all.length) {
    return [{
      title: 'Your routines in the morning',
      why: `You answered “missed” for your health routines on ${missed} of ${plural(answers.length, 'day')} last week. Tied to getting up, a routine has a fixed cue. If the time of day matters for it, keep the time you were given and decline this.`,
      ops: moved(all),
    }]
  }
  return []
}

// Neither play has an evidence row: this is bookkeeping, and each says so. Graded 'l'.
const PLAYS = [
  {
    id: 'health-dates', t: 'Know when you were last seen', size: 1,
    cost: {minutes: 0, money: 0, effort: 1},
    benefit: 'With the dates of your last check-up, dentist visit and eye test in, an overdue one is flagged instead of forgotten. Bookkeeping only: nothing is claimed about what a visit finds or how often you need one.',
    first: FIRST.same, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'health'),
    on: (def, state) => { const K = told(personOf(state), 'health'); return isOn(def, 'health') && CHECKS.every(c => !!readDate(K[c.id])) },
  },
  {
    // 35 minutes: one five-minute routine a day
    id: 'health-routine', t: 'A fixed time for each routine', size: 1, field: 'care',
    cost: {minutes: 7 * B.minutes, money: 0, effort: 1},
    benefit: 'A routine you were given gets a time and a tick. The engine reminds; what the routine is, and whether it is right for you, stays with whoever set it.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: (def, person) => {
      const from = routinesFrom(person)
      return turnOn(def, 'health').concat(read(def).routines.length || !from.length ? [] : [{path: 'areas.health.routines', to: from}])
    },
    on: def => isOn(def, 'health') && read(def).routines.length > 0,
  },
]

const everyPath = (label, who) => ({
  label, hint: `months between reminders, 0 to 60; 0 turns it off. A reminder interval, not medical advice: use what your own ${who} told you`,
  fmt: v => (v ? `Every ${plural(v, 'month')}` : 'Off'), check: v => num(v, B.every, 'months'),
  why: 'A yearly reminder to start with. It is an interval for you to set, not medical advice.',
})

registerArea({
  id: 'health',
  modelDefs: {
    doctor: {t: 'Last check-up with a doctor', kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM. Leave empty if you do not know.'},
    dentist: {t: 'Last dentist visit', kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM.'},
    eyes: {t: 'Last eye test', kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM.'},
    routines: {t: 'Routines you want reminding of', kind: 'list', max: B.routines, maxLen: B.routine, def: [], hint: 'One a line: a name and a time, such as “Physio stretches 07:30”. Names only, never doses.'},
    injury: {t: 'A current injury or niggle', kind: 'text', maxLen: 200, def: '', hint: 'Your own note. The engine does not assess it.'},
  },
  defaults: person => ({on: false, doctorEvery: 12, dentistEvery: 12, eyesEvery: 12, routines: routinesFrom(person)}),
  paths: {
    doctorEvery: everyPath('Check-up reminder', 'doctor'),
    dentistEvery: everyPath('Dentist reminder', 'dentist'),
    eyesEvery: everyPath('Eye test reminder', 'optician'),
    routines: {
      label: 'Routines',
      hint: `up to ${B.routines} of {t: a name up to ${B.routine} characters, never a dose; at: HH:MM, or morning | midday | evening}`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(r => `${r.t} (${slotTxt(r.at)})`).join(', ') : 'None'),
      check: v => list(v, B.routines, routineCheck),
      form: {
        kind: 'records', max: B.routines, empty: [], add: 'Add a routine', item: 'Routine',
        fields: [
          {id: 't', t: 'Name', kind: 'text', maxLen: B.routine, required: true, hint: 'A name only, never a dose. The engine reminds you; it never holds or gives a dose.'},
          {id: 'at', t: 'When', kind: 'time', options: SLOTS.map(s => ({id: s.id, t: s.t, sub: s.sub})), def: 'morning'},
        ],
      },
    },
  },
  // five minutes for each listed routine: at its clock time, or to find that day when it has a named slot
  blocks(def, dowN, person, ctx) {
    const mine = read(def)
    if (!mine.on) return []
    return mine.routines.map((r, i) => ({id: `routine${i + 1}`, kind: 'routine', t: r.t, at: hard(r.at), minutes: B.minutes}))
  },
  // each routine at its time; and on a Monday, the most overdue visit to book
  steps(def, day, ctx) {
    const mine = read(def), out = []
    mine.routines.forEach((r, i) => out.push({
      id: `health-r${i + 1}`, at: slotAt(r.at, def, day, ctx), label: r.t.slice(0, 40), do: 'As it was set for you. Tick it when it is done.',
      why: 'A fixed time makes a routine harder to forget. The engine only reminds: what it is, and whether it is right for you, stays with whoever set it.',
    }))
    const x = dowOf(day) === 1 ? due(mine, obj(ctx).person, day).late[0] : null
    if (x) {
      out.push({
        id: `health-book-${x.id}`, at: slotAt('midday', def, day, ctx), label: x.book,
        do: `Your last ${x.what} was in ${monthYear(x.last)}, ${plural(x.months, 'month')} ago. Book the next one, then put the new date on the Health page.`,
        why: `You set a reminder every ${plural(x.every, 'month')}. The engine keeps the date; how often you need to be seen is for your ${x.who} to say.`,
      })
    }
    return out
  },
  fields: ['care'],
  fieldDefs: {care: {t: 'Health routines', o: [[2, 'All done'], [1, 'Some'], [0, 'Missed']]}},
  fieldEvery: {care: 'day'},
  // no step writes `care`: with several routines a day, one tick does not answer for the others
  done: {},
  // a lead measure only while there is a routine to do (null: not offered)
  kpis: [{id: 'health-care', t: 'Health routines done', unit: '', from: {field: 'care'}, target: def => (read(def).routines.length ? 2 : null)}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'This area organises care and never gives it: no diagnosis, no doses, no reading of symptoms or results.',
})
