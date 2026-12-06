// The weekly review: the engine compares what happened with what it simulated, learns, and files
// what it would change (docs/ENGINE_PLAN.md sections 2 and 6).
//
//   review({now})        → the command: learn, simulate, measure the drift, file up to three proposals
//   reviewModel({now})   → the same picture without filing anything, for the Week page and the Mentor
//   tradeReview({now})   → is a running sleep trade holding up?
//   weeklyRules({now})   → {text, proposals: [{title, why, ops: [{path, to}]}]}: the rules below
//
// The rules without Claude: a handful over the person's own logs.
//
// It reads the state and changes nothing: each proposal is ready for engine/commands.js
// propose({source: 'review', ...proposal}), and the person accepts or declines it. At most three
// proposals, every op already passed through PATHS[path].check, every reason names the data it used.
// Nothing is proposed until a definition is live.
//
// Rules, in the order they are offered:
//   1. leaning out and losing faster than 1% of body weight a week over two weeks → more calories
//   2. under half the planned sessions logged in two weeks → one training day fewer, and the split that fits
//   3. in bed over 30 minutes late on most of the last 7 nights → a later bedtime the person can keep
//   4. leaning out and the weekly average flat for two weeks → 100 to 150 kcal lower, never under the floor
//      (at the floor already: 1,000 more steps instead); building and flat → 100 to 150 kcal higher
//   5. the reading block not ticked once in a week of using the app → a block half as long
//
// Guardrail (plan section 8): while the app's own safety alert is up (a check-in that mentioned not
// wanting to be here, or mood low for two weeks: core.js safety()), no rule suggests eating less.
import { state, wStats, trainDays, sleepStats, nums, toast, FIELDS, L } from '../store.js'
import { safety } from '../core.js'
import { key, addDays, fromKey, days, dMin, clock, toMin, pad, TIME, hm, avg, nice } from '../util.js'
import { dayScore } from '../run.js'
import { normProfile, profileComplete, isTime } from './person.js'
import { PLAN_BOUNDS, SPLITS, SPLIT_FOR, energy, kcalFloor } from './plan.js'
import { checkChanges, normConfig } from './config.js'
import { AREAS } from './areas/index.js'
import { tradeOn } from './clock.js'
import { config as liveConfig, person as livePerson, propose, noteRun, changesModel } from './commands.js'
import { simulate, SIM_RULES } from './simulate.js'
import { learn, observed, modelNow, calibrationModel } from './calibrate.js'
import { simulateChange } from './tune.js'

export const WEEKLY_MAX = 3
// calories moved per step, by pace (plan section 6: 100 to 150 kcal)
export const KCAL_STEP = {gentle: 100, steady: 120, hard: 150}
// a weekly average counts as flat when it moved less than this share of body weight in a week
// (the threshold weightTrend() in store.js uses)
export const FLAT_SHARE = .00125
export const WEEKLY_NEEDS = {weighIns: 4, planDays: 14, logDays: 7, nights: 5, lateBy: 30, activeDays: 4}
// the id of the reading step in the day plan: state.done[day].read === 'd' when it was ticked
export const READ_STEP = 'read'

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const at12 = t => clock(t, 0).txt
const hhmm = m => { const x = ((m % 1440) + 1440) % 1440; return pad(Math.floor(x / 60)) + ':' + pad(x % 60) }
const median = a => { const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2 }
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

// the first candidate value for a path that passes its check, as a change; else null
function firstOk(path, values, plan, profile) {
  for (const to of values) {
    const r = checkChanges([{path, to}], plan, profile)
    if (r.ok) return r.changes[0]
  }
  return null
}

/* ---------- the rules: each returns a proposal or null ---------- */

// {w0, w2, perWeek, bw} from three weekly averages, or null without 4 weigh-ins in each week
function weight(e) {
  const w0 = wStats(e), w1 = wStats(key(addDays(fromKey(e), -7))), w2 = wStats(key(addDays(fromKey(e), -14)))
  if ([w0, w1, w2].some(w => w.n < WEEKLY_NEEDS.weighIns)) return null
  return {w0: w0.avg, w2: w2.avg, perWeek: (w0.avg - w2.avg) / 2, bw: w0.avg}
}
/** The weight trend the review judges by: three weekly averages with 4 weigh-ins each, or null. (Calibration uses the same.) */
export const weightTrend3 = e => weight(e)
const trendTxt = W => `Your weekly average went from ${W.w2.toFixed(1)} to ${W.w0.toFixed(1)} kg over two weeks`

