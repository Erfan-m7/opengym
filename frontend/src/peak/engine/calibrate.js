// Calibration: the engine learns the person (docs/ENGINE_PLAN.md section 6, rule 3).
//
//   calibrate({now})      → reads the logs and writes state.engine.model (no save)
//   learn({now})          → the command: calibrate, then save
//   calibrationModel()    → what it knows, in plain sentences
//   observed({now})       → what a simulation takes from the logs: {base, plays, model}
//
// Nothing is learned from fewer than 14 logged days: the model is left as it is and only the count
// is reported. After that:
//   adherence[step]  done ÷ (done + skipped) over the last 28 days, for a step answered 5 times or
//                    more (peak/adapt.js stepRate). Three steps are read from what was logged
//                    rather than from ticks, because a tick alone cannot say "late":
//                      bed, wake  the share of logged nights within 30 minutes of the planned time
//                      train      sessions done ÷ sessions planned (trainRate, at most 1)
//   bedDrift         the median minutes in bed after the planned bedtime, from 5 nights or more
//   trainRate        lifting sessions logged ÷ planned over the last 28 days, from 7 days with a
//                    training answer or more
//   needAdj          while a deficit or surplus is planned and the plan is two weeks old, with 4
//                    weigh-ins in each of the last three weeks (the weekly review's thresholds):
//                    (predicted − actual weekly change) × 7,700 ÷ 7 kcal a day, to the nearest 10,
//                    inside ±300. It assumes the calorie target was roughly kept, and says so.
//   short            the day after a night under 7 hours against the day after a longer one, for
//                    energy and for mood, where peak/links.js finds the link in the person's own
//                    days (5 days on each side, the same test the Links card uses). 7 hours is that
//                    module's line for a short night. A pattern in the logs, never a cause.
import { state, save, startedPlays, trainDays } from '../store.js'
import { key, fromKey, days, dMin, TIME } from '../util.js'
import { stepRate, med } from '../adapt.js'
import { linkStats } from '../links.js'
import { simBase } from '../sim.js'
import { normProfile, profileComplete, isTime } from './person.js'
import { PLAN_BOUNDS } from './bounds.js'
import { normConfig } from './config.js'
import { WEEKLY_NEEDS, weightTrend3 } from './review.js'
import { playsInPlace, plannedSteps, SIM_RULES } from './simulate.js'
import { weekSchedule } from './schedule.js'

export const CALIBRATE = {
  minDays: SIM_RULES.calibratedAt,   // logged days before anything is learned
  look: 56,                          // days looked back for the count (links.js looks as far)
  window: 28,                        // days the rates are taken over
  answers: 5,                        // times a step must have been answered
  onTime: 30,                        // minutes either side of the plan that count as on time
  needMax: 300, needStep: 10,        // kcal a day
}
// the steps Today has had since before the engine: always worth a rate when they were answered
const BASE_STEPS = ['wake', 'out', 'skin', 'breakfast', 'snack2', 'lunch', 'snack', 'dinner', 'train', 'focus', 'focus2', 'read', 'caf', 'dip', 'social', 'drinks', 'wind', 'phone', 'bed']
const STEP_T = {
  wake: 'get up on time', out: 'get outside in the morning', skin: 'do the skin routine', breakfast: 'eat the planned breakfast', lunch: 'eat the planned lunch',
  dinner: 'eat the planned dinner', snack: 'eat the afternoon meal', snack2: 'eat the second breakfast', train: 'train on your planned days',
  focus: 'do the focus block', focus2: 'do the second focus block', read: 'do the reading block', caf: 'keep the caffeine cut-off', dip: 'take the afternoon break',
  social: 'reach out to someone', drinks: 'keep the drink limit', wind: 'do the wind-down', phone: 'put the phone down on time', bed: 'get to bed on time',
}
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const r2 = v => Math.round(v * 100) / 100

// the definition the logs are measured against: the live one, else the draft's, else none
function defOf(now) {
  const E = obj(state.engine), who = normProfile(E.person)
  if (!profileComplete(who)) return {cfg: null, who, live: false}
  const raw = E.status === 'live' && E.config ? E.config : obj(E.draft).config
  return {cfg: raw ? normConfig(raw, who, {now}) : null, who, live: E.status === 'live' && !!E.config}
}

