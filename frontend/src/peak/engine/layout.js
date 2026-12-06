// Layout as data: which cards Today shows and in what order, the sections of the System overview,
// and the order of System's pages. It all lives in state.layout, so the Mentor can change it with a
// proposal and the person can change it by hand ("Arrange this page").
//
//   state.layout = {today: [moduleId], system: [moduleId], nav: [pageId], hidden: [id]}
//
// Ids are unique across the three lists, so one `hidden` list serves them all.
// state.layout is a projection of the live definition's `layout` (engine/project.js): with a live
// definition the three actions at the bottom are engine edits. At module top level this file uses
// store.js only (always safe, see ARCHITECTURE rule 6); commands.js is called inside functions.
import { state, save, engineLive } from '../store.js'
import { edit, editAll } from './commands.js'

/* ---------- the registry: id → {t: label, locked?}; key order is the default order ---------- */

// locked = always shown; `timeline`, `score` and `overview` also always come first
export const TODAY_MODULES = {
  timeline: {t: 'Your day', locked: true},
  // the lead measures being tracked (engine/kpi.js); nothing to show until a plan is running.
  // `after`: its place is right under the timeline, also in a layout stored before it existed
  kpi: {t: 'KPI tracker', after: 'timeline'},
  targets: {t: 'Food targets'},
  water: {t: 'Water'},
  session: {t: 'Today’s session'},
  adjust: {t: 'Adjustments'},
  insights: {t: 'For today'},
  close: {t: 'Close the day', locked: true},
  review: {t: 'Review your week'},
}
export const SYSTEM_MODULES = {
  score: {t: 'System score', locked: true},
  season: {t: 'Current season'},
  map: {t: 'Human system'},
  domains: {t: 'Scores by area'},
  experiments: {t: 'Links and experiments'},
  rhythm: {t: 'Energy rhythm'},
  sleep: {t: 'Sleep'},
  since: {t: 'Since you started'},
  momentum: {t: 'Momentum'},
  radar: {t: 'Balance'},
}
// v = the view id go() opens; on = the view ids (ui.route) the page is current for
export const SYSTEM_PAGES = {
  overview: {t: 'Overview', locked: true, v: 'system', on: ['system']},
  gym: {t: 'Gym', v: 'gym', on: ['gym']},
  areas: {t: 'Areas', v: 'areas', on: ['areas']},
  playbook: {t: 'Playbook', v: 'playbook', on: ['playbook']},
  simulate: {t: 'Rehearsal', v: 'simulate', on: ['simulate']},
  character: {t: 'Him', v: 'character', on: ['character']},
  know: {t: 'Know', v: 'protocol', on: ['protocol', 'verdicts']},
}
// the Mentor tab's own pages: fixed, not part of state.layout
export const MENTOR_PAGES = {
  mentor: {t: 'Plan', v: 'mentor'},
  week: {t: 'Week', v: 'week'},
  profile: {t: 'Profile', v: 'profile'},
}

const LISTS = {today: TODAY_MODULES, system: SYSTEM_MODULES, nav: SYSTEM_PAGES}
// the id each list always starts with
const FIRST = {today: 'timeline', system: 'score', nav: 'overview'}
const LIST_T = {today: 'Today', system: 'Sections', nav: 'Pages'}

export const DEFAULT_LAYOUT = Object.freeze({
  today: Object.freeze(Object.keys(TODAY_MODULES)),
  system: Object.freeze(Object.keys(SYSTEM_MODULES)),
  nav: Object.freeze(Object.keys(SYSTEM_PAGES)),
  hidden: Object.freeze([]),
})

const arr = x => (Array.isArray(x) ? x : [])
const uniq = xs => [...new Set(xs)]
const lockedId = id => Object.values(LISTS).some(reg => Object.hasOwn(reg, id) && reg[id].locked)
const knownId = id => typeof id === 'string' && Object.values(LISTS).some(reg => Object.hasOwn(reg, id))

