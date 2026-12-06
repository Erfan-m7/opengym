import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { KINDS, scheduleFor, scheduleOn, weekSchedule, weekBudget, areaOrder } from './schedule.js'
import { buildConfig, setPath } from './config.js'
import { normProfile } from './person.js'
import { registerArea } from './areas/index.js'
import { PERSON } from '../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const person = (o = {}) => normProfile({...PERSON, ...o})
const cfg = p => buildConfig(p, {now: NOW})
// three people
const OFFICE = person()                                                                                     // 09:00 to 17:00, 30-minute commute
const SHIFT = person({objectives: ['fitness'], work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}})
const FREE = person({objectives: ['mind', 'strength'], work: {kind: 'none'}, mind: {read: 30, readAt: 'bed'}, food: {meals: 5}})
const row = b => [b.id, b.area, b.kind, b.at, b.minutes]
const day = (p, dow, o) => scheduleFor(cfg(p), p, dow, o).map(row)
const sum = o => Object.values(o).reduce((a, b) => a + b, 0)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('scheduleFor: an office worker', () => {
  it('a training work day, in order from wake-up, sleep last', () => {
    expect(day(OFFICE, 1, {day: MON})).toEqual([
      ['breakfast', 'fuel', 'meal', '08:00', 20],
      ['commute', 'career', 'commute', '08:30', 30],
      ['work', 'career', 'work', '09:00', 480],
      ['focus', 'focus', 'focus', '09:15', 90],
      ['lunch', 'fuel', 'meal', '13:00', 30],
      ['snack', 'fuel', 'meal', '16:00', 15],
      ['commute2', 'career', 'commute', '17:00', 30],
      ['train', 'train', 'train', '18:00', 60],
      ['dinner', 'fuel', 'meal', '19:00', 30],
      ['read', 'focus', 'read', '22:10', 20],
      ['sleep', 'sleep', 'sleep', '23:30', 480],
    ])
  })
  it('a work day without training: cardio is time to find, listed after the timed blocks', () => {
    const d = day(OFFICE, 2)
    expect(d.map(b => b[0])).toEqual(['breakfast', 'commute', 'work', 'focus', 'lunch', 'snack', 'commute2', 'dinner', 'read', 'sleep', 'cardio'])
    expect(d[10]).toEqual(['cardio', 'train', 'train', null, 30])
  })
  it('the weekend: no work, no commute, no focus block', () => {
    for (const dow of [6, 0]) expect(day(OFFICE, dow).map(b => b[0])).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'read', 'sleep'])
  })
  it('work and the commute are fixed; nothing else is', () => {
    const blocks = scheduleFor(cfg(OFFICE), OFFICE, 1)
    expect(blocks.filter(b => b.fixed).map(b => b.id)).toEqual(['commute', 'work', 'commute2'])
    expect(scheduleFor(cfg(person({work: {kind: 'flexible'}})), person({work: {kind: 'flexible'}}), 1).some(b => b.fixed)).toBe(false)
    for (const b of blocks) {
      expect(KINDS).toContain(b.kind)
      expect(typeof b.t).toBe('string')
    }
  })
  it('reading belongs to Learning once that area is on', () => {
    const c = cfg(OFFICE)
    setPath(c, 'areas.learning.on', true)
    expect(scheduleFor(c, OFFICE, 1).find(b => b.id === 'read').area).toBe('learning')
  })
})

describe('scheduleFor: a night-shift worker', () => {
  it('a shift day wraps midnight: the day runs from the 20:30 wake-up', () => {
    expect(cfg(SHIFT).sleep).toMatchObject({wake: '20:30', bed: '12:30'})
    expect(day(SHIFT, 1)).toEqual([
      ['breakfast', 'fuel', 'meal', '21:00', 20],
      ['commute', 'career', 'commute', '21:40', 20],
      ['work', 'career', 'work', '22:00', 480],
      ['focus', 'focus', 'focus', '22:15', 90],
      ['lunch', 'fuel', 'meal', '02:00', 30],
      ['snack', 'fuel', 'meal', '05:00', 15],
      ['commute2', 'career', 'commute', '06:00', 20],
      ['train', 'train', 'train', '07:00', 60],
      ['dinner', 'fuel', 'meal', '08:00', 30],
      ['read', 'focus', 'read', '11:10', 20],
      ['sleep', 'sleep', 'sleep', '12:30', 480],
    ])
  })
  it('a day off, and a training day off', () => {
    expect(day(SHIFT, 0).map(b => b[0])).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'read', 'sleep'])
    expect(day(SHIFT, 5).map(b => b[0])).toEqual(['breakfast', 'lunch', 'snack', 'train', 'dinner', 'read', 'sleep'])
  })
})

