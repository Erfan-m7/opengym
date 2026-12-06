// The Areas pages as data: one model for the list of eighteen and one for any area's page, so an
// area module that fills in the interface (areas/base.js) shows up here with no further wiring.
//
//   areasModel()               the six groups with their areas, for views/Areas.jsx
//   areaPageModel(id)          everything views/Area.jsx shows for one area
//   areaWeekModel(id)          the hours a week it claims, and when
//   actAreaSwitch(id, on)      work on it / stop (an engine edit when live)
//   actKnow(areaId, rowId, v)  change one "what the engine knows" answer (setPerson)
//   actDecide(path, v)         change one decided value (edit(): a change with source 'you')
//   actWardrobe*               the wardrobe list of Presentation
//
// The eight core areas keep everything their pages showed before (vAreaModel, the tiles); the
// model carries that along as `legacy` / `tile`. The phone rule is presented under Limits here
// (SHOWN_IN in base.js) without anything stored moving.
//
// No top-level code here calls into another engine module (the import-cycle rule).
import { state, toast, key, clock, hm, L, FIELDS, nums, fill, engineLive, liveAreas, AREA, wStats, tileModel, vAreaModel, ciFields } from '../../core.js'
import { dayPlan } from '../../char.js'
import { runKey, stepState, tclock } from '../../run.js'
import { actAreaOn, actAreaOff } from '../../lib.js'
import { AREAS, GROUPS, area, areasIn, shownFields, stepArea, modelRows } from './index.js'
import { WARDROBE_STATES, LOOKS_BOUNDS } from './looks.js'
import {
  normProfile, CHRONOTYPES, WORK_KINDS, DIETS, TRAIN_TIMES, EQUIP_OPTS, LEVEL_OPTS, AVOID_OPTS, PROFILE_BOUNDS,
} from '../person.js'
import { config, person, draftOf, engineStatus, edit, setPerson, definitionModel, STATUS_T } from '../commands.js'
import { PATHS } from '../config.js'
import { weekSchedule, weekBudget } from '../schedule.js'
import { areaPlaysModel, BUCKET_T } from '../playbook.js'
import { kpiChooseModel, areaKpis } from '../kpi.js'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const NEEDS_PLAN = 'The newer areas run on a plan. Start one with your Mentor, then switch this on.'

const isOn = a => (a.core ? state.areas.includes(a.id) : liveAreas().includes(a))

/* ---------- the list of eighteen ---------- */

/** The six groups with their areas.
    → {live, status, statusTxt, n, e, note, on: how many are on,
       working: [row] the areas that are on, in display order,
       groups: [{id, t, areas: [row]}]}
    row = {id, t, sub, group, core, built, on, can: it can be switched from its page,
           line: one line under the title, state: 'On' | 'Off' | 'Not built yet',
           tile?: {p, c, cls, line} the ring and status a core area has always had} */
export function areasModel() {
  const n = nums(), e = key(new Date()), live = engineLive(), status = engineStatus()
  const row = a => {
    const on = isOn(a), r = {id: a.id, t: a.t, sub: a.sub, group: a.group, core: a.core, built: a.built, on, can: a.built && (a.core || live)}
    if (a.core && AREA[a.id]) {
      r.tile = tileModel(AREA[a.id], e, n)
      r.line = on ? r.tile.line : a.sub
    } else r.line = a.sub
    r.state = !a.built ? 'Not built yet' : on ? 'On' : 'Off'
    return r
  }
  const groups = GROUPS.map(g => ({id: g.id, t: g.t, areas: areasIn(g.id).map(row)}))
  const all = groups.flatMap(g => g.areas)
  return {
    live, status, statusTxt: STATUS_T[status] || STATUS_T.default, n, e,
    note: (wStats(e).n ? `Targets use your 7-day average, ${n.kg.toFixed(1)} kg. ` : '') + 'General information, not medical advice.',
    on: all.filter(r => r.on).length,
    working: all.filter(r => r.on),
    groups,
    newer: live ? '' : NEEDS_PLAN,
  }
}