/** Days with anything logged in the 56 up to `e`: a check-in, sleep times, a weigh-in, a lift or a tick. */
export function loggedDays(e) {
  const s = state
  return days(e, CALIBRATE.look).filter(k =>
    Object.keys(obj(s.log[k])).length || s.sleep[k] || s.w[k] || s.lifts[k] || Object.values(obj(obj(s.done)[k])).some(v => v === 'd' || v === 's')).length
}

/** What the logs say, without writing anything: {n, learned, model}. `model` is the next
    state.engine.model: the earlier one when there are fewer than 14 logged days. */
export function calibration({now = new Date()} = {}) {
  const e = key(now), n = loggedDays(e), prev = obj(obj(state.engine).model)
  if (n < CALIBRATE.minDays) return {n, learned: false, model: Object.assign({n: 0, at: '', adherence: {}, bedDrift: 0, trainRate: null, needAdj: 0}, prev, {n})}
  const {cfg, live} = defOf(now), C = CALIBRATE
  const bed = cfg ? cfg.sleep.bed : isTime(obj(state.profile).bed) ? state.profile.bed : null
  const wake = cfg ? cfg.sleep.wake : isTime(obj(state.profile).wake) ? state.profile.wake : null
  const nights = days(e, C.window).map(k => state.sleep[k]).filter(Boolean)

  // sessions done against planned
  const perWeek = cfg ? cfg.train.days.length : Array.isArray(obj(state.char).trainDays) ? state.char.trainDays.length : 0
  const td = trainDays(e, 'lift', C.window)
  const trainRate = perWeek && td.n >= WEEKLY_NEEDS.logDays ? r2(clamp(td.c / (perWeek * C.window / 7), 0, 2)) : null

  // per-step completion
  const adherence = {}
  const ids = new Set(BASE_STEPS)
  if (cfg) for (const x of plannedSteps(cfg, obj(state.engine).person, weekSchedule(cfg, obj(state.engine).person, {from: e}))) ids.add(x.id)
  for (const id of [...ids].slice(0, 60)) {
    if (id === 'bed' || id === 'wake' || id === 'train') continue
    const r = stepRate(e, id, C.window)
    if (r.n >= C.answers) adherence[id] = r2(r.d / r.n)
  }
  const late = bed ? nights.filter(s => TIME.test(s.b || '') && isTime(s.b)).map(s => dMin(s.b, bed)) : []
  const up = wake ? nights.filter(s => TIME.test(s.w || '') && isTime(s.w)).map(s => dMin(s.w, wake)) : []
  if (late.length >= WEEKLY_NEEDS.nights) adherence.bed = r2(late.filter(m => m <= C.onTime).length / late.length)
  if (up.length >= WEEKLY_NEEDS.nights) adherence.wake = r2(up.filter(m => Math.abs(m) <= C.onTime).length / up.length)
  if (trainRate !== null) adherence.train = Math.min(1, trainRate)
  const bedDrift = late.length >= WEEKLY_NEEDS.nights ? Math.round(med(late)) : 0

  // the energy need, from the weight trend against a planned deficit or surplus
  let needAdj = fin(prev.needAdj) ? prev.needAdj : 0, need = null
  const age = cfg ? Math.round((fromKey(e) - fromKey(cfg.built)) / 864e5) : 0
  if (live && cfg && cfg.food.mode !== 'maintain' && age >= WEEKLY_NEEDS.planDays) {
    const W = weightTrend3(e)
    if (W) {
      const raw = (cfg.food.rate - W.perWeek) * PLAN_BOUNDS.kcalPerKg / 7
      needAdj = clamp(Math.round(raw / C.needStep) * C.needStep, -C.needMax, C.needMax) + 0
      need = {predicted: cfg.food.rate, actual: r2(W.perWeek), capped: Math.abs(raw) > C.needMax}
    }
  } else if (!live || !cfg || cfg.food.mode === 'maintain') needAdj = 0

  // the day after a short night, where the person's own days show a difference
  const L = linkStats(e), short = {}
  for (const k of ['energy', 'mood']) {
    const x = L.shown.find(y => y.lv === 'sleep' && y.oc === k)
    if (x) short[k] = {short: r2(x.b), usual: r2(x.a), n: x.nB, of: x.nA, clear: x.t >= 3 && !x.pooled}
  }

  const model = {n, at: e, adherence, bedDrift, trainRate, needAdj}
  if (Object.keys(short).length) model.short = short
  return {n, learned: true, model, need}
}

