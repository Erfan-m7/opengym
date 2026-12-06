// The playbook: every area's plays, ranked for this person and staggered by their pace
// (docs/research/high-performer.md sections 4 and 7; docs/ENGINE_PLAN.md section 4).
//
// A play is one thing that can be done in an area, priced: {id, t, area, cost: {minutes, money,
// effort}, benefit, first, lasts, evidence, start(def) → ops, on?(def, state), multiplier?, size?,
// field?, accrues?} (the Play typedef in areas/base.js). The eight core areas' plays restate the
// app's own ranked Protocol (areas/plays8.js); the other areas bring their own.
//
//   playScore(play)        → {score, parts}      the ranking formula, below
//   playbook({now})        → {now, next, later, inPlace, switchOn, …}
//   startPlay(id)          → a proposal (source 'planner') when it changes the definition,
//                            else the play is recorded as started (state.engine.plays)
//   stopPlay(id)           → forget that record
//   waitingCost(play, def) → the cost of waiting a year, as arithmetic on the person's own numbers
//   playbookModel({now})   → everything the Playbook page shows
//   areaPlaysModel(id)     → one area's plays as the same cards, ranked
//
// The ranking, kept simple and monotonic in every factor:
//
//   score = 100 × size/3 × E × D × 28/(28 + first) × 300/(300 + minutes) × 100/(100 + money) × F × M
//
//     size      how large the benefit is, 1 to 3 (2 when a play does not say)       larger → higher
//     E         evidence: Holds up 1, Partly 0.6 (anything graded lower is not ranked)   firmer → higher
//     D         lasts: compounds 1.25, holds 1, fades 0.75
//     first     days to the first benefit: halves the score at 28 days             sooner → higher
//     minutes   minutes a week: halves the score at 5 hours                        cheaper → higher
//     money     a month, in the person's own currency: halves the score at 100;
//               a cost the guide does not price (null) counts as 25
//     F         effort: easy 1, takes planning 0.85, hard 0.7
//     M         1.5 for a multiplier (sleep, and what raises energy and attention), because it
//               raises the return on everything else. A bonus, not an exemption: a multiplier
//               still pays for its minutes, its effort and its evidence like any other play.
//
// Equal scores keep the order the week is paid out in (schedule.js areaOrder: sleep, the areas of
// the person's ranked objectives, then the rest). The weights are judgement, stated here so they
// can be argued with; nothing about them is evidence.
import { state, save, toast, engineLive, liveAreas, startedPlays } from '../store.js'
import { key, addDays, fromKey, nice } from '../util.js'
import { AREA, LIFE, VLABEL } from '../core.js'
import { AREAS, area, playById, playsOf } from './areas/index.js'
import { policyOf, normProfile, ENGINE_BOUNDS } from './person.js'
import { config, person, propose } from './commands.js'
import { getPath, PATHS } from './config.js'
import { areaOrder } from './schedule.js'

export const PLAY_WEIGHTS = {
  evidence: {w: 1, l: .6},
  lasts: {compounds: 1.25, holds: 1, fades: .75},
  effort: {1: 1, 2: .85, 3: .7},
  firstHalf: 28, minutesHalf: 300, moneyHalf: 100, moneyUnpriced: 25,
  multiplier: 1.5,
}
const W = PLAY_WEIGHTS
const LASTS = ['fades', 'holds', 'compounds']
const NOT_LIVE = 'Start a plan with your Mentor first. The newer areas run on it.'

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
const sizeOf = p => (p.size === 1 || p.size === 2 || p.size === 3 ? p.size : 2)

/** True when a play has every fact the playbook ranks by, in range. */
export function playOk(p) {
  const c = p && p.cost
  return !!p && typeof p.id === 'string' && typeof p.t === 'string' && !!p.t && typeof p.area === 'string'
    && !!c && fin(c.minutes) && c.minutes >= 0 && (c.money === null || (fin(c.money) && c.money >= 0)) && [1, 2, 3].includes(c.effort)
    && typeof p.benefit === 'string' && !!p.benefit && fin(p.first) && p.first > 0 && LASTS.includes(p.lasts)
    && Object.hasOwn(VLABEL, p.evidence) && typeof p.start === 'function'
}

/** The rank of one play: {score (0 and up, one decimal), parts: every factor of the formula above}.
    A play graded below Partly scores 0 and is never ranked. */