/* ---------- time ---------- */

function daysTxt(dows) {
  const d = dows.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  if (d.length === 7) return 'Every day'
  if (d.length === 5 && [1, 2, 3, 4, 5].every(x => d.includes(x))) return 'Weekdays'
  if (d.length === 2 && d.includes(0) && d.includes(6)) return 'Weekends'
  return d.map(x => DN[x]).join(', ')
}
function minTxt(m) {
  if (m < 60) return `${m} min`
  return m % 60 ? hm(m / 60) : `${m / 60} h`
}
const hoursTxt = h => (h >= 10 ? `${Math.round(h)} h` : `${Math.round(h * 10) / 10} h`)

/** The hours a week an area claims, and when, from the definition in force (the live one, else
    the draft being rehearsed). null when there is neither.
    → {which: 'live' | 'draft', hours: it holds, asked: its blocks ask for, short: asked but not held,
       line: '3 h a week', rows: [{id, t, days: [dow], daysTxt, at: 'HH:MM' | null, atTxt, minutes, minTxt}]} */
export function areaWeekModel(id, {from} = {}) {
  const a = area(id), live = config(), d = live ? null : draftOf(), cfg = live || (d && d.config)
  if (!a || !cfg) return null
  const who = person(), week = weekSchedule(cfg, who, {from}), budget = weekBudget(cfg, who, {from})
  const rows = []
  for (const day of week) {
    for (const b of day.blocks) {
      if (b.area !== id) continue
      let r = rows.find(x => x.id === b.id && x.at === b.at && x.minutes === b.minutes)
      if (!r) rows.push(r = {id: b.id, t: b.t, days: [], at: b.at, atTxt: b.at ? clock(b.at, 0).txt : 'any free time that day', minutes: b.minutes, minTxt: minTxt(b.minutes)})
      if (!r.days.includes(day.dow)) r.days.push(day.dow)
    }
  }
  for (const r of rows) r.daysTxt = daysTxt(r.days)
  const hours = budget.byArea[id] || 0, asked = budget.asked[id] || 0, short = Math.max(0, Math.round((asked - hours) * 100) / 100)
  return {
    which: live ? 'live' : 'draft', hours, asked, short,
    line: asked ? `${hoursTxt(asked)} a week` : 'No time of its own',
    shortTxt: short >= .25 ? `${hoursTxt(short)} of that does not fit the week as planned.` : '',
    rows,
  }
}

/* ---------- what the engine knows ---------- */

// The answers of the person model each core area lists (its `model` face gives id, t, kind, value),
// with what the page needs to edit them. The ten newer areas declare the same as `modelDefs`.
const B = PROFILE_BOUNDS
const PERSON_FIELDS = {
  'sleep.hours': {kind: 'number', min: B.hours.lo, max: B.hours.hi, step: B.hours.step, unit: 'hours'},
  'sleep.chronotype': {kind: 'choice', options: () => CHRONOTYPES},
  'sleep.wake': {kind: 'time'},
  'training.daysPerWeek': {kind: 'number', min: B.daysPerWeek.lo, max: B.daysPerWeek.hi, step: 1},
  'training.minutes': {kind: 'number', min: B.minutes.lo, max: B.minutes.hi, step: B.minutes.step, unit: 'minutes'},
  'training.equip': {kind: 'choice', options: () => EQUIP_OPTS},
  'training.level': {kind: 'choice', options: () => LEVEL_OPTS},
  'training.at': {kind: 'choice', options: () => TRAIN_TIMES},
  'training.avoid': {kind: 'list', options: () => AVOID_OPTS},
  'food.diet': {kind: 'choice', options: () => DIETS},
  'food.meals': {kind: 'number', min: B.meals.lo, max: B.meals.hi, step: 1},
  'food.avoid': {kind: 'text', maxLen: B.text.avoid},
  'work.kind': {kind: 'choice', options: () => WORK_KINDS},
}