/** Learn from the logs and write state.engine.model. With fewer than 14 logged days only the
    count is written. → {n, learned, model}. Does not save: learn() does. */
export function calibrate(opts) {
  const r = calibration(opts)
  if (state.engine && typeof state.engine === 'object') state.engine.model = r.model
  return r
}

/** The command: calibrate and save. → {ok: true, n, learned, model} */
export function learn(opts) {
  const r = calibrate(opts)
  save()
  return {ok: true, n: r.n, learned: r.learned, model: r.model}
}

/** The model a simulation should use now: the stored one. */
export const modelNow = () => obj(obj(state.engine).model)

/** What a simulation takes from the person's logs (the pure simulate() cannot read them):
      from      today's date
      base      the baselines of the last 14 days (peak/sim.js simBase()), left out before setup
      playsFor  config → the plays in place, judged against the real logs and the playbook's record
    → the options to spread into simulate(config, person, model, {...observed()}). */
export function observed({now = new Date()} = {}) {
  const E = obj(state.engine), out = {from: key(now)}
  try { if (state.setup) out.base = simBase() } catch { /* no baselines: the simulation assumes them */ }
  out.playsFor = cfg => {
    try { return playsInPlace(cfg, E.person, {state, started: startedPlays()}) } catch { return [] }
  }
  return out
}

const in10 = p => `${Math.round(p * 10)} times in 10`

/** What the engine knows about the person, in plain sentences.
    → {n, known, at, lines: [sentence], rows: [{id, t, v}]}; known is false before 14 logged days. */
export function calibrationModel({now = new Date()} = {}) {
  const m = modelNow(), n = fin(m.n) && m.n ? m.n : loggedDays(key(now))
  if (!(fin(m.n) && m.n >= CALIBRATE.minDays)) {
    return {n, known: false, at: '', rows: [], lines: [n >= CALIBRATE.minDays
      ? `The engine has ${n} days of your logs and learns your own rates from them at the next rehearsal or weekly review.`
      : `The engine has ${n} ${n === 1 ? 'day' : 'days'} of your logs. It starts learning your own rates at ${CALIBRATE.minDays}; until then it uses published averages.`]}
  }
  const lines = [`The engine knows you from ${m.n} days.`], rows = []
  const rates = Object.entries(obj(m.adherence)).filter(([id, p]) => STEP_T[id] && fin(p)).sort((a, b) => a[1] - b[1])
  for (const [id, p] of rates) rows.push({id, t: STEP_T[id], v: Math.round(p * 100) + '%'})
  if (rates.length) {
    const [id, p] = rates[0]
    lines.push(`You ${STEP_T[id]} ${in10(p)}.`)
    const best = rates[rates.length - 1]
    if (rates.length > 1 && best[1] > p) lines.push(`You ${STEP_T[best[0]]} ${in10(best[1])}.`)
  }
  if (fin(m.bedDrift) && Math.abs(m.bedDrift) >= 10) lines.push(m.bedDrift > 0 ? `You are usually in bed about ${Math.round(m.bedDrift)} minutes after the planned time.` : `You are usually in bed about ${Math.round(-m.bedDrift)} minutes before the planned time.`)
  if (fin(m.trainRate)) lines.push(`You do about ${Math.round(Math.min(1, m.trainRate) * 10)} of every 10 planned sessions.`)
  if (fin(m.needAdj) && m.needAdj) {
    // a lower need shows as a slower loss when leaning out and as a faster gain when building
    const cfg = defOf(now).cfg, cut = !cfg || cfg.food.mode !== 'gain', less = m.needAdj < 0
    lines.push(`Your weight is moving ${less === cut ? 'slower' : 'faster'} than the formula predicts for what you plan to eat, so the engine now assumes you need about ${Math.abs(m.needAdj)} kcal ${less ? 'less' : 'more'} than it says. That holds if you are eating near the target.`)
  }
  for (const k of ['energy', 'mood']) {
    const x = obj(m.short)[k]
    if (x) lines.push(`In your own days, ${k} after a night under 7 hours averaged ${x.short.toFixed(1)} of 5, against ${x.usual.toFixed(1)} after a longer one. A pattern, not proof of cause.`)
  }
  return {n: m.n, known: true, at: typeof m.at === 'string' ? m.at : '', lines, rows}
}