function fastLoss(plan, profile, W) {
  if (plan.food.mode !== 'cut' || !W) return null
  const cap = W.bw * PLAN_BOUNDS.maxLossPctWeek / 100
  if (-W.perWeek <= cap) return null
  const step = KCAL_STEP[profile.pace], k = plan.food.kcal, top = Math.round(plan.food.need / 10) * 10
  const c = firstOk('food.kcal', [Math.min(k + step, top)], plan, profile)
  if (!c || c.to <= k) return null
  return {
    title: `Eat ${c.to - k} kcal more`,
    why: `${trendTxt(W)}: about ${(-W.perWeek).toFixed(2)} kg a week, faster than the ${cap.toFixed(2)} kg (${PLAN_BOUNDS.maxLossPctWeek}% of body weight) the plan allows. Losing faster than that tends to cost muscle and is hard to keep up. ${n3(c.to)} kcal should slow it.`,
    ops: [c],
  }
}

function flatCut(plan, profile, W) {
  if (plan.food.mode !== 'cut' || !W || W.perWeek <= -W.bw * FLAT_SHARE) return null
  const step = KCAL_STEP[profile.pace], k = plan.food.kcal
  const floor = kcalFloor(profile, energy(profile, {days: plan.train.days.length, steps: plan.train.steps}))
  const tries = []
  for (let d = step; d >= 50; d -= 10) tries.push(k - d)
  const c = firstOk('food.kcal', tries, plan, profile)
  if (c) {
    return {
      title: `Eat ${k - c.to} kcal less`,
      why: `${trendTxt(W)} with the target at ${n3(k)} kcal, so the estimate of what you use was probably a little high. ${n3(c.to)} kcal is a small step and stays at or above your floor of ${n3(floor)} kcal.`,
      ops: [c],
    }
  }
  const s = firstOk('train.steps', [plan.train.steps + 1000], plan, profile)
  if (!s || s.to <= plan.train.steps) return null
  return {
    title: `Walk ${n3(s.to)} steps a day`,
    why: `${trendTxt(W)}. Your calories are already at the floor of ${n3(floor)} kcal, and the plan never goes below it, so it adds 1,000 steps a day instead of taking food away.`,
    ops: [s],
  }
}

function flatGain(plan, profile, W) {
  if (plan.food.mode !== 'gain' || !W || W.perWeek >= W.bw * FLAT_SHARE) return null
  const step = KCAL_STEP[profile.pace], k = plan.food.kcal, tries = []
  for (let d = step; d >= 50; d -= 10) tries.push(k + d)
  const c = firstOk('food.kcal', tries, plan, profile)
  if (!c) return null
  return {
    title: `Eat ${c.to - k} kcal more`,
    why: `${trendTxt(W)} with the target at ${n3(k)} kcal. For someone trying to build, under-eating is the likeliest reason. ${n3(c.to)} kcal is a small step; judge it by the next two weekly averages.`,
    ops: [c],
  }
}

function fewerDays(plan, profile, e) {
  const ds = plan.train.days, n = ds.length
  if (n <= PLAN_BOUNDS.trainDays.lo) return null
  const t = trainDays(e, 'lift', 14), planned = n * 2
  if (t.n < WEEKLY_NEEDS.logDays || t.c * 2 >= planned) return null
  // drop the planned day trained least often in the last four weeks; on a tie, the later one in the week
  const done = d => days(e, 28).filter(k => fromKey(k).getDay() === d && (state.lifts[k] || (state.log[k] || {}).train === 'lift')).length
  const order = ds.slice().sort((a, b) => done(a) - done(b) || ((b + 6) % 7) - ((a + 6) % 7))
  const drop = order[0], split = SPLIT_FOR[n - 1]
  const changes = [{path: 'train.days', to: ds.filter(d => d !== drop)}]
  if (split !== plan.train.split) changes.push({path: 'train.split', to: split})
  const r = checkChanges(changes, plan, profile)
  if (!r.ok) return null
  return {
    title: `Train ${n - 1} days a week, not ${n}`,
    why: `You logged ${t.c} of ${planned} planned sessions in the last 2 weeks. A plan you keep does more than one you miss, so this drops ${DAY_NAMES[drop]} and uses ${SPLITS[split].t.toLowerCase()}. Add the day back once these hold.`,
    ops: r.changes,
  }
}

