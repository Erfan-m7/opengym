import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { weeklyRules, WEEKLY_MAX, KCAL_STEP, READ_STEP } from './review.js'
import { buildPlan } from './plan.js'
import { setPath, checkChanges, PLAN_PATHS } from './config.js'
import { normProfile } from './person.js'
import { state, exportState, trainDays } from '../store.js'
import { days } from '../util.js'
import { threeWeeks, seed } from '../testing/fixture.js'

// Monday. The fixture then covers Mon 9 Nov to Sun 29 Nov 2026: lifting Mon, Wed and Fri, weight
// drifting up about 0.2 kg a week, weekday bedtimes 23:15 or 23:50, weekend bedtimes 01:10.
const NOW = new Date(2026, 10, 30, 12, 0, 0)
const TODAY = '2026-11-30'
const BUILT = new Date(2026, 10, 9, 12)       // three weeks ago

const prof = (o = {}) => normProfile({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, mind: {read: 0}, ...o})

// seed the fixture with a profile and the plan the planner built for it three weeks ago
function setup(profile, {built = BUILT, edit} = {}) {
  const s = seed(threeWeeks())
  const plan = buildPlan(profile, {now: built})
  if (edit) edit(plan)
  s.engine = {v: 1, person: profile, status: 'live', config: plan, draft: null, changes: [], runs: []}
  return plan
}
// weigh-ins for the last 21 days from a function of "days ago"
function weights(fn) {
  days(TODAY, 22).slice(1).forEach((k, i) => { state.w[k] = +fn(i + 1).toFixed(2) })
}
const run = () => weeklyRules({now: NOW})
const titles = r => r.proposals.map(p => p.title)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('weeklyRules: when there is nothing to go on', () => {
  it('no plan yet', () => {
    seed(threeWeeks())
    expect(run()).toEqual({text: 'No plan yet. Build one first; the weekly re-plan starts after a week of logs.', proposals: []})
    state.engine = {person: prof(), status: 'default', config: null}
    expect(run().proposals).toEqual([])
    state.engine = {person: {body: {}}, status: 'live', config: buildPlan(prof(), {now: BUILT})}
    expect(run().text).toMatch(/^No plan yet/)
    delete state.engine
    expect(run().proposals).toEqual([])
  })
  it('a plan under a week old waits', () => {
    setup(prof(), {built: new Date(2026, 10, 24, 12)})
    expect(run()).toEqual({text: 'Your plan is under a week old. The first re-plan needs a week of logs.', proposals: []})
  })
  it('a plan that holds: no proposals, and it says so', () => {
    setup(prof({objectives: ['strength']}))
    expect(run()).toEqual({text: 'Nothing to change this week. The plan holds.', proposals: []})
  })
  it('asks for weigh-ins when calories cannot be judged', () => {
    setup(prof())
    for (const k of Object.keys(state.w)) delete state.w[k]
    expect(run()).toEqual({text: 'Nothing to change this week. The plan holds. Weigh in 4 mornings a week and the plan can adjust your calories from the weekly average.', proposals: []})
  })
  it('changes nothing in the state', () => {
    setup(prof({training: {daysPerWeek: 6}, sleep: {wake: '06:30'}}))
    const before = JSON.stringify(exportState())
    expect(run().proposals.length).toBeGreaterThan(0)
    expect(JSON.stringify(exportState())).toBe(before)
  })
})