export function playScore(p) {
  const c = p.cost, money = c.money === null ? W.moneyUnpriced : c.money
  const parts = {
    size: sizeOf(p) / 3,
    evidence: W.evidence[p.evidence] || 0,
    lasts: W.lasts[p.lasts] || 1,
    first: W.firstHalf / (W.firstHalf + p.first),
    minutes: W.minutesHalf / (W.minutesHalf + c.minutes),
    money: W.moneyHalf / (W.moneyHalf + money),
    effort: W.effort[c.effort] || W.effort[3],
    multiplier: p.multiplier ? W.multiplier : 1,
  }
  const score = 100 * Object.values(parts).reduce((a, b) => a * b, 1)
  return {score: Math.round(score * 10) / 10, parts}
}

/* ---------- this person's playbook ---------- */

// the ops starting a play would file, made safe
function opsOf(p, def, who) {
  let ops = []
  try { ops = p.start(def || {}, who) } catch { /* a faulty play changes nothing */ }
  return (Array.isArray(ops) ? ops : []).filter(o => o && typeof o.path === 'string' && Object.hasOwn(PATHS, o.path) && o.to !== undefined).slice(0, 12)
}
// already in place: started from the playbook, the play's own test, or every op of start() holding already
function inPlaceNow(p, def, started) {
  if (started[p.id]) return true
  if (typeof p.on === 'function') {
    try { return !!p.on(def || {}, state) } catch { return false }
  }
  const ops = def ? opsOf(p, def, person()) : []
  return ops.length > 0 && ops.every(o => same(getPath(def, o.path), o.to))
}
const isOn = a => (a.core ? state.areas.includes(a.id) : liveAreas().includes(a))
// the open proposal the playbook filed to start this play (they are told apart by their title), or null
function pendingFor(p) {
  const open = (Array.isArray(obj(state.engine).changes) ? state.engine.changes : []).find(c => c && c.status === 'open' && c.source === 'planner' && c.title === titleFor(p))
  return open ? open.id : null
}
const titleFor = p => `Start: ${p.t}`.slice(0, ENGINE_BOUNDS.title)

/** Every area's plays for this person.
    → {live, perWeek, slots, startedThisWeek,
       now: [entry], next: [entry], later: [entry],       plays of the areas that are on, not yet in place, best first
       inPlace: [entry],                                   already running (started, or the play's own test)
       switchOn: [entry]}                                  the best play of up to three areas that are off
                                                           (without a live definition, core areas only)
    entry = {play, id, area, score, parts, ops, pending: change id | null, started: day | null, areaOn}
    `now` holds what is already proposed and waiting, then as many new plays as this week has
    slots: policy.newPerWeek, less the plays started in the last seven days and the ones waiting
    as proposals. `next` is the following week's worth; `later` the rest. */
export function playbook({now = new Date()} = {}) {
  const live = engineLive(), def = live ? config() : null, who = person()
  const started = startedPlays(), today = key(now), weekAgo = key(addDays(fromKey(today), -6))
  const order = areaOrder(def || {}, who ? normProfile(who) : null)
  const perWeek = policyOf(state.engine).newPerWeek
  const cand = [], inPlace = [], off = []
  for (const a of AREAS) {
    if (!a.built) continue
    for (const p of playsOf(a, def, who)) {
      if (!playOk(p) || !W.evidence[p.evidence]) continue
      const {score, parts} = playScore(p), ops = opsOf(p, def, who), areaOn = isOn(a)
      const e = {play: p, id: p.id, area: a.id, score, parts, ops, pending: null, started: started[p.id] || null, areaOn}
      if (inPlaceNow(p, def, started)) {
        inPlace.push(e)
        continue
      }
      e.pending = live ? pendingFor(p) : null
      // a play already proposed is waiting in Now, whether or not its area is on yet
      if (areaOn || e.pending) cand.push(e)
      else if (a.core || live) off.push(e)       // an area that can be switched on from here
    }
  }
  const by = (x, y) => y.score - x.score || order.indexOf(x.area) - order.indexOf(y.area) || x.id.localeCompare(y.id)
  cand.sort(by)
  inPlace.sort(by)
  off.sort(by)
  const startedThisWeek = Object.values(started).filter(d => d >= weekAgo && d <= today).length
  const waiting = cand.filter(e => e.pending), fresh = cand.filter(e => !e.pending)
  const slots = Math.max(0, perWeek - startedThisWeek - waiting.length)
  // worth switching on: the best play of each area that is off, three areas at most
  const switchOn = []
  for (const e of off) if (switchOn.length < 3 && !switchOn.some(x => x.area === e.area)) switchOn.push(e)
  return {
    live, perWeek, slots, startedThisWeek,
    now: waiting.concat(fresh.slice(0, slots)),
    next: fresh.slice(slots, slots + perWeek),
    later: fresh.slice(slots + perWeek),
    inPlace, switchOn,
  }
}

