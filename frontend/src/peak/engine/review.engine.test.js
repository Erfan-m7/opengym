// The engine's weekly review: drift, the sleep-trade review, the cap of three, the models.
// (The rules themselves are tested in review.test.js.)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { review, reviewModel, driftOf, tradeReview, tradeExtension, DRIFT, TRADE_REVIEW, WEEKLY_MAX } from './review.js'
import { buildConfig } from './config.js'
import { normProfile, normEngine } from './person.js'
import { config, changesModel } from './commands.js'
import { registerArea, area } from './areas/index.js'
import { state } from '../store.js'
import { days, key, addDays } from '../util.js'
import { threeWeeks, seed, PERSON } from '../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const TODAY = '2026-11-30'
const BUILT = new Date(2026, 10, 9, 12)
const prof = (o = {}) => normProfile({...PERSON, mind: {read: 0}, ...o})
const past = n => days(TODAY, n + 1).slice(1)
const ago = n => key(addDays(NOW, -n))
function setup(profile = prof(), {edit, changes = []} = {}) {
  const s = seed(threeWeeks())
  const cfg = buildConfig(profile, {now: BUILT})
  if (edit) edit(cfg)
  s.engine = normEngine({v: 1, person: profile, status: 'live', config: cfg, changes})
  return cfg
}
const TRADE = {hours: 6.5, until: '2026-12-10', play: 'the certificate course', why: ''}
// a plan with a sleep trade that began `n` days ago
const traded = n => setup(prof(), {
  edit: c => { c.sleep.trade = {...TRADE} },
  changes: [{id: 'c1', at: +addDays(NOW, -n), source: 'mentor', title: 'A sleep trade', why: '', ops: [{path: 'sleep.trade', to: {...TRADE}}], status: 'accepted', before: [{path: 'sleep.trade', from: null}]}],
})
function standIn(def, fn) {
  const real = {...area(def.id)}
  registerArea(def)
  try { return fn() } finally { registerArea(real) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('driftOf: last week against what was simulated', () => {
  it('null with nothing live', () => {
    seed(threeWeeks())
    expect(driftOf({now: NOW})).toBeNull()
  })
  it('the four numbers, each beside its simulated value', () => {
    setup()
    const d = driftOf({now: NOW}), row = Object.fromEntries(d.rows.map(r => [r.id, r]))
    expect([d.from, d.to]).toEqual(['2026-11-23', '2026-11-29'])
    expect(d.rows.map(r => r.id)).toEqual(['kept', 'weight', 'sleep', 'sessions'])
    // weight: the fixture drifts up about 0.2 kg a week; a loss of 0.39 was simulated
    expect(row.weight).toMatchObject({sim: -0.39, actual: 0.24, simTxt: '−0.39 kg', actualTxt: '+0.24 kg', off: true})
    expect(row.weight.txt).toBe('Your weekly average moved +0.24 kg; the engine simulated −0.39 kg (−0.66 kg to −0.12 kg). One week is noisy: the trend over two or three counts.')
    // sleep: 5 weekday nights of 7 h 15 to 7 h 50 and 2 weekend nights of 8 h 10, against 8 h planned
    expect(row.sleep).toMatchObject({sim: 8, actual: 7.85, simTxt: '8 h 00', actualTxt: '7 h 51', off: false})
    expect(row.sleep.txt).toBe('You slept 7 h 51 a night on 7 logged nights; the plan was simulated at 8 h 00.')
    // sessions: Monday, Wednesday and Friday were lifted
    expect(row.sessions).toMatchObject({sim: 3, actual: 3, off: false, txt: 'You logged 3 of 3 planned sessions.'})
    // the plan kept: the app's own count of each day's steps done, against the 80% assumed
    expect(row.kept.sim).toBe(.8)
    expect(row.kept.actual).toBeGreaterThan(0)
    expect(row.kept.actual).toBeLessThan(.8)
    expect(row.kept.txt).toMatch(/^You kept \d+% of the plan last week; the engine expected about 80%\.$/)
    expect(row.kept.off).toBe(row.kept.actual < .7)
    expect(DRIFT).toEqual({kept: .1, sleep: .5, sleepNights: 3})
  })
  it('what was not logged is said, not guessed', () => {
    setup()
    for (const k of past(7)) { delete state.w[k]; delete state.sleep[k]; delete state.lifts[k]; delete state.log[k] }
    state.done = {}
    const row = Object.fromEntries(driftOf({now: NOW}).rows.map(r => [r.id, r]))
    expect(row.weight).toMatchObject({actual: null, off: false, txt: 'Under 4 weigh-ins in one of the last two weeks, so the weekly change cannot be judged.'})
    expect(row.sleep).toMatchObject({actual: null, off: false, txt: 'Fewer than three nights were logged last week.'})
    expect(row.sessions).toMatchObject({actual: null, off: false, txt: 'No training was logged last week.'})
    expect(row.kept).toMatchObject({actual: null, off: false})
  })
  it('fewer sessions and shorter nights than simulated are drift', () => {
    setup()
    for (const k of past(7)) { delete state.lifts[k]; state.log[k].train = 'rest'; state.sleep[k] = {b: '01:00', w: '07:30'} }
    const row = Object.fromEntries(driftOf({now: NOW}).rows.map(r => [r.id, r]))
    expect(row.sessions).toMatchObject({actual: 0, off: true, txt: 'You logged 0 of 3 planned sessions.'})
    expect(row.sleep).toMatchObject({actual: 6.5, off: true})
  })
})

describe('tradeReview: is the sleep trade holding up?', () => {
  it('no trade: nothing to say', () => {
    setup()
    expect(tradeReview({now: NOW})).toEqual({state: 'none', text: '', since: '', until: '', signals: [], proposal: null})
  })
  it('too early: judged after three days of check-ins', () => {
    traded(2)
    expect(tradeReview({now: NOW})).toMatchObject({state: 'early', since: ago(2), proposal: null, text: 'The sleep trade (6 h 30 a night for the certificate course) is judged after 3 days of check-ins. Keep logging energy and mood.'})
  })
  it('holding up: it says so, and proposes nothing', () => {
    traded(7)
    for (const k of past(6)) Object.assign(state.log[k], {energy: 5, mood: 5})
    const r = tradeReview({now: NOW})
    expect(r).toMatchObject({state: 'holding', since: ago(7), until: '2026-12-10', proposal: null})
    expect(r.signals.map(s => [s.id, s.slipped])).toEqual([['energy', false], ['mood', false], ['train', false]])
    expect(r.text).toMatch(/^The sleep trade is holding up: energy, mood, training are at your usual levels\. It runs until /)
  })
  it('one signal slipping is watched, not acted on', () => {
    traded(7)
    for (const k of past(6)) Object.assign(state.log[k], {energy: 1, mood: 5})
    const r = tradeReview({now: NOW})
    expect(r.state).toBe('holding')
    expect(r.proposal).toBeNull()
    expect(r.text).toMatch(/^The sleep trade is holding up on 2 of 3 signals\. Energy under your usual \d\.\d on the last 3 logged days: one signal is not enough to end it/)
  })
  it('two signals slipping for three days: end it, with two recovery nights', () => {
    const cfg = traded(7)
    for (const k of past(6)) Object.assign(state.log[k], {energy: 1, mood: 1})
    const r = tradeReview({now: NOW})
    expect(r.state).toBe('slipping')
    expect(r.signals.filter(s => s.slipped).map(s => s.id)).toEqual(['energy', 'mood'])
    expect(r.proposal.title).toBe('End the sleep trade and take two recovery nights')
    expect(r.proposal.ops).toEqual([{path: 'sleep.trade', to: null}])
    expect(r.proposal.why).toMatch(/^Since the trade began: energy under your usual \d\.\d on the last 3 logged days; mood under your usual \d\.\d on the last 3 logged days\. Two signals slipping is the sign it costs more than it buys\. This ends it: back to 8 h 00 from tonight, and in bed by 11:00 pm for the first 2 nights\.$/)
    expect(cfg.sleep.bed).toBe('23:30')
    expect(TRADE_REVIEW).toMatchObject({days: 3, signals: 2, nights: 2, recoverBy: 30})
  })
  it('a slip must run three logged days: two low days and a good one are not it', () => {
    traded(7)
    const [d1, d2, d3] = past(3)
    Object.assign(state.log[d1], {energy: 5, mood: 5})
    for (const k of [d2, d3]) Object.assign(state.log[k], {energy: 1, mood: 1})
    expect(tradeReview({now: NOW}).state).toBe('holding')
  })
  it('missed sessions count as a signal', () => {
    traded(7)
    for (const k of past(6)) { delete state.lifts[k]; Object.assign(state.log[k], {train: 'rest', energy: 1, mood: 5}) }
    const r = tradeReview({now: NOW})
    expect(r.signals.find(s => s.id === 'train')).toEqual({id: 'train', t: 'Training', slipped: true, txt: '2 of 2 planned sessions missed'})
    expect(r.state).toBe('slipping')
  })
  it('an extension is offered only when asked, only while it holds, and inside the schema', () => {
    traded(7)
    for (const k of past(6)) Object.assign(state.log[k], {energy: 5, mood: 5})
    const x = tradeExtension({days: 7, now: NOW})
    expect(x.ops).toEqual([{path: 'sleep.trade', to: {...TRADE, until: '2026-12-17'}}])
    expect(x.title).toMatch(/^Run the sleep trade until /)
    expect(tradeExtension({days: 60, now: NOW})).toEqual({error: 'A trade runs 28 days at most. Review it then, and renew it if it held up.'})
    for (const k of past(6)) Object.assign(state.log[k], {energy: 1, mood: 1})
    state.updated++
    expect(tradeExtension({now: NOW})).toEqual({error: 'The trade is not holding up, so it is not extended.'})
    setup()
    expect(tradeExtension({now: NOW})).toEqual({error: 'No sleep trade is running.'})
  })
})

describe('review: the command', () => {
  it('with nothing live it learns and says so', () => {
    seed(threeWeeks())
    const r = review({now: NOW})
    expect(r).toMatchObject({ok: false, text: 'No plan is running yet. Start one from the Mentor first.', filed: [], proposals: []})
    expect(state.engine.model.n).toBe(21)
  })
  it('learns, measures the drift, files what the rules found with its before and after, and records the run', () => {
    setup()
    const r = review({now: NOW})
    expect(r.ok).toBe(true)
    expect(state.engine.model).toMatchObject({n: 21, at: TODAY})
    expect(r.learned[0]).toBe('The engine knows you from 21 days.')
    expect(r.drift.rows.map(x => x.id)).toEqual(['kept', 'weight', 'sleep', 'sessions'])
    expect(r.filed.length).toBe(r.proposals.length)
    expect(r.filed.length).toBeGreaterThan(0)
    expect(r.filed.length).toBeLessThanOrEqual(WEEKLY_MAX)
    for (const id of r.filed) {
      const c = state.engine.changes.find(x => x.id === id)
      expect(c).toMatchObject({source: 'review', status: 'open'})
      expect(c.sim.before).toMatchObject({readiness: expect.any(Number)})
      expect(Array.isArray(c.sim.after.moved)).toBe(true)
    }
    expect(state.engine.runs[state.engine.runs.length - 1]).toMatchObject({kind: 'review', weeks: 12, readiness: r.readiness})
    expect(r.text).toMatch(/^Last week ran off the rehearsal on .*weight change.*\. (One change|\d changes) proposed from your own logs\. Nothing changes until you accept it\./)
    // nothing was applied
    expect(config().food.kcal).toBe(buildConfig(prof(), {now: BUILT}).food.kcal)
  })
  it('the drift is measured against what the engine believed before this week’s logs', () => {
    setup()
    state.done = {}
    for (const k of past(10)) state.done[k] = {wind: 's', dip: 's'}
    const r = review({now: NOW})
    expect(r.drift.rows[0].sim).toBe(.8)                                    // the prior, not the rate just learned
    expect(state.engine.model.adherence.wind).toBe(0)
  })
  it('a second run does not file the same proposal twice', () => {
    setup()
    const first = review({now: NOW}), n = state.engine.changes.length
    const second = review({now: NOW})
    expect(first.filed.length).toBeGreaterThan(0)
    expect(second.filed).toEqual([])
    expect(state.engine.changes.length).toBe(n)
    expect(second.text).toMatch(/Nothing to change this week\./)
  })
  it('at most three are filed: the trade first, then the rules, then the areas’ own; the rest waits', () => {
    traded(7)
    for (const k of past(6)) Object.assign(state.log[k], {energy: 1, mood: 1})
    const mine = [
      {title: 'Ten glasses of water', why: 'From your logs.', ops: [{path: 'food.water', to: 10}]},
      {title: 'Three meals', why: 'From your logs.', ops: [{path: 'food.meals', to: 3}]},
      {title: 'More steps', why: 'From your logs.', ops: [{path: 'train.steps', to: 12000}]},
      {title: 'No ops', ops: []}, null,
    ]
    const r = standIn({id: 'fuel', review: () => mine}, () => review({now: NOW}))
    expect(r.filed).toHaveLength(3)
    expect(r.proposals[0].title).toBe('End the sleep trade and take two recovery nights')
    expect(r.more).toBeGreaterThanOrEqual(1)
    expect(r.text).toMatch(/There is more to look at next week; three at a time is enough\./)
    expect(state.engine.changes.filter(c => c.status === 'open')).toHaveLength(3)
    expect(state.engine.changes.find(c => c.id === r.filed[0]).sim.after.moved.map(m => m.id)).toContain('sleep')
    expect(WEEKLY_MAX).toBe(3)
  })
  it('an area’s review that throws proposes nothing and breaks nothing', () => {
    setup()
    const r = standIn({id: 'fuel', review: () => { throw new Error('x') }}, () => review({now: NOW}))
    expect(r.ok).toBe(true)
  })
})

describe('reviewModel', () => {
  it('not live: only what the engine has learned', () => {
    seed(threeWeeks())
    expect(reviewModel({now: NOW})).toMatchObject({live: false, drift: [], proposals: [], last: null, learned: {known: false}})
  })
  it('live: the drift in plain words, what was learned, the trade, the open proposals; it files nothing', () => {
    setup()
    const before = state.engine.changes.length
    const m = reviewModel({now: NOW})
    expect(m.live).toBe(true)
    expect(m.drift.map(r => r.id)).toEqual(['kept', 'weight', 'sleep', 'sessions'])
    expect(m.summary).toMatch(/^Off the rehearsal on .*weight change/)
    expect(m.trade).toEqual({state: 'none', text: '', signals: []})
    expect([m.proposals, m.last]).toEqual([[], null])
    expect(state.engine.changes.length).toBe(before)
    const r = review({now: NOW}), after = reviewModel({now: NOW})
    expect(after.proposals.map(p => p.id)).toEqual(changesModel().open.map(p => p.id))
    expect(after.proposals.length).toBe(r.filed.length)
    expect(after.last).toMatchObject({readiness: r.readiness})
    expect(after.learned).toMatchObject({known: true, n: 21})
  })
})