function valueTxt(r) {
  const v = r.value, opt = id => (r.options || []).find(o => o.id === id)
  if (r.kind === 'bool') return v ? 'Yes' : 'No'
  if (r.kind === 'list') return Array.isArray(v) && v.length ? v.map(x => (opt(x) || {t: x}).t).join(', ') : 'None'
  if (v === null || v === undefined || v === '') return 'Not answered'
  if (r.kind === 'choice') return opt(v) ? opt(v).t : isTime(v) ? clock(v, 0).txt : String(v)
  if (r.kind === 'time') return isTime(v) ? clock(v, 0).txt : 'Not answered'
  if (r.kind === 'money') return fin(v) ? n3(v) : 'Not answered'
  if (r.kind === 'number') return `${v}${r.unit ? ' ' + r.unit : ''}`
  return String(v)
}

/** What the engine knows about the person in one area, as rows the page (and the Mentor's intake)
    can show and edit with actKnow: [{id, t, kind, value, valueTxt, answered, can, options?, unit?, hint?, min?, max?, step?, maxLen?}] */
export function knowsRows(a, who) {
  const p = normProfile(who)
  let rows = []
  try { rows = a.model(p) } catch { rows = [] }
  const own = Object.keys(a.modelDefs).length ? modelRows(a.id, p) : []
  return (Array.isArray(rows) ? rows : []).filter(r => r && typeof r.id === 'string' && typeof r.t === 'string').map(r => {
    const d = own.find(x => x.id === r.id), f = Object.hasOwn(PERSON_FIELDS, r.id) ? PERSON_FIELDS[r.id] : null
    const out = Object.assign({}, r, d || null, f ? Object.assign({}, f, {options: f.options ? f.options().map(o => ({id: o.id, t: o.t, sub: o.sub})) : undefined}) : null, {id: r.id, t: r.t, value: r.value})
    if (!['number', 'text', 'choice', 'time', 'money', 'bool', 'list'].includes(out.kind)) out.kind = fin(out.value) ? 'number' : Array.isArray(out.value) ? 'list' : 'text'
    if (out.options === undefined) delete out.options
    out.answered = d ? d.answered : !!who
    out.can = !!(d || f)
    out.valueTxt = valueTxt(out)
    return out
  })
}

/** Change one answer the engine holds about the person in an area: a field of the area's own
    modelDefs (person.areas[areaId][rowId]) or one of the person model's own answers a core area
    lists ('sleep.hours'). null clears an area's own answer back to its default.
    → {ok: true} | {error} (also shown as a toast) */
export function actKnow(areaId, rowId, value) {
  const a = area(areaId)
  let patch = null
  if (a && Object.hasOwn(a.modelDefs, rowId)) patch = {areas: {[areaId]: {[rowId]: value}}}
  else if (a && Object.hasOwn(PERSON_FIELDS, rowId)) {
    const [sec, k] = rowId.split('.')
    patch = {[sec]: {[k]: value}}
  }
  if (!patch) return fail('That is not something this page can change.')
  const r = setPerson(patch)
  if (r.error) return fail(r.error)
  toast('Saved. The engine uses it from now on.')
  return {ok: true}
}
function fail(error) {
  toast(error)
  return {error}
}

/* ---------- what has been decided ---------- */

