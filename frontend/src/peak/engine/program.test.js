import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state } from '../core.js'
import { threeWeeks, seed } from '../testing/fixture.js'
import { CAP_CACHE } from '../cap.js'
import { EXIDX } from '../../lib/exercises.js'
import { loadOf, musclesOf } from '../../lib/muscles.js'
import { SLOTS } from '../store.js'
import { GOALS, EQUIPS, LEVELS, GROUPS, MAJOR, fitsEquip, rxFor } from '../gymrec.js'
import { LIFT_EX, nameOfEx } from '../gymmap.js'
import { normProgram, actProgram, accTxt, sessionFor } from '../gym.js'
import { buildSession, estMinutes } from '../workout.js'
import { SPLITS, splitFor, buildProgram, sessionDays } from './program.js'

const SPLIT_IDS = ['full2', 'full3', 'ul4', 'ulf5', 'ppl6']
const SLOT_IDS = SLOTS.map(s => s[0])
const train = (o = {}) => Object.assign({ days: [1, 3, 5], split: 'full3', goal: 'muscle', equip: 'gym', level: 'regular', minutes: 60, avoid: [], cardio: null }, o)
const lifts = P => P.sessions.flatMap(s => s.main)
const allIds = P => P.sessions.flatMap(s => [...s.main.map(m => m.exId), ...s.acc.flatMap(a => a.exIds)])
// every combination the planner can ask for
const combos = fn => {
  for (const split of SPLIT_IDS) for (const [goal] of GOALS) for (const [equip] of EQUIPS) for (const [level] of LEVELS) {
    fn(buildProgram(train({ split, goal, equip, level })), { split, goal, equip, level }, `${split}/${goal}/${equip}/${level}`)
  }
}
// one week of the program (every session once), as sets per muscle
const week = P => loadOf(P.sessions.flatMap(s => [
  ...s.main.map(m => ({ id: m.exId, sets: m.sets })),
  ...s.acc.filter(a => !a.sec || /plank/i.test(a.name)).flatMap(a => a.exIds.map(id => ({ id, sets: a.sets }))),
]))