/* ---------- starting and stopping ---------- */

/** Start a play. With a live definition, whatever it changes (its own ops, and switching its area
    on when that is off) is filed as a proposal from the planner, for the person to accept in the
    Mentor. A play that changes nothing is recorded as started: it then counts as in place, and the
    check-in asks for the field that tracks it. Without a live definition a core area is switched
    on directly, as the Areas page does, and the play recorded; the newer areas need a running plan.
    → {ok: true, proposal: change id} | {ok: true, started: true} | {error} */
export function startPlay(id, {now = new Date()} = {}) {
  const live = engineLive(), def = live ? config() : null
  const p = playById(id, def, person()), a = p ? area(p.area) : null
  if (!p || !a || !playOk(p) || !W.evidence[p.evidence]) return {error: 'That play is not in the playbook.'}
  if (!a.core && !live) return {error: NOT_LIVE}
  if (!a.built) return {error: 'That area is not built yet.'}
  let ops = opsOf(p, def, person())
  const turnOn = `areas.${a.id}.on`
  if (!isOn(a)) {
    if (live) ops = [{path: turnOn, to: true}].concat(ops.filter(o => o.path !== turnOn))
    else if (!state.areas.includes(a.id)) {
      state.areas.push(a.id)
      state.areas.sort((x, y) => LIFE.indexOf(AREA[x]) - LIFE.indexOf(AREA[y]))
    }
  }
  if (live && ops.length) {
    const open = pendingFor(p)
    if (open) return {ok: true, proposal: open}
    const cid = propose({source: 'planner', title: titleFor(p), why: `${p.benefit} ${costLine(p)}.`, ops})
    if (cid) return {ok: true, proposal: cid}
    // nothing in the definition would move: it is a habit to tick, recorded below
  }
  const E = state.engine = obj(state.engine)
  E.plays = Object.assign({}, startedPlays(), {[p.id]: key(now)})
  save()
  return {ok: true, started: true}
}

/** Forget that a play was started from the playbook. → {ok: true} */
export function stopPlay(id) {
  const cur = startedPlays()
  if (!cur[id]) return {ok: true}
  const next = Object.assign({}, cur)
  delete next[id]
  if (Object.keys(next).length) state.engine.plays = next
  else delete state.engine.plays
  save()
  return {ok: true}
}

/** The Start button: startPlay() with the message for each outcome. Returns what startPlay returned. */
export function actStartPlay(id) {
  const r = startPlay(id), p = playById(id, engineLive() ? config() : null, person())
  if (r.error) toast(r.error)
  else if (r.proposal) toast('Filed as a proposal. Accept it in the Mentor to start.')
  else toast(`Started: ${p.t}. It counts from today.`, {undo: () => stopPlay(id)})
  return r
}

/* ---------- the cost of waiting ---------- */

const PER_YEAR = {day: 365, week: 52, month: 12}

/** What a year's delay costs, for a play whose area exposes an accumulating quantity (its
    `accrues` face: minutes of practice a day, an amount saved a month). Arithmetic on the person's
    own numbers: what it adds up to in a year, and over `horizonYears` when started now against
    started in a year. Minutes are reported as hours. Hours and amounts only: never income.
    → {unit, perYear, nowVsLater: {startNow, startInAYear, horizonYears}} | null */
export function waitingCost(play, def, who, {horizonYears = 5} = {}) {
  if (!play || typeof play.accrues !== 'function') return null
  let q = null
  try { q = play.accrues(def || {}, who) } catch { return null }
  if (!q || !fin(q.amount) || q.amount <= 0 || !PER_YEAR[q.per] || typeof q.unit !== 'string' || !q.unit) return null
  const years = Number.isInteger(horizonYears) && horizonYears >= 2 && horizonYears <= 40 ? horizonYears : 5
  const mins = q.unit === 'minutes', perYear = Math.round(q.amount * PER_YEAR[q.per] / (mins ? 60 : 1))
  if (perYear <= 0) return null
  return {unit: mins ? 'hours' : q.unit.slice(0, 16), perYear, nowVsLater: {startNow: perYear * years, startInAYear: perYear * (years - 1), horizonYears: years}}
}

/* ---------- the page ---------- */

