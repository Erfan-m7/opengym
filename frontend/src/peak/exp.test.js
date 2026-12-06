import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, setL, setToast, nums, days } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { LINK_CACHE } from './links.js'
import { adapt } from './adapt.js'
import { dayPlan } from './char.js'
import {
  EXPS, EXP, expEnd, expOn, expActive, applyExp, expAdh, expResult, EXP_STATUS, expDiffTxt, expSuggest, expCardModel,
  actExpStart, actExpStop, actExpClose, actExpKeep
} from './exp.js'

const K = '2026-11-30'
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}
// the last nine days rewritten so every experiment was followed, with long or short nights
function week(level, wake) {
  for (const k of days(K, 9)) {
    setL(k, 'energy', level)
    setL(k, 'mood', level)
    setL(k, 'caf', 1)
    setL(k, 'phone', 1)
    setL(k, 'out', 2)
    setL(k, 'social', 2)
    setL(k, 'drinks', 0)
    if (state.sleep[k]) state.sleep[k] = { b: '22:20', w: wake }
  }
  flush()
}

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  flush()
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('the catalogue', () => {
  it('has six experiments, each judged on one outcome', () => {
    expect(EXPS.map(e => [e.id, e.metric, e.target])).toEqual([
      ['cafnoon', 'sleepH', 1 / 3], ['phoneout', 'sleepH', 1 / 3], ['earlybed', 'energy', .5],
      ['morninglight', 'energy', .5], ['weekdaydry', 'energy', .5], ['inperson', 'mood', .5]
    ])
    expect(EXP.earlybed).toBe(EXPS[2])
    expect(EXP_STATUS.worked).toBe('Worked for you')
  })
})

describe('expEnd, expOn, expActive', () => {
  it('runs for seven days from its start', () => {
    const x = { id: 'cafnoon', start: '2026-11-27' }
    state.exps = [x]
    expect(expEnd(x)).toBe('2026-12-04')
    expect(expOn('2026-11-26')).toBeNull()
    expect(expOn('2026-11-27')).toBe(x)
    expect(expOn('2026-12-03')).toBe(x)
    expect(expOn('2026-12-04')).toBeNull()
    expect(expActive()).toBe(x)
  })

  it('is over once stopped', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-27', stopped: K }]
    expect(expActive()).toBeNull()
  })

  it('has nothing running on a fresh state', () => {
    expect(expActive()).toBeNull()
    expect(expOn(K)).toBeNull()
  })
})

describe('expAdh', () => {
  it('counts the days the change was followed among the days answered', () => {
    expect(expAdh({ id: 'cafnoon', start: '2026-11-22' })).toEqual({ c: 5, n: 7 })
    expect(expAdh({ id: 'phoneout', start: '2026-11-22' })).toEqual({ c: 5, n: 7 })
    // never in bed 15 minutes before the goal
    expect(expAdh({ id: 'earlybed', start: '2026-11-22' })).toEqual({ c: 0, n: 7 })
    // daylight and people are not logged in the fixture
    expect(expAdh({ id: 'morninglight', start: '2026-11-22' })).toEqual({ c: 0, n: 0 })
    expect(expAdh({ id: 'inperson', start: '2026-11-22' })).toEqual({ c: 0, n: 0 })
    // only Monday to Thursday count, all four dry
    expect(expAdh({ id: 'weekdaydry', start: '2026-11-22' })).toEqual({ c: 4, n: 4 })
  })

  it('stops at today for a running experiment', () => {
    expect(expAdh({ id: 'cafnoon', start: '2026-11-27' })).toEqual({ c: 3, n: 3 })
    expect(expAdh({ id: 'phoneout', start: '2026-11-27' })).toEqual({ c: 2, n: 3 })
    // tonight's bedtime is not known yet
    expect(expAdh({ id: 'earlybed', start: '2026-11-27' })).toEqual({ c: 0, n: 2 })
  })
})