describe('the splits', () => {
  it('has one for every number of training days', () => {
    expect(Object.keys(SPLITS)).toEqual(SPLIT_IDS)
    expect(SPLIT_IDS.map(id => [SPLITS[id].days, SPLITS[id].sessions.length])).toEqual([[2, 2], [3, 3], [4, 4], [5, 5], [6, 6]])
    expect([0, 1, 2, 3, 4, 5, 6, 7, 'x'].map(splitFor)).toEqual(['full2', 'full2', 'full2', 'full3', 'ul4', 'ulf5', 'ppl6', 'ppl6', 'full2'])
    expect(SPLITS.ul4.t).toBe('Upper / lower, 4 days')
  })

  it('names sessions the way the rest of the app can show them', () => {
    expect(SPLITS.full2.sessions.map(s => [s.id, s.t])).toEqual([['A', 'Session A'], ['B', 'Session B']])
    expect(SPLITS.ul4.sessions.map(s => s.t)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B'])
    expect(SPLITS.ulf5.sessions.map(s => s.t)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B', 'Full body'])
    expect(SPLITS.ppl6.sessions.map(s => s.t)).toEqual(['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B'])
    for (const id of SPLIT_IDS) expect(new Set(SPLITS[id].sessions.map(s => s.id)).size).toBe(SPLITS[id].sessions.length)
  })
})

describe('buildProgram', () => {
  it('builds upper / lower for a regular lifter in a full gym', () => {
    const P = buildProgram(train({ split: 'ul4', days: [1, 2, 4, 5] }))
    expect(P).toMatchObject({ v: 1, split: 'ul4', name: 'Upper / lower, 4 days', order: ['upperA', 'lowerA', 'upperB', 'lowerB'] })
    expect(P.sessions.map(s => [s.t, s.sub, s.min])).toEqual([
      ['Upper A', 'Bench press, barbell row, overhead press', 60],
      ['Lower A', 'Back squat, Romanian deadlift, leg extension', 60],
      ['Upper B', 'Dumbbell shoulder press, pull-up, dumbbell press', 60],
      ['Lower B', 'Deadlift, leg press, seated leg curl', 60],
    ])
    expect(P.sessions[0].main).toEqual([
      { id: 'push', slot: 'push', ex: 'Bench press', exId: '0025', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .4 },
      { id: 'pull', slot: 'pull', ex: 'Barbell row', exId: '0027', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .35 },
      { id: 'press', slot: 'press', ex: 'Overhead press', exId: '0091', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .25 },
      // a second pull has no slot: its history is the workouts
      { id: 'pull2', ex: 'Lat pulldown', exId: '0150', sets: 3, lo: 8, hi: 12, inc: 2.5, bw: .4, min: 5 },
    ])
    expect(P.sessions[0].acc).toEqual([
      { name: 'Cable curl', exIds: ['0868'], sets: 3, lo: 8, hi: 12 },
      { name: 'Triceps pushdown', exIds: ['0201'], sets: 3, lo: 8, hi: 12 },
    ])
    expect(P.sessions[1].main.map(m => [m.slot, m.ex, m.inc, m.bw])).toEqual([['squat', 'Back squat', 5, .5], ['hinge', 'Romanian deadlift', 5, .5]])
    expect(P.sessions[1].acc.map(a => [a.name, accTxt(a)])).toEqual([
      ['Leg extension', '3 × 8–12'], ['Lying leg curl', '3 × 8–12'], ['Standing calf raise', '3 × 8–12'], ['Hanging leg raise', '3 × 8–12'],
    ])
    expect(P.sessions[3].main.map(m => [m.slot, m.ex, m.min])).toEqual([['hinge', 'Deadlift', undefined], ['squat', 'Leg press', 20]])
  })

  it('gives the same program for the same input, in the stored format', () => {
    combos((P, o, tag) => {
      expect(P, tag).toEqual(buildProgram(train(o)))
      expect(normProgram(P), tag).toEqual(P)
      expect(P.split, tag).toBe(o.split)
      expect(P.name, tag).toBe(SPLITS[o.split].t)
      expect(P.order, tag).toEqual(SPLITS[o.split].sessions.map(s => s.id))
      expect(P.sessions.map(s => s.id), tag).toEqual(P.order)
    })
  })

  it('uses only exercises that exist and fit the equipment', () => {
    let n = 0
    combos((P, o, tag) => {
      for (const id of allIds(P)) {
        expect(EXIDX[id], `${tag} ${id}`).toBeTruthy()
        expect(fitsEquip(EXIDX[id], o.equip), `${tag} ${id} ${EXIDX[id].n} is ${EXIDX[id].eq}`).toBe(true)
        if (o.equip !== 'gym') expect(EXIDX[id].eq, `${tag} ${EXIDX[id].n}`).not.toMatch(/barbell|machine|cable/)
        n++
      }
      for (const m of lifts(P)) expect(m.ex, `${tag} ${m.exId}`).toBeTruthy()
      for (const s of P.sessions) for (const a of s.acc) expect(a.name, `${tag} ${a.exIds}`).toBeTruthy()
    })
    expect(n).toBeGreaterThan(2000)
  })

  it('logs the first lift of each movement under its slot, with Peak’s name where Peak has one', () => {
    combos((P, o, tag) => {
      const role = {}
      for (const s of P.sessions) {
        expect(s.main.length, `${tag} ${s.id}`).toBeGreaterThanOrEqual(2)
        // the rotation moves on lift-log days, so every session needs a lift that writes one
        expect(s.main.some(m => m.slot), `${tag} ${s.id}`).toBe(true)
        expect(new Set(s.main.map(m => m.id)).size, `${tag} ${s.id}`).toBe(s.main.length)
        const slots = s.main.filter(m => m.slot).map(m => m.slot)
        expect(new Set(slots).size, `${tag} ${s.id}`).toBe(slots.length)
        expect(new Set([...s.main.map(m => m.exId), ...s.acc.flatMap(a => a.exIds)]).size, `${tag} ${s.id} repeats an exercise`).toBe(s.main.length + s.acc.length)
        for (const m of s.main) {
          if (m.slot) {
            expect(SLOT_IDS, tag).toContain(m.slot)
            // the exercise really is one of that movement's
            expect(GROUPS[m.slot].ex[o.equip].some(x => x.id === m.exId), `${tag} ${m.ex}`).toBe(true)
          }
          if (nameOfEx(m.exId)) expect(m.ex, tag).toBe(nameOfEx(m.exId))
          // one exercise, one place for its history
          const r = m.slot || '-'
          expect(role[m.exId] || r, `${tag} ${m.ex} is logged two ways`).toBe(r)
          role[m.exId] = r
        }
        // an accessory is never also a lift of the program
        for (const a of s.acc) for (const id of a.exIds) expect(lifts(P).some(m => m.exId === id), `${tag} ${a.name}`).toBe(false)
      }
      // every movement is trained, by a lift logged under its slot
      expect([...new Set(lifts(P).filter(m => m.slot).map(m => m.slot))].sort(), tag).toEqual(SLOT_IDS.slice().sort())
    })
  })

  it('keeps Peak’s own lifts in a full gym for someone training regularly', () => {
    const P = buildProgram(train({ split: 'ppl6' }))
    const slotLifts = lifts(P).filter(m => m.slot)
    for (const m of slotLifts) expect(Object.keys(LIFT_EX), m.ex).toContain(m.ex)
    expect([...new Set(slotLifts.map(m => m.ex))]).toEqual([
      'Bench press', 'Overhead press', 'Barbell row', 'Back squat', 'Romanian deadlift',
      'Dumbbell shoulder press', 'Dumbbell press', 'Pull-up', 'Deadlift', 'Leg press',
    ])
    expect(lifts(P).filter(m => !m.slot).map(m => [m.id, m.ex])).toEqual([
      ['push2', 'Machine chest press'], ['pull2', 'Lat pulldown'], ['push2', 'Incline bench press'], ['pull2', 'Seated cable row'],
    ])
  })

  it('sets sets and reps by goal and level', () => {
    combos((P, o, tag) => {
      const first = rxFor({ kind: 'lift', high: false }, o.goal, o.level), high = rxFor({ kind: 'lift', high: true }, o.goal, o.level)
      for (const m of lifts(P)) {
        expect([[first.lo, first.hi], [high.lo, high.hi]], `${tag} ${m.ex}`).toContainEqual([m.lo, m.hi])
        expect(m.sets, tag).toBeGreaterThanOrEqual(2)
        expect(m.sets, tag).toBeLessThanOrEqual(first.sets)
        // second lifts never go low-rep
        if (!m.slot) expect([m.lo, m.hi], tag).toEqual([high.lo, high.hi])
      }
      for (const s of P.sessions) for (const a of s.acc) {
        expect(a.sets, tag).toBeGreaterThanOrEqual(1)
        if (!a.sec) expect([a.lo, a.hi], `${tag} ${a.name}`).toEqual([high.lo, high.hi])
      }
    })
    const strong = buildProgram(train({ split: 'full2', goal: 'strength', minutes: 90 }))
    expect(strong.sessions[0].main.map(m => [m.ex, m.sets, m.lo, m.hi])).toEqual([['Back squat', 4, 4, 6], ['Bench press', 4, 4, 6], ['Barbell row', 4, 4, 6]])
    const fresh = buildProgram(train({ split: 'full2', level: 'new' }))
    expect(fresh.sessions[0].main.map(m => [m.ex, m.sets, m.lo, m.hi])).toEqual([['Leg press', 2, 8, 12], ['Machine chest press', 2, 8, 12], ['Lat pulldown', 2, 8, 12]])
    // a machine press is not one of Peak's slot names, but it is still the session's push
    expect(fresh.sessions[0].main[1]).toMatchObject({ slot: 'push', exId: '0577', inc: 2.5, bw: .3, min: 5 })
  })

  it('follows the A/B conventions for the weight step and the starting estimate', () => {
    combos((P, o, tag) => {
      for (const m of lifts(P)) {
        const eq = EXIDX[m.exId].eq
        expect(m.bw, tag).toBeGreaterThanOrEqual(0)
        expect(m.bw, tag).toBeLessThanOrEqual(.75)
        if (eq === 'barbell') {
          expect(m.inc, `${tag} ${m.ex}`).toBe(['squat', 'hinge'].includes(m.slot) ? 5 : 2.5)
          expect(m.min, `${tag} ${m.ex}`).toBeUndefined()        // an empty bar
          expect(m.bw, `${tag} ${m.ex}`).toBeGreaterThan(0)
        } else if (eq === 'dumbbell') {
          expect([m.inc, m.min], `${tag} ${m.ex}`).toEqual([2.5, 5])
          expect(m.bw, `${tag} ${m.ex}`).toBeLessThanOrEqual(.25)   // per hand
          expect(m.bw, `${tag} ${m.ex}`).toBeGreaterThan(0)
        } else if (eq === 'band' || eq === 'resistance band') {
          expect([m.inc, m.bw], `${tag} ${m.ex}`).toEqual([0, 0])
        } else if (eq === 'body weight') {
          expect(m.bw, `${tag} ${m.ex}`).toBe(0)
        } else {
          expect(m.bw, `${tag} ${m.ex} (${eq})`).toBeGreaterThan(0)
          expect(m.min, `${tag} ${m.ex}`).toBeGreaterThanOrEqual(5)
        }
      }
    })
  })

  it('builds complete programs without a barbell', () => {
    const db = buildProgram(train({ split: 'ul4', equip: 'dumbbells' }))
    expect(db.sessions.map(s => s.main.map(m => m.ex))).toEqual([
      ['Dumbbell press', 'One-arm dumbbell row', 'Dumbbell shoulder press', 'Incline dumbbell row'],
      ['Goblet squat', 'Dumbbell Romanian deadlift'],
      ['Standing dumbbell press', 'Dumbbell bent-over row', 'Incline dumbbell press', 'Push-up'],
      ['Single-leg deadlift', 'Rear-foot split squat'],
    ])
    const home = buildProgram(train({ split: 'full3', equip: 'home' }))
    expect(home.sessions.map(s => s.main.map(m => [m.slot, m.ex]))).toEqual([
      [['squat', 'Split squat'], ['push', 'Push-up'], ['pull', 'Inverted row']],
      [['hinge', 'Band stiff-leg deadlift'], ['press', 'Band shoulder press'], ['pull', 'Band pulldown']],
      [['squat', 'Walking lunge'], ['push', 'Decline push-up'], ['pull', 'Band seated row']],
    ])
    expect(home.sessions.map(s => s.acc.map(a => a.name))).toEqual([
      ['Floor leg curl', 'Band lateral raise', 'Reverse crunch'],
      ['Band squat', 'Band curl', 'Bench dip'],
      ['Floor leg curl', 'Band reverse fly', 'Calf raise'],
    ])
    for (const s of [...db.sessions, ...home.sessions]) expect(s.main.length + s.acc.length).toBeGreaterThanOrEqual(5)
  })

  it('fits every session into the minutes, cutting accessories before lifts', () => {
    for (const minutes of [30, 45, 60, 75, 90, 120]) {
      for (const split of SPLIT_IDS) for (const [goal] of GOALS) for (const [equip] of EQUIPS) for (const [level] of LEVELS) {
        const P = buildProgram(train({ split, goal, equip, level, minutes }))
        for (const s of P.sessions) expect(s.min, `${split}/${goal}/${equip}/${level}/${minutes} ${s.id}`).toBeLessThanOrEqual(minutes)
      }
    }
    const sets = s => [...s.main, ...s.acc].reduce((n, x) => n + x.sets, 0)
    const at = minutes => buildProgram(train({ split: 'ul4', minutes })).sessions[0]
    // more time never means less work, and the full template needs no more than an hour
    expect([30, 45, 60, 90].map(m => sets(at(m)))).toEqual([8, 12, 18, 18])
    expect(at(30)).toMatchObject({ min: 30, acc: [] })
    expect(at(30).main.map(m => [m.ex, m.sets])).toEqual([['Bench press', 3], ['Barbell row', 3], ['Overhead press', 2]])
    expect(at(45).main.map(m => [m.ex, m.sets])).toEqual([['Bench press', 3], ['Barbell row', 3], ['Overhead press', 3], ['Lat pulldown', 3]])
    expect(at(45).acc).toEqual([])
    expect(buildProgram(train({ split: 'ul4', minutes: 45 })).sessions[1].acc.map(a => [a.name, a.sets])).toEqual([['Leg extension', 2], ['Lying leg curl', 2], ['Standing calf raise', 2]])
    // long rests on the strength goal leave room for less
    const heavy = buildProgram(train({ split: 'ul4', goal: 'strength', minutes: 45 })).sessions[0]
    expect(heavy.main.map(m => [m.ex, m.sets, m.lo])).toEqual([['Bench press', 4, 4], ['Barbell row', 3, 4], ['Overhead press', 3, 4]])
    expect(heavy.acc).toEqual([])
  })

  it('estimates a session’s length with the workout’s own time model', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 30, 12))
    seed(threeWeeks())
    for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
    state.log = {}
    state.sleep = {}
    for (const split of ['full3', 'ul4', 'ppl6']) {
      const P = buildProgram(train({ split, minutes: 60 }))
      actProgram(P)
      const s = P.sessions.find(x => x.id === sessionFor('2026-11-30'))
      // every rest in a muscle-goal program is the workout's default 90 s, so the two estimates agree
      expect(estMinutes(buildSession('2026-11-30').entries, 90), split).toBe(s.min)
    }
    vi.useRealTimers()
  })

  it('leaves out what the person asked to avoid', () => {
    const noPush = buildProgram(train({ split: 'ul4', avoid: ['push'] }))
    expect(lifts(noPush).some(m => m.slot === 'push' || m.id === 'push2')).toBe(false)
    const pushIds = GROUPS.push.ex.gym.map(x => x.id)
    expect(allIds(noPush).some(id => pushIds.includes(id))).toBe(false)
    // one chest isolation stands in on the days that lost their press
    expect(noPush.sessions.map(s => s.acc.map(a => a.name))).toEqual([
      ['Machine fly', 'Cable curl', 'Triceps pushdown'],
      ['Leg extension', 'Lying leg curl', 'Standing calf raise', 'Hanging leg raise'],
      ['Machine fly', 'Lying triceps extension', 'Dumbbell curl'],
      ['Seated leg curl', 'Leg extension', 'Standing calf raise', 'Cable crunch'],
    ])
    // an exercise id is swapped for the next one in its list
    const noSquat = buildProgram(train({ split: 'full2', avoid: ['0043', '0585', 'core'] }))
    expect(noSquat.sessions[0].main[0]).toMatchObject({ slot: 'squat', ex: 'Leg press' })
    expect(noSquat.sessions.map(s => s.acc.map(a => a.name))).toEqual([['Lateral raise'], ['Split squat', 'Cable curl', 'Triceps pushdown']])
    // with every movement left out there is still something to do, and a lift that progresses
    const none = buildProgram(train({ split: 'ppl6', avoid: ['squat', 'hinge', 'push', 'pull', 'press'] }))
    expect(none.sessions).toHaveLength(6)
    for (const s of none.sessions) {
      expect(s.main).toHaveLength(1)
      expect(s.main[0]).toMatchObject({ id: 'lift1' })
      expect(s.main[0].slot).toBeUndefined()
      expect(EXIDX[s.main[0].exId]).toBeTruthy()
    }
    expect(none.sessions[2].main[0]).toMatchObject({ ex: 'Leg extension', exId: '0585', inc: 2.5, bw: .3, min: 5 })
    expect(buildProgram(train({ avoid: 'push' }))).toEqual(buildProgram(train()))
  })

  it('adds a finisher or a stretch when the goal asks for one', () => {
    const lean = buildProgram(train({ split: 'full2', goal: 'lean', minutes: 75 }))
    expect(lean.sessions[0].acc[lean.sessions[0].acc.length - 1]).toEqual({ name: 'Jump rope', exIds: ['2612'], sets: 6, lo: 30, hi: 30, sec: 1 })
    expect(accTxt(lean.sessions[0].acc[2])).toBe('6 × 30 s')
    // the plan already has cardio days: nothing is added to the lifting
    const planned = buildProgram(train({ split: 'full2', goal: 'lean', minutes: 75, cardio: { perWeek: 2, minutes: 30, kind: 'steady' } }))
    expect(planned.sessions.flatMap(s => s.acc).some(a => a.sec && !/plank/i.test(a.name))).toBe(false)
    expect(buildProgram(train({ split: 'full2', minutes: 75 })).sessions[0].acc.map(a => a.name)).toEqual(['Lateral raise', 'Hanging leg raise'])
    const mob = buildProgram(train({ split: 'ul4', goal: 'mobility', minutes: 75 }))
    expect(mob.sessions.map(s => accTxt(s.acc[s.acc.length - 1]) + ' · ' + s.acc[s.acc.length - 1].name)).toEqual([
      '2 × 30 s each side · Kneeling lat stretch', '2 × 30 s each side · World’s greatest stretch',
      '2 × 30 s each side · Kneeling lat stretch', '2 × 30 s each side · World’s greatest stretch',
    ])
    // a beginner's plank is a hold
    const hold = buildProgram(train({ split: 'full2', level: 'new' })).sessions[0].acc[1]
    expect(hold).toEqual({ name: 'Plank', exIds: ['2135'], sets: 2, lo: 20, hi: 30, sec: 1 })
  })

  it('falls back to sensible choices for anything missing or unknown', () => {
    const dflt = buildProgram()
    expect(dflt).toMatchObject({ split: 'full3', name: 'Full body, 3 days' })
    expect(dflt).toEqual(buildProgram({ goal: 'world-domination', equip: 'spaceship', level: 7, minutes: 'x', avoid: [3, null] }))
    expect(dflt).toEqual(buildProgram(train({ level: 'new', minutes: 60 })))
    expect(buildProgram({ days: [1, 2, 4, 5] }).split).toBe('ul4')
    expect(buildProgram({ days: [1, 2, 4, 5], split: 'full2' }).split).toBe('full2')
    expect(buildProgram(null).sessions).toHaveLength(3)
    expect(buildProgram(train({ minutes: 5 })).sessions[0].main.length).toBeGreaterThanOrEqual(2)
  })
})