// the planner's own values that belong to an area (the rest of an area's values are `areas.<id>.*`)
const PLAN_PATHS_OF = {
  sleep: ['sleep.wake', 'sleep.bed', 'sleep.trade'],
  train: ['train.split', 'train.days', 'train.at', 'train.minutes', 'train.goal', 'train.equip', 'train.level', 'train.steps', 'train.cardio', 'train.avoid', 'train.program'],
  fuel: ['food.kcal', 'food.protein', 'food.fat', 'food.water', 'food.meals'],
  focus: ['day.focus', 'day.read'],
  learning: ['day.read'],
  direction: ['identity.who', 'identity.rules', 'identity.wont', 'identity.season'],
}
// values with an editor of their own elsewhere: path → the view id go() opens
export const EDIT_AT = {
  'train.days': 'character', 'train.at': 'character', 'train.program': 'gym', 'train.split': 'gym',
  'identity.who': 'character', 'identity.rules': 'character', 'identity.wont': 'character', 'identity.season': 'system',
}
const EDIT_AT_T = {character: 'Him', gym: 'Gym', system: 'Overview'}
// values the page edits in a section of their own
const OWN_EDITOR = ['areas.direction.mission', 'areas.direction.kpis']

/** A list of weekdays under a key that ends in "days" (train.days, areas.career.goalDays). */
export const isDays = (path, v) => typeof path === 'string' && /days$/i.test(path) && Array.isArray(v) && v.every(d => Number.isInteger(d) && d >= 0 && d <= 6)

/** How a page edits a value of the definition, by what it holds (documented on `paths` in base.js):
    'form' (its path declares one: engine/forms.js) | 'choice' | 'bool' | 'number' | 'time' |
    'text' | 'days' | 'list' | 'wardrobe' | 'fixed' (no editor). */
export function editKind(row) {
  const v = row.value
  if (row.path === 'areas.looks.wardrobe') return 'wardrobe'
  if (typeof row.path === 'string' && Object.hasOwn(PATHS, row.path) && PATHS[row.path].form) return 'form'
  if (isDays(row.path, v)) return 'days'
  if (Array.isArray(row.options) && row.options.length && (typeof v === 'string' || fin(v) || v === null)) return 'choice'
  if (typeof v === 'boolean') return 'bool'
  if (fin(v)) return 'number'
  if (isTime(v)) return 'time'
  if (typeof v === 'string') return 'text'
  if (Array.isArray(v) && v.every(x => typeof x === 'string')) return 'list'
  return 'fixed'
}

function decidedRows(id, which) {
  const m = definitionModel(which)
  if (!m) return []
  const own = Object.hasOwn(PLAN_PATHS_OF, id) ? PLAN_PATHS_OF[id] : [], a = area(id), pre = `areas.${id}.`
  // the area's own values are the ones its `paths` lists now; the mission and the KPI list have
  // their own places on Direction's page
  const rows = m.sections.flatMap(s => s.rows).filter(r => !OWN_EDITOR.includes(r.path)
    && ((r.area === id && r.path.startsWith(pre) && Object.hasOwn(a.paths, r.path.slice(pre.length))) || own.includes(r.path)))
  // the planner's values first, in the order above, then the area's own
  rows.sort((x, y) => (own.includes(x.path) ? own.indexOf(x.path) : 99) - (own.includes(y.path) ? own.indexOf(y.path) : 99))
  return rows.map(r => {
    const kind = editKind(r), at = Object.hasOwn(EDIT_AT, r.path) ? EDIT_AT[r.path] : null
    const out = {
      path: r.path, label: r.label, hint: r.hint, value: r.value, valueTxt: r.valueTxt || 'Not set', wide: r.wide, why: r.why,
      kind, options: r.options,
      can: which === 'live' && kind !== 'fixed' && kind !== 'wardrobe' && !at,
      link: at ? {v: at, t: `Change it on ${EDIT_AT_T[at]}`} : null,
    }
    if (kind === 'form') Object.assign(out, formRow(r.path, r.value))
    return out
  })
}

/** What a value with a form shows beside its row (the area page and the Mentor's "Your plan"):
    {propose, set, action: {kind: 'open' | 'clear', label, note?}, count: records held | null, max}.
    Tapping opens the form; a proposal's form (a sleep trade) opens a new one, or ends the one running. */
