import { describe, it, expect } from 'vitest'
import {
  PLAN_BOUNDS, SPLITS, SPLIT_FOR, DAY_PATTERNS, CARDIO_KINDS, IDENTITY_LINES,
  trainGoal, wantMode, noDeficit, stepsFor, activityFactor, energy, kcalFloor, macros, sleepPlan, trainPlan, dayShape, identityPlan,
  buildPlan,
} from './plan.js'
import { PLAN_PATHS, PLAN_GROUPS, getPath, setPath, checkChanges, normPlan } from './config.js'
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
  it('gives one plain reason for every path', () => {
    for (const p of [A, B, TEEN, LOW, SHIFT, FREE]) {
      const why = plan(p).why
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

describe('PLAN_PATHS', () => {
  const pa = plan(A)
  it('lists every changeable value with a label, a group, a hint and a formatter', () => {
    expect(Object.keys(PLAN_PATHS)).toEqual([
      'food.kcal', 'food.protein', 'food.fat', 'food.water', 'food.meals',
      'sleep.wake', 'sleep.bed',
      'train.split', 'train.days', 'train.at', 'train.minutes', 'train.goal', 'train.equip', 'train.level', 'train.steps', 'train.cardio', 'train.avoid',
      'day.focus', 'day.read',
      'identity.who', 'identity.rules', 'identity.wont', 'identity.areas', 'identity.season',
      'layout.today', 'layout.system', 'layout.nav', 'layout.hidden',
    ])
    const groups = PLAN_GROUPS.map(g => g.id)
    expect(groups).toEqual(['food', 'sleep', 'train', 'day', 'identity', 'layout'])
    for (const [path, d] of Object.entries(PLAN_PATHS)) {
      expect(d.group).toBe(path.split('.')[0])
      expect(groups).toContain(d.group)
      expect(d.label).toMatch(/^[A-Z]/)
      expect(d.hint.length).toBeGreaterThan(3)
      expect(typeof d.fmt(getPath(pa, path))).toBe('string')
      expect(getPath(pa, path)).not.toBeUndefined()
    }
  })
  it('formats values as text', () => {
    const f = path => PLAN_PATHS[path].fmt(getPath(pa, path))
    expect(f('food.kcal')).toBe('2,030 kcal')
    expect(f('food.protein')).toBe('140 g')
    expect(f('food.water')).toBe('8 glasses')
    expect(f('sleep.wake')).toBe('7:30 am')
    expect(f('sleep.bed')).toBe('11:30 pm')
    expect(f('train.split')).toBe('Full body, 3 days')
    expect(f('train.days')).toBe('Mon, Wed, Fri')
    expect(f('train.at')).toBe('6:00 pm')
    expect(f('train.minutes')).toBe('60 min')
    expect(f('train.goal')).toBe('Lose fat, keep muscle')
    expect(f('train.equip')).toBe('Full gym')
    expect(f('train.level')).toBe('New to lifting')
    expect(f('train.steps')).toBe('9,000 steps')
    expect(f('train.cardio')).toBe('2 × 30 min steady')
    expect(f('train.avoid')).toBe('None')
    expect(f('day.focus')).toBe('9:15 am (90 min)')
    expect(f('day.read')).toBe('10:10 pm, 20 min')
    expect(f('identity.areas')).toBe('Food, Training, Sleep')
    expect(f('identity.season')).toBe('Lean out · Hold the calorie target six days in seven. · Same wake time, seven days a week. · Every planned session, every week.')
    expect(f('layout.nav')).toBe('Overview, Gym, Areas, Simulate, Him, Know')
    expect(f('layout.hidden')).toBe('None')
    expect(PLAN_PATHS['train.cardio'].fmt(null)).toBe('None')
    expect(PLAN_PATHS['day.read'].fmt(null)).toBe('None')
    expect(PLAN_PATHS['train.avoid'].fmt(['squat', 'press'])).toBe('Squat, Press')
    expect(PLAN_PATHS['layout.hidden'].fmt(['water', 'know'])).toBe('Water, Know')
    for (const d of Object.values(PLAN_PATHS)) for (const v of [undefined, null, 5, 'x', {}, []]) expect(typeof d.fmt(v)).toBe('string')
  })
  it('offers the options of the id paths', () => {
    expect(PLAN_PATHS['train.split'].options().map(o => o.id)).toEqual(['full2', 'full3', 'ul4', 'ulf5', 'ppl6'])
    expect(PLAN_PATHS['train.goal'].options()).toEqual(GOALS.map(([id, t]) => ({id, t})))
    expect(PLAN_PATHS['train.equip'].options()).toEqual(EQUIPS.map(([id, t]) => ({id, t})))
    expect(PLAN_PATHS['train.level'].options()).toEqual(LEVELS.map(([id, t]) => ({id, t})))
    expect(PLAN_PATHS['identity.areas'].options().map(o => o.id)).toEqual(AREA_IDS)
    expect(PLAN_PATHS['train.avoid'].options().map(o => o.id)).toEqual(['squat', 'hinge', 'push', 'pull', 'press', ...Object.keys(ISOLATION), 'core'])
    expect(PLAN_PATHS['identity.rules'].options().map(o => o.id).sort()).toEqual(Object.keys(CM).sort())
  })

  describe('food.kcal', () => {
    const c = (v, pl = pa, p = A) => chk('food.kcal', v, pl, p)
    it('accepts, and rounds to the nearest 10', () => {
      expect(c(2030)).toEqual(ok(2030))
      expect(c(2034.9)).toEqual(ok(2030))
      expect(c(2105)).toEqual(ok(2110))
      expect(c(1850)).toEqual(ok(1850))     // 24.8% under 2,460
      expect(c(1720)).toEqual({ok: false, why: 'More than 25% under your estimated need of 2,460 kcal.'})
      expect(c(2820)).toEqual(ok(2820))
    })
    it('rejects what is not a number', () => {
      for (const v of ['2000', null, undefined, NaN, Infinity, [], {}, true]) expect(bad(c(v))).toBe('That is not a number.')
    })
    it('rejects calories under the floor', () => {
      expect(bad(c(1710))).toBe('Under the floor of 1,720 kcal: the plan never goes below resting need.')
      expect(bad(c(0))).toMatch(/floor/)
      expect(bad(c(-500))).toMatch(/floor/)
      const small = prof({body: {age: 60, sex: 'f', cm: 150, kg: 45}, training: {daysPerWeek: 2}, pace: 'hard'})
      expect(bad(chk('food.kcal', 1190, plan(small), small))).toBe('Under the floor of 1,200 kcal: the plan never goes below resting need.')
      expect(chk('food.kcal', 1200, plan(small), small)).toEqual(ok(1200))
    })
    it('rejects more than 25% under need, or more than 15% over', () => {
      expect(bad(c(1840))).toBe('More than 25% under your estimated need of 2,460 kcal.')
      expect(bad(c(2830))).toBe('More than 15% over your estimated need of 2,460 kcal.')
      expect(bad(c(9000))).toMatch(/15% over/)
    })
    it('rejects a loss faster than 1% of body weight a week', () => {
      // 40 kg woman, need 1,800 with 6 days and 15,000 steps: 25% under is 1,350, but 0.4 kg a week allows 440 kcal a day
      const p = prof({body: {age: 18, sex: 'f', cm: 147, kg: 40}, training: {daysPerWeek: 6}, pace: 'hard'})
      const pl = setPath(plan(p), 'train.steps', 15000)
      expect(pl.food.need).toBe(1800)
      expect(bad(chk('food.kcal', 1350, pl, p))).toBe('That would mean losing more than about 1% of body weight a week.')
      expect(chk('food.kcal', 1360, pl, p)).toEqual(ok(1360))
    })
    it('rejects any deficit under 18 and at a low weight for height, and says to see a doctor', () => {
      const pt = plan(TEEN), pl = plan(LOW)
      expect(bad(chk('food.kcal', 2440, pt, TEEN))).toBe('No deficit is planned under 18. A doctor is the right person to ask about losing weight.')
      expect(chk('food.kcal', 2450, pt, TEEN)).toEqual(ok(2450))
      expect(chk('food.kcal', 2600, pt, TEEN)).toEqual(ok(2600))
      expect(bad(chk('food.kcal', 1920, pl, LOW))).toBe('Weight is already low for height, so no deficit is planned. It is worth seeing a doctor first.')
      expect(chk('food.kcal', 1930, pl, LOW)).toEqual(ok(1930))
    })
    it('rejects calories that protein and fat alone would exceed', () => {
      const pl = plan(A)
      pl.food.fat = 150                                                 // 560 + 1,350 kcal
      expect(bad(c(1900, pl))).toBe('Protein and fat alone come to more than that.')
      expect(c(1910, pl)).toEqual(ok(1910))
    })
    it('judges against the need of the plan in force, not a stored number', () => {
      const pl = plan(A)
      pl.food.need = 9999
      pl.food.bmr = 1
      expect(c(2030, pl)).toEqual(ok(2030))
      expect(bad(c(1710, pl))).toMatch(/1,720/)
    })
  })

  it('food.protein: 1.2 to 2.2 g/kg, whole grams, inside the calories', () => {
    const c = (v, pl = pa) => chk('food.protein', v, pl, A)
    expect(c(140)).toEqual(ok(140))
    expect(c(139.6)).toEqual(ok(140))
    expect(c(84)).toEqual(ok(84))
    expect(c(154)).toEqual(ok(154))
    expect(bad(c(83))).toBe('Between 84 and 154 g for your weight (1.2 to 2.2 g per kg).')
    expect(bad(c(155))).toMatch(/Between 84 and 154/)
    expect(bad(c('140'))).toBe('That is not a number.')
    const pl = plan(A)
    pl.food.fat = 180                                                   // leaves 410 kcal
    expect(bad(c(110, pl))).toBe('That does not fit inside your calories.')
    expect(c(102, pl)).toEqual(ok(102))
  })
  it('food.fat: at least 0.6 g/kg, at most 1.5 g/kg or 35% of calories', () => {
    const c = (v, pl = pa) => chk('food.fat', v, pl, A)
    expect(c(56)).toEqual(ok(56))
    expect(c(55.5)).toEqual(ok(56))
    expect(c(42)).toEqual(ok(42))
    expect(c(105)).toEqual(ok(105))
    expect(bad(c(41))).toBe('Between 42 and 105 g for your weight and calories.')
    expect(bad(c(106))).toMatch(/Between 42 and 105/)
    expect(bad(c(null))).toBe('That is not a number.')
    const pl = plan(A)
    pl.food.protein = 300                                               // leaves 830 kcal
    expect(bad(c(95, pl))).toBe('That does not fit inside your calories.')
    expect(c(92, pl)).toEqual(ok(92))
  })
  it('food.water and food.meals', () => {
    expect(chk('food.water', 8, pa, A)).toEqual(ok(8))
    expect(chk('food.water', 8.4, pa, A)).toEqual(ok(8))
    expect(chk('food.water', 14, pa, A)).toEqual(ok(14))
    expect(bad(chk('food.water', 5, pa, A))).toBe('Between 6 and 14 glasses.')
    expect(bad(chk('food.water', 15, pa, A))).toBe('Between 6 and 14 glasses.')
    expect(bad(chk('food.water', '8', pa, A))).toBe('That is not a number.')
    expect(chk('food.meals', 3, pa, A)).toEqual(ok(3))
    expect(chk('food.meals', 3.4, pa, A)).toEqual(ok(3))
    expect(bad(chk('food.meals', 1, pa, A))).toBe('Between 2 and 5 meals.')
    expect(bad(chk('food.meals', 6, pa, A))).toBe('Between 2 and 5 meals.')
    expect(bad(chk('food.meals', {}, pa, A))).toBe('That is not a number.')
  })

  it('sleep.wake: a clock time 6 to 10 hours after bed', () => {
    const c = v => chk('sleep.wake', v, pa, A)       // bed 23:30
    expect(c('07:30')).toEqual(ok('07:30'))
    expect(c('7:30')).toEqual(ok('07:30'))
    expect(c('05:30')).toEqual(ok('05:30'))          // 6 hours
    expect(c('09:30')).toEqual(ok('09:30'))          // 10 hours
    expect(bad(c('05:15'))).toBe('That leaves under 6 hours in bed.')
    expect(bad(c('09:45'))).toBe('That is over 10 hours in bed.')
    for (const v of ['25:00', '07:60', 'early', 730, null, '', ['07:30']]) expect(bad(c(v))).toBe('That is not a clock time.')
  })
  it('sleep.bed: 6 to 10 hours before wake, and training still ends 2 hours before it', () => {
    const c = (v, pl = pa) => chk('sleep.bed', v, pl, A)   // wake 07:30, training 18:00 to 19:00
    expect(c('23:30')).toEqual(ok('23:30'))
    expect(c('01:30')).toEqual(ok('01:30'))
    expect(c('21:30')).toEqual(ok('21:30'))
    expect(bad(c('01:45'))).toBe('That leaves under 6 hours in bed.')
    expect(bad(c('21:15'))).toBe('That is over 10 hours in bed.')
    expect(bad(c('11pm'))).toBe('That is not a clock time.')
    const late = plan(A)
    late.train.at = '20:00'
    expect(bad(c('22:30', late))).toBe('Training would then end within 2 hours of bed. Move training first.')
    expect(c('23:00', late)).toEqual(ok('23:00'))
    expect(bad(c('23:00', {}))).toMatch(/no sleep times/)
  })

  it('train.split: a known split that covers the training days', () => {
    const c = (v, pl = pa) => chk('train.split', v, pl, A)
    expect(c('full3')).toEqual(ok('full3'))
    expect(c('ul4')).toEqual(ok('ul4'))
    expect(c('ppl6')).toEqual(ok('ppl6'))
    expect(bad(c('full2'))).toBe('Full body, 2 days covers 2 days and the plan has 3. Change the days first.')
    for (const v of ['abc', 5, null, 'constructor', ['full3']]) expect(bad(c(v))).toBe('Not a known split.')
  })
  it('train.days: 2 to 6 days of the week, no more than the split covers', () => {
    const c = (v, pl = pa, p = A) => chk('train.days', v, pl, p)
    expect(c([1, 3, 5])).toEqual(ok([1, 3, 5]))
    expect(c([5, 1, 3, 1])).toEqual(ok([1, 3, 5]))
    expect(c([0, 6])).toEqual(ok([0, 6]))
    expect(bad(c([1]))).toBe('Between 2 and 6 training days.')
    expect(bad(c([1, 1]))).toBe('Between 2 and 6 training days.')
    expect(bad(c([1, 2, 3, 4]))).toBe('Full body, 3 days covers 3 days. Change the split first.')
    expect(bad(c([1, 7]))).toBe('Days are numbered 0 (Sunday) to 6.')
    expect(bad(c(['1', 3]))).toBe('Days are numbered 0 (Sunday) to 6.')
    expect(bad(c([1.5, 3]))).toBe('Days are numbered 0 (Sunday) to 6.')
    expect(bad(c('Mon'))).toBe('That is not a list.')
    expect(bad(c([0, 1, 2, 3, 4, 5, 6], {...pa, train: {...pa.train, split: 'ppl6'}}))).toBe('Between 2 and 6 training days.')
    // weekend training at 10:00 is fine; adding a work day at that hour is not
    const wk = prof({training: {daysPerWeek: 2, days: [0, 6], at: '10:00'}}), pw = plan(wk)
    expect(pw.train).toMatchObject({days: [0, 6], at: '10:00'})
    expect(bad(c([1, 6], pw, wk))).toBe('That falls inside your work hours on a work day.')
  })
  it('train.at: a clock time outside work hours that ends 2 hours before bed', () => {
    const c = (v, pl = pa, p = A) => chk('train.at', v, pl, p)   // wake 07:30, work 09:00 to 17:00, bed 23:30, 60 minutes
    expect(c('18:00')).toEqual(ok('18:00'))
    expect(c('8:00')).toEqual(ok('08:00'))                      // ends as work starts
    expect(c('17:00')).toEqual(ok('17:00'))
    expect(c('20:30')).toEqual(ok('20:30'))                     // ends 21:30
    expect(bad(c('08:30'))).toBe('That falls inside your work hours on a work day.')
    expect(bad(c('12:00'))).toBe('That falls inside your work hours on a work day.')
    expect(bad(c('16:59'))).toBe('That falls inside your work hours on a work day.')
    expect(bad(c('20:45'))).toBe('That ends within 2 hours of bed, or during sleep.')
    expect(bad(c('06:00'))).toBe('That ends within 2 hours of bed, or during sleep.')
    expect(bad(c('noon'))).toBe('That is not a clock time.')
    expect(bad(c(1800))).toBe('That is not a clock time.')
    const flex = prof({work: {kind: 'flexible'}})
    expect(c('12:00', plan(flex), flex)).toEqual(ok('12:00'))
    expect(c('12:00', plan(FREE), FREE)).toEqual(ok('12:00'))
  })
  it('train.minutes: 30 to 120, to the nearest 5, still ending 2 hours before bed', () => {
    const c = (v, pl = pa) => chk('train.minutes', v, pl, A)
    expect(c(60)).toEqual(ok(60))
    expect(c(62)).toEqual(ok(60))
    expect(c(120)).toEqual(ok(120))
    expect(bad(c(25))).toBe('Between 30 and 120 minutes.')
    expect(bad(c(125))).toBe('Between 30 and 120 minutes.')
    expect(bad(c('60'))).toBe('That is not a number.')
    const late = plan(A)
    late.train.at = '20:30'
    expect(bad(c(90, late))).toBe('That ends within 2 hours of bed, or during sleep.')
  })
  it('train.goal, train.equip, train.level: ids from gymrec', () => {
    for (const [id] of GOALS) expect(chk('train.goal', id, pa, A)).toEqual(ok(id))
    for (const [id] of EQUIPS) expect(chk('train.equip', id, pa, A)).toEqual(ok(id))
    for (const [id] of LEVELS) expect(chk('train.level', id, pa, A)).toEqual(ok(id))
    expect(bad(chk('train.goal', 'bulk', pa, A))).toBe('Not a known goal.')
    expect(bad(chk('train.goal', 3, pa, A))).toBe('Not a known goal.')
    expect(bad(chk('train.equip', 'Full gym', pa, A))).toBe('Not a known equipment choice.')
    expect(bad(chk('train.level', 'elite', pa, A))).toBe('Not a known level.')
    expect(bad(chk('train.level', null, pa, A))).toBe('Not a known level.')
  })
  it('train.steps: 4,000 to 15,000, to the nearest 500', () => {
    const c = v => chk('train.steps', v, pa, A)
    expect(c(9000)).toEqual(ok(9000))
    expect(c(8432)).toEqual(ok(8500))
    expect(c(8249)).toEqual(ok(8000))
    expect(c(15000)).toEqual(ok(15000))
    expect(bad(c(3500))).toBe('Between 4,000 and 15,000 steps.')
    expect(bad(c(15500))).toBe('Between 4,000 and 15,000 steps.')
    expect(bad(c('9000'))).toBe('That is not a number.')
  })
  it('train.cardio: none, or sessions, minutes and a kind', () => {
    const c = v => chk('train.cardio', v, pa, A)
    expect(c(null)).toEqual(ok(null))
    expect(c({perWeek: 2, minutes: 30, kind: 'steady'})).toEqual(ok({perWeek: 2, minutes: 30, kind: 'steady'}))
    expect(c({perWeek: 2.4, minutes: 28, kind: 'interval', extra: 1})).toEqual(ok({perWeek: 2, minutes: 30, kind: 'interval'}))
    expect(c({perWeek: 0, minutes: 30, kind: 'steady'})).toEqual(ok(null))
    expect(bad(c({perWeek: 6, minutes: 30, kind: 'steady'}))).toBe('Between 1 and 5 sessions a week.')
    expect(bad(c({perWeek: 2, minutes: 5, kind: 'steady'}))).toBe('Between 10 and 60 minutes.')
    expect(bad(c({perWeek: 2, minutes: 65, kind: 'steady'}))).toBe('Between 10 and 60 minutes.')
    expect(bad(c({perWeek: 2, minutes: 30, kind: 'hiit'}))).toBe('Not a known kind of cardio.')
    expect(bad(c({perWeek: '2', minutes: 30, kind: 'steady'}))).toBe('That is not a number.')
    for (const v of [[], 'x', 3, undefined]) expect(bad(c(v))).toMatch(/Cardio is/)
    expect(CARDIO_KINDS.map(k => k.id)).toEqual(['steady', 'interval'])
  })
  it('train.avoid: movements, accessories and curated exercises, as the program generator reads them', () => {
    const c = v => chk('train.avoid', v, pa, A)
    expect(c([])).toEqual(ok([]))
    expect(c(['press', 'squat', 'press'])).toEqual(ok(['squat', 'press']))
    // 0043 is the back squat, 0585 the leg extension (gymrec GROUPS and ISOLATION)
    expect(c(['0585', 'core', '0043', 'press', 'quads', 'squat'])).toEqual(ok(['squat', 'press', 'quads', 'core', '0585', '0043']))
    expect(PLAN_PATHS['train.avoid'].fmt(['squat', 'quads', 'core', '0043'])).toBe('Squat, Quads, Core, Back squat')
    expect(bad(c(['jump']))).toBe('Not a known movement or exercise.')
    expect(bad(c(['99999']))).toBe('Not a known movement or exercise.')
    expect(bad(c(['toString']))).toBe('Not a known movement or exercise.')
    expect(bad(c([1]))).toBe('Not a known movement or exercise.')
    expect(bad(c('push'))).toBe('That is not a list.')
    const many = [...new Set(Object.values(GROUPS).flatMap(g => Object.values(g.ex).flat().map(x => x.id)))].slice(0, 21)
    expect(many).toHaveLength(21)
    expect(bad(c(many))).toBe('20 at most.')
    expect(c(many.slice(0, 20))).toEqual(ok(many.slice(0, 20)))
  })

  it('day.focus: up to two blocks of 25 to 120 minutes that do not overlap', () => {
    const c = v => chk('day.focus', v, pa, A)
    expect(c([])).toEqual(ok([]))
    expect(c([{at: '09:15', minutes: 90}])).toEqual(ok([{at: '09:15', minutes: 90}]))
    expect(c([{at: '11:00', minutes: 62}, {at: '9:15', minutes: 88, x: 1}])).toEqual(ok([{at: '09:15', minutes: 90}, {at: '11:00', minutes: 60}]))
    expect(c([{at: '09:15', minutes: 105}, {at: '11:00', minutes: 25}])).toEqual(ok([{at: '09:15', minutes: 105}, {at: '11:00', minutes: 25}]))
    expect(bad(c([{at: '09:00', minutes: 60}, {at: '11:00', minutes: 60}, {at: '14:00', minutes: 60}]))).toBe('2 blocks at most.')
    expect(bad(c([{at: '09:15', minutes: 90}, {at: '10:00', minutes: 60}]))).toBe('The two blocks overlap.')
    expect(bad(c([{at: '09:15', minutes: 20}]))).toBe('Between 25 and 120 minutes.')
    expect(bad(c([{at: '09:15', minutes: 125}]))).toBe('Between 25 and 120 minutes.')
    expect(bad(c([{at: 'x', minutes: 60}]))).toBe('That is not a clock time.')
    expect(bad(c([{at: '09:15'}]))).toBe('That is not a number.')
    expect(bad(c([null]))).toBe('A block needs a time and a length.')
    expect(bad(c([{at: '23:00', minutes: 60}]))).toBe('That block runs into your sleep.')
    expect(bad(c({at: '09:15', minutes: 90}))).toBe('That is not a list.')
  })
  it('day.read: none, or a block that ends before the phone goes down', () => {
    const c = v => chk('day.read', v, pa, A)   // bed 23:30, phone down 23:00
    expect(c(null)).toEqual(ok(null))
    expect(c({at: '22:10', minutes: 20})).toEqual(ok({at: '22:10', minutes: 20}))
    expect(c({at: '7:45', minutes: 18, x: 1})).toEqual(ok({at: '07:45', minutes: 20}))
    expect(c({at: '22:40', minutes: 20})).toEqual(ok({at: '22:40', minutes: 20}))
    expect(c({at: '12:00', minutes: 3})).toEqual(ok({at: '12:00', minutes: 5}))
    expect(bad(c({at: '22:50', minutes: 20}))).toBe('Reading ends before the phone goes down, 30 minutes before bed.')
    expect(bad(c({at: '23:45', minutes: 20}))).toMatch(/phone goes down/)
    expect(bad(c({at: '12:00', minutes: 2}))).toBe('Between 5 and 120 minutes.')
    expect(bad(c({at: '12:00', minutes: 130}))).toBe('Between 5 and 120 minutes.')
    expect(bad(c('x'))).toBe('A block needs a time and a length.')
    expect(bad(c(undefined))).toBe('A block needs a time and a length.')
  })

  it('identity.who: plain text up to 160 characters', () => {
    const c = v => chk('identity.who', v, pa, A)
    expect(c('')).toEqual(ok(''))
    expect(c('Lean and well read.')).toEqual(ok('Lean and well read.'))
    expect(c('  a \n  b ')).toEqual(ok('a b'))
    expect(c('w'.repeat(160))).toEqual(ok('w'.repeat(160)))
    expect(bad(c('w'.repeat(161)))).toBe('Too long: 160 characters at most.')
    expect(bad(c('<b>x</b>'))).toBe('Plain text only.')
    expect(bad(c(5))).toBe('That is not text.')
    expect(bad(c(null))).toBe('That is not text.')
  })
  it('identity.rules and identity.wont: up to 12 lines of text and a known measure', () => {
    for (const path of ['identity.rules', 'identity.wont']) {
      const c = v => chk(path, v, pa, A)
      expect(c(pa.identity.rules)).toEqual(ok(pa.identity.rules))
      expect(c([])).toEqual(ok([]))
      expect(c([{t: '  Read  daily. ', m: 'blocks', own: true, z: 1}, {t: 'No m'}])).toEqual(ok([{t: 'Read daily.', m: 'blocks', own: 1}, {t: 'No m', m: 'none'}]))
      expect(c([{t: 'No caffeine after {coffee}.', m: 'caf'}])).toEqual(ok([{t: 'No caffeine after {coffee}.', m: 'caf'}]))
      expect(bad(c(Array.from({length: 13}, () => ({t: 'x', m: 'none'}))))).toBe('Too many lines: 12 at most.')
      expect(bad(c([{t: 'Read', m: 'bogus'}]))).toBe('Not a known measure.')
      expect(bad(c([{t: '', m: 'none'}]))).toBe('Empty.')
      expect(bad(c([{t: 'x'.repeat(121), m: 'none'}]))).toBe('Too long: 120 characters at most.')
      expect(bad(c([{t: '<i>x</i>', m: 'none'}]))).toBe('Plain text only.')
      expect(bad(c([{m: 'none'}]))).toBe('That is not text.')
      expect(bad(c([null]))).toBe('Each line needs its text.')
      expect(bad(c('Read every day.'))).toBe('That is not a list.')
    }
  })
  it('identity.areas: known areas, at least one', () => {
    const c = v => chk('identity.areas', v, pa, A)
    expect(c(['fuel', 'train', 'sleep'])).toEqual(ok(['fuel', 'train', 'sleep']))
    expect(c(['sleep', 'sleep', 'mood'])).toEqual(ok(['sleep', 'mood']))
    expect(c(AREA_IDS)).toEqual(ok(AREA_IDS))
    expect(bad(c([]))).toBe('At least one area.')
    expect(bad(c(['nope']))).toBe('Not a known area.')
    expect(bad(c('sleep'))).toBe('That is not a list.')
  })
  it('identity.season: a name and up to three priorities', () => {
    const c = v => chk('identity.season', v, pa, A)
    expect(c({name: 'Lean out', prio: ['a', 'b', 'c']})).toEqual(ok({name: 'Lean out', prio: ['a', 'b', 'c']}))
    expect(c({name: ' Lean  out ', prio: ['a'], start: 'x'})).toEqual(ok({name: 'Lean out', prio: ['a', '', '']}))
    expect(bad(c({name: '', prio: []}))).toBe('Empty.')
    expect(bad(c({name: 'n'.repeat(41), prio: []}))).toBe('Too long: 40 characters at most.')
    expect(bad(c({name: 'Lean out', prio: ['a', 'b', 'c', 'd']}))).toBe('Three priorities at most.')
    expect(bad(c({name: 'Lean out', prio: ['p'.repeat(61)]}))).toBe('Too long: 60 characters at most.')
    expect(bad(c({name: 'Lean out', prio: 'a'}))).toBe('Three priorities at most.')
    expect(bad(c({name: 'Lean out', prio: [5]}))).toBe('That is not text.')
    for (const v of [null, 'Lean out', []]) expect(bad(c(v))).toBe('A season is a name and three priorities.')
  })

  it('layout lists: known ids only, completed and with the fixed first id first', () => {
    expect(chk('layout.today', DEFAULT_LAYOUT.today, pa, A)).toEqual(ok([...DEFAULT_LAYOUT.today]))
    expect(chk('layout.today', ['water', 'timeline', 'water'], pa, A)).toEqual(ok(['timeline', 'water', 'targets', 'session', 'adjust', 'insights', 'close', 'review']))
    expect(chk('layout.system', ['radar'], pa, A).value.slice(0, 2)).toEqual(['score', 'radar'])
    expect(chk('layout.nav', ['know', 'gym'], pa, A)).toEqual(ok(['overview', 'know', 'gym', 'areas', 'simulate', 'character']))
    expect(bad(chk('layout.today', ['nope'], pa, A))).toBe('Not a known card or page.')
    expect(bad(chk('layout.today', ['score'], pa, A))).toBe('Not a known card or page.')      // a System section is not a Today card
    expect(bad(chk('layout.nav', ['timeline'], pa, A))).toBe('Not a known card or page.')
    expect(bad(chk('layout.system', [5], pa, A))).toBe('Not a known card or page.')
    expect(bad(chk('layout.system', 'score', pa, A))).toBe('That is not a list.')
    expect(bad(chk('layout.today', ['toString'], pa, A))).toBe('Not a known card or page.')
  })
  it('layout.hidden: known ids, never a locked one', () => {
    const c = v => chk('layout.hidden', v, pa, A)
    expect(c([])).toEqual(ok([]))
    expect(c(['water', 'radar', 'know', 'water'])).toEqual(ok(['water', 'radar', 'know']))
    expect(bad(c(['timeline']))).toBe('Your day is always shown.')
    expect(bad(c(['water', 'overview']))).toBe('Overview is always shown.')
    expect(bad(c(['bogus']))).toBe('Not a known card or page.')
    expect(bad(c('water'))).toBe('That is not a list.')
  })

  it('no check throws or mutates, whatever it is given', () => {
    const junk = [undefined, null, NaN, Infinity, -1, 0, 1e12, '', 'x', '07:30', true, [], [null], [[]], {}, {at: {}, minutes: {}}, () => 1, Symbol('s'), 10n, new Date(0), {toJSON() { throw new Error('x') }}]
    const plans = [pa, {}, null, 'x', {food: 5, sleep: [], train: 'x', day: null}, {sleep: {wake: '99:99', bed: 'x'}, train: {days: 'x', split: 'nope'}}]
    const profiles = [A, null, {}, 'x', prof({body: {}})]
    const before = JSON.stringify(pa)
    for (const d of Object.values(PLAN_PATHS)) for (const v of junk) for (const pl of plans) for (const p of profiles) {
      let r
      expect(() => { r = d.check(v, pl, p) }).not.toThrow()
      expect(typeof r.ok).toBe('boolean')
      if (!r.ok) expect(typeof r.why).toBe('string')
    }
    expect(JSON.stringify(pa)).toBe(before)
    const v = [5, 1, 3]
    chk('train.days', v, pa, A)
    expect(v).toEqual([5, 1, 3])
  })
  it('a number check cannot be satisfied without the body data', () => {
    expect(chk('food.kcal', 2030, pa, null).ok).toBe(false)
    expect(chk('food.protein', 140, pa, {}).ok).toBe(false)
  })
})

describe('every plan the planner builds passes every check unchanged', () => {
  it('over a grid of profiles', () => {
    let n = 0
    const bodies = [
      {age: 13, sex: 'm', cm: 150, kg: 40}, {age: 17, sex: 'f', cm: 165, kg: 55}, {age: 18, sex: 'f', cm: 147, kg: 40}, {age: 22, sex: 'm', cm: 180, kg: 70},
      {age: 25, sex: 'f', cm: 175, kg: 54}, {age: 30, sex: 'f', cm: 165, kg: 60.5}, {age: 41, sex: 'm', cm: 191, kg: 118.3}, {age: 60, sex: 'f', cm: 150, kg: 45},
      {age: 90, sex: 'm', cm: 140, kg: 40}, {age: 90, sex: 'f', cm: 150, kg: 200}, {age: 35, sex: 'm', cm: 220, kg: 62}, {age: 50, sex: 'm', cm: 168, kg: 96.7},
    ]
    const works = [
      {kind: 'fixed'}, {kind: 'none'}, {kind: 'flexible', start: '10:00', end: '18:30', commute: 0},
      {kind: 'shift', days: [0, 1, 2, 3, 4, 5, 6], start: '22:00', end: '06:00', commute: 45},
      {kind: 'fixed', days: [1, 2, 3, 4, 5, 6], start: '06:00', end: '22:00', commute: 180},
      {kind: 'shift', days: [2, 4, 6], start: '14:00', end: '23:00', commute: 15},
    ]
    const objectives = [['lean'], ['muscle'], ['strength', 'mind'], ['fitness', 'sleep', 'social'], ['career', 'lean', 'muscle'], ['mood']]
    const trains = [
      {daysPerWeek: 2, at: 'evening', minutes: 30}, {daysPerWeek: 3, at: 'morning', minutes: 60}, {daysPerWeek: 4, at: 'lunch', minutes: 90},
      {daysPerWeek: 5, at: '05:30', minutes: 120}, {daysPerWeek: 6, at: '21:30', minutes: 45, days: [0, 1, 2, 3, 4, 5]},
    ]
    const sleeps = [{}, {chronotype: 'early', hours: 7}, {chronotype: 'late', hours: 9.5}, {wake: '05:00', hours: 8.5}, {wake: '11:30'}]
    for (const body of bodies) for (const work of works) for (const [i, obj] of objectives.entries()) for (const [j, training] of trains.entries()) {
      const sleep = sleeps[(i + j) % sleeps.length], pace = PACES[(i + j) % 3].id
      const p = normProfile({
        body, work, objectives: obj, training, sleep, pace,
        identities: IDENTITIES.slice(j, j + (i % 4)).map(x => x.id),
        mind: {read: [0, 5, 20, 60, 120][j], readAt: READ_TIMES[(i + j) % 4].id},
        food: {meals: 2 + ((i + j) % 4)},
      })
      const pl = buildPlan(p, {now: NOW})
      expect(pl).not.toBeNull()
      for (const path of Object.keys(PLAN_PATHS)) {
        const v = getPath(pl, path), r = PLAN_PATHS[path].check(v, pl, p)
        if (!r.ok || JSON.stringify(r.value) !== JSON.stringify(v)) throw new Error(`${path} failed for ${JSON.stringify(p)}: ${JSON.stringify(r)} against ${JSON.stringify(v)}`)
      }
      // the guardrails, stated directly
      const f = pl.food
      expect(f.kcal).toBeGreaterThanOrEqual(f.bmr)
      expect(f.kcal).toBeGreaterThanOrEqual(Math.min(PLAN_BOUNDS.kcalFloor[body.sex], f.need - 5))
      expect(f.kcal).toBeGreaterThanOrEqual(f.need * .8 - 1e-9)
      expect(f.kcal).toBeLessThanOrEqual(f.need * 1.1 + 5)
      expect(-f.rate).toBeLessThanOrEqual(body.kg * .01 + .005)
      expect(f.rate).toBeLessThanOrEqual(body.kg * .005 + .005)
      if (body.age < 18 || body.kg / (body.cm / 100) ** 2 < 18.5) expect(f.kcal).toBeGreaterThanOrEqual(f.need - 5)
      expect(f.carbs).toBeGreaterThanOrEqual(0)
      expect(4 * f.protein + 9 * f.fat + 4 * f.carbs).toBeLessThanOrEqual(f.kcal + 2)
      expect(f.fat).toBeGreaterThanOrEqual(body.kg * .6 - 1e-6)
      expect(f.protein).toBeLessThanOrEqual(Math.ceil(body.kg * 2.2))
      expect(pl.sleep.hours).toBeGreaterThanOrEqual(body.age < 18 ? 8 : 7)
      expect(pl.train.days).toHaveLength(training.daysPerWeek)
      expect(pl.identity.areas.length).toBeLessThanOrEqual(3)
      expect(normPlan(pl, p, {now: NOW})).toEqual(pl)
      n++
    }
    expect(n).toBe(12 * 6 * 6 * 5)
  })
  it('for every single objective, identity, pace, type, work kind and time preference', () => {
    const all = []
    for (const o of OBJECTIVES) all.push({objectives: [o.id]})
    for (const i of IDENTITIES) all.push({identities: [i.id]})
    for (const x of PACES) all.push({pace: x.id})
    for (const c of CHRONOTYPES) all.push({sleep: {chronotype: c.id}})
    for (const w of WORK_KINDS) all.push({work: {kind: w.id}})
    for (const t of TRAIN_TIMES) all.push({training: {daysPerWeek: 4, at: t.id}})
    for (const r of READ_TIMES) all.push({mind: {read: 30, readAt: r.id}})
    for (const o of all) {
      const p = prof(o), pl = plan(p)
      for (const path of Object.keys(PLAN_PATHS)) expect(PLAN_PATHS[path].check(getPath(pl, path), pl, p)).toEqual({ok: true, value: getPath(pl, path)})
    }
  })
})

describe('getPath and setPath', () => {
  it('getPath reads a value, or undefined', () => {
    const p = plan(A)
    expect(getPath(p, 'food.kcal')).toBe(2030)
    expect(getPath(p, 'train.days')).toEqual([1, 3, 5])
    expect(getPath(p, 'food.nope')).toBeUndefined()
    expect(getPath(p, 'a.b.c')).toBeUndefined()
    expect(getPath(p, 'food.kcal.x')).toBeUndefined()
    expect(getPath(p, 'constructor')).toBeUndefined()
    expect(getPath(null, 'food.kcal')).toBeUndefined()
    expect(getPath(p, 7)).toBeUndefined()
  })
  it('setPath sets in place, returns the plan and copies the value', () => {
    const p = plan(A), days = [1, 2, 4]
    expect(setPath(p, 'train.days', days)).toBe(p)
    days.push(6)
    expect(p.train.days).toEqual([1, 2, 4])
  })
  it('keeps the food numbers in step with calories, protein and fat', () => {
    const p = plan(A)
    setPath(p, 'food.kcal', 1910)
    expect(p.food).toMatchObject({kcal: 1910, pct: -22.4, rate: -0.5, mode: 'cut', carbs: 212, protein: 140, fat: 56, need: 2460})
    setPath(p, 'food.protein', 154)
    expect(p.food.carbs).toBe(198)                                     // (1,910 − 616 − 504) / 4
    setPath(p, 'food.fat', 70)
    expect(p.food.carbs).toBe(166)
    setPath(p, 'food.kcal', 2460)
    expect(p.food).toMatchObject({mode: 'maintain', pct: 0, rate: 0})
    setPath(p, 'food.kcal', 2700)
    expect(p.food).toMatchObject({mode: 'gain', pct: 9.8, rate: 0.22})
    setPath(p, 'food.water', 10)
    expect(p.food).toMatchObject({water: 10, kcal: 2700})
  })
  it('recomputes need when the training days or the steps change', () => {
    const p = plan(A)
    setPath(p, 'train.split', 'ul4')
    setPath(p, 'train.days', [1, 2, 4, 5])
    expect(p.food).toMatchObject({need: 2520, kcal: 2030, pct: -19.4})  // 1,720 × 1.465
    setPath(p, 'train.steps', 7000)
    expect(p.food).toMatchObject({need: 2434, pct: -16.6})             // 1,720 × 1.415
    expect(p.food.need).toBe(energy(A, {days: 4, steps: 7000}).need)
  })
  it('keeps hours, caffeine and the reading block in step with the sleep times', () => {
    const p = plan(A)
    setPath(p, 'sleep.bed', '00:00')
    expect(p.sleep).toEqual({wake: '07:30', bed: '00:00', hours: 7.5, caffeine: '15:00'})
    expect(p.day.read).toEqual({at: '22:10', minutes: 20})
    setPath(p, 'sleep.bed', '22:30')
    expect(p.sleep).toEqual({wake: '07:30', bed: '22:30', hours: 9, caffeine: '13:30'})
    expect(p.day.read).toEqual({at: '21:40', minutes: 20})             // ends as the phone goes down, 22:00
    expect(chk('day.read', p.day.read, p, A)).toEqual(ok({at: '21:40', minutes: 20}))
    setPath(p, 'sleep.wake', '06:30')
    expect(p.sleep).toEqual({wake: '06:30', bed: '22:30', hours: 8, caffeine: '13:30'})
  })
  it('ignores paths that are not in PLAN_PATHS', () => {
    const p = plan(A), before = JSON.stringify(p)
    for (const path of ['food.need', 'food.bmr', 'why.x', 'v', '__proto__.polluted', 'constructor.prototype.polluted', 'food', '', undefined]) expect(setPath(p, path, 1)).toBe(p)
    expect(JSON.stringify(p)).toBe(before)
    expect({}.polluted).toBeUndefined()
    expect(setPath(null, 'food.kcal', 1)).toBeNull()
  })
  it('builds a missing section rather than throwing', () => {
    expect(setPath({}, 'food.kcal', 2000)).toEqual({food: {kcal: 2000}})
    expect(setPath({sleep: 'x'}, 'sleep.bed', '23:00')).toEqual({sleep: {bed: '23:00'}})
  })
})

describe('checkChanges', () => {
  it('checks in order against a working copy, and leaves the plan alone', () => {
    const p = plan(A), before = JSON.stringify(p)
    const r = checkChanges([{path: 'train.split', to: 'ul4'}, {path: 'train.days', to: [5, 4, 2, 1]}, {path: 'food.kcal', to: 2104}], p, A)
    expect(r.ok).toBe(true)
    expect(r.changes).toEqual([{path: 'train.split', to: 'ul4'}, {path: 'train.days', to: [1, 2, 4, 5]}, {path: 'food.kcal', to: 2100}])
    expect(r.dropped).toEqual([])
    expect(r.plan.train).toMatchObject({split: 'ul4', days: [1, 2, 4, 5]})
    expect(r.plan.food).toMatchObject({kcal: 2100, need: 2520})
    expect(JSON.stringify(p)).toBe(before)
  })
  it('drops what does not pass, with the reason, and keeps the rest', () => {
    const p = plan(A)
    const r = checkChanges([{path: 'food.kcal', to: 900}, {path: 'food.bmr', to: 1}, {path: 'train.steps', to: 8200}, null, {to: 5}, {path: 'sleep.bed', to: '03:00'}], p, A)
    expect(r.ok).toBe(false)
    expect(r.changes).toEqual([{path: 'train.steps', to: 8000}])
    expect(r.dropped).toEqual([
      {path: 'food.bmr', why: 'Not something a proposal can change.'},
      {path: 'undefined', why: 'Not something a proposal can change.'},
      {path: 'undefined', why: 'Not something a proposal can change.'},
      {path: 'food.kcal', why: 'Under the floor of 1,720 kcal: the plan never goes below resting need.'},
      {path: 'sleep.bed', why: 'That leaves under 6 hours in bed.'},
    ])
    expect(r.plan.train.steps).toBe(8000)
    expect(r.plan.food.kcal).toBe(2030)
  })
  it('a dependent pair passes in either order, and comes back in the order to apply it', () => {
    const p = plan(A)
    // adding a day: the days fail first (full body covers 3), pass once the split is in
    const up = checkChanges([{path: 'train.days', to: [1, 2, 4, 5]}, {path: 'train.split', to: 'ul4'}], p, A)
    expect(up.ok).toBe(true)
    expect(up.changes).toEqual([{path: 'train.split', to: 'ul4'}, {path: 'train.days', to: [1, 2, 4, 5]}])
    // dropping a day: the split fails first (it covers 2, the plan has 3)
    const down = checkChanges([{path: 'train.split', to: 'full2'}, {path: 'train.days', to: [1, 4]}], p, A)
    expect(down.ok).toBe(true)
    expect(down.changes).toEqual([{path: 'train.days', to: [1, 4]}, {path: 'train.split', to: 'full2'}])
    expect(down.plan.train).toMatchObject({days: [1, 4], split: 'full2'})
    // each change of the result passes when applied one after the other
    let w = plan(A)
    for (const c of down.changes) {
      expect(PLAN_PATHS[c.path].check(c.to, w, A)).toEqual({ok: true, value: c.to})
      w = setPath(w, c.path, c.to)
    }
    // a pair that can never hold is dropped after the second try
    const never = checkChanges([{path: 'train.days', to: [1, 2, 3, 4, 5]}, {path: 'train.split', to: 'ul4'}], p, A)
    expect(never.ok).toBe(false)
    expect(never.changes).toEqual([{path: 'train.split', to: 'ul4'}])
    expect(never.dropped).toEqual([{path: 'train.days', why: 'Upper / lower, 4 days covers 4 days. Change the split first.'}])
  })
  it('one fewer day, then the split that fits, passes in that order', () => {
    const p4 = prof({training: {daysPerWeek: 4}}), pl = plan(p4)
    const r = checkChanges([{path: 'train.days', to: [1, 2, 4]}, {path: 'train.split', to: 'full3'}], pl, p4)
    expect(r.ok).toBe(true)
    expect(r.plan.train).toMatchObject({days: [1, 2, 4], split: 'full3'})
  })
  it('is not ok for nothing at all', () => {
    expect(checkChanges([], plan(A), A)).toMatchObject({ok: false, changes: [], dropped: []})
    expect(checkChanges('x', plan(A), A).ok).toBe(false)
    expect(checkChanges([{path: 'food.kcal', to: 2000}], null, A).ok).toBe(true)   // judged against the profile's own need
  })
})

describe('normPlan', () => {
  it('returns a planner-built plan as it is', () => {
    for (const p of [A, B, TEEN, LOW, SHIFT, FREE]) expect(normPlan(plan(p), p, {now: NOW})).toEqual(plan(p))
  })
  it('keeps accepted changes that still pass, with their date and reasons', () => {
    const pl = plan(A, {now: new Date(2026, 10, 9, 12)})
    setPath(pl, 'food.kcal', 1910)
    setPath(pl, 'train.split', 'ul4')
    setPath(pl, 'train.days', [1, 2, 4, 5])
    setPath(pl, 'identity.who', 'Lean and well read.')
    pl.why['food.kcal'] = 'Flat for two weeks, so 120 kcal lower.'
    const n = normPlan(JSON.parse(JSON.stringify(pl)), A, {now: NOW})
    expect(n).toEqual(pl)
    expect(n.built).toBe('2026-11-09')
  })
  it('a smaller split than the draft’s survives the two passes', () => {
    const pl = plan(A)
    setPath(pl, 'train.days', [1, 4])
    setPath(pl, 'train.split', 'full2')
    expect(normPlan(pl, A, {now: NOW}).train).toMatchObject({days: [1, 4], split: 'full2'})
  })
  it('replaces stored values that do not pass with the planner’s', () => {
    const draft = plan(A)
    const n = normPlan({
      v: 1, built: 'yesterday',
      food: {kcal: 900, protein: 'lots', fat: 56, water: 99, meals: 3, bmr: 1, need: 99999, mode: 'starve'},
      sleep: {wake: '07:30', bed: '04:00', hours: 99},
      train: {days: [1, 2, 3, 4, 5, 6], split: 'full3', at: '12:00', goal: 'bulk', steps: 8000, cardio: 'lots', avoid: ['jump']},
      day: {focus: 'x', read: {at: '23:20', minutes: 20}},
      identity: {who: '<script>', rules: [{t: 'Mine.', m: 'none', own: 1}], areas: ['nope']},
      layout: {today: ['bogus'], hidden: ['timeline']},
      why: {'food.kcal': 7, 'food.meals': 'Three suits you.', other: 'x'},
    }, A, {now: NOW})
    expect(n.built).toBe('2026-11-30')
    expect(n.food).toEqual({...draft.food, meals: 3, need: 2417, pct: -16, rate: -0.35})   // 8,000 steps: 1,720 × 1.405
    expect(n.sleep).toEqual(draft.sleep)
    expect(n.train).toEqual({...draft.train, steps: 8000})
    expect(n.day).toEqual(draft.day)
    expect(n.identity).toEqual({...draft.identity, rules: [{t: 'Mine.', m: 'none', own: 1}]})
    expect(n.layout).toEqual(draft.layout)
    expect(n.why).toEqual({...draft.why, 'food.meals': 'Three suits you.'})
    expect(Object.keys(n)).toEqual(Object.keys(draft))
  })
  it('is null without a complete profile, and a draft for anything that is not a plan', () => {
    expect(normPlan(plan(A), null)).toBeNull()
    expect(normPlan(plan(A), prof({objectives: []}))).toBeNull()
    for (const v of [null, 'x', [], 5]) expect(normPlan(v, A, {now: NOW})).toEqual(plan(A))
  })
})
