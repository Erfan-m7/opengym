import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, setL, setToast, L, days } from './core.js'
import { threeWeeks, seed } from './testing/fixture.js'
import { CAP_CACHE } from './cap.js'
import { WATER_ML, waterTarget, waterPace, waterStripModel, waterAct, actWater, waterRule, waterParse } from './water.js'

const K = '2026-11-30', SUN = '2026-11-29'
const at = (h, m = 0, day = 30) => vi.setSystemTime(new Date(2026, 10, day, h, m))

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  at(12)
  seed(threeWeeks())
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('waterTarget', () => {
  it('is 30 ml per kg in 250 ml glasses, plus training and last night’s drinks', () => {
    expect(WATER_ML).toBe(250)
    // 70.9 kg -> 9 glasses; Monday is a training day (+2)
    expect(waterTarget(K)).toBe(11)
    // Sunday rest, after 3 drinks on Saturday (+1)
    expect(waterTarget(SUN)).toBe(10)
    // Saturday sport (+2), after 6 drinks on Friday (+1)
    expect(waterTarget('2026-11-28')).toBe(12)
    expect(waterTarget('2026-11-26')).toBe(9)
    expect(waterTarget('2026-12-01')).toBe(9)
  })

  it('follows what was logged over what was planned', () => {
    setL(K, 'train', 'rest')
    expect(waterTarget(K)).toBe(9)
    setL('2026-12-01', 'train', 'cardio')
    expect(waterTarget('2026-12-01')).toBe(11)
  })

  it('drops the training glasses from a day whose session was moved away', () => {
    state.moved = { [K]: 1 }
    expect(waterTarget(K)).toBe(9)
  })

  it('stays between 6 and 14 glasses', () => {
    state.w = {}
    state.profile.kg = 120
    expect(waterTarget(K)).toBe(14)
    state.profile.kg = 40
    expect(waterTarget(K)).toBe(7)
    setL(K, 'train', 'rest')
    expect(waterTarget(K)).toBe(6)
  })
})

describe('waterPace', () => {
  it('rises evenly from wake-up to an hour before bed on the live day', () => {
    expect(waterPace(K)).toEqual({ t: 11, c: 0, exp: 3, behind: 3 })
    at(15)
    expect(waterPace(K)).toEqual({ t: 11, c: 0, exp: 5, behind: 5 })
    at(22)
    expect(waterPace(K)).toEqual({ t: 11, c: 0, exp: 11, behind: 11 })
  })

  it('expects everything outside the waking span', () => {
    at(5)
    expect(waterPace(K)).toEqual({ t: 11, c: 0, exp: 11, behind: 11 })
    // 3 am on Tuesday still belongs to Monday
    at(3, 0, 31)
    expect(waterPace(K)).toEqual({ t: 11, c: 0, exp: 11, behind: 11 })
  })

  it('counts what was drunk', () => {
    at(15)
    setL(K, 'water', 4)
    expect(waterPace(K)).toEqual({ t: 11, c: 4, exp: 5, behind: 1 })
    setL(K, 'water', 12)
    expect(waterPace(K)).toEqual({ t: 11, c: 12, exp: 5, behind: 0 })
  })

  it('expects the full target on any other day', () => {
    expect(waterPace(SUN)).toEqual({ t: 10, c: 0, exp: 10, behind: 10 })
    setL(SUN, 'water', 7)
    expect(waterPace(SUN)).toEqual({ t: 10, c: 7, exp: 10, behind: 3 })
  })

  it('falls back to a 7 am wake-up when none is set', () => {
    at(15)
    state.profile.wake = ''
    expect(waterPace(K).exp).toBe(5)
  })
})

describe('waterStripModel', () => {
  it('has one segment per glass of the target', () => {
    const m = waterStripModel(K)
    expect(m).toMatchObject({ k: K, t: 11, c: 0, exp: 3, behind: 3, status: '3 behind. Have one now', behindCls: true, canMinus: false })
    expect(m.aria).toBe('0 of 11 glasses; 3 expected by now')
    expect(m.segs).toEqual(['wp', 'wp', 'wp', '', '', '', '', '', '', '', ''])
  })

  it('words the status by how far behind', () => {
    setL(K, 'water', 2)
    expect(waterStripModel(K)).toMatchObject({ status: '1 behind', behindCls: false, canMinus: true })
    expect(waterStripModel(K).segs.slice(0, 4)).toEqual(['wf', 'wf', 'wp', ''])
    setL(K, 'water', 3)
    expect(waterStripModel(K).status).toBe('On pace')
    setL(K, 'water', 11)
    expect(waterStripModel(K).status).toBe('Target hit')
  })
})

describe('waterAct', () => {
  it('adds and takes back a glass on the live day', () => {
    expect(actWater).toBe(waterAct)
    waterAct(1)
    waterAct('1')
    waterAct(-1)
    expect(L(K).water).toBe(1)
    expect(toasts).toEqual([])
  })

  it('never goes below zero or above thirty', () => {
    waterAct(-1)
    expect(L(K).water).toBe(0)
    setL(K, 'water', 30)
    waterAct(1)
    expect(L(K).water).toBe(30)
  })

  it('says so when the target is reached', () => {
    setL(K, 'water', 10)
    waterAct(1)
    expect(toasts).toEqual(['Water target hit for today'])
    waterAct(1)
    waterAct(-1)
    expect(toasts).toEqual(['Water target hit for today'])
  })

  it('writes to the day being lived, not the calendar day, before 4 am', () => {
    at(1, 30, 31)
    waterAct(1)
    expect(L(K).water).toBe(1)
    expect(L('2026-12-01').water).toBeUndefined()
  })
})

describe('waterRule', () => {
  it('stays quiet without enough logged days', () => {
    expect(waterRule(K)).toBeNull()
    setL(SUN, 'water', 1)
    setL('2026-11-28', 'water', 1)
    expect(waterRule(K)).toBeNull()
  })

  it('flags a run of low days', () => {
    for (const k of days(K, 7)) setL(k, 'water', 2)
    expect(waterRule(K)).toMatchObject({ pri: 2, tone: 'fix', title: 'Water low on 6 days' })
  })

  it('notes a week on target', () => {
    for (const k of days(K, 7)) setL(k, 'water', 9)
    expect(waterRule(K)).toMatchObject({ pri: 9, tone: 'win', title: 'Water on target most days', body: 'Keep the bottle where you work.' })
  })
})

describe('waterParse', () => {
  const parse = t => {
    const o = {}
    waterParse(' ' + t + ' ', o)
    return o
  }

  it('turns litres, glasses, cups and bottles into glasses', () => {
    expect(parse('2 litres of water')).toEqual({ water: 8 })
    expect(parse('1.5l of water')).toEqual({ water: 6 })
    expect(parse('six glasses of water')).toEqual({ water: 6 })
    expect(parse('a bottle of water')).toEqual({ water: 2 })
    expect(parse('3 bottles of water')).toEqual({ water: 7 })
    expect(parse('an cup of water')).toEqual({ water: 1 })
    expect(parse('12 cups of water')).toEqual({ water: 12 })
  })

  it('leaves the field alone without an amount', () => {
    expect(parse('water')).toEqual({})
    expect(parse('lots of water')).toEqual({})
  })
})
