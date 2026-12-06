// The intake: the person model as one page of questions (views/MentorProfile.jsx).
//
// Everything here is a reading of state.engine.person and a call to an engine command. The page
// asks nothing the person model does not hold, and saves nothing except through:
//   setPerson(patch)                    every answer (the fields below, and each area's own answers)
//   edit('areas.direction.mission' | 'areas.direction.goals', …)
//                                       the mission and the goals too, once a plan is running:
//                                       then the definition holds them, and the edit is recorded
//                                       as the person's own change
//   draft() + rehearse()                Build my plan
//   replan()                            Re-plan, with a plan running
//   draftFromApp()                      Start from what the app already knows
//
// The mission and the goals reach a definition through Direction's defaults(): the person's
// answers `areas.direction.mission`, `goal1…3`, `goal1…3By` and `stretch` (the numbers of the
// goals that are a stretch) become `areas.direction.mission` and `areas.direction.goals` of the
// draft that draft() builds (areas/direction.js goalsFrom).
//
// Imports the engine; the engine never imports this file. No DOM.
import { state } from '../store.js'
import { clock, nice } from '../util.js'
import {
  normProfile, profileMissing, profileDefaults, PROFILE_REQUIRED, PROFILE_BOUNDS, isTime,
  SEXES, OBJECTIVES, IDENTITIES, WORK_KINDS, DIETS, CHRONOTYPES, PACES, TRAIN_TIMES, READ_TIMES, EQUIP_OPTS, LEVEL_OPTS, AVOID_OPTS,
  policyDefaults, POLICY_BOUNDS,
} from '../engine/person.js'
import { PLAN_BOUNDS } from '../engine/bounds.js'
import { person, config, draftOf, engineStatus, setPerson, draft, draftFromApp, edit, replan } from '../engine/commands.js'
import { rehearse } from '../engine/tune.js'
import { AREAS, known } from '../engine/areas/index.js'
import { knowsRows } from '../engine/areas/page.js'
import { DIRECTION_BOUNDS, STRETCH_HINT } from '../engine/areas/direction.js'
import { readDate } from '../engine/areas/kit.js'

const B = PROFILE_BOUNDS, DB = DIRECTION_BOUNDS
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3)
const at12 = t => clock(t, 0).txt
const opts = table => table.map(o => (o.sub ? {id: o.id, t: o.t, sub: o.sub} : {id: o.id, t: o.t}))
const range = (lo, hi, step = 1) => Array.from({length: Math.round((hi - lo) / step) + 1}, (_, i) => Math.round((lo + i * step) * 100) / 100)
const DAYS = [1, 2, 3, 4, 5, 6, 0].map(d => ({id: d, t: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d], long: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}))
const hoursT = h => (Number.isInteger(h) ? `${h} h` : `${Math.floor(h)} h 30`)

/* ---------- what is asked: the fields of the person model, by section ---------- */

/** The sections of the page, in order. The mission, what you want, the goals and the areas beyond
    the basics have their own parts of the model (they are not single fields). */
export const INTAKE_SECTIONS = [
  {id: 'you', t: 'You', sub: 'Your energy need is estimated from these. They stay on this device and in your own profile.'},
  {id: 'week', t: 'Your week', sub: 'Work is laid out first; everything else has to fit around it.'},
  {id: 'training', t: 'Training', sub: 'The program is built from these.'},
  {id: 'food', t: 'Food', sub: 'Targets come from your body and training. These shape the meals.'},
  {id: 'sleep', t: 'Sleep', sub: 'Sleep is budgeted first, before anything else in the week.'},
  {id: 'mind', t: 'Mind', sub: 'Reading and what you want to learn.'},
  {id: 'pace', t: 'Pace', sub: ''},
]

/** What a pace changes, from the planner's own numbers (engine/bounds.js, person.js). */
function paceLine() {
  const P = PLAN_BOUNDS, N = POLICY_BOUNDS.newPerWeek.def
  return `Pace sets how fast targets move and how much starts at once. Leaning out, the planned loss is about ${P.lossPctWeek.gentle}%, ${P.lossPctWeek.steady}% or ${P.lossPctWeek.hard}% of body weight a week; ${N.gentle}, ${N.steady} or ${N.hard} new habits may start in one week. You can change it later.`
}