describe('scheduleFor: no job', () => {
  it('two focus blocks every day, five meals around them, no work blocks', () => {
    expect(day(FREE, 3)).toEqual([
      ['breakfast', 'fuel', 'meal', '08:00', 20],
      ['focus', 'focus', 'focus', '09:30', 90],
      ['snack2', 'fuel', 'meal', '11:00', 15],
      ['focus2', 'focus', 'focus', '11:15', 90],
      ['lunch', 'fuel', 'meal', '13:00', 30],
      ['snack', 'fuel', 'meal', '16:00', 15],
      ['train', 'train', 'train', '18:00', 60],
      ['dinner', 'fuel', 'meal', '19:00', 30],
      ['read', 'focus', 'read', '22:30', 30],
      ['sleep', 'sleep', 'sleep', '23:30', 480],
    ])
    expect(day(FREE, 0).map(b => b[0])).toEqual(['breakfast', 'focus', 'snack2', 'focus2', 'lunch', 'snack', 'dinner', 'read', 'sleep'])
    for (let d = 0; d < 7; d++) expect(day(FREE, d).some(b => b[1] === 'career')).toBe(false)
  })
})

describe('scheduleFor: the edges', () => {
  it('is pure: the same definition and person give the same blocks, and neither is touched', () => {
    const c = cfg(OFFICE), snap = JSON.stringify([c, OFFICE])
    expect(scheduleFor(c, OFFICE, 1, {day: MON})).toEqual(scheduleFor(c, OFFICE, 1, {day: MON}))
    expect(JSON.stringify([c, OFFICE])).toBe(snap)
  })
  it('gives nothing for what is not a definition or a weekday', () => {
    for (const c of [null, undefined, {}, 'x', {sleep: {wake: '25:00'}}]) expect(scheduleFor(c, OFFICE, 1)).toEqual([])
    for (const d of [-1, 7, 1.5, '1', null]) expect(scheduleFor(cfg(OFFICE), OFFICE, d)).toEqual([])
  })
  it('scheduleOn and weekSchedule work from dates', () => {
    const c = cfg(OFFICE)
    expect(scheduleOn(c, OFFICE, MON)).toEqual(scheduleFor(c, OFFICE, 1, {day: MON}))
    const w = weekSchedule(c, OFFICE, {from: MON})
    expect(w.map(d => [d.dow, d.day])).toEqual([[1, '2026-11-30'], [2, '2026-12-01'], [3, '2026-12-02'], [4, '2026-12-03'], [5, '2026-12-04'], [6, '2026-12-05'], [0, '2026-12-06']])
    expect(w[0].blocks).toEqual(scheduleOn(c, OFFICE, MON))
    expect(weekSchedule(c, OFFICE)[0].day).toBe(MON)                    // from today when no date is given
  })
  it('an area’s blocks join the day; a faulty area or a malformed block claims nothing', () => {
    const c = cfg(OFFICE)
    registerArea({id: 'home', blocks: (def, dow) => (dow === 6 ? [
      {id: 'clean', kind: 'routine', t: 'Clean', at: '10:00', minutes: 60.4, fixed: true},
      {id: 'shop', kind: 'errand', at: null, minutes: 45},
      {id: 'bad', at: '10:00'}, {kind: 'step', at: '10:00', minutes: 10}, null, {id: 'neg', at: '09:00', minutes: -5},
    ] : [])})
    registerArea({id: 'community', blocks: () => { throw new Error('boom') }})
    const sat = scheduleFor(c, OFFICE, 6)
    expect(sat.filter(b => b.area === 'home')).toEqual([
      {id: 'clean', area: 'home', kind: 'routine', t: 'Clean', at: '10:00', minutes: 60, fixed: true},
      {id: 'shop', area: 'home', kind: 'step', t: 'shop', at: null, minutes: 45},
    ])
    expect(sat.map(b => b.id)).toEqual(['breakfast', 'clean', 'lunch', 'snack', 'dinner', 'read', 'sleep', 'shop'])
    expect(scheduleFor(c, OFFICE, 1).some(b => b.area === 'home' || b.area === 'community')).toBe(false)
    registerArea({id: 'home', built: false, blocks: () => []})
    registerArea({id: 'community', built: false, blocks: () => []})
  })
})