export function formRow(path, value) {
  const f = PATHS[path].form, set = Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined
  return {
    propose: !!f.propose, set,
    action: f.propose ? (set ? {kind: 'clear', label: f.none || 'Clear', note: f.noneNote || ''} : {kind: 'open', label: f.add || 'Change'}) : {kind: 'open', label: set ? 'Change' : f.add || 'Change'},
    count: Array.isArray(value) ? value.length : null, max: f.kind === 'records' && f.max ? f.max : null,
  }
}

/** Change one decided value on the live definition: edit(), so it is recorded as your own change.
    → {ok: true} | {error} (also shown as a toast) */
export function actDecide(path, value) {
  if (!Object.hasOwn(PATHS, path)) return fail('That is not something this page can change.')
  const r = edit(path, value)
  if (r.error) return fail(r.error)
  toast(r.same ? 'That is what it already is.' : `${PATHS[path].label}: ${PATHS[path].fmt(config() ? valueAt(config(), path) : value)}. Recorded as your change.`)
  return {ok: true}
}
function valueAt(cfg, path) {
  let v = cfg
  for (const k of path.split('.')) v = v && typeof v === 'object' ? v[k] : undefined
  return v
}

/* ---------- on and off ---------- */

/** Work on an area, or stop. A core area goes through the actions it always had (an engine edit
    when live, state.areas otherwise). One of the newer areas is `areas.<id>.on` on the live
    definition; without a running plan it cannot be switched on. → {ok: true} | {error} */
export function actAreaSwitch(id, on) {
  const a = area(id)
  if (!a || !a.built) return fail('That area is not built yet.')
  if (a.core) {
    if (on) actAreaOn(id)
    else actAreaOff(id)
    return {ok: true}
  }
  if (!engineLive()) return fail(NEEDS_PLAN)
  const r = edit(`areas.${id}.on`, !!on)
  if (r.error) return fail(r.error)
  toast(on ? `${a.t} is on. Its steps and check-in start today.` : `${a.t} is off. What you logged stays.`)
  return {ok: true}
}

/* ---------- the wardrobe list (Presentation) ---------- */

const wardrobeNow = () => { const w = obj(obj(obj(config()).areas).looks).wardrobe; return Array.isArray(w) ? w.map(x => ({...x})) : [] }
function wardrobeSave(next, msg) {
  if (!engineLive()) return fail('The wardrobe list is part of your plan. Start one with your Mentor to keep it.')
  const r = edit('areas.looks.wardrobe', next)
  if (r.error) return fail(r.error)
  if (msg) toast(msg)
  return {ok: true}
}
/** Add an item: what it is, and whether it fits ('have'), is to replace or to add. */
export function actWardrobeAdd(t, st) {
  const cur = wardrobeNow()
  if (cur.length >= LOOKS_BOUNDS.wardrobe) return fail(`The list holds ${LOOKS_BOUNDS.wardrobe} items. Remove one first.`)
  return wardrobeSave(cur.concat({t, state: st}), 'Added to your wardrobe list.')
}
/** Tick an item to replace or add as sorted, or untick it. */
export function actWardrobeDone(i, done) {
  const cur = wardrobeNow()
  if (!cur[i]) return {error: 'No such item.'}
  if (done) cur[i].done = true
  else delete cur[i].done
  return wardrobeSave(cur)
}
/** Remove an item. */
export function actWardrobeDel(i) {
  const cur = wardrobeNow()
  if (!cur[i]) return {error: 'No such item.'}
  cur.splice(i, 1)
  return wardrobeSave(cur, 'Removed.')
}

// the self-investment budget, read from the Money area's definition when it has one
function investBudget(cfg) {
  const hit = Object.keys(PATHS).find(p => p.startsWith('areas.money.') && /invest/i.test(p.slice('areas.money.'.length)))
  if (!hit) return null
  const v = valueAt(obj(cfg), hit)
  return v === undefined || v === null || v === 0 ? {label: PATHS[hit].label, set: false, txt: ''} : {label: PATHS[hit].label, set: true, txt: PATHS[hit].fmt(v)}
}