// id → the question. kind: number | pick (one of a few numbers) | choice | days | time | text | list
// (several of a fixed set) | at (a part of the day, or a clock time)
const FIELDS = {
  'body.age': {sec: 'you', t: 'Age', kind: 'number', min: B.age.lo, max: B.age.hi, unit: 'years', whole: true, required: true},
  'body.sex': {sec: 'you', t: 'Sex', kind: 'choice', options: () => opts(SEXES), required: true, hint: 'Used by the energy equation only.'},
  'body.cm': {sec: 'you', t: 'Height', kind: 'number', min: B.cm.lo, max: B.cm.hi, unit: 'cm', whole: true, required: true},
  'body.kg': {sec: 'you', t: 'Weight', kind: 'number', min: B.kg.lo, max: B.kg.hi, unit: 'kg', required: true},
  'body.bf': {sec: 'you', t: 'Body fat', kind: 'number', min: B.bf.lo, max: B.bf.hi, unit: '%', optional: true, hint: 'Optional. Leave it empty if you have not had it measured.'},

  'work.kind': {sec: 'week', t: 'Work or study', kind: 'choice', options: () => opts(WORK_KINDS)},
  'work.days': {sec: 'week', t: 'Work days', kind: 'days'},
  'work.start': {sec: 'week', t: 'Start', kind: 'time'},
  'work.end': {sec: 'week', t: 'End', kind: 'time'},
  'work.commute': {sec: 'week', t: 'Commute, one way', kind: 'number', min: B.commute.lo, max: B.commute.hi, unit: 'min', whole: true},

  'training.daysPerWeek': {sec: 'training', t: 'Days a week', kind: 'pick', values: () => range(B.daysPerWeek.lo, B.daysPerWeek.hi), required: true},
  'training.days': {sec: 'training', t: 'Which days', kind: 'days', hint: 'Optional. Pick as many as your days a week, or none and the engine picks days that fit your week.'},
  'training.minutes': {sec: 'training', t: 'Session length', kind: 'number', min: B.minutes.lo, max: B.minutes.hi, step: B.minutes.step, unit: 'min', whole: true},
  'training.equip': {sec: 'training', t: 'Equipment', kind: 'choice', options: () => opts(EQUIP_OPTS)},
  'training.level': {sec: 'training', t: 'Experience', kind: 'choice', options: () => opts(LEVEL_OPTS)},
  'training.at': {sec: 'training', t: 'Preferred time', kind: 'at', options: () => opts(TRAIN_TIMES), hint: 'The engine moves it when it does not fit around work, the commute and bed, and says so.'},
  'training.avoid': {sec: 'training', t: 'Movements to leave out', kind: 'list', options: () => opts(AVOID_OPTS)},
  'training.injuries': {sec: 'training', t: 'Injuries or pain', kind: 'text', maxLen: B.text.injuries, long: true,
    hint: 'Pain and injury are for a doctor or physio. What you write here is kept in view; the engine does not treat it and does not plan through it.'},

  'food.diet': {sec: 'food', t: 'How you eat', kind: 'choice', options: () => opts(DIETS)},
  'food.meals': {sec: 'food', t: 'Meals a day', kind: 'pick', values: () => range(B.meals.lo, B.meals.hi)},
  'food.avoid': {sec: 'food', t: 'Foods you avoid', kind: 'text', maxLen: B.text.avoid},

  'sleep.chronotype': {sec: 'sleep', t: 'Early or late type', kind: 'choice', options: () => opts(CHRONOTYPES)},
  'sleep.hours': {sec: 'sleep', t: 'Sleep you need', kind: 'pick', values: () => range(B.hours.lo, B.hours.hi, B.hours.step), fmt: hoursT},
  'sleep.wake': {sec: 'sleep', t: 'Fixed wake time', kind: 'time', optional: true, hint: 'Optional. Set it only if something fixes when you get up; otherwise the engine works it out from your day.'},

  'mind.read': {sec: 'mind', t: 'Reading a day', kind: 'number', min: B.read.lo, max: B.read.hi, step: B.read.step, unit: 'min', whole: true, hint: '0 plans none.'},
  'mind.readAt': {sec: 'mind', t: 'When you read', kind: 'choice', options: () => opts(READ_TIMES)},
  'mind.topics': {sec: 'mind', t: 'What you want to learn', kind: 'text', maxLen: B.text.topics},

  'pace': {sec: 'pace', t: 'Pace', kind: 'choice', options: () => opts(PACES), hint: paceLine},
}
/** The ids of the single-answer fields, in page order. */
export const INTAKE_FIELD_IDS = Object.keys(FIELDS)