describe('a running sleep trade', () => {
  const trade = {hours: 6.5, until: '2026-12-03', play: 'Finish the portfolio', why: ''}
  it('changes the night until its date, and not after', () => {
    const c = cfg(OFFICE)
    setPath(c, 'sleep.trade', trade)
    const night = d => scheduleOn(c, OFFICE, d).find(b => b.kind === 'sleep')
    expect(night('2026-11-30')).toMatchObject({at: '01:00', minutes: 390, t: 'Sleep (trade running)'})
    expect(night('2026-12-03')).toMatchObject({at: '01:00', minutes: 390})
    expect(night('2026-12-04')).toMatchObject({at: '23:30', minutes: 480, t: 'Sleep'})
    expect(scheduleFor(c, OFFICE, 1).find(b => b.kind === 'sleep').minutes).toBe(390)      // no date: today, inside the trade
    vi.setSystemTime(new Date(2026, 11, 10, 12))
    expect(scheduleFor(c, OFFICE, 1).find(b => b.kind === 'sleep').minutes).toBe(480)      // no date: today, after it
  })
  it('the week’s budget counts the shorter nights, and gives the hours back as free time', () => {
    const c = cfg(OFFICE), before = weekBudget(c, OFFICE, {from: MON})
    setPath(c, 'sleep.trade', trade)
    const after = weekBudget(c, OFFICE, {from: MON})
    expect(before.byArea.sleep).toBe(56)
    expect(after.byArea.sleep).toBe(50)                                 // four nights of 6 h 30, three of 8
    expect(after.free - before.free).toBeCloseTo(6, 5)
    expect(after.days.map(d => d.free - before.days.find(x => x.dow === d.dow).free)).toEqual([0, 1.5, 1.5, 1.5, 1.5, 0, 0])
  })
})

