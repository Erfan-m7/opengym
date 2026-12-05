import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, nums } from './store.js'
import { STATS, LIFT_ALIAS, splitBody, liftGoal, bedChartModel, strengthChartModel, ifThenModel, rangeBarModel, flowMapModel } from './vis.js'
import { threeWeeks, seed } from './testing/fixture.js'

// Expected values were read from the prototype (part_vis.js) with the same fixture on the same date.
const TODAY = '2026-11-30'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12, 0, 0))
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

describe('tables', () => {
  it('STATS has four facts for seven areas', () => {
    expect(Object.keys(STATS)).toEqual(['sleep', 'train', 'fuel', 'focus', 'mood', 'limits', 'looks'])
    for (const rows of Object.values(STATS)) {
      expect(rows).toHaveLength(4)
      for (const r of rows) expect(r).toHaveLength(3)
    }
    expect(STATS.fuel[0]).toEqual(['{p}', 'g', 'protein a day, 1.6 g per kg'])
  })
  it('LIFT_ALIAS names 14 exercises', () => {
    expect(LIFT_ALIAS).toHaveLength(14)
  })
})

describe('splitBody', () => {
  it('splits off the last sentence as the thing to do', () => {
    expect(splitBody('Two weeks at 6 hours impaired thinking. People barely felt it. Move lights-out 20 minutes earlier this week.'))
      .toEqual(['Two weeks at 6 hours impaired thinking. People barely felt it.', 'Move lights-out 20 minutes earlier this week.'])
    expect(splitBody("It costs 45 minutes. Make tomorrow's last cup by 2:00 pm.")).toEqual(['It costs 45 minutes.', "Make tomorrow's last cup by 2:00 pm."])
  })
  it('keeps a single sentence whole', () => {
    expect(splitBody('One sentence only.')).toEqual(['', 'One sentence only.'])
    expect(splitBody('Quitline is free on 13 7848.')).toEqual(['', 'Quitline is free on 13 7848.'])
  })
})

describe('liftGoal', () => {
  const goal = g => { state.goal = g; return liftGoal() }
  const bench = {k: '2026-11-27', ex: 'Bench press', kg: 45, reps: 8, sets: 3}

  it('tracks a weight goal against the best estimated strength', () => {
    expect(liftGoal()).toEqual({p: 0.75, best: bench, ex: 'Bench press'})   // "Bench 60 kg for 8 by March"
    expect(goal('Bench 45 kg for 8')).toEqual({p: 1, best: bench, ex: 'Bench press'})
    const sq = goal('Squat 100kg x 5')
    expect(sq.ex).toBe('Back squat')
    expect(sq.p).toBeCloseTo(0.7057142857142856, 10)
    expect(sq.best).toEqual({k: '2026-11-27', ex: 'Back squat', kg: 65, reps: 8, sets: 3})
  })
  it('tracks a bodyweight rep goal', () => {
    const g = goal('Pull-up 12 reps')
    expect(g.ex).toBe('Pull-up')
    expect(g.p).toBeCloseTo(8 / 12, 10)
    expect(g.best).toEqual({k: '2026-11-27', ex: 'Pull-up', kg: 0, reps: 8, sets: 3})
  })
  it('says what is missing', () => {
    expect(goal('')).toBeNull()
    expect(goal('get strong')).toEqual({miss: 'Name the lift in your goal (bench, squat, deadlift, row, pull-up, overhead press) to track it.'})
    expect(goal('pullups')).toEqual({miss: 'Add reps to track it, e.g. “Pull-up 12 reps”.'})
    expect(goal('bench')).toEqual({miss: 'Add a weight and reps to track it, e.g. “Bench press 60 kg for 8”.'})
    expect(goal('Goblet squat 30 kg for 10')).toEqual({miss: 'Log a goblet squat session to start tracking this goal.'})
    expect(goal('Deadlift 100 kg for 5')).toEqual({miss: 'Log a deadlift session to start tracking this goal.'})
    expect(goal('overhead press 40 kg for 8')).toEqual({miss: 'Log an overhead press session to start tracking this goal.'})
    expect(goal('weighted pull-up 10 kg for 5')).toEqual({miss: 'Log a pull-up session to start tracking this goal.'})
  })
})