// an id with a fixed default place (`after` in the registry) goes right behind its anchor
function anchored(ids, list, moved) {
  const reg = LISTS[list]
  let out = ids
  for (const id of ids) {
    const a = reg[id].after
    if (!a || !moved(id) || !out.includes(a)) continue
    out = out.filter(x => x !== id)
    out.splice(out.indexOf(a) + 1, 0, id)
  }
  return out
}
// one list: known ids once each, missing ones appended in default order (or put at their fixed
// default place), the fixed first id first
function normList(raw, list) {
  const reg = LISTS[list], def = Object.keys(reg)
  const seen = uniq(arr(raw).filter(id => typeof id === 'string' && Object.hasOwn(reg, id)))
  const all = seen.concat(def.filter(id => !seen.includes(id)))
  return anchored([FIRST[list]].concat(all.filter(id => id !== FIRST[list])), list, id => !seen.includes(id))
}

/** Any stored value → a complete, valid layout. Unknown ids are dropped, missing ids appended in
    default order (the KPI tracker at its place under the timeline), locked ids are never hidden and the fixed first ids stay first. Never throws. */
export function normLayout(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    today: normList(r.today, 'today'),
    system: normList(r.system, 'system'),
    nav: normList(r.nav, 'nav'),
    hidden: uniq(arr(r.hidden).filter(id => knownId(id) && !lockedId(id))),
  }
}

// the layout in force (state.layout may be missing or stale: always read through normLayout)
export const layoutNow = () => normLayout(state && state.layout)

const visible = list => {
  const l = layoutNow()
  return l[list].filter(id => !l.hidden.includes(id))
}

// the cards you read rather than act on: in the evening "Close the day" moves above them
const READING = ['session', 'adjust', 'insights', 'review']

/** Today's visible cards in order. With {evening: true}, `close` sits above the first of
    session / adjust / insights / review (as the page always did after 3 hours before bed). */
export function todayModules({evening = false} = {}) {
  const ids = visible('today')
  if (!evening) return ids
  const at = ids.findIndex(id => READING.includes(id)), c = ids.indexOf('close')
  if (at < 0 || c < at) return ids
  const rest = ids.filter(id => id !== 'close')
  rest.splice(at, 0, 'close')
  return rest
}
/** The System overview's visible sections in order. */
export const systemModules = () => visible('system')
/** System's visible pages in order. */
export const systemPages = () => visible('nav')

/** "For today" is one card while `adjust` and `insights` sit next to each other; apart, each is its own. */
export function adjJoined(ids) {
  const a = ids.indexOf('adjust'), i = ids.indexOf('insights')
  return a >= 0 && i >= 0 && Math.abs(a - i) === 1
}

/** Two columns on a wide screen: the first half of the list (rounded up) and the rest. */
export function halves(ids) {
  const n = Math.ceil(ids.length / 2)
  return [ids.slice(0, n), ids.slice(n)]
}

/* ---------- section switchers as data: [{id, v: view id for go(), t: label, on}] ---------- */

/** System's pages; cur is the view id of the page it sits on (ui.route). */
export function sysNavModel(cur) {
  return systemPages().map(id => ({id, v: SYSTEM_PAGES[id].v, t: SYSTEM_PAGES[id].t, on: SYSTEM_PAGES[id].on.includes(cur)}))
}
/** Mentor's pages: Plan · Week · Profile. */
export function mentorNavModel(cur) {
  return Object.entries(MENTOR_PAGES).map(([id, p]) => ({id, v: p.v, t: p.t, on: p.v === cur}))
}

/* ---------- the layout the planner proposes for a profile ---------- */