const valueOf = (p, id) => (id === 'pace' ? p.pace : obj(p[id.split('.')[0]])[id.split('.')[1]])
const patchOf = (id, v) => (id === 'pace' ? {pace: v} : {[id.split('.')[0]]: {[id.split('.')[1]]: v}})

function fieldRow(id, p, missing) {
  const f = FIELDS[id], v = valueOf(p, id)
  const row = {id, t: f.t, kind: f.kind, value: v === undefined ? null : v, required: !!f.required, optional: !!f.optional, missing: missing.includes(id)}
  const hint = typeof f.hint === 'function' ? f.hint() : f.hint
  if (hint) row.hint = hint
  if (f.kind === 'number') Object.assign(row, {min: f.min, max: f.max, unit: f.unit, whole: !!f.whole}, f.step ? {step: f.step} : null)
  if (f.kind === 'pick') row.options = f.values().map(x => ({id: x, t: f.fmt ? f.fmt(x) : String(x)}))
  if (f.kind === 'choice' || f.kind === 'list' || f.kind === 'at') row.options = f.options()
  if (f.kind === 'days') row.options = DAYS
  if (f.kind === 'text') Object.assign(row, {maxLen: f.maxLen, long: !!f.long})
  if (f.kind === 'at') {
    // a part of the day, or a clock time of the person's own
    row.custom = isTime(v)
    row.customTxt = isTime(v) ? at12(v) : ''
  }
  // the training days count only when there are as many as the days a week: say so when they do not
  if (id === 'training.days' && Array.isArray(v) && v.length && fin(p.training.daysPerWeek) && v.length !== p.training.daysPerWeek) {
    row.note = `You picked ${v.length} and train ${p.training.daysPerWeek} a week, so the engine picks the days. Pick ${p.training.daysPerWeek}, or none.`
  }
  return row
}

/* ---------- the mission and the goals ---------- */

const liveNow = () => (engineStatus() === 'live' ? config() : null)
const goalNo = i => 'goal' + (i + 1)

// where the mission lives: the running plan once there is one, the person's answers before
function missionOf(p, cfg) {
  const own = known(p, 'direction').mission || '', live = cfg ? obj(obj(cfg.areas).direction).mission : null
  const text = typeof live === 'string' ? live : own
  return {
    text, set: !!text, maxLen: DB.mission, where: cfg ? 'plan' : 'answers',
    hint: 'One sentence, in your own words. Every goal hangs from it and the playbook is ranked by what serves it. The engine asks for it; it does not supply one.',
    note: cfg ? 'Kept in your running plan. A change here is recorded in your history.' : 'Kept with your answers until a plan starts, then carried into it.',
  }
}

