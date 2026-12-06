// Direction: what you are aiming at and who you are becoming: the mission, values, goals,
// identity (docs/research/life-areas.md section 4; high-performer.md section 7).
//
// The who-statement, the rules and won'ts, and the season with its three priorities already exist
// in the definition (identity.*). This area holds the rest of the aim:
//   mission   what the person wants, in their own words
//   goals     up to five, each with an optional date; any may be a stretch goal, far beyond what
//             the plan reaches. Nothing here judges the size of a goal, and nothing lowers one.
//   kpis      up to five lead measures, chosen from the ones the areas offer (their `kpis` face)
//   paths     what the Mentor laid out when a goal was reverse-engineered from people who reached
//             it: milestones and a note. Stored here; the conversation is the Mentor's.
// plus a monthly look-back and a short weekly look. The engine holds the person's direction and
// reflects it back. It does not supply one.
import { registerArea, AREA_IDS, area, allKpis } from './base.js'
import { FIRST } from './plays8.js'
import {
  obj, isObj, plural, mTxt, DAY_NAMES, part, isOn, turnOn, told, pick, isDow, inRange, yes, no,
  bool, num, dow, dayOptions, text, list, beforeBed, today, dowOf, nthOf, daysBetween, asDate, readDate, niceDate,
  ticksOf, ticked, reviewDay, lastOn, WEEKS_PER_MONTH,
} from './kit.js'

export const DIRECTION_BOUNDS = {
  lookMinutes: {lo: 15, hi: 90, step: 15}, weekMinutes: 5,
  mission: 200,                                   // characters
  goals: 5, goal: 100, measure: 60,
  kpis: 5,
  paths: 3, milestones: 8, milestone: 120, note: 300,
}
const B = DIRECTION_BOUNDS

/** What is said every time a path is shown that was reverse-engineered from people who reached a
    goal (high-performer.md section 7.3). Fixed wording, for the views and the Mentor. */
export const SURVIVORSHIP = 'A path taken by those who made it does not show the people who took the same path and did not. It is a map of what is possible and a source of plays, not a guarantee.'

/* ---------- checks ---------- */

// one goal. Its size is never judged: a stretch goal may be far beyond what the plan reaches,
// and a date may be any real date. Only the shape is checked.
function goalCheck(g) {
  if (!isObj(g)) return no('A goal is its text, and if you like a date, whether it is a stretch, and the area and measure it belongs to.')
  const t = text(g.t, B.goal)
  if (!t.ok) return t
  const by = g.by === undefined || g.by === '' || g.by === null ? '' : asDate(g.by)
  if (g.by && !by) return no('A goal’s date is YYYY-MM-DD, or empty.')
  const out = {t: t.value, by, stretch: g.stretch === true}
  if (g.area !== undefined && g.area !== '' && g.area !== null) {
    if (typeof g.area !== 'string' || !AREA_IDS.includes(g.area)) return no('Not a known area.')
    out.area = g.area
  }
  if (g.measure !== undefined && g.measure !== '' && g.measure !== null) {
    const m = text(g.measure, B.measure)
    if (!m.ok) return m
    out.measure = m.value
  }
  return yes(out)
}
/** Every lead measure the areas offer: [{id, t, unit, area}] (their `kpis` face, read when asked). */
export function kpiRegistry() { return allKpis().map(k => ({id: k.id, t: k.t, unit: k.unit, area: k.area})) }
// the chosen KPI ids: known ones only (an unknown id is dropped, not refused), once each, five at most
function kpisCheck(v) {
  if (!Array.isArray(v)) return no('That is not a list.')
  if (v.some(x => typeof x !== 'string')) return no('KPIs are chosen by their ids.')
  const known = kpiRegistry().map(k => k.id), out = [...new Set(v)].filter(id => known.includes(id))
  return out.length > B.kpis ? no(`${B.kpis} KPIs at most: the tracker is meant to be read at a glance.`) : yes(out)
}
function pathCheck(p) {
  if (!isObj(p)) return no('A path is the goal it is for, its milestones and a note.')
  const goal = text(p.goal, B.goal)
  if (!goal.ok) return goal
  const milestones = list(p.milestones === undefined ? [] : p.milestones, B.milestones, m => {
    if (!isObj(m)) return no('A milestone is its text and, if known, a date.')
    const t = text(m.t, B.milestone)
    if (!t.ok) return t
    const by = m.by === undefined || m.by === '' || m.by === null ? '' : asDate(m.by)
    return m.by && !by ? no('A milestone’s date is YYYY-MM-DD, or empty.') : yes({t: t.value, by})
  })
  if (!milestones.ok) return milestones
  const note = text(p.note === undefined ? '' : p.note, B.note, {empty: true})
  return note.ok ? yes({goal: goal.value, milestones: milestones.value, note: note.value}) : note
}