function wardrobeModel(live, cfg) {
  const list = live ? wardrobeNow() : []
  const b = investBudget(cfg), open = list.filter(x => x.state !== 'have' && !x.done).length
  return {
    live,
    items: list.map((x, i) => ({i, t: x.t, state: x.state, stateT: (WARDROBE_STATES.find(s => s.id === x.state) || WARDROBE_STATES[0]).t, done: !!x.done, canTick: x.state !== 'have'})),
    states: WARDROBE_STATES.map(s => ({id: s.id, t: s.t})),
    max: LOOKS_BOUNDS.wardrobe, maxLen: LOOKS_BOUNDS.item, full: list.length >= LOOKS_BOUNDS.wardrobe,
    line: list.length ? `${list.length} of ${LOOKS_BOUNDS.wardrobe} items${open ? `, ${open} still to sort` : ''}` : 'What fits, what to replace, what to add. Twenty items at most.',
    budget: !b ? 'Buying comes out of a self-investment budget. Money will hold that number once it is set up.'
      : b.set ? `${b.label}: ${b.txt}, set in Money. What you replace or add comes out of it.`
        : `${b.label} is not set yet. Set it in Money to give this list a number.`,
    note: live ? 'Describe the item, not where to buy it. No brands or shops are recommended.' : 'The wardrobe list is part of your plan. Start one with your Mentor to keep it.',
  }
}

/* ---------- the mission, and the lead measures ---------- */

export const MISSION_PATH = 'areas.direction.mission'
// the person's mission, in their own words (held by Direction's definition, when it has the value)
function missionModel() {
  const has = Object.hasOwn(PATHS, MISSION_PATH), live = engineLive(), v = live && has ? valueAt(config(), MISSION_PATH) : ''
  const text = typeof v === 'string' ? v.trim() : ''
  return {
    path: MISSION_PATH, text, set: !!text, can: live && has,
    empty: 'No mission yet. Say what you want, in your own words. The engine holds it and ranks by it; it does not supply one.',
    why: !live ? 'It is kept with your plan. Start one with your Mentor, then write it here.' : !has ? '' : '',
    maxLen: 300,
  }
}
/** The mission as text, or '' while none is set (for the playbook and the Mentor). */
export function missionText() { return missionModel().text }

// an area's lead measures: the ones to choose from while it is on (every area's, on Direction's
// page), the ones it would offer while it is off
function kpisModel(a, on) {
  if (a.id === 'direction') return Object.assign(kpiChooseModel(), {all: true, off: false})
  if (on) return Object.assign(kpiChooseModel(a.id), {all: false, off: false})
  const rows = areaKpis(a.id).map(k => Object.assign(k, {chosen: false, full: false}))
  return {can: false, why: rows.length ? 'It can be tracked once this area is on.' : '', max: 5, count: 0, own: false, rows, note: '', all: false, off: true}
}

/* ---------- simulation ---------- */