// the three goals of the intake; with a plan running, the plan's own goals (it may hold up to five)
function goalsOf(p, cfg) {
  const K = known(p, 'direction'), far = Array.isArray(K.stretch) ? K.stretch : []
  const live = cfg && Array.isArray(obj(obj(cfg.areas).direction).goals) ? cfg.areas.direction.goals : null
  const n = live ? Math.max(3, Math.min(DB.goals, live.length)) : 3
  const rows = Array.from({length: n}, (_, i) => {
    const g = live ? obj(live[i]) : {t: K[goalNo(i)] || '', by: readDate(K[goalNo(i) + 'By']), stretch: far.includes(String(i + 1))}
    const t = typeof g.t === 'string' ? g.t : '', by = typeof g.by === 'string' ? g.by : ''
    return {i, n: i + 1, t, by, byTxt: by ? nice(by, {day: 'numeric', month: 'short', year: 'numeric'}) : '', stretch: g.stretch === true, set: !!t}
  })
  return {
    rows, max: n, maxLen: DB.goal, where: live ? 'plan' : 'answers',
    stretchHint: STRETCH_HINT,
    note: live ? 'These are the goals of your running plan. A change here is recorded in your history; re-planning never touches them.'
      : 'A date is optional. Rehearsal judges whether the week fits, never the size of a goal.',
  }
}

/* ---------- the areas beyond the basics ---------- */

// Direction's mission and goals are asked in their own sections above
const ASKED_ABOVE = ['mission', 'goal1', 'goal1By', 'goal2', 'goal2By', 'goal3', 'goal3By', 'stretch']

function areaCards(p) {
  return AREAS.filter(a => !a.core && a.built).map(a => {
    const rows = knowsRows(a, p).filter(r => !(a.id === 'direction' && ASKED_ABOVE.includes(r.id)))
    const answered = rows.filter(r => r.answered).length
    return {
      id: a.id, t: a.t, sub: a.sub, limits: a.limits && !/^None\b/.test(a.limits) ? a.limits : '',
      rows, answered, of: rows.length, line: rows.length ? (answered ? `${answered} of ${rows.length} answered` : `${rows.length} ${rows.length === 1 ? 'question' : 'questions'}`) : '',
    }
  }).filter(c => c.rows.length)
}

/* ---------- the page ---------- */

/** Has the app been used (set up, or anything logged)? Then it knows things an intake can start from. */
export const hasHistory = () => !!state.setup || Object.keys(obj(state.log)).length > 0 || Object.keys(obj(state.w)).length > 0

/** Everything the intake page shows.
    → {status, live, known: answers were saved before,
       seed: {show, line} | null             "Start from what the app already knows"
       sections: [{id, t, sub, rows: [row]}]  the single-answer fields
         row = {id, t, kind, value, required, optional, missing, hint?, note?, options?, min?, max?, step?, unit?, whole?, maxLen?, long?, custom?, customTxt?}
       mission: {text, set, maxLen, where: 'answers' | 'plan', hint, note},
       want: {objectives: {picked: [ids, ranked], max, options: [{id, t, sub, rank: 1.. | 0}], missing},
              identities: {picked, max, options: [{id, t, sub, on}]},
              who: {text, maxLen, hint}},
       goals: {rows: [{i, n, t, by, byTxt, stretch, set}], max, maxLen, where, stretchHint, note},
       areas: [{id, t, sub, limits, rows, answered, of, line}], areasNote,
       missing: [{id, t}], footer: {kind: 'build' | 'replan', label, line, can}} */