function laterBed(plan, profile, e) {
  const bed = plan.sleep.bed
  const late = days(e, 7).map(k => state.sleep[k]).filter(s => s && TIME.test(s.b || '') && isTime(s.b)).map(s => dMin(s.b, bed))
  const missed = late.filter(m => m > WEEKLY_NEEDS.lateBy)
  if (late.length < WEEKLY_NEEDS.nights || missed.length * 2 <= late.length) return null
  const by = median(missed)
  const room = (((toMin(plan.sleep.wake) - toMin(bed)) % 1440 + 1440) % 1440) - 7 * 60      // keep 7 hours in bed
  const shift = Math.min(Math.round(by / 15) * 15 - 30, Math.floor(room / 15) * 15)          // 30 minutes earlier than where the nights really are
  if (shift < 15) return null
  const c = firstOk('sleep.bed', [hhmm(toMin(bed) + shift)], plan, profile)
  if (!c) return null
  return {
    title: `Bed at ${at12(c.to)}, not ${at12(bed)}`,
    why: `You were in bed more than 30 minutes after ${at12(bed)} on ${missed.length} of the last ${count(late.length, 'night')}, by about ${Math.round(by)} minutes. ${at12(c.to)} is closer to what you do now and still earlier than most of those nights. Once it holds, move it back 15 minutes at a time.`,
    ops: [c],
  }
}

function shorterRead(plan, profile, e) {
  const r = plan.day.read
  if (!r || r.minutes <= 10) return null
  const ks = days(e, 8).slice(1), done = k => (state.done || {})[k] || {}
  const active = ks.filter(k => Object.values(done(k)).includes('d')).length
  if (active < WEEKLY_NEEDS.activeDays || ks.some(k => done(k)[READ_STEP] === 'd')) return null
  const m = Math.max(10, Math.round(r.minutes / 2 / 5) * 5)
  // a morning or lunch block keeps its start; an evening or bedtime block keeps its end
  const at = ['evening', 'bed'].includes(profile.mind.readAt) ? hhmm(toMin(r.at) + r.minutes - m) : r.at
  const c = firstOk('day.read', [{at, minutes: m}], plan, profile)
  if (!c) return null
  return {
    title: `Read for ${m} minutes, not ${r.minutes}`,
    why: `The reading block was not ticked once in the last 7 days, on ${count(active, 'day')} you used the app. ${count(m, 'minute')} is easier to start. Lengthen it again once it is a habit.`,
    ops: [c],
  }
}

/* ---------- the re-plan ---------- */

/** The weekly review from rules. Reads state.engine (the live definition and the person) and the
    logs up to `now`. → {text, proposals: [{title, why, ops: [{path, to}]}]}; at most WEEKLY_MAX proposals.
    Rules that compare the logs with the plan wait until the plan has been in force long enough
    (two weeks for calories and training days, one for bedtime and reading). */