describe('weeklyRules: calories', () => {
  it('leaning out and the average flat for two weeks: 120 kcal lower at a steady pace', () => {
    const plan = setup(prof())
    expect(plan.food).toMatchObject({mode: 'cut', kcal: 2030})
    const r = run()
    expect(r.proposals).toEqual([{
      title: 'Eat 120 kcal less',
      why: 'Your weekly average went from 70.5 to 70.9 kg over two weeks with the target at 2,030 kcal, so the estimate of what you use was probably a little high. 1,910 kcal is a small step and stays at or above your floor of 1,720 kcal.',
      ops: [{path: 'food.kcal', to: 1910}],
    }])
    expect(r.text).toBe('One change to consider, from your own logs. Nothing changes until you accept it.')
  })
  it('the step follows the pace: 100, 120 or 150 kcal', () => {
    expect(KCAL_STEP).toEqual({gentle: 100, steady: 120, hard: 150})
    setup(prof({pace: 'gentle'}))
    expect(run().proposals[0]).toMatchObject({title: 'Eat 100 kcal less', ops: [{path: 'food.kcal', to: 1960}]})
    // hard: 2,010 kcal against a need of 2,503. 150 lower would be more than 25% under (1,877), so the step shrinks to 130
    setup(prof({pace: 'hard'}))
    expect(run().proposals[0]).toMatchObject({title: 'Eat 130 kcal less', ops: [{path: 'food.kcal', to: 1880}]})
    // a heavier man has the room for the whole step: need 2,984 (2,051 × 1.455), target 2,390
    setup(prof({pace: 'hard', body: {age: 22, sex: 'm', cm: 185, kg: 100}}))
    weights(() => 100)
    expect(run().proposals[0]).toMatchObject({title: 'Eat 150 kcal less', ops: [{path: 'food.kcal', to: 2240}]})
  })
  it('takes a smaller step rather than break a guardrail, and never goes under the floor', () => {
    // 1,900 is already 22.8% under need: 25% under is 1,845, so 50 kcal is the most that passes
    setup(prof(), {edit: p => setPath(p, 'food.kcal', 1900)})
    expect(run().proposals[0]).toMatchObject({title: 'Eat 50 kcal less', ops: [{path: 'food.kcal', to: 1850}]})
    // at the floor: steps instead of food
    const small = prof({body: {age: 60, sex: 'f', cm: 150, kg: 45}, training: {daysPerWeek: 2}, pace: 'hard'})
    const plan = setup(small)
    expect(plan.food.kcal).toBe(1200)
    weights(() => 45)
    expect(run().proposals).toEqual([{
      title: 'Walk 11,000 steps a day',
      why: 'Your weekly average went from 45.0 to 45.0 kg over two weeks. Your calories are already at the floor of 1,200 kcal, and the plan never goes below it, so it adds 1,000 steps a day instead of taking food away.',
      ops: [{path: 'train.steps', to: 11000}],
    }])
  })
  it('does not suggest eating less while the safety alert is up', () => {
    setup(prof())
    for (const k of days(TODAY, 4).slice(1)) state.log[k].mood = 1          // three very low days: core.js safety() alerts
    expect(run()).toEqual({text: 'Nothing to change this week. The plan holds. Your check-ins show a hard stretch, so nothing here asks you to eat less. Look after that first.', proposals: []})
    setup(prof())
    state.log['2026-11-29'].risk = 1
    expect(run().proposals).toEqual([])
    // eating more is still offered
    setup(prof())
    weights(i => 70 + i * .13)
    state.log['2026-11-29'].risk = 1
    expect(titles(run())).toEqual(['Eat 120 kcal more'])
  })
  it('leaning out and still losing: no change', () => {
    setup(prof())
    weights(i => 70 + i * .04)            // 0.28 kg a week
    expect(run()).toEqual({text: 'Nothing to change this week. The plan holds.', proposals: []})
  })
  it('leaning out and losing faster than 1% of body weight a week: more calories', () => {
    setup(prof())
    weights(i => 70 + i * .13)            // the weekly averages fall 0.88 kg a week
    expect(run().proposals).toEqual([{
      title: 'Eat 120 kcal more',
      why: 'Your weekly average went from 72.2 to 70.5 kg over two weeks: about 0.88 kg a week, faster than the 0.70 kg (1% of body weight) the plan allows. Losing faster than that tends to cost muscle and is hard to keep up. 2,150 kcal should slow it.',
      ops: [{path: 'food.kcal', to: 2150}],
    }])
  })
  it('building and the average flat: 120 kcal higher, inside the surplus cap', () => {
    const B = prof({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle']})
    setup(B)
    weights(() => 60)
    expect(run().proposals).toEqual([{
      title: 'Eat 120 kcal more',
      why: 'Your weekly average went from 60.0 to 60.0 kg over two weeks with the target at 1,950 kcal. For someone trying to build, under-eating is the likeliest reason. 2,070 kcal is a small step; judge it by the next two weekly averages.',
      ops: [{path: 'food.kcal', to: 2070}],
    }])
    // 15% over 1,822 is 2,095: from 2,070 there is no step of 50 or more left
    setup(B, {edit: p => setPath(p, 'food.kcal', 2070)})
    weights(() => 60)
    expect(run().proposals).toEqual([])
    // from 2,020 the step shrinks to 70
    setup(B, {edit: p => setPath(p, 'food.kcal', 2020)})
    weights(() => 60)
    expect(run().proposals[0]).toMatchObject({title: 'Eat 70 kcal more', ops: [{path: 'food.kcal', to: 2090}]})
  })
  it('building and gaining: no change', () => {
    setup(prof({objectives: ['muscle']}))  // the fixture gains about 0.2 kg a week
    expect(run().proposals).toEqual([])
  })
  it('needs 4 weigh-ins in each of the last three weeks, and a plan two weeks old', () => {
    setup(prof())
    for (const k of days('2026-11-16', 7).slice(0, 4)) delete state.w[k]
    expect(run().proposals).toEqual([])
    setup(prof(), {built: new Date(2026, 10, 20, 12)})
    expect(run().proposals).toEqual([])
  })
  it('maintaining: calories are left alone whatever the scale does', () => {
    setup(prof({objectives: ['strength']}))
    weights(i => 70 + i * .2)
    expect(run().proposals).toEqual([])
  })
})

describe('weeklyRules: training days', () => {
  it('under half the planned sessions in two weeks: one day fewer and the split that fits', () => {
    const p6 = prof({objectives: ['strength'], training: {daysPerWeek: 6}})
    setup(p6)
    expect(trainDays(TODAY, 'lift', 14)).toEqual({c: 5, n: 13})
    expect(run().proposals).toEqual([{
      title: 'Train 5 days a week, not 6',
      why: 'You logged 5 of 12 planned sessions in the last 2 weeks. A plan you keep does more than one you miss, so this drops Saturday and uses upper / lower plus a fifth day. Add the day back once these hold.',
      ops: [{path: 'train.days', to: [1, 2, 3, 4, 5]}, {path: 'train.split', to: 'ulf5'}],
    }])
  })
  it('drops the planned day that was trained least', () => {
    setup(prof({objectives: ['strength'], training: {daysPerWeek: 4, days: [1, 2, 3, 5]}}))
    for (const k of ['2026-11-18', '2026-11-20', '2026-11-25', '2026-11-27']) {   // the last two Wednesdays and Fridays missed
      delete state.lifts[k]
      state.log[k].train = 'rest'
    }
    const r = run()
    expect(titles(r)).toEqual(['Train 3 days a week, not 4'])
    expect(r.proposals[0].why).toMatch(/^You logged 1 of 8 planned sessions in the last 2 weeks\..* drops Tuesday and uses full body, 3 days\./)
    expect(r.proposals[0].ops).toEqual([{path: 'train.days', to: [1, 3, 5]}, {path: 'train.split', to: 'full3'}])
  })
  it('half or more is not under half', () => {
    setup(prof({objectives: ['strength'], training: {daysPerWeek: 5}}))        // 5 of 10
    expect(run().proposals).toEqual([])
    setup(prof({objectives: ['strength']}))                                      // 5 of 6
    expect(run().proposals).toEqual([])
  })
  it('does not go under two days, and does not guess from days with no answer', () => {
    setup(prof({objectives: ['strength'], training: {daysPerWeek: 2}}))
    for (const k of Object.keys(state.lifts)) { delete state.lifts[k]; state.log[k].train = 'rest' }
    expect(run().proposals).toEqual([])
    setup(prof({objectives: ['strength'], training: {daysPerWeek: 6}}))
    for (const k of Object.keys(state.log)) delete state.log[k].train
    for (const k of Object.keys(state.lifts)) delete state.lifts[k]
    expect(trainDays(TODAY, 'lift', 14)).toEqual({c: 0, n: 0})
    expect(run().proposals).toEqual([])
  })
  it('waits until the plan is two weeks old', () => {
    setup(prof({objectives: ['strength'], training: {daysPerWeek: 6}}), {built: new Date(2026, 10, 20, 12)})
    expect(run().proposals).toEqual([])
  })
})

describe('weeklyRules: bedtime', () => {
  it('late on most nights: a later bedtime, half an hour ahead of where the nights really are', () => {
    // fixed wake 06:30 puts bed at 22:30; the last six logged nights were 45 to 160 minutes late
    const plan = setup(prof({objectives: ['strength'], sleep: {wake: '06:30'}}))
    expect(plan.sleep).toMatchObject({wake: '06:30', bed: '22:30'})
    expect(run().proposals).toEqual([{
      title: 'Bed at 11:00 pm, not 10:30 pm',
      why: 'You were in bed more than 30 minutes after 10:30 pm on 6 of the last 6 nights, by about 63 minutes. 11:00 pm is closer to what you do now and still earlier than most of those nights. Once it holds, move it back 15 minutes at a time.',
      ops: [{path: 'sleep.bed', to: '23:00'}],
    }])
  })
  it('late on two nights of six is not most nights', () => {
    const plan = setup(prof({objectives: ['strength']}))        // bed 23:30: only the weekend is late
    expect(plan.sleep.bed).toBe('23:30')
    expect(run().proposals).toEqual([])
  })
  it('never leaves under 7 hours in bed', () => {
    setup(prof({objectives: ['strength'], sleep: {wake: '06:30', hours: 7}}))      // bed 23:30 already 7 hours
    for (const k of Object.keys(state.sleep)) state.sleep[k].b = '01:00'
    expect(run().proposals).toEqual([])
    setup(prof({objectives: ['strength'], sleep: {wake: '06:30', hours: 7.5}}))    // bed 23:00: room for 30 minutes
    for (const k of Object.keys(state.sleep)) state.sleep[k].b = '01:00'
    expect(run().proposals[0]).toMatchObject({title: 'Bed at 11:30 pm, not 11:00 pm', ops: [{path: 'sleep.bed', to: '23:30'}]})
  })
  it('needs five logged nights in the last seven', () => {
    setup(prof({objectives: ['strength'], sleep: {wake: '06:30'}}))
    delete state.sleep['2026-11-29']
    delete state.sleep['2026-11-28']
    expect(run().proposals).toEqual([])
  })
  it('runs from the first week of the plan', () => {
    setup(prof({objectives: ['strength'], sleep: {wake: '06:30'}}), {built: new Date(2026, 10, 23, 12)})
    expect(titles(run())).toEqual(['Bed at 11:00 pm, not 10:30 pm'])
  })
})

describe('weeklyRules: reading', () => {
  const reader = o => prof({objectives: ['mind'], mind: {read: 20, readAt: 'evening'}, ...o})
  const tick = (n, extra = {}) => { state.done = {}; days(TODAY, 8).slice(1, n + 1).forEach(k => { state.done[k] = {wind: 'd', ...extra} }) }
  it('not ticked once in a week of using the app: a block half as long, ending when it did', () => {
    const plan = setup(reader())
    expect(plan.day.read).toEqual({at: '22:10', minutes: 20})
    tick(5)
    expect(run().proposals).toEqual([{
      title: 'Read for 10 minutes, not 20',
      why: 'The reading block was not ticked once in the last 7 days, on 5 days you used the app. 10 minutes is easier to start. Lengthen it again once it is a habit.',
      ops: [{path: 'day.read', to: {at: '22:20', minutes: 10}}],
    }])
  })
  it('a morning block keeps its start', () => {
    setup(reader({mind: {read: 45, readAt: 'morning'}}))
    tick(7)
    expect(run().proposals[0]).toMatchObject({title: 'Read for 25 minutes, not 45', ops: [{path: 'day.read', to: {at: '08:00', minutes: 25}}]})
  })
  it('one tick in the week is enough to leave it alone', () => {
    setup(reader())
    tick(6)
    state.done['2026-11-26'][READ_STEP] = 'd'
    expect(run().proposals).toEqual([])
  })
  it('needs four days of using the app, a block over 10 minutes, and a block at all', () => {
    setup(reader())
    tick(3)
    expect(run().proposals).toEqual([])
    state.done = undefined
    expect(run().proposals).toEqual([])
    setup(reader({mind: {read: 10, readAt: 'evening'}}))
    tick(7)
    expect(run().proposals).toEqual([])
    setup(reader({mind: {read: 0}}))
    tick(7)
    expect(run().proposals).toEqual([])
  })
  it('a skipped mark is not a tick', () => {
    setup(reader())
    tick(7, {[READ_STEP]: 's'})
    expect(titles(run())).toEqual(['Read for 10 minutes, not 20'])
  })
})

describe('weeklyRules: at most three, all of them valid', () => {
  it('offers three and says there is more', () => {
    // six planned days, bed at 22:30, leaning out with a flat average, reading never ticked
    const profile = prof({training: {daysPerWeek: 6}, sleep: {wake: '06:30'}, mind: {read: 30, readAt: 'bed'}})
    const plan = setup(profile)
    days(TODAY, 8).slice(1).forEach(k => { state.done[k] = {wake: 'd'} })
    const r = run()
    expect(WEEKLY_MAX).toBe(3)
    expect(titles(r)).toEqual(['Train 5 days a week, not 6', 'Bed at 11:00 pm, not 10:30 pm', 'Eat 120 kcal less'])
    expect(r.text).toBe('3 changes to consider, from your own logs. Nothing changes until you accept it. There is more to look at next week; three at a time is enough.')
    for (const p of r.proposals) {
      expect(Object.keys(p)).toEqual(['title', 'why', 'ops'])
      expect(p.title.length).toBeLessThanOrEqual(120)
      expect(p.why.length).toBeLessThanOrEqual(400)
      expect(p.why).toMatch(/\d/)                                   // names the data it used
      expect(p.why).not.toMatch(/[!<>]|undefined|NaN/)
      const c = checkChanges(p.ops, plan, profile)
      expect(c.ok).toBe(true)
      expect(c.changes).toEqual(p.ops)
      for (const ch of p.ops) expect(PLAN_PATHS).toHaveProperty([ch.path])
    }
  })
  it('a faster loss than the cap comes first', () => {
    setup(prof({training: {daysPerWeek: 6}, sleep: {wake: '06:30'}}))
    weights(i => 70 + i * .13)
    expect(titles(run())).toEqual(['Eat 120 kcal more', 'Train 5 days a week, not 6', 'Bed at 11:00 pm, not 10:30 pm'])
  })
  it('reads a stored plan through the planner’s checks', () => {
    setup(prof(), {edit: p => { p.food.kcal = 900; p.food.need = 1 }})     // not a number the planner would allow
    const r = run()
    expect(r.proposals).toEqual([{title: 'Eat 120 kcal less', why: expect.stringContaining('2,030 kcal'), ops: [{path: 'food.kcal', to: 1910}]}])
  })
})