describe('bedChartModel', () => {
  it('places 14 nights against the planned bedtime', () => {
    const m = bedChartModel(TODAY, nums())
    expect(m.ks[0]).toBe('2026-11-17')
    expect(m.ks[13]).toBe(TODAY)
    expect(m.pts).toEqual([15, 50, 15, 15, 130, 130, 15, 15, 15, 50, 15, 130, 130, null])
    expect([m.got, m.on]).toEqual([13, 7])
    expect([m.winBottom, m.winHeight]).toEqual([40, 20])
    expect(m.axis).toEqual(['8:30 pm', '11 pm', '1:30 am'])
    expect(m.bedTxt).toBe('11:00 pm')
    expect(m.y(15)).toBeCloseTo(55, 10)
    expect(m.y(130)).toBeCloseTo(93.3333, 3)
    expect(m.y(999)).toBe(100)
    expect(m.y(-999)).toBe(0)
  })
  it('asks for more nights below three', () => {
    for (const k of Object.keys(state.sleep)) if (k < '2026-11-28') delete state.sleep[k]
    expect(bedChartModel(TODAY, nums())).toEqual({got: 2, need: 1})
  })
})

describe('strengthChartModel', () => {
  it('gives one row per slot with two or more sessions', () => {
    const m = strengthChartModel(TODAY)
    expect(m.k0).toBe('2026-11-09')
    expect(m.rows.map(r => [r.id, r.name, r.d, r.h.length, r.from])).toEqual([
      ['squat', 'Back squat', 18, 9, '2026-11-09'], ['push', 'Bench press', 0, 9, '2026-11-09'], ['pull', 'Pull-up', 33, 9, '2026-11-09']])
    expect(m.rows[0].v[0]).toBeCloseTo(55 * (1 + 8 / 30), 10)
    expect(m.rows[2].v).toEqual([6, 6, 6, 7, 7, 7, 8, 8, 8])
  })
  it('only looks back 84 days, and is null without history', () => {
    expect(strengthChartModel('2027-02-17').rows.map(r => r.h.length)).toEqual([2, 2, 2])   // from 2026-11-25 on
    expect(strengthChartModel('2027-02-20')).toBeNull()                                     // from 2026-11-28 on
    state.lifts = {}
    expect(strengthChartModel(TODAY)).toBeNull()
  })
})

describe('ifThenModel', () => {
  it('reads "If X, then Y"', () => {
    expect(ifThenModel('If it is 10:30 pm, then my phone goes on the charger outside the bedroom')).toEqual({when: '10:30 pm', then: 'Phone goes on the charger outside the bedroom'})
    expect(ifThenModel('If I sit down to a meal, then it has a palm-sized protein food on the plate.')).toEqual({when: 'I sit down to a meal', then: 'It has a palm-sized protein food on the plate'})
    expect(ifThenModel('if stress is high, then I do 5 minutes of slow breathing before bed')).toEqual({when: 'stress is high', then: 'Do 5 minutes of slow breathing before bed'})
  })
  it('is null for free text', () => {
    expect(ifThenModel('Just do it')).toBeNull()
    expect(ifThenModel(undefined)).toBeNull()
  })
})

describe('rangeBarModel', () => {
  it('scales the value and the band with a quarter of padding', () => {
    expect(rangeBarModel('70 kg', '71', '73.5')).toEqual({left: 35.7, width: 83.3 - 35.7, now: 16.7})
    expect(rangeBarModel('7.8 h', '7.9', '8.4')).toEqual({left: 27.8, width: 83.3 - 27.8, now: 16.7})
  })
  it('keeps a visible band when the numbers are equal, and gives up on text', () => {
    expect(rangeBarModel('5', '5', '5')).toEqual({left: 50, width: 2, now: 50})
    expect(rangeBarModel('x', '1', '2')).toBeNull()
  })
})

describe('flowMapModel', () => {
  it('lays nodes on an ellipse and curves an arrow per effect', () => {
    const m = flowMapModel([{from: 'Sleep', to: 'Energy'}, {from: 'Drinks', to: 'Sleep'}])
    expect([m.W, m.H]).toEqual([320, 220])
    expect(m.nodes.map(n => [n.name, +n.x.toFixed(1), +n.y.toFixed(1)])).toEqual([['Sleep', 160, 32], ['Energy', 257.9, 149], ['Drinks', 62.1, 149]])
    expect(m.paths).toEqual(['M179.3 55.0 Q187.9 108.1 238.7 126.0', 'M81.3 126.0 Q132.1 108.1 140.7 55.0'])
    expect(m.label).toBe('Sleep affects Energy; Drinks affects Sleep')
  })
  it('needs two nodes, caps at eight and trims long names', () => {
    expect(flowMapModel([{from: 'A', to: 'A'}])).toBeNull()
    expect(flowMapModel([])).toBeNull()
    const many = Array.from({length: 10}, (_, i) => ({from: 'Node number ' + i + ' is long', to: 'Hub'}))
    const m = flowMapModel(many)
    expect(m.nodes).toHaveLength(8)
    expect(m.nodes[0].label).toBe('Node number 0')
    expect(m.paths).toHaveLength(7)   // only edges whose both ends made the cut
  })
})