export function weeklyRules({now = new Date()} = {}) {
  const E = state.engine || {}, profile = normProfile(E.person)
  const plan = E.status === 'live' && E.config && profileComplete(profile) ? normConfig(E.config, profile, {now}) : null
  if (!plan) return {text: 'No plan yet. Build one first; the weekly re-plan starts after a week of logs.', proposals: []}
  const e = key(now), age = Math.round((fromKey(e) - fromKey(plan.built)) / 864e5)
  if (age < 7) return {text: 'Your plan is under a week old. The first re-plan needs a week of logs.', proposals: []}
  const two = age >= WEEKLY_NEEDS.planDays, W = two ? weight(e) : null
  const hard = safety(e).some(x => x.tone === 'alert')
  const cut = two && !hard && flatCut(plan, profile, W)
  const found = [
    two && fastLoss(plan, profile, W),
    two && fewerDays(plan, profile, e),
    laterBed(plan, profile, e),
    cut || (two && flatGain(plan, profile, W)),
    shorterRead(plan, profile, e),
  ].filter(Boolean)
  const proposals = found.slice(0, WEEKLY_MAX)
  const notes = []
  if (proposals.length) notes.push(`${proposals.length === 1 ? 'One change' : count(proposals.length, 'change')} to consider, from your own logs. Nothing changes until you accept it.`)
  else notes.push('Nothing to change this week. The plan holds.')
  if (found.length > proposals.length) notes.push('There is more to look at next week; three at a time is enough.')
  if (hard && plan.food.mode === 'cut') notes.push('Your check-ins show a hard stretch, so nothing here asks you to eat less. Look after that first.')
  if (two && !W && plan.food.mode !== 'maintain') notes.push('Weigh in 4 mornings a week and the plan can adjust your calories from the weekly average.')
  return {text: notes.join(' '), proposals}
}
// the engine's name for it
export const reviewRules = weeklyRules

/* ---------- drift: last week against what was simulated ---------- */

const pct = v => Math.round(v * 100) + '%'
const kgw = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + ' kg'
// how far off counts as drift: ten points of the plan kept, half an hour of sleep (the review's own
// "late" line), a session; weight is off when it lands outside the simulated range
export const DRIFT = {kept: .1, sleep: WEEKLY_NEEDS.lateBy / 60, sleepNights: 3}

/** Last week's actuals beside what the engine simulated for that week, for the live definition.
    `model` is what the engine believed before this week's logs were learned (default: the stored one).
    → null when nothing is live, else
      {from, to, rows: [{id: 'kept' | 'weight' | 'sleep' | 'sessions', t, sim, actual, simTxt, actualTxt, off, txt}]}
    actual is null (and the row says what is missing) where the week was not logged enough. */
export function driftOf({now = new Date(), model} = {}) {
  const cfg = liveConfig()
  if (!cfg) return null
  const e = key(now), to = key(addDays(fromKey(e), -1)), from = key(addDays(fromKey(e), -7)), week = days(to, 7)
  const sim = simulate(cfg, livePerson(), model === undefined ? modelNow() : model, Object.assign({}, observed({now}), {from, weeks: 1}))
  const rows = [], n = nums()
  // the plan kept: the app's own count of each day's steps done
  let c = 0, of = 0, used = 0
  for (const k of week) {
    const s = dayScore(k, n)
    c += s.c
    of += s.n
    if (s.c) used++
  }
  const keptSim = sim.series.kept[0] ? sim.series.kept[0].v : null, kept = used && of ? c / of : null
  rows.push({
    id: 'kept', t: 'Plan kept', sim: keptSim, actual: kept, simTxt: keptSim === null ? '' : pct(keptSim), actualTxt: kept === null ? '' : pct(kept),
    off: kept !== null && keptSim !== null && kept < keptSim - DRIFT.kept,
    txt: kept === null ? 'Nothing was ticked last week, so there is no share of the plan kept to compare.' : `You kept ${pct(kept)} of the plan last week; the engine expected about ${pct(keptSim)}.`,
  })
  // weight: this week's average against the week before
  const w0 = wStats(to), w1 = wStats(key(addDays(fromKey(to), -7))), E = sim.energy
  const dw = w0.n >= WEEKLY_NEEDS.weighIns && w1.n >= WEEKLY_NEEDS.weighIns ? w0.avg - w1.avg : null
  rows.push({
    id: 'weight', t: 'Weight change', sim: E.perWeek, actual: dw === null ? null : Math.round(dw * 100) / 100, simTxt: kgw(E.perWeek), actualTxt: dw === null ? '' : kgw(dw),
    off: dw !== null && (dw < E.lo || dw > E.hi),
    txt: dw === null ? `Under ${WEEKLY_NEEDS.weighIns} weigh-ins in one of the last two weeks, so the weekly change cannot be judged.` : `Your weekly average moved ${kgw(dw)}; the engine simulated ${kgw(E.perWeek)} (${kgw(E.lo)} to ${kgw(E.hi)}). One week is noisy: the trend over two or three counts.`,
  })
  // sleep
  const sl = sleepStats(to, 7), slSim = sim.series.sleep[0] ? sim.series.sleep[0].v : null
  const slept = sl.n >= DRIFT.sleepNights ? sl.avg : null
  rows.push({
    id: 'sleep', t: 'Sleep', sim: slSim, actual: slept === null ? null : Math.round(slept * 100) / 100, simTxt: slSim === null ? '' : hm(slSim), actualTxt: slept === null ? '' : hm(slept),
    off: slept !== null && slSim !== null && slept < slSim - DRIFT.sleep,
    txt: slept === null ? 'Fewer than three nights were logged last week.' : `You slept ${hm(slept)} a night on ${sl.n} logged nights; the plan was simulated at ${hm(slSim)}.`,
  })
  // sessions
  const planned = cfg.train.days.length, td = trainDays(to, 'lift', 7)
  rows.push({
    id: 'sessions', t: 'Sessions', sim: planned, actual: td.n ? td.c : null, simTxt: String(planned), actualTxt: td.n ? String(td.c) : '',
    off: td.n > 0 && td.c < planned,
    txt: td.n ? `You logged ${td.c} of ${planned} planned sessions.` : 'No training was logged last week.',
  })
  return {from, to, rows}
}