const SIM_PREFIX = {sleep: ['sleep.'], train: ['train.'], fuel: ['food.'], focus: ['day.focus'], learning: ['day.read'], direction: ['identity.']}
const LEVEL_T = {block: 'Has to be fixed', warn: 'Worth a look', note: 'Note'}
function cleanFlag(f) {
  return f && typeof f === 'object' && typeof f.text === 'string' && f.text ? {level: Object.hasOwn(LEVEL_T, f.level) ? f.level : 'note', levelT: LEVEL_T[f.level] || LEVEL_T.note, text: f.text.slice(0, 300)} : null
}
// an outcome as the simulation gives it ({label, now, lo, hi, unit}) or as an area's own face does
// ({label, value, unit, text?}); a `returns` row ({t, unit, atYear, ifStartedAYearLater}) reads the same way
function cleanOutcome(o) {
  if (!o || typeof o !== 'object') return null
  const label = typeof o.label === 'string' && o.label ? o.label : typeof o.t === 'string' ? o.t : ''
  if (!label) return null
  const u = typeof o.unit === 'string' && o.unit && o.unit !== 'money' ? ' ' + o.unit : ''
  const txt = fin(o.lo) && fin(o.hi) ? (o.lo === o.hi ? `${n3(o.lo)}${u}` : `${n3(o.lo)} to ${n3(o.hi)}${u}`)
    : fin(o.now) ? `${n3(o.now)}${u}` : fin(o.value) ? `${n3(o.value)}${u}`
      : fin(o.atYear) ? `${n3(o.atYear)}${u} in a year` : ''
  if (!txt) return null
  const sub = typeof o.text === 'string' && o.text ? o.text.slice(0, 240) : fin(o.atYear) && fin(o.ifStartedAYearLater) && fin(o.atHorizon) ? `Over the simulated weeks: ${n3(o.atHorizon)}${u}. Started a year later, the first year adds ${n3(o.ifStartedAYearLater)}${u}.` : ''
  return {label: label.slice(0, 80), txt, sub}
}

// what simulation says about one area: the rehearsal's stored result where there is one (its flags
// and outcomes for this area), else the area's own simulate face on the definition in force
function simModel(a, cfg, which) {
  const d = draftOf(), sim = d && d.sim, pre = [`areas.${a.id}.`].concat(SIM_PREFIX[a.id] || [])
  const mine = x => x && typeof x === 'object' && (x.area === a.id || (typeof x.path === 'string' && pre.some(p => x.path.startsWith(p))))
  let flags = [], outcomes = [], source = ''
  if (sim && typeof sim === 'object') {
    flags = (Array.isArray(sim.flags) ? sim.flags : []).filter(mine)
    outcomes = (Array.isArray(sim.outcomes) ? sim.outcomes : []).filter(mine).concat((Array.isArray(sim.returns) ? sim.returns : []).filter(mine))
    const own = obj(obj(sim.areas)[a.id])
    if (Array.isArray(own.flags)) flags = flags.concat(own.flags)
    if (Array.isArray(own.outcomes)) outcomes = outcomes.concat(own.outcomes)
    source = 'rehearsal'
  }
  if (!flags.length && !outcomes.length && cfg) {
    try {
      const r = obj(a.simulate(cfg, {person: person(), model: obj(state.engine).model, weeks: 12, logs: state.log}))
      flags = Array.isArray(r.flags) ? r.flags : []
      outcomes = Array.isArray(r.outcomes) ? r.outcomes : []
      source = which
    } catch { /* an area whose simulation needs more than this page can give: nothing shown */ }
  }
  flags = flags.map(cleanFlag).filter(Boolean).slice(0, 6)
  outcomes = outcomes.map(cleanOutcome).filter(Boolean).slice(0, 6)
  if (!flags.length && !outcomes.length) return null
  return {source, sourceT: source === 'rehearsal' ? 'From the last rehearsal' : 'From the plan as it stands', flags, outcomes, note: 'Projections are ranges worked out from your own numbers, not promises.'}
}

/* ---------- one area's page ---------- */

/** Everything the page of one area shows, or null for an unknown id.
    → {id, t, sub, group: {id, t}, core, built, live, status, on,
       switch: {can, why: sentence when it cannot, mentor: link to the Mentor},
       legacy: vAreaModel() for a core area, else null (goal, coach, plan, chart, evidence),
       knows: {rows, note},               what the engine knows (each row editable with actKnow)
       decided: {which, rows, note},      the definition's values for this area (actDecide when live)
       time: areaWeekModel(id) | null,
       steps: {k, rows: [{id, at, label, do, why, st: 'd' | 's' | ''}], note},
       signals: {k, n, fields: [field id], asked: [field id], note},
       sim: {source, sourceT, flags, outcomes, note} | null,
       plays: [card + {bucket, bucketT}],
       kpis: {can, why, rows: [{id, t, areaT, targetTxt, chosen, full}], note, all, off} | null   (engine/kpi.js),
       mission: {text, set, can, empty, why, path, maxLen} | null (Direction only),
       wardrobe: {…} | null (Presentation only), phone: {at, line} | null (Limits only),
       limits: text} */
