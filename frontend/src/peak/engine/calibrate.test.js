import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { calibrate, calibration, learn, calibrationModel, loggedDays, observed, modelNow, CALIBRATE } from './calibrate.js'
import { simulate } from './simulate.js'
import { buildConfig } from './config.js'
import { normProfile, normEngine } from './person.js'
import { state, exportState, onSave } from '../store.js'
import { days } from '../util.js'
import { threeWeeks, seed, PERSON } from '../testing/fixture.js'

// Monday. The fixture covers Mon 9 Nov to Sun 29 Nov 2026: lifting Mon, Wed and Fri; weekday
// bedtimes 23:15 or 23:50 and wake 07:05, weekends 01:10 to 09:20; weight drifting up.
const NOW = new Date(2026, 10, 30, 12)
const TODAY = '2026-11-30'
const BUILT = new Date(2026, 10, 9, 12)
const prof = (o = {}) => normProfile({...PERSON, ...o})

// the fixture with a live plan built three weeks ago
function setup(profile = prof(), {built = BUILT, edit} = {}) {
  const s = seed(threeWeeks())
  const cfg = buildConfig(profile, {now: built})
  if (edit) edit(cfg)
  s.engine = normEngine({v: 1, person: profile, status: 'live', config: cfg})
  return cfg
}
const past = n => days(TODAY, n + 1).slice(1)
function weights(fn) { past(21).forEach((k, i) => { state.w[k] = +fn(i + 1).toFixed(2) }) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('calibrate: the threshold', () => {
  it('counts the days with anything logged', () => {
    setup()
    expect(loggedDays(TODAY)).toBe(21)
    for (const k of past(21).slice(0, 8)) { delete state.log[k]; delete state.sleep[k]; delete state.w[k]; delete state.lifts[k] }
    expect(loggedDays(TODAY)).toBe(13)
    state.done = {[past(1)[0]]: {wind: 'd'}}
    expect(loggedDays(TODAY)).toBe(14)
  })
  it('under 14 logged days nothing is learned: the model keeps what it had, and only the count moves', () => {
    setup()
    state.engine.model = {n: 0, at: '', adherence: {wind: .5}, bedDrift: 12, trainRate: null, needAdj: -40}
    for (const k of past(21).slice(0, 8)) { delete state.log[k]; delete state.sleep[k]; delete state.w[k]; delete state.lifts[k] }
    const r = calibrate({now: NOW})
    expect(r).toMatchObject({n: 13, learned: false})
    expect(state.engine.model).toEqual({n: 13, at: '', adherence: {wind: .5}, bedDrift: 12, trainRate: null, needAdj: -40})
    expect(calibrationModel({now: NOW})).toEqual({n: 13, known: false, at: '', lines: ['The engine has 13 days of your logs. It starts learning your own rates at 14; until then it uses published averages.'], rows: []})
    expect(CALIBRATE.minDays).toBe(14)
  })
  it('with no engine in the state it still answers', () => {
    seed(threeWeeks())
    delete state.engine
    expect(() => calibration({now: NOW})).not.toThrow()
  })
})

describe('calibrate: what it learns, from constructed logs', () => {
  it('per-step completion: done ÷ answered over 28 days, for steps answered five times or more', () => {
    setup()
    state.done = {}
    past(10).forEach((k, i) => { state.done[k] = {wind: i < 4 ? 'd' : 's', dip: i < 2 ? 'd' : 's', read: i < 4 ? 'd' : ''} })
    const m = calibrate({now: NOW}).model
    expect(m.adherence.wind).toBe(.4)
    expect(m.adherence.dip).toBe(.2)
    expect(m.adherence.read).toBeUndefined()                                // four answers: not enough
    // the fixture's own check-ins: phone down two days in three, caffeine on time three in four
    expect(m.adherence.phone).toBe(.67)
    expect(m.adherence.caf).toBe(.76)
  })
  it('bed and wake: the share of logged nights within 30 minutes of the plan; drift is the median lateness', () => {
    const cfg = setup()
    expect([cfg.sleep.bed, cfg.sleep.wake]).toEqual(['23:30', '07:30'])
    const m = calibrate({now: NOW}).model
    // 15 weekday nights at 23:15 or 23:50 (on time), 6 weekend nights at 01:10
    expect(m.adherence.bed).toBe(.71)
    expect(m.adherence.wake).toBe(.71)
    expect(m.bedDrift).toBe(-15)
    for (const k of past(21)) state.sleep[k] = {b: '00:20', w: '07:30'}
    expect(calibrate({now: NOW}).model).toMatchObject({bedDrift: 50, adherence: expect.objectContaining({bed: 0, wake: 1})})
    // under five logged nights: no drift, no rate
    for (const k of past(21).slice(4)) delete state.sleep[k]
    const few = calibrate({now: NOW}).model
    expect([few.bedDrift, few.adherence.bed]).toEqual([0, undefined])
  })
  it('sessions done ÷ planned over 28 days', () => {
    setup()
    const m = calibrate({now: NOW}).model
    expect(m.trainRate).toBe(.75)                                           // 9 logged of 3 a week × 4
    expect(m.adherence.train).toBe(.75)
    for (const k of Object.keys(state.lifts)) delete state.lifts[k]
    for (const k of past(21)) state.log[k].train = 'rest'
    expect(calibrate({now: NOW}).model.trainRate).toBe(0)
  })
  it('the energy need: from predicted against actual weekly change, to the nearest 10', () => {
    const cfg = setup()
    expect([cfg.food.mode, cfg.food.rate]).toEqual(['cut', -0.39])
    weights(i => 70 + i * 0.25 / 6.75)                                      // the weekly averages fall 0.25 kg a week where 0.39 was predicted
    const r = calibrate({now: NOW})
    expect(r.need).toEqual({predicted: -0.39, actual: -0.25, capped: false})
    expect(r.model.needAdj).toBe(-150)
    expect(calibrationModel({now: NOW}).lines).toContain('Your weight is moving slower than the formula predicts for what you plan to eat, so the engine now assumes you need about 150 kcal less than it says. That holds if you are eating near the target.')
  })
  it('the adjustment is bounded to ±300 kcal', () => {
    setup()
    weights(i => 70 - i * 0.3 / 7)                                          // gaining while a loss is planned
    expect(calibrate({now: NOW})).toMatchObject({model: {needAdj: -300}, need: {capped: true}})
    weights(i => 70 + i * 1.2 / 7)                                          // losing three times as fast as planned
    expect(calibrate({now: NOW}).model.needAdj).toBe(300)
    expect(CALIBRATE.needMax).toBe(300)
  })
  it('only with the review’s weigh-ins and a plan two weeks old, and only against a deficit or surplus', () => {
    setup()
    weights(i => 70 + i * 0.25 / 7)
    for (const k of past(7).slice(3)) delete state.w[k]                    // three weigh-ins this week
    expect(calibrate({now: NOW}).model.needAdj).toBe(0)
    setup(prof(), {built: new Date(2026, 10, 20, 12)})                      // ten days old
    weights(i => 70 + i * 0.25 / 7)
    expect(calibrate({now: NOW}).model.needAdj).toBe(0)
    setup(prof({objectives: ['strength']}))                                 // maintaining
    weights(i => 70 + i * 0.25 / 7)
    expect(calibrate({now: NOW}).model.needAdj).toBe(0)
  })
  it('a surplus: gaining faster than predicted is a lower need too, in the right words', () => {
    const cfg = setup(prof({objectives: ['muscle']}))
    expect(cfg.food.mode).toBe('gain')
    weights(i => 70 - i * 0.3 / 7)                                          // +0.30 kg a week
    const r = calibrate({now: NOW})
    expect(r.model.needAdj).toBeLessThan(0)
    expect(calibrationModel({now: NOW}).lines.find(l => /^Your weight/.test(l))).toMatch(/^Your weight is moving faster than the formula predicts .+ kcal less than it says/)
  })
  it('the day after a short night: only where the person’s own days show it', () => {
    setup()
    expect(calibrate({now: NOW}).model.short).toBeUndefined()               // the fixture has no night under 7 hours
    setup()
    const weekdays = past(21).filter(k => { const d = new Date(k + 'T12:00').getDay(); return d >= 1 && d <= 5 })
    weekdays.forEach((k, i) => {
      state.sleep[k] = i % 5 < 2 ? {b: '01:00', w: '07:00'} : {b: '23:00', w: '07:00'}
      state.log[k].energy = i % 5 < 2 ? 2 : 4
      state.log[k].mood = 3
    })
    state.updated++                                                         // as any save does: the links are worked out again
    const m = calibrate({now: NOW}).model
    expect(m.short).toEqual({energy: {short: 2, usual: 4, n: 6, of: 9, clear: true}})
    expect(calibrationModel({now: NOW}).lines).toContain('In your own days, energy after a night under 7 hours averaged 2.0 of 5, against 4.0 after a longer one. A pattern, not proof of cause.')
  })
})

describe('learn and the model', () => {
  it('learn() writes the model and saves; the stored shape survives normalisation', () => {
    setup()
    let saved = 0
    const off = onSave(() => { saved++ })
    const r = learn({now: NOW})
    if (typeof off === 'function') off()
    expect(saved).toBe(1)
    expect(r).toMatchObject({ok: true, n: 21, learned: true})
    expect(state.engine.model).toMatchObject({n: 21, at: TODAY, bedDrift: -15, trainRate: .75, needAdj: -300})   // the fixture gains weight on a planned cut
    expect(normEngine(exportState().engine).model).toEqual(state.engine.model)
    state.engine.model.short = {energy: {short: 2.9, usual: 3.8, n: 6, of: 12, clear: true}, junk: 1}
    expect(normEngine(exportState().engine).model.short).toEqual({energy: {short: 2.9, usual: 3.8, n: 6, of: 12, clear: true}})
  })
  it('calibrationModel: what the engine knows, in plain sentences', () => {
    setup()
    state.done = {}
    past(10).forEach((k, i) => { state.done[k] = {wind: i < 4 ? 'd' : 's'} })
    learn({now: NOW})
    const m = calibrationModel({now: NOW})
    expect(m).toMatchObject({n: 21, known: true, at: TODAY})
    expect(m.lines.slice(0, 2)).toEqual(['The engine knows you from 21 days.', 'You do the wind-down 4 times in 10.'])
    expect(m.lines).toContain('You are usually in bed about 15 minutes before the planned time.')
    expect(m.lines).toContain('You do about 8 of every 10 planned sessions.')
    expect(m.rows[0]).toEqual({id: 'wind', t: 'do the wind-down', v: '40%'})
  })
  it('what was learned changes the next simulation', () => {
    const cfg = setup(), who = state.engine.person
    const before = simulate(cfg, who, modelNow(), observed({now: NOW}))
    state.done = {}
    past(10).forEach(k => { state.done[k] = {wind: 's', dip: 's'} })
    learn({now: NOW})
    const after = simulate(cfg, who, modelNow(), observed({now: NOW}))
    expect(before.adherence.calibrated).toBe(false)
    expect(after.adherence.calibrated).toBe(true)
    expect(after.series.kept[0].v).toBeLessThan(before.series.kept[0].v)
    expect(after.adherence.steps.find(s => s.id === 'wind').p).toBe(0)
  })
  it('observed(): today, the baselines of the last 14 days, and the plays in place for a definition', () => {
    const cfg = setup(), o = observed({now: NOW})
    expect(o.from).toBe(TODAY)
    expect(o.base).toMatchObject({sleepN: 13, enN: 13})
    expect(Array.isArray(o.playsFor(cfg))).toBe(true)
  })
})