/* ---------- reading ---------- */

const okGoal = g => isObj(g) && typeof g.t === 'string' && g.t
function read(def) {
  const m = part(def, 'direction')
  return {
    on: m.on === true,
    mission: typeof m.mission === 'string' ? m.mission : '',
    goals: (Array.isArray(m.goals) ? m.goals : []).filter(okGoal).slice(0, B.goals).map(g => ({...g, by: asDate(g.by), stretch: g.stretch === true})),
    kpis: (Array.isArray(m.kpis) ? m.kpis : []).filter(x => typeof x === 'string').slice(0, B.kpis),
    paths: (Array.isArray(m.paths) ? m.paths : []).filter(p => isObj(p) && typeof p.goal === 'string').slice(0, B.paths),
    lookDay: pick(m.lookDay, isDow, 0),
    lookMinutes: pick(m.lookMinutes, inRange(B.lookMinutes.lo, B.lookMinutes.hi), 60),
    weekly: m.weekly !== false,
  }
}
const clean = (t, max) => String(t || '').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
// the goals a person gave at the intake, as the definition holds them
function goalsFrom(person) {
  const K = told(person, 'direction')
  const far = Array.isArray(K.stretch) ? K.stretch : []
  return [1, 2, 3].map(i => ({t: clean(K['goal' + i], B.goal), by: readDate(K['goal' + i + 'By']), stretch: far.includes(String(i))})).filter(g => g.t)
}
// which look falls on a date: 'month' on the first look day of a month, 'week' on the others
const lookOn = (mine, day) => (dowOf(day) !== mine.lookDay ? '' : nthOf(day) === 1 ? 'month' : mine.weekly ? 'week' : '')
// is an area being worked on in a definition? The core eight are listed in identity.areas
function areaOn(def, id) {
  const a = area(id), idn = obj(obj(def).identity)
  return !!a && (a.core ? Array.isArray(idn.areas) && idn.areas.includes(id) : isOn(def, id))
}

/* ---------- simulate ---------- */

// Where the plan's own arithmetic lands for a goal that names an area and one of the outcomes
// that area simulates as a time to something (a number of weeks or months). Anything else cannot
// be computed here and is left alone: no gap is invented.
function landing(def, ctx, g, e) {
  if (!g.area || !g.measure || g.area === 'direction') return null
  const a = area(g.area)
  if (!a) return null
  let out = null
  try { out = a.simulate(def, ctx) } catch { /* nothing to report */ }
  const o = (out && Array.isArray(out.outcomes) ? out.outcomes : []).find(x => x && x.id === g.measure)
  if (!o || typeof o.value !== 'number' || !Number.isFinite(o.value) || !['weeks', 'months'].includes(o.unit)) return null
  const weeks = o.unit === 'weeks' ? o.value : o.value * WEEKS_PER_MONTH, left = g.by ? daysBetween(e, g.by) / 7 : null
  // what the same area already says would change it: its own fixes, passed on untouched
  const fix = (Array.isArray(out.flags) ? out.flags : []).filter(f => f && Array.isArray(f.fix) && f.fix.length).flatMap(f => f.fix)
  return {weeks: Math.ceil(weeks), label: o.label, gap: left === null ? null : Math.ceil(weeks - left), fix}
}
function simulate(def, ctx) {
  const mine = read(def), c = obj(ctx), flags = [], outcomes = []
  if (!mine.on) return {flags}
  const e = today(c)
  if (!mine.mission) flags.push({level: 'note', path: 'areas.direction.mission', text: 'No mission yet. Say what you want, in your own words: the engine holds it and does not supply one.'})
  mine.goals.forEach((g, i) => {
    const days = g.by ? daysBetween(e, g.by) : null, o = {id: `direction.goal${i + 1}`, label: g.t, value: days === null ? null : Math.max(0, Math.floor(days / 7)), unit: 'weeks left', by: g.by, stretch: g.stretch}
    const L = landing(def, c, g, e)
    if (L) {
      o.lands = L.weeks
      o.gap = L.gap
      if (L.gap !== null && L.gap > 0) {
        // arithmetic, never a refusal: the goal stands, the path or the time is what can change
        const f = {level: 'note', path: 'areas.direction.goals', text: `At this rate “${g.t.slice(0, 80)}” is about ${plural(L.weeks, 'week')} away, ${plural(L.gap, 'week')} past its date. The goal stands: what can change is the path or the time.`}
        if (L.fix.length) f.fix = L.fix
        flags.push(f)
      }
    }
    outcomes.push(o)
    if (days !== null && days < 0) flags.push({level: 'note', path: 'areas.direction.goals', text: `“${g.t.slice(0, 80)}” was due on ${niceDate(g.by)}. Give it a new date or close it. The engine does not lower it.`})
  })
  // a KPI whose area is off has nothing to count
  const reg = kpiRegistry(), idle = mine.kpis.filter(id => { const k = reg.find(x => x.id === id); return k && !areaOn(def, k.area) })
  if (idle.length) {
    const names = idle.map(id => `“${reg.find(x => x.id === id).t}”`).join(' and ')
    flags.push({level: 'note', path: 'areas.direction.kpis', text: `${names} ${idle.length === 1 ? 'belongs to an area that is' : 'belong to areas that are'} off, so there is nothing to count. Turn the area on, or pick another KPI.`, fix: [{path: 'areas.direction.kpis', to: mine.kpis.filter(id => !idle.includes(id))}]})
  }
  outcomes.push({id: 'direction.kpis', label: 'Daily KPIs chosen', value: mine.kpis.length, unit: 'of 5'})
  outcomes.push({id: 'direction.time', label: 'Looking back, a month', value: mine.lookMinutes + (mine.weekly ? 3 * B.weekMinutes : 0), unit: 'minutes'})
  return {outcomes, flags}
}