// what each objective or identity brings forward, per list, most important first
const UP = {
  lean:         {today: ['targets', 'water'], system: ['since', 'momentum'], nav: ['gym']},
  muscle:       {today: ['session', 'targets'], system: ['since', 'domains'], nav: ['gym']},
  strength:     {today: ['session', 'targets'], system: ['since', 'momentum'], nav: ['gym']},
  fitness:      {today: ['session', 'water'], system: ['domains', 'rhythm'], nav: ['gym']},
  mind:         {today: ['insights', 'adjust'], system: ['experiments', 'rhythm', 'map'], nav: ['know', 'simulate']},
  sleep:        {today: ['adjust', 'insights'], system: ['sleep', 'rhythm'], nav: ['areas']},
  mood:         {today: ['insights'], system: ['rhythm', 'map'], nav: ['areas']},
  social:       {today: ['insights'], system: ['map', 'domains'], nav: ['areas', 'character']},
  career:       {today: ['insights', 'adjust'], system: ['experiments', 'season'], nav: ['know', 'simulate']},
  // identities
  athlete:      {today: ['session', 'water'], system: ['domains', 'since'], nav: ['gym']},
  shredded:     {today: ['targets', 'water'], system: ['since', 'momentum'], nav: ['gym']},
  strong:       {today: ['session', 'targets'], system: ['since', 'momentum'], nav: ['gym']},
  intellectual: {today: ['insights', 'adjust'], system: ['experiments', 'rhythm', 'map'], nav: ['know', 'simulate']},
  builder:      {today: ['insights', 'adjust'], system: ['season', 'experiments'], nav: ['simulate', 'know']},
  calm:         {today: ['insights'], system: ['rhythm', 'sleep'], nav: ['areas']},
}

/** The layout that fits a profile: a pure function of its ranked objectives, then its identities.
    Each one brings its cards forward; earlier ones win. Nothing is hidden. Unknown ids are ignored,
    and a profile with none of them gets DEFAULT_LAYOUT. */
export function layoutFor(profile) {
  const p = profile && typeof profile === 'object' ? profile : {}
  const ids = arr(p.objectives).concat(arr(p.identities)).filter(id => typeof id === 'string' && Object.hasOwn(UP, id))
  const order = list => {
    const front = uniq(ids.flatMap(id => UP[id][list])).filter(id => id !== FIRST[list])
    return anchored([FIRST[list]].concat(front, DEFAULT_LAYOUT[list].filter(id => id !== FIRST[list] && !front.includes(id))), list, id => !front.includes(id))
  }
  return {today: order('today'), system: order('system'), nav: order('nav'), hidden: []}
}

/** True when two layouts show the same things in the same order. */
export function sameLayout(a, b) {
  return JSON.stringify(normLayout(a)) === JSON.stringify(normLayout(b))
}

/* ---------- "Arrange this page" ---------- */

/** One list as rows for the arrange sheet: every id, hidden ones included.
    → {list, title, rows: [{id, t, locked, hidden, canUp, canDown}], changed} */
export function arrangeModel(list) {
  const reg = LISTS[list]
  if (!reg) return null
  const l = layoutNow(), ids = l[list]
  return {
    list,
    title: LIST_T[list],
    rows: ids.map((id, i) => {
      const fixed = id === FIRST[list]
      return {
        id, t: reg[id].t,
        locked: !!reg[id].locked,
        hidden: l.hidden.includes(id),
        canUp: !fixed && i > 1,
        canDown: !fixed && i < ids.length - 1,
      }
    }),
    changed: !sameLayout(l, DEFAULT_LAYOUT),
  }
}

/** Move a card one place up (dir < 0) or down in 'today' | 'system' | 'nav'. The fixed first id never moves. */
export function actLayoutMove(list, id, dir) {
  if (!LISTS[list]) return
  const l = layoutNow(), ids = l[list], i = ids.indexOf(id), j = i + (dir < 0 ? -1 : 1)
  if (i < 1 || j < 1 || j >= ids.length) return
  ids[i] = ids[j]
  ids[j] = id
  if (engineLive()) return void edit('layout.' + list, ids)
  state.layout = l
  save()
}

/** Hide or show a card or a System page. Locked ids stay shown. */
export function actLayoutHide(id, hidden) {
  if (!knownId(id) || lockedId(id)) return
  const l = layoutNow()
  l.hidden = l.hidden.filter(x => x !== id)
  if (hidden) l.hidden.push(id)
  if (engineLive()) return void edit('layout.hidden', l.hidden)
  state.layout = l
  save()
}

/** Back to the default order, everything shown. */
export function actLayoutReset() {
  const l = normLayout(DEFAULT_LAYOUT)
  if (engineLive()) return void editAll(['today', 'system', 'nav', 'hidden'].map(k => ({path: 'layout.' + k, to: l[k]})), {title: 'Layout: back to the default'})
  state.layout = l
  save()
}