/* ---------- the sleep trade: is it holding up? ---------- */

export const TRADE_REVIEW = {days: 3, baseline: 5, look: 28, signals: 2, recoverBy: 30, nights: 2}
// a check-in field for illness, if an area declares one
const ILL = ['ill', 'sick', 'unwell']

/** How a running sleep trade is going, from the person's own signals against their baseline
    before it began (high-performer.md section 5). A signal has slipped when its last three logged
    values since the trade began are all under the person's average over the 28 days before it
    (training: two planned sessions missed, and a lower share done than before; illness: logged on
    two days). Two slipped signals → a proposal to end the trade, with two recovery nights.
    → {state: 'none' | 'early' | 'holding' | 'slipping', text, since, until,
       signals: [{id, t, slipped, txt}], proposal: {title, why, ops} | null} */
export function tradeReview({now = new Date()} = {}) {
  const cfg = liveConfig(), e = key(now), trade = cfg ? tradeOn(cfg, e) : null
  if (!trade) return {state: 'none', text: '', since: '', until: '', signals: [], proposal: null}
  const T = TRADE_REVIEW
  // it began with the last accepted change that set it; failing that, with the plan
  const set = (Array.isArray(state.engine.changes) ? state.engine.changes : []).filter(c => c.status === 'accepted' && c.ops.some(o => o.path === 'sleep.trade' && o.to)).pop()
  const since = set && typeof set.at === 'number' ? key(new Date(set.at)) : cfg.built
  const during = days(key(addDays(fromKey(e), -1)), 60).filter(k => k > since).reverse()        // oldest first, after the first traded night
  const before = days(since, T.look)
  const vals = (ks, f) => ks.map(k => L(k)[f]).filter(v => typeof v === 'number')
  const signals = []
  const level = (id, t, f) => {
    const b = vals(before, f), d = vals(during, f)
    if (b.length < T.baseline || d.length < T.days || !(avg(b) > 0)) return
    const last = d.slice(-T.days), slipped = last.every(v => v < avg(b))
    signals.push({id, t, slipped, txt: slipped ? `${t} under your usual ${avg(b).toFixed(1)} on the last ${T.days} logged days` : `${t} at your usual level`})
  }
  level('energy', 'Energy', 'energy')
  level('mood', 'Mood', 'mood')
  level('focus', 'Focus blocks', 'blocks')
  const planned = k => cfg.train.days.includes(fromKey(k).getDay())
  const did = k => !!state.lifts[k] || (L(k).train !== undefined && L(k).train !== 'rest')
  const answered = k => !!state.lifts[k] || L(k).train !== undefined
  const share = ks => { const p = ks.filter(k => planned(k) && answered(k)); return p.length ? {p: p.length, d: p.filter(did).length} : null }
  const tb = share(before), tdur = share(during)
  if (tb && tdur && tdur.p >= 2) {
    const slipped = tdur.p - tdur.d >= 2 && tdur.d / tdur.p < tb.d / tb.p
    signals.push({id: 'train', t: 'Training', slipped, txt: slipped ? `${tdur.p - tdur.d} of ${tdur.p} planned sessions missed` : 'Training on plan'})
  }
  const ill = ILL.find(f => FIELDS[f])
  if (ill) {
    const d = vals(during, ill)
    if (d.length) {
      const n = d.filter(v => v >= 1).length
      signals.push({id: 'ill', t: 'Illness', slipped: n >= 2, txt: n >= 2 ? `unwell on ${n} days` : 'No illness logged'})
    }
  }
  const until = trade.until, usual = cfg.sleep.hours
  if (during.length < T.days || !signals.length) {
    return {state: 'early', since, until, signals, proposal: null, text: `The sleep trade (${hm(trade.hours)} a night for ${trade.play}) is judged after ${T.days} days of check-ins. Keep logging energy and mood.`}
  }
  const down = signals.filter(x => x.slipped)
  if (down.length < T.signals) {
    return {
      state: 'holding', since, until, signals, proposal: null,
      text: down.length
        ? `The sleep trade is holding up on ${signals.length - down.length} of ${signals.length} signals. ${down[0].txt}: one signal is not enough to end it, and the engine keeps watching. It runs until ${nice(until)}.`
        : `The sleep trade is holding up: ${signals.map(x => x.t.toLowerCase()).join(', ')} are at your usual levels. It runs until ${nice(until)}.`,
    }
  }
  const early = clock(cfg.sleep.bed, T.recoverBy).txt
  return {
    state: 'slipping', since, until, signals,
    text: `The sleep trade is not holding up: ${down.map(x => x.txt.toLowerCase()).join('; ')}.`,
    proposal: {
      title: 'End the sleep trade and take two recovery nights',
      why: `Since the trade began: ${down.map(x => x.txt.toLowerCase()).join('; ')}. Two signals slipping is the sign it costs more than it buys. This ends it: back to ${hm(usual)} from tonight, and in bed by ${early} for the first ${T.nights} nights.`,
      ops: [{path: 'sleep.trade', to: null}],
    },
  }
}