describe('weekly volume', () => {
  const BIG = ['quadriceps', 'gluteal', 'hamstring', 'chest', 'upper-back', 'deltoids']
  const row = P => Object.fromEntries(MAJOR.map(m => [m, Math.round((week(P)[m] || 0) * 10) / 10]))

  it('reaches about 10 hard sets per major muscle a week from four days up', () => {
    for (const [equip] of EQUIPS) for (const split of ['ul4', 'ulf5', 'ppl6']) {
      const w = week(buildProgram(train({ split, equip, minutes: 60 })))
      for (const m of BIG) expect(w[m], `${split}/${equip} ${m}`).toBeGreaterThanOrEqual(7.5)
      for (const m of MAJOR) expect(w[m], `${split}/${equip} ${m}`).toBeGreaterThanOrEqual(7)
    }
    // Sets are counted as the muscle map counts them: 1 for an exercise's target muscle, 0.4 for a
    // helper. The library files squats and deadlifts under glutes, so quads read low (a squat is 0.4).
    expect(row(buildProgram(train({ split: 'ul4' })))).toEqual({
      quadriceps: 8.4, gluteal: 12, hamstring: 13.2, chest: 9, 'upper-back': 11.4, deltoids: 12, abs: 7.2, biceps: 9.6, triceps: 12, calves: 10.8,
    })
    expect(row(buildProgram(train({ split: 'ppl6' })))).toEqual({
      quadriceps: 8.4, gluteal: 12, hamstring: 13.2, chest: 15, 'upper-back': 16.8, deltoids: 26.4, abs: 7.2, biceps: 12, triceps: 13.2, calves: 10.8,
    })
  })

  it('trains every major muscle on two or three days, with less volume', () => {
    for (const [equip] of EQUIPS) for (const split of ['full2', 'full3']) {
      const w = week(buildProgram(train({ split, equip })))
      for (const m of MAJOR) expect(w[m], `${split}/${equip} ${m}`).toBeGreaterThan(0)
    }
    expect(row(buildProgram(train({ split: 'full3' })))).toEqual({
      quadriceps: 5.4, gluteal: 9, hamstring: 10.8, chest: 6, 'upper-back': 11.4, deltoids: 12.6, abs: 4.2, biceps: 7.8, triceps: 6.6, calves: 7.8,
    })
    expect(row(buildProgram(train({ split: 'full2' })))).toEqual({
      quadriceps: 4.2, gluteal: 6, hamstring: 3.6, chest: 3, 'upper-back': 7.2, deltoids: 7.2, abs: 4.2, biceps: 5.4, triceps: 5.4, calves: 1.2,
    })
  })

  it('every lift trains a muscle the map can draw', () => {
    combos((P, o, tag) => {
      for (const id of allIds(P)) if (EXIDX[id].bp !== 'cardio') expect(Object.keys(musclesOf(EXIDX[id])).length, `${tag} ${EXIDX[id].n}`).toBeGreaterThan(0)
    })
  })
})