const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const NUM_WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five']
function minutesTxt(m) {
  if (!m) return 'No extra time'
  if (m < 60) return `${m} min a week`
  const h = Math.floor(m / 60), r = m % 60
  return r ? `${h} h ${r} a week` : `${h} h a week`
}
const moneyTxt = v => (v === null ? 'Costs money: check the price' : v ? `${n3(v)} a month` : 'Free')
const EFFORT_T = {1: 'Easy to keep up', 2: 'Takes planning', 3: 'Hard work'}
const LASTS_T = {fades: 'Fades unless repeated', holds: 'Holds while you keep it up', compounds: 'Compounds: each gain builds on the last'}
function firstTxt(d) {
  if (d <= 1) return 'The same day or the next'
  if (d <= 7) return 'Within about a week'
  if (d <= 14) return 'In about two weeks'
  if (d <= 31) return 'In about a month'
  if (d <= 100) return 'In about three months'
  return 'Over years: you will not feel it working'
}
// "3 h a week, free, hard work"
function costLine(p) {
  return `Cost: ${minutesTxt(p.cost.minutes).toLowerCase()}, ${moneyTxt(p.cost.money).toLowerCase()}, ${EFFORT_T[p.cost.effort].toLowerCase()}`
}
// one plain line: what lifts this play in the ranking and what holds it back
function whyLine(p) {
  const up = [], down = []
  if (p.multiplier) up.push('it raises the return on everything else')
  if (sizeOf(p) === 3) up.push('the benefit is large')
  if (!p.cost.minutes) up.push('it takes no extra time')
  else if (p.cost.minutes >= 120) down.push(`it takes ${minutesTxt(p.cost.minutes).replace(' a week', '')} a week`)
  if (p.first <= 7) up.push(p.first <= 1 ? 'it pays at once' : 'it pays within a week')
  else if (p.first > 31) down.push('it is slow to show')
  if (p.lasts === 'compounds') up.push('it compounds')
  else if (p.lasts === 'fades') down.push('it fades unless repeated')
  if (p.evidence === 'w') up.push('the evidence holds up')
  else down.push('the evidence is partial')
  if (p.cost.effort === 3) down.push('it is hard work')
  if (p.cost.money === null || p.cost.money > 0) down.push('it costs money')
  const a = up.length ? `Ranked up because ${list(up)}` : 'Nothing lifts it in the ranking'
  return down.length ? `${a}; held back because ${list(down)}.` : `${a}.`
}
const list = xs => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : xs[0])
function waitLine(w) {
  if (!w) return ''
  const u = w.unit === 'money' ? '' : ' ' + w.unit, v = w.nowVsLater
  return `About ${n3(w.perYear)}${u} a year. Over ${v.horizonYears} years that is ${n3(v.startNow)}${u} starting now, against ${n3(v.startInAYear)}${u} starting in a year.`
}

/** One entry of playbook() as a card for the page:
    {id, t, area, areaT, benefit, cost: {minutes, minutesTxt, moneyTxt, effortTxt}, first: {days, txt},
     lasts: {id, txt}, evidence: {c, t}, why, wait: sentence | '', multiplier, score,
     since: 'since 3 December' | '', action: {kind: 'start' | 'propose' | 'pending' | 'on' | 'none', label, note}} */
function card(e, bucket, live, def, who) {
  const p = e.play, a = area(e.area)
  let action
  if (bucket === 'inPlace') action = {kind: 'none', label: '', note: e.started ? `Started ${nice(e.started, {day: 'numeric', month: 'long'})}` : 'Already part of your days'}
  else if (e.pending) action = {kind: 'pending', label: 'Review in Mentor', note: 'Proposed. It starts when you accept it.'}
  else if (!e.areaOn && !a.core && !live) action = {kind: 'none', label: '', note: NOT_LIVE}
  else if (live && (e.ops.length || !e.areaOn)) action = {kind: 'propose', label: 'Start', note: 'Changes your plan, so it is filed as a proposal first.'}
  else action = {kind: 'start', label: 'Start', note: !e.areaOn ? `Switches ${a.t} on.` : ''}
  return {
    id: p.id, t: p.t, area: a.id, areaT: a.t, benefit: p.benefit,
    cost: {minutes: p.cost.minutes, minutesTxt: minutesTxt(p.cost.minutes), moneyTxt: moneyTxt(p.cost.money), effortTxt: EFFORT_T[p.cost.effort]},
    first: {days: p.first, txt: firstTxt(p.first)},
    lasts: {id: p.lasts, txt: LASTS_T[p.lasts]},
    evidence: {c: p.evidence, t: VLABEL[p.evidence]},
    why: whyLine(p),
    wait: waitLine(waitingCost(p, def, who)),
    multiplier: !!p.multiplier, score: e.score,
    started: !!e.started, pending: e.pending, canStop: bucket === 'inPlace' && !!e.started,
    action,
  }
}