/** A week more of a trade that is holding up, as a proposal to file when the person asks for it
    (the engine never offers it by itself). → {title, why, ops} | {error} */
export function tradeExtension({days: more = 7, now = new Date()} = {}) {
  const r = tradeReview({now}), cfg = liveConfig()
  if (r.state !== 'holding') return {error: r.state === 'none' ? 'No sleep trade is running.' : r.state === 'early' ? 'It is too early to judge the trade. Ask again after three days of check-ins.' : 'The trade is not holding up, so it is not extended.'}
  const t = cfg.sleep.trade, until = key(addDays(fromKey(t.until), more))
  const c = checkChanges([{path: 'sleep.trade', to: Object.assign({}, t, {until})}], cfg, livePerson())
  if (!c.ok) return {error: c.dropped[0] ? c.dropped[0].why : 'That cannot be extended.'}
  return {title: `Run the sleep trade until ${nice(until)}`, why: `${r.text} You asked for more time.`, ops: c.changes}
}

/* ---------- the review ---------- */

// every on-area's own proposals, made safe
function areaProposals(cfg, now) {
  const out = [], logs = Object.assign({}, state, {now})
  for (const a of AREAS) {
    if (!cfg.areas || !cfg.areas[a.id] || !cfg.areas[a.id].on) continue
    let list = []
    try { list = a.review(cfg, logs) } catch { /* a faulty area proposes nothing */ }
    for (const p of Array.isArray(list) ? list : []) {
      if (p && typeof p.title === 'string' && p.title && Array.isArray(p.ops) && p.ops.length) out.push({title: p.title, why: typeof p.why === 'string' ? p.why : '', ops: p.ops, area: a.id})
    }
  }
  return out
}
const sameOps = (a, b) => JSON.stringify(a.map(o => [o.path, o.to])) === JSON.stringify(b.map(o => [o.path, o.to]))

/** The engine's weekly review, as a command. In order: it learns from the logs (calibrate.js
    learn), simulates the live definition, compares last week with what was simulated (the drift,
    measured against what the engine believed before this week's logs), gathers proposals (a sleep
    trade that is not holding up first, then the weekly rules, then every on-area's own review),
    files at most three of them as changes from 'review', each with its simulated before and
    after, and records the run. A proposal already open with the same ops is not filed twice.
    → {ok: true, text, drift: driftOf(), learned: [sentence], trade: tradeReview(), readiness,
       filed: [change ids], proposals: [{title, why, ops}], more: n left for next week}
    | {ok: false, text} when nothing is live. */