describe('expResult', () => {
  it('is running until the week is over', () => {
    const r = expResult({ id: 'cafnoon', start: '2026-11-27' })
    expect(r.status).toBe('running')
    expect(r.diff).toBeNull()
    expect(r.during).toHaveLength(3)
    expect(r.base).toHaveLength(14)
    expect(r.during[0]).toBeCloseTo(7 + 50 / 60)
  })

  it('finds no clear change in an ordinary week', () => {
    const r = expResult({ id: 'cafnoon', start: '2026-11-22' })
    expect(r.status).toBe('nochange')
    expect(r.diff).toBeCloseTo(0.0247253, 6)
    expect(r.during).toHaveLength(7)
    expect(r.base).toHaveLength(13)
    expect(r.adh).toEqual({ c: 5, n: 7 })
  })

  it('does not judge a change that was not followed', () => {
    expect(expResult({ id: 'earlybed', start: '2026-11-22' })).toMatchObject({ status: 'notdone', adh: { c: 0, n: 7 } })
    // seeing people needs at least two days in person
    expect(expResult({ id: 'inperson', start: '2026-11-22' })).toMatchObject({ status: 'notdone', adh: { c: 0, n: 0 } })
    // with no adherence answers at all the others are judged on the outcome alone
    expect(expResult({ id: 'morninglight', start: '2026-11-22' }).status).toBe('nochange')
  })

  it('says it worked when the outcome rose by the target', () => {
    week(5, '07:05')
    const sleep = expResult({ id: 'cafnoon', start: '2026-11-22' })
    expect(sleep.status).toBe('worked')
    expect(sleep.during).toEqual([8.75, 8.75, 8.75, 8.75, 8.75, 8.75, 8.75])
    expect(sleep.diff).toBeCloseTo(0.9294872, 6)
    expect(sleep.adh).toEqual({ c: 7, n: 7 })
    expect(expResult({ id: 'earlybed', start: '2026-11-22' })).toMatchObject({ status: 'worked', adh: { c: 7, n: 7 } })
    expect(expResult({ id: 'earlybed', start: '2026-11-22' }).diff).toBeCloseTo(1.5384615, 6)
    expect(expResult({ id: 'weekdaydry', start: '2026-11-22' })).toMatchObject({ status: 'worked', adh: { c: 4, n: 4 } })
    expect(expResult({ id: 'inperson', start: '2026-11-22' }).diff).toBeCloseTo(1.9230769, 6)
  })

  it('says worse when it fell by the target', () => {
    week(1, '03:05')
    expect(expResult({ id: 'cafnoon', start: '2026-11-22' }).status).toBe('worse')
    expect(expResult({ id: 'cafnoon', start: '2026-11-22' }).diff).toBeCloseTo(-3.0705128, 6)
    const mood = expResult({ id: 'inperson', start: '2026-11-22' })
    expect(mood.status).toBe('worse')
    expect(mood.during).toEqual([1, 1, 1, 1, 1, 1, 1])
    expect(mood.base).toEqual([4, 2, 3, 3, 3, 3, 4, 4, 3, 3, 3, 2, 3])
    expect(mood.diff).toBeCloseTo(-2.0769231, 6)
  })

  it('is unclear when stopped with too few readings', () => {
    expect(expResult({ id: 'cafnoon', start: '2026-11-28', stopped: K })).toMatchObject({ status: 'unclear', diff: null })
  })
})

describe('expDiffTxt', () => {
  it('words sleep in minutes and the rest in points', () => {
    expect(expDiffTxt(EXP.cafnoon, 0.9294871794871815)).toBe('+56 min sleep')
    expect(expDiffTxt(EXP.phoneout, -0.5)).toBe('−30 min sleep')
    expect(expDiffTxt(EXP.earlybed, 0.9294871794871815)).toBe('+0.9 energy')
    expect(expDiffTxt(EXP.inperson, -0.5)).toBe('−0.5 mood')
    expect(expDiffTxt(EXP.inperson, null)).toBe('not enough data yet')
  })
})

describe('expSuggest', () => {
  it('starts with caffeine when energy is fine and nothing was tried', () => {
    const s = expSuggest()
    expect(s.e).toBe(EXP.cafnoon)
    expect(s.why).toBe('Earlier caffeine means more sleep? A week shows if it holds for you.')
  })

  it('skips what was already tried', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-01', closed: true }]
    expect(expSuggest().e.id).toBe('phoneout')
  })

  it('leads with sleep when energy has been low', () => {
    for (const k of days(K, 14)) setL(k, 'energy', 2)
    flush()
    expect(expSuggest().e.id).toBe('earlybed')
  })

  it('has nothing left once every experiment was run', () => {
    state.exps = EXPS.map(e => ({ id: e.id, start: '2026-10-01', closed: true }))
    expect(expSuggest()).toBeNull()
    expect(expCardModel(K)).toBeNull()
  })
})