export function areaPageModel(id, {now = new Date()} = {}) {
  const a = area(id)
  if (!a) return null
  const live = engineLive(), status = engineStatus(), cfg = config(), d = live ? null : draftOf()
  const which = live ? 'live' : d ? 'draft' : null, def = cfg || (d && d.config) || null
  const on = isOn(a), n = nums(), k = runKey(now), who = person()
  const group = GROUPS.find(g => g.id === a.group)

  const knows = a.built ? knowsRows(a, who) : []
  const decided = a.built && which ? decidedRows(id, which) : []
  const items = a.built ? dayPlan(n, k).items.filter(x => stepArea(x.id, x.area) === id) : []
  const fields = a.built ? shownFields(id).filter(f => FIELDS[f]) : []
  const asked = ciFields()

  return {
    id: a.id, t: a.t, sub: a.sub, group: {id: group.id, t: group.t}, core: a.core, built: a.built, live, status, on,
    switch: {
      can: a.built && (a.core || live),
      why: !a.built ? 'Not built yet. It is in the list so the week can account for it.' : !a.core && !live ? NEEDS_PLAN : '',
      mentor: a.built && !a.core && !live,
    },
    legacy: a.core && AREA[a.id] ? vAreaModel(AREA[a.id]) : null,
    knows: {
      rows: knows,
      note: !knows.length ? '' : who ? 'What you have told the engine. Change an answer and the plan follows.' : 'Nothing saved yet: these are starting values. Change one here, or tell the engine about yourself in the Mentor.',
    },
    decided: {
      which, rows: decided,
      note: !a.built ? '' : which === 'live' ? (decided.length ? 'Each value is checked before it changes, and every change is kept in your history.' : 'Nothing to decide here beyond whether it is on.')
        : which === 'draft' ? 'From the plan being rehearsed. It can be changed once the plan is running.'
          : 'Nothing is decided here until a plan is running.',
    },
    time: a.built ? areaWeekModel(id) : null,
    steps: {
      k,
      rows: items.map(x => ({id: x.id, at: tclock(x.m), label: x.label, do: x.do, why: x.why, st: stepState(k, x.id)})),
      note: !a.built ? '' : items.length ? 'Tick them on Today.' : on ? 'Nothing from this area on today’s timeline.' : 'Nothing while this area is off.',
    },
    signals: {
      k, n, fields, asked: fields.filter(f => asked.includes(f)),
      labels: fields.map(f => fill(FIELDS[f].t, n)),
      note: !fields.length ? '' : fields.every(f => asked.includes(f)) ? 'Part of your check-in today.' : 'You can answer here; the check-in asks for them while the area is on.',
      today: fields.filter(f => L(k)[f] !== undefined).length,
    },
    sim: a.built ? simModel(a, def, which) : null,
    plays: a.built ? areaPlaysModel(id, {now}).map(c => Object.assign(c, {bucketT: BUCKET_T[c.bucket]})) : [],
    kpis: a.built ? kpisModel(a, on) : null,
    mission: id === 'direction' ? missionModel() : null,
    wardrobe: id === 'looks' ? wardrobeModel(live, cfg) : null,
    phone: id === 'limits' ? {at: n.phone.txt, line: `Phone down at ${n.phone.txt}, on the charger outside the bedroom. No phone in bed.`, note: 'The time follows your bedtime, which stays with Sleep. Its step and its check-in answer are the ones you have always had.'} : null,
    limits: a.limits,
  }
}

/** Every area with its page model's essentials, for a caller that wants to walk them all. */
export function areaIds() { return AREAS.map(a => a.id) }