function review(def, logs, opts) {
  const mine = read(def), out = []
  if (!mine.on) return out
  const e = reviewDay(logs, opts), days = lastOn(e, mine.lookDay, 13)
  // 1. the monthly look-back not ticked on its last two dates, with the app in use: make it shorter
  const months = days.filter(k => nthOf(k) === 1).slice(0, 2), to = Math.max(B.lookMinutes.lo, Math.round(mine.lookMinutes / 2 / 15) * 15)
  if (months.length === 2 && months.every(k => ticksOf(logs, k)['direction-look'] !== 'd' && ticked(logs, k)) && to < mine.lookMinutes) {
    out.push({
      title: `A look-back of ${to} minutes, not ${mine.lookMinutes}`,
      why: `The monthly look-back was not ticked on ${niceDate(months[1])} or ${niceDate(months[0])}, though you ticked other steps on both days. ${plural(to, 'minute')} is easier to start; lengthen it again once it happens.`,
      ops: [{path: 'areas.direction.lookMinutes', to}],
    })
  }
  // 2. the weekly look not ticked four times running, with the app in use: drop it and keep the monthly one
  const weeks = days.filter(k => nthOf(k) !== 1).slice(0, 4), active = weeks.filter(k => ticked(logs, k)).length
  if (mine.weekly && weeks.length === 4 && active >= 2 && weeks.every(k => ticksOf(logs, k)['direction-week'] !== 'd')) {
    out.push({
      title: 'Drop the weekly look, keep the monthly one',
      why: `The weekly look at your rules and goals was not ticked on any of the last 4 ${DAY_NAMES[mine.lookDay]}s, and you ticked other steps on ${active} of them. The monthly look-back stays.`,
      ops: [{path: 'areas.direction.weekly', to: false}],
    })
  }
  return out.slice(0, 2)
}

// No evidence rows: nothing in the guide grades a mission, a tracker or reflection. Each play is
// graded 'l' and says what the engine does and does not do. None changes a value by itself: the
// mission, the goals and the KPIs are the person's to write. No source for how soon: the
// framework's table (FIRST), by kind.
const PLAYS = [
  {
    id: 'direction-mission', t: 'Write your mission', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: 'What you want, in your own words, held in one place: every goal hangs from it and the playbook is ranked by what serves it. The engine asks for it; it does not supply one.',
    first: FIRST.same, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
    on: def => isOn(def, 'direction') && !!read(def).mission,
  },
  {
    id: 'direction-kpis', t: 'Pick your daily KPIs', size: 1,
    cost: {minutes: 0, money: 0, effort: 1},
    benefit: 'Up to five numbers you control today (minutes studied, a shot taken, in bed on time), shown as one tracker and answered for at the weekly review. Lead measures only: never an outcome you hope for.',
    first: FIRST.week, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
    on: def => isOn(def, 'direction') && read(def).kpis.length > 0,
  },
  {
    // a conversation the Mentor runs; here it is the play and the place its result is stored
    id: 'direction-reverse', t: 'Reverse-engineer one goal with the Mentor', kind: 'mentor', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: `How people who reached a goal like yours got there, turned into milestones and plays. ${SURVIVORSHIP}`,
    first: FIRST.fortnight, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
    on: def => isOn(def, 'direction') && read(def).paths.length > 0,
  },
  {
    id: 'direction-goals', t: 'Goals with dates, stretch ones included', size: 1,
    cost: {minutes: 0, money: 0, effort: 2},
    benefit: 'A goal with a date can be given hours in the week and checked against them. A goal may be far beyond what the plan reaches: the engine shows the distance as arithmetic and never lowers it.',
    first: FIRST.fortnight, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
    on: def => isOn(def, 'direction') && read(def).goals.some(g => g.by),
  },
  {
    // 15 minutes a week: an hour a month
    id: 'direction-look', t: 'A monthly look-back', size: 1,
    cost: {minutes: 15, money: 0, effort: 1},
    benefit: 'Once a month you check the plan against what you said you want. The engine reflects your direction back; it does not supply one.',
    first: FIRST.month, lasts: 'holds', evidence: 'l',
    start: def => turnOn(def, 'direction'),
  },
]