describe('applyExp', () => {
  it('does nothing without a running experiment', () => {
    const A = { bed: 0, items: {}, add: [], notes: [] }
    applyExp(A, K, nums())
    expect(A).toEqual({ bed: 0, items: {}, add: [], notes: [] })
  })

  it('moves the last coffee to noon', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-29' }]
    const A = { bed: 0, items: { caf: { keep: 1 } }, add: [], notes: [] }
    applyExp(A, K, nums())
    expect(A.items.caf).toEqual({ keep: 1, do: 'Last coffee or energy drink now. Experiment: nothing after noon.', adj: 'Experiment, day 2 of 7: last coffee by noon.' })
    expect(A.cafNoon).toBe(true)
    expect(A.notes).toEqual([{
      area: 'sleep', t: 'Experiment: Last coffee by noon',
      why: 'Earlier caffeine means more sleep? Day 2 of 7. The result compares with your previous two weeks.'
    }])
    expect(dayPlan(nums(), K).items.find(x => x.id === 'caf').m).toBe(720)
  })

  it('brings bed forward half an hour', () => {
    state.exps = [{ id: 'earlybed', start: K }]
    const A = adapt(K, nums())
    expect(A.bed).toBe(-30)
    expect(A.bedWhy).toEqual(["this week's experiment, 30 minutes earlier"])
    expect(A.notes.map(x => x.t)).toEqual(['In bed 10:30 pm tonight', 'Experiment: In bed 30 minutes earlier'])
  })

  it('adds a dry night Monday to Thursday only', () => {
    state.exps = [{ id: 'weekdaydry', start: K }]
    expect(adapt(K, nums()).add).toEqual([{
      id: 'drinks', label: 'No drinks tonight', area: 'limits', off: 660, do: 'Experiment: alcohol-free tonight.',
      why: "Part of this week's experiment.", adj: 'Experiment, day 1 of 7: no alcohol monday to thursday.'
    }])
    expect(adapt(K, nums()).notes[0].area).toBe('limits')
    // Friday keeps its usual drink limit
    expect(adapt('2026-12-04', nums()).add.map(x => x.do)).toEqual(['4 drinks at most tonight, water between each.'])
    // the week after, the plan is back to normal
    expect(adapt('2026-12-07', nums()).notes).toEqual([])
  })

  it('adds a step to see someone', () => {
    state.exps = [{ id: 'inperson', start: '2026-11-29' }]
    const A = adapt(K, nums())
    expect(A.add).toEqual([{
      id: 'social', label: 'See someone in person', area: 'people', off: 600,
      do: 'Experiment: plan a meal, a session or a walk with someone.',
      why: "Part of this week's experiment.", adj: 'Experiment, day 2 of 7: see someone in person 3 times.'
    }])
    expect(A.notes[0].area).toBe('people')
  })
})