describe('weekBudget', () => {
  it('an office worker’s week: sleep first, then the fixed blocks, and it adds up to 168', () => {
    const b = weekBudget(cfg(OFFICE), OFFICE, {from: MON})
    expect(b.total).toBe(168)
    expect(b.byArea).toEqual({sleep: 56, fuel: 7.33, train: 4, focus: 2.33, career: 45})
    expect(b.fixed).toBe(45)                                            // 5 × (8 h work + two 30-minute commutes)
    expect(b.free).toBe(53.33)
    expect(sum(b.byArea) + b.free).toBeCloseTo(168, 1)
    expect(sum(b.minutes.byArea) + b.minutes.free).toBe(168 * 60)       // exactly, in minutes
    expect(b.over).toBe(0)
    expect(b.clashes).toEqual([])
    expect(b.days.map(d => d.dow)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(b.days.map(d => d.free)).toEqual([14.08, 4.83, 5.33, 4.83, 5.33, 4.83, 14.08])
    expect(sum(b.days.map(d => d.free))).toBeCloseTo(b.free, 1)
  })
  it('focus, lunch and the afternoon meal inside work hours stay work’s time and are not clashes', () => {
    const b = weekBudget(cfg(OFFICE), OFFICE, {from: MON})
    // what the areas ask for is more than what they hold: 5 × 90 minutes of focus sit inside work
    expect(b.asked).toEqual({sleep: 56, fuel: 11.08, train: 4, focus: 9.83, career: 45})
    expect(b.asked.focus - b.byArea.focus).toBe(7.5)
    expect(b.clashes).toEqual([])
  })
  it('a shift worker and someone with no job also add up, with nothing lost', () => {
    for (const p of [SHIFT, FREE]) {
      const b = weekBudget(cfg(p), p, {from: MON})
      expect(sum(b.minutes.byArea) + b.minutes.free).toBe(10080)
      expect(sum(b.byArea) + b.free).toBeCloseTo(168, 1)
      expect(b.clashes).toEqual([])
      expect(b.over).toBe(0)
      expect(b.byArea.sleep).toBe(56)
    }
    expect(weekBudget(cfg(SHIFT), SHIFT, {from: MON})).toMatchObject({fixed: 34.67, byArea: {career: 34.67, train: 4}})   // 4 × (8 h + two 20-minute commutes); 3 sessions and 2 × 30 min cardio
    const free = weekBudget(cfg(FREE), FREE, {from: MON})
    expect(free.fixed).toBe(0)
    expect(free.byArea).toEqual({sleep: 56, focus: 24.5, train: 3, fuel: 12.83})
    expect(free.byArea).not.toHaveProperty('career')
  })
  it('reports a session inside work hours as a clash, on each day it happens, and counts the hours as over', () => {
    const c = cfg(OFFICE)
    c.train.at = '16:30'                                                // set by hand: the check would refuse it
    const b = weekBudget(c, OFFICE, {from: MON})
    expect(b.clashes).toEqual([
      {dow: 1, a: 'work', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
      {dow: 1, a: 'commute2', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
      {dow: 3, a: 'work', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
      {dow: 3, a: 'commute2', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
      {dow: 5, a: 'work', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
      {dow: 5, a: 'commute2', b: 'train', minutes: 30, areaA: 'career', areaB: 'train'},
    ])
    expect(b.over).toBe(3)
    expect(b.byArea.train).toBe(1)                                      // only the cardio found room
    expect(b.byArea.career).toBe(45)                                    // nothing is silently moved or shortened
    expect(sum(b.minutes.byArea) + b.minutes.free).toBe(10080)
  })
  it('reports a block that runs into sleep, and two blocks at the same time', () => {
    const c = cfg(OFFICE)
    c.day.read = {at: '23:20', minutes: 30}
    c.day.focus = [{at: '13:00', minutes: 60}]
    c.train.at = '19:00'
    const b = weekBudget(c, OFFICE, {from: MON})
    // meals keep clear of what is planned: lunch moves to 14:00 after the focus block, dinner to after training
    expect(scheduleFor(c, OFFICE, 1).filter(x => x.kind === 'meal').map(x => x.at)).toEqual(['08:00', '14:00', '16:00', '20:15'])
    expect(b.clashes.filter(x => x.dow === 1)).toEqual([{dow: 1, a: 'sleep', b: 'read', minutes: 20, areaA: 'sleep', areaB: 'focus'}])
    expect(b.clashes).toHaveLength(7)
    expect(b.over).toBe(2.33)
  })
  it('time to find anywhere comes out of what is left, and what does not fit is over', () => {
    const c = cfg(OFFICE), base = weekBudget(c, OFFICE, {from: MON})
    registerArea({id: 'leisure', blocks: (def, dow) => [{id: 'rest', kind: 'step', at: null, minutes: dow === 1 ? 600 : 60}]})
    const b = weekBudget(c, OFFICE, {from: MON})
    expect(base.days[1].free).toBe(4.83)
    expect(b.days[1].free).toBe(0)                                       // Monday had 4 h 50 left; the rest of the 10 hours is over
    expect(b.over).toBe(5.17)
    expect(b.byArea.leisure).toBe(4.83 + 6)
    expect(b.asked.leisure).toBe(16)
    expect(sum(b.minutes.byArea) + b.minutes.free).toBe(10080)
    registerArea({id: 'leisure', built: false, blocks: () => []})
  })
  it('an empty or broken definition is a week of free time, not an error', () => {
    for (const c of [null, {}, 'x']) expect(weekBudget(c, OFFICE, {from: MON})).toMatchObject({total: 168, byArea: {}, fixed: 0, free: 168, over: 0, clashes: []})
  })
})

describe('areaOrder', () => {
  it('sleep, then the areas of the ranked objectives, then what is on, then the rest', () => {
    expect(areaOrder(cfg(OFFICE), OFFICE).slice(0, 3)).toEqual(['sleep', 'fuel', 'train'])
    expect(areaOrder(cfg(FREE), FREE).slice(0, 5)).toEqual(['sleep', 'focus', 'learning', 'train', 'fuel'])
    const all = areaOrder(cfg(OFFICE), OFFICE)
    expect(all).toHaveLength(18)
    expect(new Set(all).size).toBe(18)
    expect(areaOrder(null, null)[0]).toBe('sleep')
  })
})