function missionOf(def) {
  const v = def ? getPath(def, 'areas.direction.mission') : ''
  return typeof v === 'string' ? v.trim().slice(0, 300) : ''
}

/** Everything the Playbook page shows.
    → {live, perWeek, pace: sentence, slotsNote: sentence | '', mission: the person's own words | '',
       sections: [{id: 'now' | 'next' | 'later' | 'inPlace', t, sub, empty: sentence, cards: [card], fold?, countTxt}],
       switchOn: [card], count} */
export function playbookModel({now = new Date()} = {}) {
  const pb = playbook({now}), live = pb.live, def = live ? config() : null, who = person()
  const cards = (list, bucket) => list.map(e => card(e, bucket, live, def, who))
  const n = pb.perWeek, word = (NUM_WORD[n] || String(n)).toLowerCase()
  const waiting = pb.now.filter(e => e.pending).length
  let slotsNote = ''
  if (!pb.slots && (pb.startedThisWeek || waiting)) {
    slotsNote = `You have ${[pb.startedThisWeek ? `started ${pb.startedThisWeek}` : '', waiting ? `${waiting} waiting as ${waiting === 1 ? 'a proposal' : 'proposals'}` : ''].filter(Boolean).join(' and ')} this week. The next ones wait until those have settled.`
  }
  return {
    live, perWeek: n,
    pace: `${NUM_WORD[n] || n} new ${n === 1 ? 'thing' : 'things'} a week${live ? ', from your plan’s pace' : ''}. Starting everything at once rarely holds, so the list is staggered: ${word} now, ${word} next week, the rest later.`,
    slotsNote,
    // fold: the page shows the section closed, behind its count, so Now and Next stay in view
    sections: [
      {id: 'now', t: 'Now', sub: 'This week', empty: slotsNote || 'Nothing new to start in the areas you are working on.', cards: cards(pb.now, 'now')},
      {id: 'next', t: 'Next', sub: 'Next week', empty: '', cards: cards(pb.next, 'next')},
      {id: 'later', t: 'Later', sub: 'After that', empty: '', cards: cards(pb.later, 'later'), fold: true},
      {id: 'inPlace', t: 'In place', sub: 'Already running', empty: 'Nothing yet. What you start shows here.', cards: cards(pb.inPlace, 'inPlace'), fold: true},
    ].map(x => Object.assign(x, {countTxt: `${x.cards.length} ${x.cards.length === 1 ? 'play' : 'plays'}`})),
    switchOn: cards(pb.switchOn, 'switchOn'),
    // what all of it is for, in the person's own words, when they have said (Direction holds it)
    mission: missionOf(def),
    count: pb.now.length + pb.next.length + pb.later.length + pb.inPlace.length,
  }
}

/** One area's plays as cards, best first, each with where it stands:
    [{...card, bucket: 'now' | 'next' | 'later' | 'inPlace' | 'off'}] */
export function areaPlaysModel(id, {now = new Date()} = {}) {
  const pb = playbook({now}), live = pb.live, def = live ? config() : null, who = person()
  const a = area(id)
  if (!a) return []
  const out = []
  const all = []
  const mine = playsOf(a, def, who)
  for (const p of mine) if (playOk(p) && W.evidence[p.evidence]) all.push(p.id)
  for (const bucket of ['now', 'next', 'later', 'inPlace']) {
    for (const e of pb[bucket]) if (e.area === id) out.push(Object.assign(card(e, bucket, live, def, who), {bucket}))
  }
  // an area that is off: its plays that are not in place are in none of the lists above
  if (out.length < all.length) {
    const started = startedPlays()
    for (const p of mine) {
      if (!all.includes(p.id) || out.some(c => c.id === p.id)) continue
      const {score, parts} = playScore(p)
      const e = {play: p, id: p.id, area: id, score, parts, ops: opsOf(p, def, who), pending: null, started: started[p.id] || null, areaOn: false}
      out.push(Object.assign(card(e, 'switchOn', live, def, who), {bucket: 'off'}))
    }
  }
  return out.sort((x, y) => y.score - x.score)
}

export const BUCKET_T = {now: 'Now', next: 'Next week', later: 'Later', inPlace: 'In place', off: 'When this area is on'}