describe('expCardModel', () => {
  it('suggests one to try', () => {
    expect(expCardModel(K)).toMatchObject({
      kind: 'suggest', eyebrow: 'Try for 7 days', title: 'Last coffee by noon',
      text: 'Earlier caffeine means more sleep? A week shows if it holds for you.',
      actions: [
        { label: 'Start tomorrow', act: { act: 'expstart', id: 'cafnoon' } },
        { label: 'Start today', act: { act: 'expstart', id: 'cafnoon', now: 1 }, ghost: true }
      ]
    })
  })

  it('shows progress while one runs', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-27' }]
    expect(expCardModel(K)).toMatchObject({
      kind: 'running', day: 4, pct: 57, eyebrow: 'Experiment · day 4 of 7', title: 'Last coffee by noon',
      text: 'Earlier caffeine means more sleep. Measured by your sleep.',
      actions: [{ label: 'Stop early', act: { act: 'expstop' }, ghost: true }]
    })
  })

  it('reports the result once the week is over', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-22' }]
    expect(expCardModel(K)).toMatchObject({
      kind: 'result', status: 'nochange', eyebrow: 'Experiment result', title: 'Last coffee by noon: No clear change',
      text: '+1 min sleep vs your previous two weeks (7 days vs 13). One week is a hint, not proof.',
      actions: [{ label: 'Close', act: { act: 'expclose' }, ghost: true }]
    })
    week(5, '07:05')
    expect(expCardModel(K)).toMatchObject({
      status: 'worked', title: 'Last coffee by noon: Worked for you',
      text: '+56 min sleep vs your previous two weeks (7 days vs 13). One week is a hint, not proof.',
      actions: [{ label: 'Keep it as a rule', act: { act: 'expkeep' } }, { label: 'Not now', act: { act: 'expclose' }, ghost: true }]
    })
  })

  it('explains a week that was not followed or has too little data', () => {
    state.exps = [{ id: 'earlybed', start: '2026-11-22' }]
    expect(expCardModel(K)).toMatchObject({
      status: 'notdone', title: 'In bed 30 minutes earlier: Not followed',
      text: "You followed it on 0 of 7 days, so this can't tell whether it works. Try it again when the week suits."
    })
    state.exps = [{ id: 'cafnoon', start: '2026-11-28', stopped: K }]
    expect(expCardModel(K)).toMatchObject({
      status: 'unclear', title: 'Last coffee by noon: Not enough data',
      text: 'Too few readings to tell. Log energy, mood and sleep for a fair test.'
    })
  })
})

describe('actions', () => {
  it('starts tomorrow, or today', () => {
    expect(actExpStart('cafnoon')).toEqual({ ok: true })
    expect(state.exps).toEqual([{ id: 'cafnoon', start: '2026-12-01' }])
    // it has not begun yet, but it is queued: a second one must not pile up behind it
    expect(expActive()).toBeNull()
    expect(actExpStart('phoneout', 1)).toEqual({ error: 'Finish the running experiment first' })
    expect(state.exps).toHaveLength(1)
    actExpStop()
    expect(actExpStart('phoneout', 1)).toEqual({ ok: true })
    expect(expActive()).toEqual({ id: 'phoneout', start: K })
    expect(toasts).toEqual(['Experiment starts tomorrow', 'Finish the running experiment first', 'Experiment stopped', "Experiment started. Today's plan changed."])
  })

  it('runs one at a time', () => {
    actExpStart('phoneout', 1)
    expect(actExpStart('earlybed', 1)).toEqual({ error: 'Finish the running experiment first' })
    expect(state.exps).toHaveLength(1)
    expect(toasts[1]).toBe('Finish the running experiment first')
  })

  it('stops the first open one and closes the latest', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-12-01' }, { id: 'phoneout', start: K }]
    actExpStop()
    expect(state.exps).toEqual([{ id: 'cafnoon', start: '2026-12-01', stopped: K }, { id: 'phoneout', start: K }])
    actExpClose()
    expect(state.exps[1]).toEqual({ id: 'phoneout', start: K, closed: true })
    expect(toasts).toEqual(['Experiment stopped'])
  })

  it('keeps a result as a rule, once', () => {
    state.exps = [{ id: 'cafnoon', start: '2026-11-22' }]
    actExpKeep()
    expect(state.exps).toEqual([{ id: 'cafnoon', start: '2026-11-22', closed: true, kept: true }])
    expect(state.char.wont[0]).toEqual({ t: 'No caffeine after noon.', m: 'caf', own: 1 })
    expect(state.char.wont).toHaveLength(9)
    expect(state.char.rules).toHaveLength(8)
    expect(toasts).toEqual(['Added to his rules'])

    // the same line is not added twice; a "rules" kind goes to his rules
    state.exps.push({ id: 'cafnoon', start: '2026-11-23' }, { id: 'earlybed', start: '2026-11-23' })
    actExpKeep()
    expect(state.char.rules[0]).toEqual({ t: 'In bed 30 minutes earlier.', m: 'bed', own: 1 })
    actExpKeep()
    expect(state.char.wont).toHaveLength(9)
    expect(state.char.rules).toHaveLength(9)
  })
})