export function intakeModel() {
  const who = person(), p = normProfile(who || profileDefaults()), miss = profileMissing(p), cfg = liveNow(), status = engineStatus()
  const live = !!cfg, d = draftOf()
  const missing = PROFILE_REQUIRED.filter(r => miss.includes(r.id))
  const sections = INTAKE_SECTIONS.map(s => ({id: s.id, t: s.t, sub: s.sub, rows: INTAKE_FIELD_IDS.filter(id => FIELDS[id].sec === s.id).map(id => fieldRow(id, p, miss))}))
  const footer = live
    ? {kind: 'replan', label: 'Re-plan', can: !missing.length, line: 'Your plan is running. Re-plan works it out again from these answers and files what differs as proposals: nothing changes until you accept one.'}
    : {
      kind: 'build', label: d ? 'Build it again' : 'Build my plan', can: !missing.length,
      line: missing.length ? `Still needed: ${missing.map(m => m.t.toLowerCase()).join(', ')}.` : d && !d.stale ? 'A plan is built and waiting in the Rehearsal. Build it again if your answers changed.' : 'Everything a plan needs is here. It is rehearsed before it starts, and nothing changes in the app until you start it.',
    }
  return {
    status, live, known: !!who,
    seed: !who && hasHistory() ? {show: true, line: 'You have used the app already. Fill in what it knows: weight, height, sleep times, training days and your Gym choices. Age and sex are always yours to add.'} : null,
    sections,
    mission: missionOf(p, cfg),
    want: {
      objectives: {picked: p.objectives.slice(), max: B.pick, missing: miss.includes('objectives'), options: OBJECTIVES.map(o => ({id: o.id, t: o.t, sub: o.sub, rank: p.objectives.indexOf(o.id) + 1}))},
      identities: {picked: p.identities.slice(), max: B.pick, options: IDENTITIES.map(o => ({id: o.id, t: o.t, sub: o.sub, on: p.identities.includes(o.id)}))},
      who: {text: p.who, maxLen: B.text.who, hint: 'Optional. It is added to the sentence about who you are becoming.'},
    },
    goals: goalsOf(p, cfg),
    areas: areaCards(p),
    areasNote: 'Answering an area’s questions does not switch it on. The playbook and your plan decide what starts, a few at a time.',
    missing, footer,
  }
}

/* ---------- saving ---------- */

const refused = r => (r.error ? {error: r.error} : {ok: true})

/** Save one answer of the person model: actAnswer('body.age', 22), actAnswer('work.days', [1, 2, 3]).
    A value outside the engine's bounds is refused with the bounds as the message, and nothing is
    saved; null clears an optional answer. Goes through setPerson(). → {ok: true} | {error} */
