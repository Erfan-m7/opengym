// The weekly review without Claude: a handful of rules over the person's own logs.
//
//   weeklyRules({now}) → {text, proposals: [{title, why, ops: [{path, to}]}]}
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
import { state, wStats, trainDays } from '../store.js'
import { safety } from '../core.js'
import { key, addDays, fromKey, days, dMin, clock, toMin, pad, TIME } from '../util.js'
import { normProfile, profileComplete, isTime } from './person.js'
import { PLAN_BOUNDS, SPLITS, SPLIT_FOR, energy, kcalFloor } from './plan.js'
import { checkChanges, normConfig } from './config.js'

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