const goalDef = n => ({t: `Goal ${n}`, kind: 'text', maxLen: B.goal, def: '', hint: 'In your own words. It may be far beyond what looks reachable now.'})
const byDef = n => ({t: `Goal ${n}: by when`, kind: 'text', maxLen: 10, def: '', hint: 'A date: YYYY-MM-DD or YYYY-MM. Leave empty if there is none.'})
/** What is said beside the stretch switch of a goal, wherever one is shown (high-performer.md section 7.4). */
export const STRETCH_HINT = 'A stretch goal may be far beyond what the plan reaches. The engine shows the gap as arithmetic. It does not refuse the goal or lower it.'

/** The goals form (see the Form shape in base.js): the same three things the intake asks of each
    goal, with the same limits. A goal's area and measure, when it has them, are kept as they are. */
export const GOAL_FORM = {
  kind: 'records', max: B.goals, empty: [], add: 'Add a goal', item: 'Goal', note: STRETCH_HINT,
  fields: [
    {id: 't', t: 'Goal', kind: 'text', maxLen: B.goal, required: true, hint: 'In your own words. It may be far beyond what looks reachable now.'},
    {id: 'by', t: 'By when', kind: 'date', def: '', hint: 'Optional.'},
    {id: 'stretch', t: 'Stretch goal', kind: 'bool', def: false},
  ],
}
/** The goal-path form: a goal, its milestones with optional dates, and a note. Always shown with
    SURVIVORSHIP. */
export const PATH_FORM = {
  kind: 'records', max: B.paths, empty: [], add: 'Add a path', item: 'Path', note: SURVIVORSHIP,
  fields: [
    {id: 'goal', t: 'The goal it is for', kind: 'text', maxLen: B.goal, required: true},
    {id: 'milestones', t: 'Milestones', kind: 'records', max: B.milestones, add: 'Add a milestone', item: 'Milestone', hint: 'The usual steps of people who got there, in order.',
      fields: [
        {id: 't', t: 'Milestone', kind: 'text', maxLen: B.milestone, required: true},
        {id: 'by', t: 'By when', kind: 'date', def: ''},
      ]},
    {id: 'note', t: 'Note', kind: 'long', maxLen: B.note, hint: 'Roughly how long it took others, what they did early.'},
  ],
}