describe('sessionDays', () => {
  it('lays the rotation over the training days, Monday first', () => {
    const P = buildProgram(train({ split: 'ul4' }))
    expect(sessionDays(P, [5, 1, 2, 4])).toEqual([
      { dow: 1, day: 'Mon', session: 'upperA', title: 'Upper A' },
      { dow: 2, day: 'Tue', session: 'lowerA', title: 'Lower A' },
      { dow: 4, day: 'Thu', session: 'upperB', title: 'Upper B' },
      { dow: 5, day: 'Fri', session: 'lowerB', title: 'Lower B' },
    ])
    // more days than sessions: the rotation starts over; Sunday is the last day of the week
    expect(sessionDays(buildProgram(train({ split: 'full2' })), [0, 1, 3, 3, 9]).map(d => [d.day, d.title])).toEqual([
      ['Mon', 'Session A'], ['Wed', 'Session B'], ['Sun', 'Session A'],
    ])
    expect(sessionDays(P, [])).toEqual([])
    expect(sessionDays(null, [1, 3])).toEqual([])
    expect(sessionDays(P)).toEqual([])
  })
})

describe('cleaning up', () => {
  beforeEach(() => { vi.useRealTimers() })
  afterEach(() => { vi.useRealTimers() })
  it('never reads the state', () => {
    seed(threeWeeks())
    const a = buildProgram(train({ split: 'ppl6' }))
    state.gym = { restSec: 300, goal: 'strength', equip: 'home', level: 'new' }
    state.profile.kg = 140
    expect(buildProgram(train({ split: 'ppl6' }))).toEqual(a)
  })
})