export function actAnswer(id, value) {
  if (!Object.hasOwn(FIELDS, id)) return {error: 'That is not one of the questions.'}
  const f = FIELDS[id]
  let v = value
  if (f.kind === 'number') {
    if (v === null || v === '' || v === undefined) {
      if (f.required) return {error: `${f.t} is needed for a plan.`}
      // an optional number is cleared; a setting goes back to its default
      v = f.optional ? null : valueOf(profileDefaults(), id)
    } else {
      const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'))
      if (!Number.isFinite(n) || n < f.min || n > f.max) return {error: `Between ${f.min} and ${f.max} ${f.unit}.`}
      v = f.whole ? Math.round(n) : n
    }
  } else if (f.kind === 'pick') {
    if (!f.values().includes(v)) return {error: 'Pick one of the values shown.'}
  } else if (f.kind === 'choice') {
    if (!f.options().some(o => o.id === v)) return {error: 'Pick one of the options shown.'}
  } else if (f.kind === 'at') {
    if (!isTime(v) && !f.options().some(o => o.id === v)) return {error: 'A part of the day, or a clock time.'}
  } else if (f.kind === 'time') {
    if ((v === '' || v === null) && f.optional) v = ''
    else if (!isTime(v)) return {error: 'That is not a clock time.'}
    if (id === 'work.start' || id === 'work.end') {
      const p = normProfile(person() || profileDefaults()), start = id === 'work.start' ? v : p.work.start, end = id === 'work.end' ? v : p.work.end
      const len = (toMin(end) - toMin(start) + 1440) % 1440
      if (!len || len > B.workMax) return {error: `Work ends after it starts, within ${B.workMax / 60} hours.`}
    }
  } else if (f.kind === 'days') {
    if (!Array.isArray(v) || v.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return {error: 'Days of the week only.'}
    v = [...new Set(v)].sort((a, b) => a - b)
  } else if (f.kind === 'list') {
    const ok = f.options().map(o => o.id)
    if (!Array.isArray(v) || v.some(x => !ok.includes(x))) return {error: 'Pick from the options shown.'}
  } else if (f.kind === 'text') {
    if (typeof v !== 'string') return {error: 'That is not text.'}
    if (v.trim().length > f.maxLen) return {error: `Too long: ${f.maxLen} characters at most.`}
  }
  return refused(setPerson(patchOf(id, v)))
}

/** The ranked objectives, in the order given (up to three). → {ok} | {error} */
export function actObjectives(ids) {
  const ok = OBJECTIVES.map(o => o.id), list = [...new Set((Array.isArray(ids) ? ids : []).filter(id => ok.includes(id)))]
  if (list.length > B.pick) return {error: `${B.pick} at most. Take one off before adding another.`}
  return refused(setPerson({objectives: list}))
}
/** Add an objective at the end of the ranking, or take it off. */
export function actObjectiveToggle(id) {
  const cur = normProfile(person() || profileDefaults()).objectives
  return actObjectives(cur.includes(id) ? cur.filter(x => x !== id) : cur.concat(id))
}
/** Move a ranked objective one place up (dir −1) or down (dir 1). */
export function actObjectiveMove(id, dir) {
  const cur = normProfile(person() || profileDefaults()).objectives.slice(), i = cur.indexOf(id), j = i + (dir < 0 ? -1 : 1)
  if (i < 0 || j < 0 || j >= cur.length) return {ok: true}
  cur.splice(j, 0, cur.splice(i, 1)[0])
  return actObjectives(cur)
}
/** Choose an identity, or drop it (up to three). */
export function actIdentityToggle(id) {
  const ok = IDENTITIES.map(o => o.id), cur = normProfile(person() || profileDefaults()).identities
  if (!ok.includes(id)) return {error: 'Pick one of the options shown.'}
  const next = cur.includes(id) ? cur.filter(x => x !== id) : cur.concat(id)
  if (next.length > B.pick) return {error: `${B.pick} at most. Take one off before adding another.`}
  return refused(setPerson({identities: next}))
}
/** "In your own words", beside the identities. */
export function actWho(text) {
  if (typeof text !== 'string') return {error: 'That is not text.'}
  if (text.trim().length > B.text.who) return {error: `Too long: ${B.text.who} characters at most.`}
  return refused(setPerson({who: text}))
}

const plainText = (t, max) => {
  if (typeof t !== 'string') return {error: 'That is not text.'}
  const v = t.replace(/\s+/g, ' ').trim()
  if (/[<>]/.test(v)) return {error: 'Plain text only.'}
  return v.length > max ? {error: `Too long: ${max} characters at most.`} : {ok: true, value: v}
}

/** The mission, in the person's own words. Saved with their answers (so a plan built later
    carries it) and, with a plan running, set on the plan itself as their own change.
    → {ok: true} | {error} */
export function actMission(text) {
  const t = plainText(text, DB.mission)
  if (t.error) return t
  if (liveNow()) {
    const r = edit('areas.direction.mission', t.value)
    if (r.error) return {error: r.error}
  }
  return refused(setPerson({areas: {direction: {mission: t.value || null}}}))
}

/** One goal of the page: actGoal(0, {t, by, stretch}); only the keys given change. An empty text
    removes the goal. Before a plan runs it is the person's answers (goal1…3, goal1…3By, stretch);
    with one running it is `areas.direction.goals` of the plan, as their own change, and the first
    three are kept in the answers too. A goal is never refused for its size. → {ok: true} | {error} */
export function actGoal(i, patch) {
  const p = normProfile(person() || profileDefaults()), cfg = liveNow(), G = goalsOf(p, cfg)
  if (!Number.isInteger(i) || i < 0 || i >= G.max) return {error: 'No such goal.'}
  const cur = G.rows[i], x = obj(patch), next = {t: cur.t, by: cur.by, stretch: cur.stretch}
  if (x.t !== undefined) {
    const t = plainText(x.t, DB.goal)
    if (t.error) return t
    next.t = t.value
  }
  if (x.by !== undefined) {
    const by = x.by === '' || x.by === null ? '' : readDate(x.by)
    if (x.by && !by) return {error: 'A date, or leave it empty.'}
    next.by = by
  }
  if (x.stretch !== undefined) next.stretch = x.stretch === true
  if (!next.t && (next.by || next.stretch) && x.t === undefined) return {error: 'Write the goal first.'}
  if (cfg) {
    // the plan's own list: this row replaced (or removed), every other goal as it is
    const live = Array.isArray(obj(obj(cfg.areas).direction).goals) ? cfg.areas.direction.goals.map(g => ({...g})) : []
    const at = Math.min(i, live.length), keep = obj(live[i])
    if (next.t) live[at] = Object.assign({}, keep, {t: next.t, by: next.by, stretch: next.stretch})
    else if (i < live.length) live.splice(i, 1)
    const r = edit('areas.direction.goals', live)
    if (r.error) return {error: r.error}
    return refused(setPerson({areas: {direction: answersFor(live.slice(0, 3))}}))
  }
  const rows = G.rows.slice(0, 3).map(g => ({t: g.t, by: g.by, stretch: g.stretch}))
  rows[i] = next
  return refused(setPerson({areas: {direction: answersFor(rows)}}))
}
// the three goals as the person model stores them; null clears an answer
function answersFor(rows) {
  const out = {}, far = []
  for (let i = 0; i < 3; i++) {
    const g = obj(rows[i]), t = typeof g.t === 'string' ? g.t : ''
    out[goalNo(i)] = t || null
    out[goalNo(i) + 'By'] = t && g.by ? g.by : null
    if (t && g.stretch === true) far.push(String(i + 1))
  }
  out.stretch = far.length ? far : null
  return out
}

/* ---------- the footer ---------- */

/** Build my plan: a draft from the answers, rehearsed. The view then opens the Rehearsal page,
    where Start is. → {ok: true, readiness, canStart} | {error, missing?: [{id, t}]} */
export function actBuild(opts) {
  const d = draft(opts)
  if (d.error) return {error: d.error, missing: d.missing || []}
  const r = rehearse(opts)
  if (r.error) return {error: r.error}
  return {ok: true, readiness: r.readiness, canStart: r.canStart}
}

/** Re-plan a running plan from the answers as they are now (commands.js replan()).
    → {ok: true, same, filed: [ids], groups, kept, text: one sentence for the person} | {error} */
export function actReplan(opts) {
  const r = replan(opts)
  if (r.error) return {error: r.error, missing: r.missing || []}
  const n = r.groups.length
  const kept = r.kept.length ? ` ${r.kept.length === 1 ? 'One value' : r.kept.length + ' values'} you set by hand ${r.kept.length === 1 ? 'was' : 'were'} left alone: ${r.kept.map(k => k.label.toLowerCase()).join(', ')}.` : ''
  return Object.assign({}, r, {
    text: r.same ? `Nothing to change: your plan already matches these answers.${kept}` : `${n === 1 ? 'One proposal' : n + ' proposals'} filed: ${r.groups.map(g => g.t.toLowerCase()).join(', ')}.${kept}`,
  })
}

/** Start from what the app already knows: the answers the state can give are filled in, keeping
    every answer already given (commands.js draftFromApp()). When that completes the person, the
    draft is built too. → {ok: true, built: a draft exists, missing: [{id, t}], text} */
export function actSeed(opts) {
  const d = draftFromApp(opts), miss = profileMissing(person())
  const missing = PROFILE_REQUIRED.filter(r => miss.includes(r.id))
  return {
    ok: true, built: !d.error, missing,
    text: missing.length ? `Filled in from the app. Still needed: ${missing.map(m => m.t.toLowerCase()).join(', ')}.` : 'Filled in from the app. Check the answers, then build your plan.',
  }
}

/** The line under the policy of a pace, for the pace section: what it starts with. */
export function paceNote() {
  const p = normProfile(person() || profileDefaults()), pol = policyDefaults(p.pace)
  return `On ${(PACES.find(x => x.id === p.pace) || PACES[1]).t.toLowerCase()}: ${pol.newPerWeek === 1 ? 'one new habit' : pol.newPerWeek + ' new habits'} a week to start.`
}