registerArea({
  id: 'direction',
  modelDefs: {
    mission: {t: 'Your mission', kind: 'text', maxLen: B.mission, def: '', hint: 'What you want, in your own words. The engine does not supply one.'},
    values: {t: 'What matters to you', kind: 'list', max: 5, maxLen: 80, def: [], hint: 'In your own words, one a line.'},
    goal1: goalDef(1), goal1By: byDef(1),
    goal2: goalDef(2), goal2By: byDef(2),
    goal3: goalDef(3), goal3By: byDef(3),
    // which of the three are stretch goals, by number: the intake's switch beside each goal writes it
    stretch: {t: 'Stretch goals', kind: 'list', max: 3, maxLen: 1, def: [], hint: 'The numbers of the goals above that are a stretch (1, 2 or 3), one a line. The engine shows the gap and never lowers a goal.'},
  },
  defaults: person => ({on: false, mission: clean(told(person, 'direction').mission, B.mission), goals: goalsFrom(person), kpis: [], paths: [], lookDay: 0, lookMinutes: 60, weekly: true}),
  paths: {
    mission: {label: 'Your mission', hint: `plain text in your own words, up to ${B.mission} characters; may be empty`, fmt: v => String(v || 'Not written yet'), check: v => text(v, B.mission, {empty: true}), why: 'Yours to write. Every goal hangs from it, and the engine does not supply one.'},
    goals: {
      label: 'Goals',
      hint: `up to ${B.goals} of {t: the goal, up to ${B.goal} characters; by: YYYY-MM-DD or ""; stretch: true when it is beyond what the plan reaches; area: an area id, optional; measure: the outcome of that area it is counted by, optional}. A goal is never refused for being ambitious`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(g => `${g.t}${g.by ? ` (by ${niceDate(g.by)})` : ''}${g.stretch ? ', a stretch' : ''}`).join('; ') : 'None'),
      check: v => list(v, B.goals, goalCheck),
      why: 'Yours to set. A stretch goal may be far beyond what the plan reaches; nothing lowers it.',
      form: GOAL_FORM,
    },
    kpis: {
      label: 'Daily KPIs',
      hint: `up to ${B.kpis} ids of the lead measures the areas offer (their kpis); an id that is not known is dropped`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(id => (kpiRegistry().find(k => k.id === id) || {t: id}).t).join(', ') : 'None chosen'),
      check: kpisCheck,
      options: () => kpiRegistry().map(({id, t}) => ({id, t})),
      why: 'None until you pick them: up to five numbers you control today.',
    },
    paths: {
      label: 'Paths others took',
      hint: `up to ${B.paths} of {goal: the goal it is for; milestones: up to ${B.milestones} of {t, by: YYYY-MM-DD or ""}; note}, as laid out with the Mentor. A map of what is possible, not a guarantee`,
      fmt: v => (Array.isArray(v) && v.length ? v.map(p => `${p.goal}: ${plural((p.milestones || []).length, 'milestone')}`).join('; ') : 'None'),
      check: v => list(v, B.paths, pathCheck),
      form: PATH_FORM,
    },
    lookDay: {label: 'Look-back day', hint: '0 (Sunday) to 6: the monthly look-back is on the first of them in a month, the weekly look on the others', fmt: v => DAY_NAMES[v], check: v => dow(v), options: dayOptions()},
    lookMinutes: {label: 'Monthly look-back length', hint: 'minutes, to the nearest 15; 15 to 90', fmt: v => `${v} min`, check: v => num(v, B.lookMinutes, 'minutes')},
    weekly: {label: 'Weekly look', hint: 'true | false: five minutes a week on your rules and goals', fmt: v => (v ? 'On' : 'Off'), check: bool},
  },
  // time to find on the look day: the monthly look-back when the date is the first of them in a
  // month, five minutes otherwise (without a date, the weekly five minutes)
  blocks(def, dowN, person, ctx) {
    const mine = read(def), day = obj(ctx).day
    if (!mine.on || dowN !== mine.lookDay) return []
    if (day && dowOf(day) === dowN && nthOf(day) === 1) return [{id: 'lookback', kind: 'step', t: 'Monthly look-back', at: null, minutes: mine.lookMinutes}]
    return mine.weekly ? [{id: 'glance', kind: 'step', t: 'Rules and goals', at: null, minutes: B.weekMinutes}] : []
  },
  steps(def, day, ctx) {
    const mine = read(def), which = lookOn(mine, day), at = beforeBed(def, day, ctx, 120)
    if (which === 'month') {
      const next = mine.goals.filter(g => g.by && g.by >= day).sort((a, b) => (a.by < b.by ? -1 : 1))[0]
      const due = next ? ` “${next.t.slice(0, 50)}” is due in ${plural(Math.floor(daysBetween(day, next.by) / 7), 'week')}.` : ''
      return [{
        id: 'direction-look', at, label: 'Monthly look-back',
        do: `${mTxt(mine.lookMinutes)}: read your mission, your rules and your goals. Is this still the right direction? Change what is not, and answer in today’s check-in.${due}`,
        why: 'The engine holds your direction and reflects it back. It does not supply one.',
      }]
    }
    if (which === 'week') {
      return [{
        id: 'direction-week', at, label: 'Rules and goals',
        do: 'Five minutes: which rule slipped this week, and does each goal still have time in the week?',
        why: 'A short weekly look keeps the plan pointed at what you said you want. Added by the engine, not from your guide.',
      }]
    }
    return []
  },
  fields: ['rightdir'],
  fieldDefs: {rightdir: {t: 'Still the right direction', o: [[2, 'Yes'], [1, 'Not sure'], [0, 'No']]}},
  fieldEvery: {rightdir: 'month'},
  // no step writes `rightdir`: doing the look-back does not say which way it came out
  done: {},
  kpis: [{id: 'direction-look', t: 'Monthly look-back done', unit: '', from: {step: 'direction-look'}, target: () => true}],
  simulate,
  review,
  plays: PLAYS,
  limits: 'The engine holds your direction and reflects it back. It does not supply one.',
})
