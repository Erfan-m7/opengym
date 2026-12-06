import { describe, it, expect } from 'vitest'
import {
  PLAN_BOUNDS, SPLITS, SPLIT_FOR, DAY_PATTERNS, CARDIO_KINDS, IDENTITY_LINES,
  trainGoal, wantMode, noDeficit, stepsFor, activityFactor, energy, kcalFloor, macros, sleepPlan, trainPlan, dayShape, identityPlan,
  buildPlan,
} from './plan.js'
import { PLAN_PATHS, buildConfig } from './config.js'
import { normProfile, OBJECTIVES, IDENTITIES, PACES, CHRONOTYPES, WORK_KINDS, TRAIN_TIMES, READ_TIMES } from './person.js'
import { layoutFor, normLayout, DEFAULT_LAYOUT } from './layout.js'
import { CM } from '../char.js'
import { GOALS, EQUIPS, LEVELS, GROUPS, ISOLATION } from '../gymrec.js'
import { buildProgram, SPLITS as PROGRAM_SPLITS } from './program.js'
import { AREA_IDS, charDefaults } from '../store.js'

const NOW = new Date(2026, 10, 30, 12, 0, 0)
const prof = (o = {}) => normProfile({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, ...o})

// the profiles the expected numbers below were worked out for, by hand
const A = prof()                                                                               // 22-year-old 70 kg man leaning out
const B = prof({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle']})           // 30-year-old 60 kg woman building, 3 days
const TEEN = prof({body: {age: 17, sex: 'm', cm: 178, kg: 68}, sleep: {hours: 7}})             // under 18: no deficit
const LOW = prof({body: {age: 25, sex: 'f', cm: 175, kg: 54}})                                 // BMI 17.6: no deficit
const SHIFT = prof({objectives: ['fitness'], work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}})
const FREE = prof({objectives: ['mind', 'strength'], identities: ['intellectual', 'strong'], who: 'Builds things that last', work: {kind: 'none'}, mind: {read: 30, readAt: 'bed'}})
const plan = (p, o) => buildPlan(p, {now: NOW, ...o})
const chk = (path, v, pl, p) => PLAN_PATHS[path].check(v, pl, p)
const ok = value => ({ok: true, value})
const bad = r => { expect(r.ok).toBe(false); expect(typeof r.why).toBe('string'); expect(r.why.length).toBeGreaterThan(3); return r.why }

describe('what the objectives ask for', () => {
  it('trainGoal: the first training objective, then an identity, then fitness', () => {
    expect(trainGoal(A)).toBe('lean')
    expect(trainGoal(prof({objectives: ['mind', 'strength', 'lean']}))).toBe('strength')
    expect(trainGoal(prof({objectives: ['sleep'], identities: ['calm', 'shredded']}))).toBe('lean')
    expect(trainGoal(prof({objectives: ['sleep'], identities: ['strong']}))).toBe('strength')
    expect(trainGoal(prof({objectives: ['sleep'], identities: ['athlete']}))).toBe('fitness')
    expect(trainGoal(prof({objectives: ['social']}))).toBe('fitness')
    for (const o of OBJECTIVES) expect(GOALS.map(g => g[0])).toContain(trainGoal(prof({objectives: [o.id]})))
  })
  it('wantMode: only a ranked objective sets a deficit or a surplus', () => {
    expect(wantMode(A)).toBe('cut')
    expect(wantMode(B)).toBe('gain')
    expect(wantMode(prof({objectives: ['muscle', 'lean']}))).toBe('gain')
    expect(wantMode(prof({objectives: ['mind', 'lean', 'muscle']}))).toBe('cut')
    expect(wantMode(prof({objectives: ['strength']}))).toBe('maintain')
    expect(wantMode(prof({objectives: ['sleep'], identities: ['shredded']}))).toBe('maintain')
  })
  it('noDeficit: under 18, or BMI under 18.5', () => {
    expect(noDeficit(A)).toBe('')
    expect(noDeficit(TEEN)).toBe('minor')
    expect(noDeficit(LOW)).toBe('lowbmi')
    expect(noDeficit(prof({body: {age: 18, sex: 'm', cm: 180, kg: 60}}))).toBe('')          // BMI 18.52
    expect(noDeficit(prof({body: {age: 18, sex: 'm', cm: 180, kg: 59.9}}))).toBe('lowbmi')   // BMI 18.49
    expect(noDeficit(prof({body: {age: 17, sex: 'f', cm: 175, kg: 54}}))).toBe('minor')
  })
  it('stepsFor: 7,000 from the guide; 8,000 for fitness; 8,000 to 10,000 by pace when leaning out', () => {
    expect(stepsFor(B)).toBe(7000)
    expect(stepsFor(SHIFT)).toBe(8000)
    expect(PACES.map(x => stepsFor(prof({pace: x.id})))).toEqual([8000, 9000, 10000])
  })
})

describe('energy', () => {
  it('activityFactor: 1.2 + 0.035 a training day + 0.025 per 1,000 steps over 4,000, inside 1.2 to 1.75', () => {
    expect(activityFactor(3, 8000)).toBe(1.405)
    expect(activityFactor(3, 9000)).toBe(1.43)
    expect(activityFactor(5, 10000)).toBe(1.525)
    expect(activityFactor(6, 12000)).toBe(1.61)
    expect(activityFactor(2, 4000)).toBe(1.27)
    expect(activityFactor(0, 0)).toBe(1.2)
    expect(activityFactor(6, 30000)).toBe(1.75)
  })
  it('Mifflin-St Jeor, to the kilocalorie', () => {
    expect(energy(A)).toEqual({bmr: 1720, af: 1.43, need: 2460})        // 700 + 1125 − 110 + 5; × 1.43 = 2459.6
    expect(energy(B)).toEqual({bmr: 1320, af: 1.38, need: 1822})        // 600 + 1031.25 − 150 − 161 = 1320.25; × 1.38 = 1821.6
    expect(energy(TEEN)).toEqual({bmr: 1713, af: 1.43, need: 2450})     // 680 + 1112.5 − 85 + 5 = 1712.5
    expect(energy(LOW)).toEqual({bmr: 1348, af: 1.43, need: 1928})      // 540 + 1093.75 − 125 − 161 = 1347.75
    expect(energy(A, {days: 4, steps: 9000})).toEqual({bmr: 1720, af: 1.465, need: 2520})
    expect(energy(prof({body: {}}))).toBeNull()
    expect(energy(null)).toBeNull()
  })
  it('kcalFloor: resting need or 1,500 (men) / 1,200 (women), and never above the need itself', () => {
    expect(kcalFloor(A)).toBe(1720)
    expect(kcalFloor(B)).toBe(1320)
    expect(kcalFloor(prof({body: {age: 60, sex: 'f', cm: 150, kg: 45}, training: {daysPerWeek: 2}}))).toBe(1200)          // resting need 927
    expect(kcalFloor(prof({body: {age: 90, sex: 'm', cm: 140, kg: 40}, training: {daysPerWeek: 2}}))).toBe(1160)          // need 1,158 is under 1,500
    expect(kcalFloor(null)).toBeNull()
    expect(PLAN_BOUNDS.kcalFloor).toEqual({m: 1500, f: 1200})
  })
})

describe('macros', () => {
  it('a 22-year-old 70 kg man leaning out at a steady pace', () => {
    expect(macros(A)).toEqual({bmr: 1720, need: 2460, mode: 'cut', pct: -17.5, kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, meals: 4, rate: -0.39})
  })
  it('pace moves the deficit inside 15 to 20% and protein inside 1.8 to 2.2 g/kg', () => {
    expect(macros(prof({pace: 'gentle'}))).toMatchObject({need: 2417, kcal: 2060, pct: -14.8, rate: -0.32, protein: 126, fat: 57, carbs: 261})
    expect(macros(prof({pace: 'hard'}))).toMatchObject({need: 2503, kcal: 2010, pct: -19.7, rate: -0.45, protein: 154, fat: 56, carbs: 223})
  })
  it('a 30-year-old 60 kg woman building muscle on 3 days', () => {
    expect(macros(B)).toEqual({bmr: 1320, need: 1822, mode: 'gain', pct: 7, kcal: 1950, protein: 96, fat: 54, carbs: 270, water: 7, meals: 4, rate: 0.12})
    expect(macros(prof({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle'], pace: 'gentle'}))).toMatchObject({kcal: 1910, pct: 4.8, mode: 'gain'})
    expect(macros(prof({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle'], pace: 'hard'}))).toMatchObject({kcal: 2000, pct: 9.8, mode: 'gain'})
  })
  it('no deficit under 18: calories at need, protein at the default', () => {
    expect(macros(TEEN)).toEqual({bmr: 1713, need: 2450, mode: 'maintain', pct: 0, kcal: 2450, protein: 109, fat: 68, carbs: 351, water: 8, meals: 4, rate: 0})
    // a teenager who wants to build still gets the small surplus
    expect(macros(prof({body: {age: 17, sex: 'm', cm: 178, kg: 68}, objectives: ['muscle']}))).toMatchObject({mode: 'gain', kcal: 2540})
  })
  it('no deficit at a low weight for height', () => {
    expect(macros(LOW)).toEqual({bmr: 1348, need: 1928, mode: 'maintain', pct: 0.1, kcal: 1930, protein: 86, fat: 54, carbs: 275, water: 6, meals: 4, rate: 0})
  })
  it('maintains for every other objective', () => {
    for (const o of ['strength', 'fitness', 'mind', 'sleep', 'mood', 'social', 'career']) {
      const f = macros(prof({objectives: [o]}))
      expect(f.mode).toBe('maintain')
      expect(Math.abs(f.kcal - f.need)).toBeLessThanOrEqual(5)
      expect(f.protein).toBe(112)
    }
  })
  it('caps the expected loss by pace: 0.5% of body weight a week on gentle', () => {
    // 50 kg, 160 cm, 20-year-old man, 6 days: need 2,122; 15% under is 1,804, but 0.25 kg a week allows 275 kcal a day
    const p = prof({body: {age: 20, sex: 'm', cm: 160, kg: 50}, training: {daysPerWeek: 6}, pace: 'gentle'})
    expect(macros(p)).toMatchObject({bmr: 1405, need: 2122, kcal: 1850, pct: -12.8, rate: -0.25, mode: 'cut'})
    expect(buildPlan(p, {now: NOW}).why['food.kcal']).toMatch(/expected loss stays near 0\.5% of body weight a week/)
  })
  it('never goes under the floor', () => {
    // 45 kg, 150 cm, 60-year-old woman, 2 days, hard: need 1,316; 20% under is 1,053; the floor is 1,200
    const p = prof({body: {age: 60, sex: 'f', cm: 150, kg: 45}, training: {daysPerWeek: 2}, pace: 'hard'})
    expect(macros(p)).toEqual({bmr: 927, need: 1316, mode: 'cut', pct: -8.8, kcal: 1200, protein: 99, fat: 33, carbs: 127, water: 6, meals: 4, rate: -0.11})
    expect(buildPlan(p, {now: NOW}).why['food.kcal']).toMatch(/Held at the floor/)
    // need already under the fixed floor: no deficit at all, and the plan says so
    const q = prof({body: {age: 90, sex: 'm', cm: 140, kg: 40}, training: {daysPerWeek: 2}})
    expect(macros(q)).toMatchObject({bmr: 830, need: 1158, kcal: 1160, mode: 'maintain'})
    expect(buildPlan(q, {now: NOW}).why['food.kcal']).toMatch(/no room for a deficit/)
  })
  it('carbohydrate is what is left and never negative; fat keeps its floor', () => {
    const heavy = macros(prof({body: {age: 90, sex: 'f', cm: 150, kg: 200}, training: {daysPerWeek: 2}, pace: 'hard'}))
    expect(heavy.fat).toBeGreaterThanOrEqual(120)                      // 0.6 g/kg
    expect(4 * heavy.protein + 9 * heavy.fat).toBeLessThanOrEqual(heavy.kcal)
    expect(heavy.carbs).toBeGreaterThanOrEqual(0)
    expect(heavy.kcal).toBeGreaterThanOrEqual(heavy.bmr)
    expect(heavy.water).toBe(14)                                       // the water rule's own ceiling
  })
  it('water is the base figure of waterTarget(): 30 ml/kg in 250 ml glasses, 6 to 14', () => {
    expect(macros(A).water).toBe(8)                                    // 2,100 ml
    expect(macros(prof({body: {age: 22, sex: 'm', cm: 180, kg: 100}})).water).toBe(12)
    expect(macros(prof({body: {age: 22, sex: 'f', cm: 150, kg: 42}, objectives: ['fitness']})).water).toBe(6)
  })
  it('meals come from the profile', () => {
    expect(macros(prof({food: {meals: 3}})).meals).toBe(3)
  })
})

describe('sleepPlan', () => {
  it('wake from work start, commute and a 60-minute routine; bed = wake − hours; caffeine 9 h before bed', () => {
    expect(sleepPlan(A)).toEqual({wake: '07:30', bed: '23:30', hours: 8, caffeine: '14:30'})
    expect(sleepPlan(prof({work: {start: '08:40', commute: 20}}))).toMatchObject({wake: '07:15'})      // 07:20, down to the quarter hour
    expect(sleepPlan(prof({sleep: {hours: 9.5}}))).toEqual({wake: '07:30', bed: '22:00', hours: 9.5, caffeine: '13:00'})
  })
  it('is nudged by early or late type', () => {
    expect(CHRONOTYPES.map(c => sleepPlan(prof({sleep: {chronotype: c.id}})).wake)).toEqual(['07:00', '07:30', '07:45'])
  })
  it('a fixed wake time wins', () => {
    expect(sleepPlan(prof({sleep: {wake: '06:10', chronotype: 'late'}}))).toEqual({wake: '06:10', bed: '22:10', hours: 8, caffeine: '13:10'})
  })
  it('with no work it goes by type', () => {
    expect(CHRONOTYPES.map(c => sleepPlan(prof({work: {kind: 'none'}, sleep: {chronotype: c.id}})).wake)).toEqual(['06:30', '07:30', '08:30'])
    expect(sleepPlan(prof({work: {kind: 'fixed', days: []}})).wake).toBe('07:30')
  })
  it('a morning trainer wakes early enough to train and wash before leaving', () => {
    expect(sleepPlan(prof({training: {daysPerWeek: 3, at: 'morning', minutes: 75}}))).toEqual({wake: '06:00', bed: '22:00', hours: 8, caffeine: '13:00'})
    expect(sleepPlan(prof({sleep: {wake: '08:00'}}), {force: true}).wake).toBe('06:15')                // 09:00 − 30 − (30 + 60 + 45)
  })
  it('shift work is built on the usual shift, round the clock', () => {
    expect(sleepPlan(SHIFT)).toEqual({wake: '20:30', bed: '12:30', hours: 8, caffeine: '03:30'})
  })
  it('under 18 gets 8 hours at least', () => {
    expect(sleepPlan(TEEN)).toMatchObject({hours: 8, bed: '23:30'})
    expect(sleepPlan(prof({body: {age: 17, sex: 'm', cm: 178, kg: 68}, sleep: {hours: 9}})).hours).toBe(9)
    expect(sleepPlan(prof({sleep: {hours: 7}})).hours).toBe(7)
  })
})

describe('trainPlan', () => {
  it('split and day pattern by days available', () => {
    const t = n => trainPlan(prof({training: {daysPerWeek: n}}))
    expect([2, 3, 4, 5, 6].map(n => t(n).split)).toEqual(['full2', 'full3', 'ul4', 'ulf5', 'ppl6'])
    expect(t(2).days).toEqual([1, 4])
    expect(t(3).days).toEqual([1, 3, 5])
    expect(t(4).days).toEqual([1, 2, 4, 5])
    expect(t(5).days).toEqual([1, 2, 3, 5, 6])
    expect(t(6).days).toEqual([1, 2, 3, 4, 5, 6])
    for (const n of [2, 3, 4, 5, 6]) {
      expect(SPLITS[SPLIT_FOR[n]].days).toBe(n)
      expect(DAY_PATTERNS[n]).toHaveLength(n)
    }
  })
  it('uses the person’s own days when they match the count', () => {
    expect(trainPlan(prof({training: {daysPerWeek: 3, days: [0, 2, 4]}})).days).toEqual([0, 2, 4])
    expect(trainPlan(prof({training: {daysPerWeek: 3, days: [0, 2]}})).days).toEqual([1, 3, 5])
  })
  it('the 70 kg man leaning out', () => {
    expect(trainPlan(A)).toEqual({days: [1, 3, 5], minutes: 60, split: 'full3', goal: 'lean', equip: 'gym', level: 'new', steps: 9000, cardio: {perWeek: 2, minutes: 30, kind: 'steady'}, avoid: []})
  })
  it('cardio when leaning out or for fitness, and none otherwise', () => {
    expect(trainPlan(B).cardio).toBeNull()
    expect(trainPlan(prof({pace: 'hard'})).cardio).toEqual({perWeek: 3, minutes: 30, kind: 'steady'})
    expect(trainPlan(prof({pace: 'hard', training: {daysPerWeek: 6}})).cardio).toEqual({perWeek: 1, minutes: 30, kind: 'steady'})   // one day stays free
    expect(trainPlan(SHIFT).cardio).toEqual({perWeek: 2, minutes: 30, kind: 'steady'})
    expect(trainPlan(prof({objectives: ['fitness'], training: {daysPerWeek: 3, level: 'regular'}})).cardio).toEqual({perWeek: 2, minutes: 30, kind: 'interval'})
    expect(trainPlan(prof({objectives: ['strength']})).cardio).toBeNull()
  })
  it('carries equipment, level, session length and the movements to leave out', () => {
    expect(trainPlan(prof({training: {daysPerWeek: 4, minutes: 45, equip: 'home', level: 'regular', avoid: ['press', 'squat']}})))
      .toMatchObject({minutes: 45, equip: 'home', level: 'regular', avoid: ['squat', 'press'], split: 'ul4'})
  })
})

describe('dayShape', () => {
  const shape = (p, o) => dayShape(p, sleepPlan(p, o), trainPlan(p))
  it('fixed work, evening training: 30 minutes after getting home', () => {
    expect(shape(A)).toEqual({
      at: '18:00', slot: 'evening', fits: true,
      work: {days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00'},
      focus: [{at: '09:15', minutes: 90}],
      read: {at: '22:10', minutes: 20},
    })
  })
  it('never inside fixed or shift work hours: midday falls back to the evening', () => {
    expect(shape(prof({training: {daysPerWeek: 3, at: 'lunch'}}))).toMatchObject({at: '18:00', slot: 'evening'})
    expect(shape(prof({training: {daysPerWeek: 3, at: '12:30'}}))).toMatchObject({at: '18:00', slot: 'evening'})
    expect(shape(prof({training: {daysPerWeek: 3, at: '17:15'}}))).toMatchObject({at: '18:00', slot: 'evening'})    // still on the way home
    expect(shape(prof({training: {daysPerWeek: 3, at: 'lunch'}, work: {kind: 'flexible'}}))).toMatchObject({at: '13:00', slot: 'lunch'})
    expect(shape(prof({training: {daysPerWeek: 3, at: '12:30'}, work: {kind: 'flexible'}}))).toMatchObject({at: '12:30', slot: '12:30'})
  })
  it('a clock time is used when it fits', () => {
    expect(shape(prof({training: {daysPerWeek: 3, at: '19:30'}}))).toMatchObject({at: '19:30', slot: '19:30', fits: true})
    // weekend-only training is not bound by weekday work
    expect(shape(prof({training: {daysPerWeek: 2, days: [0, 6], at: '10:00'}}))).toMatchObject({at: '10:00', slot: '10:00'})
  })
  it('never within 2 hours of bed, nor during sleep', () => {
    expect(shape(prof({training: {daysPerWeek: 3, at: '21:00'}}))).toMatchObject({at: '18:00', slot: 'evening'})    // would end at 22:00, bed 23:30
    expect(shape(prof({training: {daysPerWeek: 3, at: '20:30'}}))).toMatchObject({at: '20:30'})                     // ends 21:30 exactly
    expect(shape(prof({training: {daysPerWeek: 3, at: '06:00'}}))).toMatchObject({at: '18:00', slot: 'evening'})    // asleep until 07:30
  })
  it('morning training: 30 minutes after waking, before the commute', () => {
    const p = prof({training: {daysPerWeek: 3, at: 'morning', minutes: 75}})
    expect(shape(p)).toMatchObject({at: '06:30', slot: 'morning', fits: true})
  })
  it('shift work and no work', () => {
    expect(shape(SHIFT)).toEqual({
      at: '07:00', slot: 'evening', fits: true,                         // 30 minutes after getting home from the night shift
      work: {days: [1, 2, 3, 4], start: '22:00', end: '06:00'},
      focus: [{at: '22:15', minutes: 90}],
      read: {at: '11:10', minutes: 20},
    })
    expect(shape(FREE)).toEqual({
      at: '18:00', slot: 'evening', fits: true, work: null,
      focus: [{at: '09:30', minutes: 90}, {at: '11:15', minutes: 90}],  // two hours after waking
      read: {at: '22:30', minutes: 30},                                 // ends as the phone goes down, 23:00
    })
    const m = prof({work: {kind: 'none'}, training: {daysPerWeek: 3, at: 'morning'}, mind: {read: 20, readAt: 'morning'}})
    expect(shape(m)).toMatchObject({at: '08:00', focus: [{at: '09:45', minutes: 90}], read: {at: '09:15', minutes: 20}})
  })
  it('focus blocks: one or two, 60 or 90 minutes, in the first half of the work day', () => {
    expect(shape(prof({pace: 'gentle'})).focus).toEqual([{at: '09:15', minutes: 60}])
    expect(shape(prof({pace: 'hard'})).focus).toEqual([{at: '09:15', minutes: 90}, {at: '11:00', minutes: 90}])
    expect(shape(prof({objectives: ['career']})).focus).toEqual([{at: '09:15', minutes: 90}, {at: '11:00', minutes: 90}])
    expect(shape(prof({objectives: ['mind'], pace: 'gentle'})).focus).toEqual([{at: '09:15', minutes: 90}])
    expect(shape(prof({identities: ['builder']})).focus).toHaveLength(2)
    // a four-hour work day has room for one block before its midpoint
    expect(shape(prof({objectives: ['mind'], work: {start: '09:00', end: '13:00'}})).focus).toEqual([{at: '09:15', minutes: 90}])
    // a block that would overlap midday training starts after it
    expect(shape(prof({pace: 'hard', work: {kind: 'flexible'}, training: {daysPerWeek: 3, at: '10:45'}})).focus).toEqual([{at: '09:15', minutes: 90}, {at: '12:00', minutes: 60}])
    // and is dropped when that would take it past the midpoint of the work day
    expect(shape(prof({pace: 'hard', work: {kind: 'flexible'}, training: {daysPerWeek: 3, at: '11:00'}})).focus).toEqual([{at: '09:15', minutes: 90}])
  })
  it('reading at the time asked, never inside the last 30 minutes before bed', () => {
    const r = (readAt, read = 20) => shape(prof({mind: {read, readAt}})).read
    expect(r('morning')).toEqual({at: '08:00', minutes: 20})
    expect(r('lunch')).toEqual({at: '13:00', minutes: 20})
    expect(r('evening')).toEqual({at: '22:10', minutes: 20})            // ends as the wind-down starts, 22:30
    expect(r('bed')).toEqual({at: '22:40', minutes: 20})               // ends as the phone goes down, 23:00
    expect(r('evening', 120)).toEqual({at: '20:30', minutes: 120})
    expect(r('bed', 0)).toBeNull()
    for (const x of READ_TIMES) for (const m of [5, 45, 120]) {
      const b = r(x.id, m)
      expect((+b.at.slice(0, 2) * 60 + +b.at.slice(3)) + b.minutes).toBeLessThanOrEqual(23 * 60)
    }
  })
  it('says when nothing fits, and buildPlan then moves the wake time', () => {
    // fixed wake 08:00, work 09:00 to 21:00: no evening, morning or midday slot
    const p = prof({sleep: {wake: '08:00'}, work: {start: '09:00', end: '21:00'}, training: {daysPerWeek: 5}})
    expect(shape(p).fits).toBe(false)
    const pl = plan(p)
    expect(pl.sleep).toEqual({wake: '06:15', bed: '22:15', hours: 8, caffeine: '13:15'})
    expect(pl.train.at).toBe('06:45')
    expect(pl.why['sleep.wake']).toMatch(/replaces your fixed wake time/)
    expect(pl.why['train.at']).toMatch(/does not fit around work/)
  })
})

describe('identityPlan', () => {
  it('each identity brings three rules and two won’ts with measures that exist', () => {
    expect(Object.keys(IDENTITY_LINES)).toEqual(IDENTITIES.map(x => x.id))
    for (const id of Object.keys(IDENTITY_LINES)) {
      const L = IDENTITY_LINES[id]
      expect(L.rules).toHaveLength(3)
      expect(L.wont).toHaveLength(2)
      for (const r of L.rules.concat(L.wont)) {
        expect(Object.keys(r)).toEqual(['t', 'm'])
        expect(Object.keys(CM)).toContain(r.m)
        expect(r.t.length).toBeLessThanOrEqual(60)
        expect(r.t).toMatch(/\.$/)
      }
      for (const r of L.wont) expect(r.t).toMatch(/^No /)
      const I = identityPlan(prof({identities: [id]}))
      for (const r of L.rules) expect(I.rules).toContainEqual(r)
      for (const r of L.wont) expect(I.wont).toContainEqual(r)
      expect(I.who).toMatch(/\.$/)
    }
  })
  it('one identity', () => {
    expect(identityPlan(prof({identities: ['shredded']}))).toEqual({
      who: 'Stays lean.',
      rules: [
        {t: 'Same wake time every day.', m: 'wake'}, {t: 'Train three times a week.', m: 'train3'},
        {t: 'Protein target most days.', m: 'protein'}, {t: 'Steps target every day.', m: 'steps'}, {t: 'Weigh in weekly, judge the average.', m: 'none'},
        {t: 'Low for two weeks: see a GP.', m: 'none'}],
      wont: [
        {t: 'No phone in bed.', m: 'phone'}, {t: 'No caffeine after {coffee}.', m: 'caf'},
        {t: 'No liquid calories on weekdays.', m: 'none'}, {t: 'No more than 4 drinks.', m: 'drinks4'},
        {t: 'No training through injury.', m: 'none'}, {t: 'No crash diets.', m: 'none'}],
      areas: ['fuel', 'train', 'sleep'],
      season: {name: 'Lean out', prio: ['Hold the calorie target six days in seven.', 'Same wake time, seven days a week.', 'Every planned session, every week.']},
    })
  })
  it('combined identities and the person’s own words', () => {
    const I = identityPlan(FREE)
    expect(I.who).toBe('Reads every day. Lifts heavy. Builds things that last.')
    expect(I.rules.map(r => r.t)).toEqual([
      'Same wake time every day.', 'Train three times a week.',
      'Read every day.', 'Add a rep or a little weight each session.', 'One focus block a day.', 'Protein target most days.', 'Test yourself instead of rereading.',
      'Low for two weeks: see a GP.'])
    expect(I.wont).toHaveLength(8)
    expect(I.wont.slice(-2).map(r => r.t)).toEqual(['No training through injury.', 'No crash diets.'])
    expect(I.areas).toEqual(['focus', 'train', 'sleep'])
    expect(I.season).toEqual({name: 'Sharpen the mind', prio: ['One focus block every work day.', 'Progress the main lifts every week.', 'Same wake time, seven days a week.']})
  })
  it('never more than eight lines a list, three areas or three priorities; no line twice', () => {
    for (const a of IDENTITIES) for (const b of IDENTITIES) for (const c of IDENTITIES) {
      const I = identityPlan(prof({identities: [a.id, b.id, c.id], objectives: ['lean', 'mind', 'social'], who: 'w'.repeat(160)}))
      for (const list of [I.rules, I.wont]) {
        expect(list.length).toBeLessThanOrEqual(8)
        expect(list.length).toBeGreaterThanOrEqual(5)
        expect(new Set(list.map(r => r.t)).size).toBe(list.length)
      }
      expect(I.areas).toHaveLength(3)
      expect(I.season.prio).toHaveLength(3)
      expect(I.who.length).toBeLessThanOrEqual(160)
    }
  })
  it('with no identity the objectives choose the lines', () => {
    expect(identityPlan(B).rules.map(r => r.t)).toContain('Creatine every day.')
    expect(identityPlan(B).who).toBe('')
    expect(identityPlan(prof({objectives: ['social']})).rules.map(r => r.t)).toContain('Plans with people every week.')
  })
  it('the training line follows the days', () => {
    const line = n => identityPlan(prof({training: {daysPerWeek: n}})).rules[1]
    expect(line(2)).toEqual({t: 'Train twice a week.', m: 'none'})
    expect(line(3)).toEqual(charDefaults().rules[1])
    expect(line(6)).toEqual({t: 'Train six times a week.', m: 'train3'})
  })
  it('areas come from the ranked objectives, then the identities, then sleep', () => {
    const areas = (objectives, identities = []) => identityPlan(prof({objectives, identities})).areas
    expect(areas(['muscle'])).toEqual(['train', 'fuel', 'sleep'])
    expect(areas(['sleep', 'social', 'mood'])).toEqual(['sleep', 'people', 'mood'])
    expect(areas(['career'], ['calm'])).toEqual(['focus', 'mood', 'sleep'])
    expect(areas(['fitness'])).toEqual(['train', 'sleep'])
    for (const o of OBJECTIVES) for (const a of areas([o.id])) expect(AREA_IDS).toContain(a)
  })
  it('every season name and priority fits the season form', () => {
    for (const o of OBJECTIVES) {
      const s = identityPlan(prof({objectives: [o.id]})).season
      expect(s.name.length).toBeLessThanOrEqual(40)
      for (const x of s.prio) expect(x.length).toBeLessThanOrEqual(60)
      expect(new Set(s.prio).size).toBe(3)
    }
  })
})

describe('buildPlan', () => {
  it('has the contract shape', () => {
    const p = plan(A)
    expect(Object.keys(p)).toEqual(['v', 'built', 'food', 'sleep', 'train', 'day', 'identity', 'layout', 'why'])
    expect(p.v).toBe(1)
    expect(p.built).toBe('2026-11-30')
    expect(Object.keys(p.food)).toEqual(['bmr', 'need', 'mode', 'pct', 'kcal', 'protein', 'fat', 'carbs', 'water', 'meals', 'rate'])
    expect(Object.keys(p.sleep)).toEqual(['wake', 'bed', 'hours', 'caffeine'])
    expect(Object.keys(p.train)).toEqual(['days', 'at', 'minutes', 'split', 'goal', 'equip', 'level', 'steps', 'cardio', 'avoid'])
    expect(Object.keys(p.day)).toEqual(['work', 'focus', 'read'])
    expect(Object.keys(p.identity)).toEqual(['who', 'rules', 'wont', 'areas', 'season'])
    expect(Object.keys(p.layout)).toEqual(['today', 'system', 'nav', 'hidden'])
    expect(p.food).toEqual(macros(A))
    expect(p.sleep).toEqual(sleepPlan(A))
    expect(p.train).toEqual({...trainPlan(A), at: '18:00'})
    expect(p.identity).toEqual(identityPlan(A))
  })
  it('is null until the profile is complete, and never throws', () => {
    for (const v of [null, undefined, {}, 'x', prof({objectives: []}), prof({body: {age: 22, sex: 'm', cm: 180}}), prof({training: {}})]) expect(buildPlan(v)).toBeNull()
  })
  it('is deterministic and survives JSON', () => {
    expect(plan(FREE)).toEqual(plan(FREE))
    expect(JSON.parse(JSON.stringify(plan(FREE)))).toEqual(plan(FREE))
    expect(buildPlan(A).built).toMatch(/^\d{4}-\d\d-\d\d$/)
  })
  it('takes its layout from layoutFor', () => {
    expect(plan(A).layout).toEqual(normLayout(layoutFor(A)))
    expect(plan(A).layout.today.slice(0, 3)).toEqual(['timeline', 'targets', 'water'])
    expect(plan(FREE).layout.nav.slice(0, 2)).toEqual(['overview', 'know'])
    expect(plan(A).layout.hidden).toEqual([])
  })
  it('gives one plain reason for every path (the whole definition: plan, areas and policy)', () => {
    for (const p of [A, B, TEEN, LOW, SHIFT, FREE]) {
      const why = buildConfig(p, {now: NOW}).why
      expect(Object.keys(why)).toEqual(Object.keys(PLAN_PATHS).sort((a, b) => Object.keys(why).indexOf(a) - Object.keys(why).indexOf(b)))
      for (const path of Object.keys(PLAN_PATHS)) {
        expect(typeof why[path]).toBe('string')
        expect(why[path].length).toBeGreaterThan(20)
        expect(why[path].length).toBeLessThanOrEqual(PLAN_BOUNDS.text.why)
        expect(why[path]).not.toMatch(/[!<>]|undefined|NaN|null|guarantee|proven|best ever/i)
        expect(why[path]).toMatch(/[.]$/)
      }
    }
  })
  it('says why there is no deficit, and to see a doctor', () => {
    expect(plan(TEEN).why['food.kcal']).toBe('Set at your estimated need of 2,450 kcal. No deficit is planned under 18, because you are still growing. It is worth seeing a doctor before trying to lose weight.')
    expect(plan(LOW).why['food.kcal']).toBe('Set at your estimated need of 1,928 kcal. Your weight is already low for your height, so no deficit is planned. It is worth seeing a doctor before trying to lose weight.')
    expect(plan(TEEN).food.mode).toBe('maintain')
    expect(plan(LOW).food.mode).toBe('maintain')
  })
  it('explains the numbers it chose', () => {
    const w = plan(A).why
    expect(w['food.kcal']).toBe('About 18% under the 2,460 kcal the Mifflin-St Jeor equation estimates you use, which should mean about 0.39 kg a week. An estimate: judge it by your weekly weight average.')
    expect(w['food.protein']).toBe('2.0 g per kg of body weight. Your guide’s range is 1.6 to 2.2 g/kg; the higher end helps keep muscle while leaning out.')
    expect(w['sleep.wake']).toBe('Leaves 60 minutes before you need to leave for work. Same time on weekends: a fixed wake time anchors your body clock.')
    expect(w['sleep.bed']).toBe('8 hours before your wake time. Last caffeine at 2:30 pm, 9 hours before bed.')
    expect(w['train.at']).toBe('30 minutes after you get home from work.')
    expect(plan(B).why['food.kcal']).toMatch(/^About 7% over the 1,822 kcal/)
    expect(plan(FREE).why['day.read']).toBe('Ends as the phone goes down, 30 minutes before bed. Paper or an e-reader, not a phone.')
    expect(plan(FREE).why['sleep.wake']).toMatch(/in-between type/)
    expect(plan(SHIFT).why['sleep.wake']).toMatch(/usual shift/)
    expect(plan(prof({training: {daysPerWeek: 3, at: 'lunch'}})).why['train.at']).toBe('30 minutes after you get home from work. Your preferred time does not fit around work, the commute and bed.')
    expect(plan(prof({training: {daysPerWeek: 3, at: '19:30'}})).why['train.at']).toBe('The time you asked for.')
    expect(plan(TEEN).why['sleep.bed']).toMatch(/8 at least under 18/)
  })
  it('names the splits as the program generator does, and its training section builds a program', () => {
    expect(Object.keys(SPLITS)).toEqual(Object.keys(PROGRAM_SPLITS))
    for (const id of Object.keys(SPLITS)) expect(SPLITS[id]).toEqual({t: PROGRAM_SPLITS[id].t, days: PROGRAM_SPLITS[id].days})
    for (const p of [A, B, SHIFT, FREE, prof({training: {daysPerWeek: 6, equip: 'home', avoid: ['squat']}}), prof({training: {daysPerWeek: 2, equip: 'dumbbells', level: 'regular'}})]) {
      const t = plan(p).train, g = buildProgram(t)
      expect(g).toMatchObject({v: 1, split: t.split})
      expect(g.sessions.length).toBeGreaterThanOrEqual(2)
      expect(g.order.length).toBeGreaterThanOrEqual(2)
    }
  })
  it('2 against 6 training days', () => {
    const two = plan(prof({training: {daysPerWeek: 2}})), six = plan(prof({training: {daysPerWeek: 6}}))
    expect(two.train).toMatchObject({days: [1, 4], split: 'full2'})
    expect(six.train).toMatchObject({days: [1, 2, 3, 4, 5, 6], split: 'ppl6', cardio: {perWeek: 1, minutes: 30, kind: 'steady'}})
    expect(two.food).toMatchObject({need: 2399, kcal: 1980})            // 1,720 × 1.395; 17.5% under, up to the next 10
    expect(six.food).toMatchObject({need: 2640, kcal: 2180})            // 1,720 × 1.535
    expect(six.food.need - two.food.need).toBe(241)
  })
})