export function review({now = new Date()} = {}) {
  const believed = JSON.parse(JSON.stringify(modelNow()))
  learn({now})
  const cfg = liveConfig()
  if (!cfg) return {ok: false, text: 'No plan is running yet. Start one from the Mentor first.', drift: null, learned: calibrationModel({now}).lines, trade: tradeReview({now}), filed: [], proposals: [], more: 0}
  const drift = driftOf({now, model: believed})
  const sim = simulate(cfg, livePerson(), modelNow(), Object.assign({weeks: SIM_RULES.weeks}, observed({now})))
  const trade = tradeReview({now}), rules = weeklyRules({now})
  const found = (trade.proposal ? [trade.proposal] : []).concat(rules.proposals, areaProposals(cfg, now))
  const open = (Array.isArray(state.engine.changes) ? state.engine.changes : []).filter(c => c.status === 'open')
  const fresh = found.filter(p => !open.some(c => sameOps(c.ops, p.ops)))
  const proposals = fresh.slice(0, WEEKLY_MAX), filed = []
  for (const p of proposals) {
    const id = propose({source: 'review', title: p.title, why: p.why, ops: p.ops})
    if (!id) continue
    filed.push(id)
    simulateChange(id, {now})
  }
  noteRun('review', {weeks: sim.weeks, readiness: sim.readiness, flags: sim.flags.length})
  const off = drift.rows.filter(r => r.off)
  const notes = [off.length ? `Last week ran off the rehearsal on ${off.map(r => r.t.toLowerCase()).join(', ')}.` : 'Last week ran close to what was rehearsed.']
  notes.push(filed.length ? `${filed.length === 1 ? 'One change' : filed.length + ' changes'} proposed from your own logs. Nothing changes until you accept it.` : 'Nothing to change this week.')
  if (fresh.length > proposals.length) notes.push('There is more to look at next week; three at a time is enough.')
  if (trade.text) notes.push(trade.text)
  return {ok: true, text: notes.join(' '), drift, learned: calibrationModel({now}).lines, trade, readiness: sim.readiness, filed, proposals, more: fresh.length - proposals.length}
}

let seen = null
/** The review as the Week page and the Mentor show it, without filing anything.
    → {live, drift: [{id, t, simTxt, actualTxt, off, txt}], summary, learned: {n, known, lines},
       trade: {state, text, signals}, proposals: [open changes filed by the review, as changesModel rows],
       last: {at, readiness} | null} */
export function reviewModel({now = new Date()} = {}) {
  const cfg = liveConfig(), learned = calibrationModel({now})
  if (!cfg) return {live: false, drift: [], summary: '', learned, trade: {state: 'none', text: '', signals: []}, proposals: [], last: null}
  const stamp = `${state.updated}|${key(now)}`
  if (!seen || seen.stamp !== stamp || seen.cfg !== cfg) seen = {stamp, cfg, drift: driftOf({now}), trade: tradeReview({now})}
  const off = seen.drift.rows.filter(r => r.off)
  const run = (Array.isArray(state.engine.runs) ? state.engine.runs : []).filter(r => r.kind === 'review').pop()
  return {
    live: true, drift: seen.drift.rows,
    summary: off.length ? `Off the rehearsal on ${off.map(r => r.t.toLowerCase()).join(', ')}` : 'Close to what was rehearsed',
    learned, trade: {state: seen.trade.state, text: seen.trade.text, signals: seen.trade.signals},
    proposals: changesModel().open.filter(c => c.source === 'review'),
    last: run ? {at: run.at, readiness: run.readiness} : null,
  }
}

/** The button: run the review and say what it found. Returns what review() returned. */
export function actEngineReview() {
  const r = review()
  toast(!r.ok ? r.text : r.filed.length ? `${r.filed.length === 1 ? 'One change' : r.filed.length + ' changes'} proposed. See them in your Mentor` : 'Reviewed. Nothing to change this week')
  return r
}
