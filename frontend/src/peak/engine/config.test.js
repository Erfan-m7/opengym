import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PLAN_BOUNDS, CARDIO_KINDS, energy, kcalFloor, buildPlan } from './plan.js'
import {
  PATHS, PLAN_PATHS, PLAN_GROUPS, CONFIG_GROUPS, getPath, setPath, settle, restorePaths, diffPaths, checkChanges, normPlan, normConfig, buildConfig, registerPaths,
} from './config.js'
import { normProfile, OBJECTIVES, IDENTITIES, PACES, CHRONOTYPES, WORK_KINDS, TRAIN_TIMES, READ_TIMES } from './person.js'
import { layoutFor, normLayout, DEFAULT_LAYOUT } from './layout.js'
import { CM } from '../char.js'
import { GOALS, EQUIPS, LEVELS, GROUPS, ISOLATION } from '../gymrec.js'
import { buildProgram, SPLITS as PROGRAM_SPLITS } from './program.js'
import { AREA_IDS, charDefaults } from '../store.js'
import { AREAS, area, registerArea } from './areas/index.js'
import { POLICY_BOUNDS, policyDefaults } from './person.js'

const NOW = new Date(2026, 10, 30, 12, 0, 0)
const prof = (o = {}) => normProfile({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, ...o})

// the profiles the expected numbers below were worked out for, by hand
const A = prof()                                                                               // 22-year-old 70 kg man leaning out
const B = prof({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle']})           // 30-year-old 60 kg woman building, 3 days
const TEEN = prof({body: {age: 17, sex: 'm', cm: 178, kg: 68}, sleep: {hours: 7}})             // under 18: no deficit
const LOW = prof({body: {age: 25, sex: 'f', cm: 175, kg: 54}})                                 // BMI 17.6: no deficit
const SHIFT = prof({objectives: ['fitness'], work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}})
const FREE = prof({objectives: ['mind', 'strength'], identities: ['intellectual', 'strong'], who: 'Builds things that last', work: {kind: 'none'}, mind: {read: 30, readAt: 'bed'}})
// the schema is checked against the whole definition (the planner's plan plus areas, policy and the trade)
const plan = (p, o) => buildConfig(p, {now: NOW, ...o})
const chk = (path, v, pl, p) => PLAN_PATHS[path].check(v, pl, p)
const ok = value => ({ok: true, value})
const bad = r => { expect(r.ok).toBe(false); expect(typeof r.why).toBe('string'); expect(r.why.length).toBeGreaterThan(3); return r.why }

describe('PLAN_PATHS', () => {
  const pa = plan(A)
  it('lists every changeable value with a label, a group, a hint and a formatter', () => {
    expect(Object.keys(PLAN_PATHS).filter(p => !/^areas\.[a-z]+\.(?!on$)/.test(p))).toEqual([
      'food.kcal', 'food.protein', 'food.fat', 'food.water', 'food.meals',
      'sleep.wake', 'sleep.bed', 'sleep.trade',
      'train.split', 'train.days', 'train.at', 'train.minutes', 'train.goal', 'train.equip', 'train.level', 'train.steps', 'train.cardio', 'train.avoid', 'train.program',
      'day.focus', 'day.read',
      'identity.who', 'identity.rules', 'identity.wont', 'identity.areas', 'identity.season',
      'layout.today', 'layout.system', 'layout.nav', 'layout.hidden',
      'policy.deloadPct', 'policy.stallSessions', 'policy.adherence', 'policy.newPerWeek', 'policy.sleepFloor',
      ...AREAS.map(a => `areas.${a.id}.on`),
    ])
    expect(PLAN_PATHS).toBe(PATHS)
    expect(PLAN_GROUPS).toBe(CONFIG_GROUPS)
    const groups = PLAN_GROUPS.map(g => g.id)
    expect(groups).toEqual(['food', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout'])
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
      const pl = buildConfig(p, {now: NOW})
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
  }, 30000)   // 2,160 definitions, each through every path's check three times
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
    expect(p.sleep).toEqual({wake: '07:30', bed: '00:00', hours: 7.5, caffeine: '15:00', trade: null})
    expect(p.day.read).toEqual({at: '22:10', minutes: 20})
    setPath(p, 'sleep.bed', '22:30')
    expect(p.sleep).toEqual({wake: '07:30', bed: '22:30', hours: 9, caffeine: '13:30', trade: null})
    expect(p.day.read).toEqual({at: '21:40', minutes: 20})             // ends as the phone goes down, 22:00
    expect(chk('day.read', p.day.read, p, A)).toEqual(ok({at: '21:40', minutes: 20}))
    setPath(p, 'sleep.wake', '06:30')
    expect(p.sleep).toEqual({wake: '06:30', bed: '22:30', hours: 8, caffeine: '13:30', trade: null})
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

/* ---------- what the engine stage added to the schema ---------- */

describe('buildConfig: the whole definition', () => {
  it('is the planner’s plan plus the areas, the policy, no trade and no program of its own', () => {
    const c = plan(A), p = buildPlan(A, {now: NOW})
    expect(Object.keys(c)).toEqual(['v', 'built', 'food', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout', 'why'])
    expect(c.food).toEqual(p.food)
    expect(c.sleep).toEqual({...p.sleep, trade: null})
    expect(c.train).toEqual({...p.train, program: null})
    expect(c.day).toEqual(p.day)
    expect(c.identity).toEqual(p.identity)
    expect(c.layout).toEqual(p.layout)
    expect(c.policy).toEqual({deloadPct: 10, stallSessions: 3, adherence: .8, newPerWeek: 2, sleepFloor: {week: 6, night: 5}})
    expect(plan(prof({pace: 'gentle'})).policy.newPerWeek).toBe(1)
    expect(plan(prof({pace: 'hard'})).policy.newPerWeek).toBe(3)
    expect(buildConfig(prof({objectives: []}), {now: NOW})).toBeNull()
  })
  it('every one of the eighteen areas has its switch: the core eight follow identity.areas, the new ten start off', () => {
    const c = plan(A)
    expect(Object.keys(c.areas)).toEqual(AREAS.map(a => a.id))
    expect(c.identity.areas).toEqual(['fuel', 'train', 'sleep'])
    for (const a of AREAS) expect(c.areas[a.id]).toEqual({on: ['fuel', 'train', 'sleep'].includes(a.id)})
    expect(AREAS.filter(a => !a.core).every(a => c.areas[a.id].on === false)).toBe(true)
  })
})

describe('areas.<id>.on', () => {
  it('accepts a boolean and nothing else', () => {
    const c = plan(A)
    for (const a of AREAS) {
      expect(chk(`areas.${a.id}.on`, !c.areas[a.id].on, c, A).ok).toBe(true)
      for (const v of [1, 'yes', null, undefined, {}]) expect(bad(chk(`areas.${a.id}.on`, v, c, A))).toBe('On or off.')
      expect(PLAN_PATHS[`areas.${a.id}.on`]).toMatchObject({label: a.t, group: 'areas', area: a.id})
      expect(PLAN_PATHS[`areas.${a.id}.on`].fmt(true)).toBe('On')
      expect(PLAN_PATHS[`areas.${a.id}.on`].fmt(false)).toBe('Off')
    }
  })
  it('the last core area cannot be switched off; a new area can always be', () => {
    const c = plan(A)
    setPath(c, 'identity.areas', ['sleep'])
    expect(bad(chk('areas.sleep.on', false, c, A))).toBe('At least one area stays on.')
    expect(chk('areas.money.on', false, c, A)).toEqual(ok(false))
  })
  it('a core switch and identity.areas follow each other', () => {
    const c = plan(A)
    setPath(c, 'areas.focus.on', true)
    expect(c.identity.areas).toEqual(['sleep', 'train', 'fuel', 'focus'])       // in the areas' own order, as "Work on this" always sorted them
    setPath(c, 'areas.train.on', false)
    expect(c.identity.areas).toEqual(['sleep', 'fuel', 'focus'])
    setPath(c, 'identity.areas', ['mood', 'looks'])
    for (const id of AREA_IDS) expect(c.areas[id].on).toBe(['mood', 'looks'].includes(id))
    setPath(c, 'areas.money.on', true)                                          // not one of the eight: identity.areas does not move
    expect(c.identity.areas).toEqual(['mood', 'looks'])
    expect(c.areas.money.on).toBe(true)
  })
})

describe('the policy paths', () => {
  const c = plan(A)
  it('policy.deloadPct: 5 to 20, whole', () => {
    expect(chk('policy.deloadPct', 12.4, c, A)).toEqual(ok(12))
    expect(chk('policy.deloadPct', 5, c, A)).toEqual(ok(5))
    expect(chk('policy.deloadPct', 20, c, A)).toEqual(ok(20))
    expect(bad(chk('policy.deloadPct', 4, c, A))).toBe('Between 5 and 20 %.')
    expect(bad(chk('policy.deloadPct', 25, c, A))).toBe('Between 5 and 20 %.')
    expect(bad(chk('policy.deloadPct', '10', c, A))).toBe('That is not a number.')
    expect(PLAN_PATHS['policy.deloadPct'].fmt(10)).toBe('10%')
  })
  it('policy.stallSessions: 2 to 5', () => {
    expect(chk('policy.stallSessions', 2, c, A)).toEqual(ok(2))
    expect(chk('policy.stallSessions', 4.6, c, A)).toEqual(ok(5))
    expect(bad(chk('policy.stallSessions', 1, c, A))).toBe('Between 2 and 5 sessions.')
    expect(bad(chk('policy.stallSessions', 6, c, A))).toBe('Between 2 and 5 sessions.')
  })
  it('policy.adherence: 0.5 to 1, to the nearest 0.05', () => {
    expect(chk('policy.adherence', .8, c, A)).toEqual(ok(.8))
    expect(chk('policy.adherence', .72, c, A)).toEqual(ok(.7))
    expect(chk('policy.adherence', 1, c, A)).toEqual(ok(1))
    expect(bad(chk('policy.adherence', .4, c, A))).toBe('Between 0.5 and 1.')
    expect(bad(chk('policy.adherence', 1.2, c, A))).toBe('Between 0.5 and 1.')
    expect(PLAN_PATHS['policy.adherence'].fmt(.8)).toBe('80%')
  })
  it('policy.newPerWeek: 1 to 5', () => {
    expect(chk('policy.newPerWeek', 3, c, A)).toEqual(ok(3))
    expect(bad(chk('policy.newPerWeek', 0, c, A))).toBe('Between 1 and 5 a week.')
    expect(bad(chk('policy.newPerWeek', 6, c, A))).toBe('Between 1 and 5 a week.')
  })
  it('policy.sleepFloor: two numbers, with a hard lower bound of 5 and 4 hours', () => {
    expect(chk('policy.sleepFloor', {week: 6, night: 5}, c, A)).toEqual(ok({week: 6, night: 5}))
    expect(chk('policy.sleepFloor', {week: 5, night: 4}, c, A)).toEqual(ok({week: 5, night: 4}))
    expect(chk('policy.sleepFloor', {week: 6.6, night: 5.1, x: 1}, c, A)).toEqual(ok({week: 6.5, night: 5}))
    expect(bad(chk('policy.sleepFloor', {week: 4.75, night: 4}, c, A))).toBe('The weekly floor cannot go under 5 hours a night. That limit is fixed.')
    expect(bad(chk('policy.sleepFloor', {week: 6, night: 3.5}, c, A))).toBe('No single night is planned under 4 hours. That limit is fixed.')
    expect(bad(chk('policy.sleepFloor', {week: 6, night: 6.5}, c, A))).toBe('The single-night floor cannot be above the weekly one.')
    expect(bad(chk('policy.sleepFloor', {week: 9, night: 5}, c, A))).toMatch(/^8 hours at most/)
    expect(bad(chk('policy.sleepFloor', {week: 6}, c, A))).toBe('That is not a number.')
    for (const v of [null, 6, [6, 5], 'x']) expect(bad(chk('policy.sleepFloor', v, c, A))).toMatch(/^The floor is two numbers/)
    expect(POLICY_BOUNDS.sleepFloor.week.hard).toBe(5)
    expect(PLAN_PATHS['policy.sleepFloor'].fmt({week: 6, night: 5})).toBe('6 hours a night on average, 5 hours on any one night')
  })
  it('the policy of a new definition passes its own checks', () => {
    for (const pace of ['gentle', 'steady', 'hard']) {
      const cfg = plan(prof({pace}))
      for (const k of Object.keys(policyDefaults(pace))) expect(chk('policy.' + k, cfg.policy[k], cfg, A)).toEqual(ok(cfg.policy[k]))
    }
  })
})

describe('sleep.trade', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => { vi.useRealTimers() })
  const trade = (o = {}) => ({hours: 6.5, until: '2026-12-14', play: 'Finish the portfolio', why: 'Two weeks to the deadline.', ...o})

  it('accepts a trade above the floor, under the usual hours, with an end date and what it is for', () => {
    const c = plan(A)                                    // 8 hours: 23:30 to 07:30
    expect(chk('sleep.trade', trade(), c, A)).toEqual(ok(trade()))
    expect(chk('sleep.trade', trade({hours: 6.1, why: undefined, junk: 1}), c, A)).toEqual(ok({hours: 6, until: '2026-12-14', play: 'Finish the portfolio', why: ''}))
    expect(chk('sleep.trade', trade({until: '2026-11-30'}), c, A).ok).toBe(true)        // today
    expect(chk('sleep.trade', trade({until: '2026-12-28'}), c, A).ok).toBe(true)        // 28 days ahead
    expect(chk('sleep.trade', null, c, A)).toEqual(ok(null))
    expect(PLAN_PATHS['sleep.trade'].fmt(trade())).toBe('6 h 30 a night until 2026-12-14, for Finish the portfolio')
    expect(PLAN_PATHS['sleep.trade'].fmt(null)).toBe('None')
  })
  it('enforces the floor from policy.sleepFloor', () => {
    const c = plan(A)
    expect(bad(chk('sleep.trade', trade({hours: 5.5}), c, A))).toBe('Under the floor of 6 hours a night. The engine does not plan below it.')
    setPath(c, 'policy.sleepFloor', {week: 5, night: 4})
    expect(chk('sleep.trade', trade({hours: 5.5}), c, A).ok).toBe(true)
    expect(bad(chk('sleep.trade', trade({hours: 4.75}), c, A))).toMatch(/^Under the floor of 5 hours/)
    c.policy.sleepFloor = {week: 2, night: 1}            // a floor edited by hand under the hard bound is not believed
    expect(bad(chk('sleep.trade', trade({hours: 5.5}), c, A))).toMatch(/^Under the floor of 6 hours/)
  })
  it('must plan less than the usual sleep', () => {
    const c = plan(A)
    expect(bad(chk('sleep.trade', trade({hours: 8}), c, A))).toBe('A trade plans less than your usual 8 hours. This does not.')
    expect(bad(chk('sleep.trade', trade({hours: 9}), c, A))).toMatch(/^A trade plans less/)
  })
  it('runs 28 days at most, to a real date that has not passed', () => {
    const c = plan(A)
    expect(bad(chk('sleep.trade', trade({until: '2026-12-29'}), c, A))).toBe('A trade runs 28 days at most. Review it then, and renew it if it held up.')
    expect(bad(chk('sleep.trade', trade({until: '2026-11-29'}), c, A))).toBe('That end date has passed.')
    for (const until of ['2026-13-40', '14 Dec', '', null, 20261214]) expect(bad(chk('sleep.trade', trade({until}), c, A))).toBe('A trade needs the date it ends, as YYYY-MM-DD.')
  })
  it('needs what the bought time is for', () => {
    const c = plan(A)
    for (const play of ['', '   ', null, undefined, 5]) expect(bad(chk('sleep.trade', trade({play}), c, A))).toBe('Say what the bought time is for.')
    expect(bad(chk('sleep.trade', trade({play: 'x'.repeat(81)}), c, A))).toBe('Say what the bought time is for.')
    expect(bad(chk('sleep.trade', trade({why: '<b>because</b>'}), c, A))).toBe('Plain text only.')
  })
  it('is never planned under 18, and never from the wrong kind of value', () => {
    expect(bad(chk('sleep.trade', trade({hours: 7}), plan(TEEN), TEEN))).toBe('No sleep trades under 18. Sleep comes first while you are still growing.')
    const c = plan(A)
    for (const v of ['6h', 6, [], true]) expect(bad(chk('sleep.trade', v, c, A))).toMatch(/^A trade is the hours/)
    expect(bad(chk('sleep.trade', trade({hours: '6'}), c, A))).toBe('That is not a number.')
  })
  it('the ordinary sleep times keep their 6 to 10 hour window, and cannot undercut a running trade', () => {
    const c = plan(A)
    expect(bad(chk('sleep.bed', '02:00', c, A))).toBe('That leaves under 6 hours in bed.')          // 5 h 30: only a trade plans that low
    setPath(c, 'sleep.trade', trade({hours: 7}))
    expect(c.sleep).toMatchObject({wake: '07:30', bed: '23:30', hours: 8})                           // the usual night is untouched
    expect(bad(chk('sleep.bed', '00:30', c, A))).toBe('A sleep trade is running at 7 hours. End it before shortening the night.')
    expect(chk('sleep.bed', '00:00', c, A)).toEqual(ok('00:00'))                                     // 7 h 30 is still more than the trade
    expect(bad(chk('policy.sleepFloor', {week: 7.5, night: 5}, c, A))).toBe('A sleep trade is running at 7 hours. End it before raising the floor.')
  })
  it('a trade that has run out is dropped when the definition is read again', () => {
    const c = plan(A)
    setPath(c, 'sleep.trade', trade())
    expect(normConfig(JSON.parse(JSON.stringify(c)), A, {now: NOW}).sleep.trade).toEqual(trade())
    vi.setSystemTime(new Date(2026, 11, 15, 12))
    expect(normConfig(JSON.parse(JSON.stringify(c)), A, {now: NOW}).sleep.trade).toBeNull()
  })
})

describe('train.program', () => {
  it('null for the generated one, or a whole program that can be used', () => {
    const c = plan(A), prog = buildProgram(c.train)
    expect(chk('train.program', null, c, A)).toEqual(ok(null))
    expect(chk('train.program', prog, c, A)).toEqual(ok(prog))
    expect(bad(chk('train.program', {v: 1, sessions: []}, c, A))).toBe('That program has no session that can be used.')
    expect(bad(chk('train.program', 'push pull legs', c, A))).toBe('A program is its sessions and their order, or none.')
    expect(bad(chk('train.program', {...prog, name: 'x'.repeat(30000)}, c, A))).toBe('That program is too large.')
    expect(PLAN_PATHS['train.program'].fmt(null)).toBe('Built from your choices')
    expect(PLAN_PATHS['train.program'].fmt(prog)).toBe('Full body, 3 days')
  })
})

describe('settle, diffPaths and restorePaths', () => {
  it('diffPaths lists every path that differs, side effects included', () => {
    const a = plan(A), b = JSON.parse(JSON.stringify(a))
    expect(diffPaths(a, b)).toEqual([])
    setPath(b, 'sleep.bed', '22:30')                     // the reading block (22:10, 20 min) has to move with it
    expect(diffPaths(a, b)).toEqual([
      {path: 'sleep.bed', from: '23:30', to: '22:30'},
      {path: 'day.read', from: {at: '22:10', minutes: 20}, to: {at: '21:40', minutes: 20}},
    ])
    setPath(b, 'areas.focus.on', true)
    expect(diffPaths(a, b).map(d => d.path)).toEqual(['sleep.bed', 'day.read', 'identity.areas', 'areas.focus.on'])
  })
  it('restorePaths puts every value back exactly, and the derived numbers with them', () => {
    const a = plan(A), b = JSON.parse(JSON.stringify(a))
    setPath(b, 'sleep.bed', '22:30')
    setPath(b, 'train.steps', 12000)
    setPath(b, 'food.kcal', 2200)
    setPath(b, 'areas.focus.on', true)
    expect(b.food.need).not.toBe(a.food.need)
    const before = diffPaths(a, b).map(({path, from}) => ({path, from}))
    expect(restorePaths(b, before)).toBe(b)
    expect(b).toEqual(a)
    expect(restorePaths(b, [{path: 'not.a.path', from: 1}, null])).toEqual(a)
  })
  it('settle recomputes need, the food numbers, hours and caffeine from what is stored', () => {
    const c = plan(A)
    c.food.kcal = 2200
    c.train.steps = 12000
    c.sleep.bed = '23:00'
    settle(c)
    expect(c.food.need).toBe(energy(A, {days: 3, steps: 12000}).need)
    expect(c.food.pct).toBe(Math.round((2200 - c.food.need) / c.food.need * 1000) / 10)
    expect(c.sleep).toMatchObject({hours: 8.5, caffeine: '14:00'})
    expect(settle(null)).toBeNull()
  })
})

describe('registerPaths: an area adds its own values without editing the schema', () => {
  const amount = {
    label: 'Saved a month', hint: 'whole amount, 0 to 100,000', fmt: v => `${v} a month`,
    check: v => (typeof v === 'number' && v >= 0 && v <= 100000 ? {ok: true, value: Math.round(v)} : {ok: false, why: 'Between 0 and 100,000.'}),
  }
  afterEach(() => {
    delete PATHS['areas.money.save']
    delete PATHS['areas.money.day']
    registerArea({id: 'money', built: false, paths: {}, defaults: () => ({on: false})})
  })
  it('registers areas.<id>.<key> in the group "areas", wrapped like every other check', () => {
    expect(registerPaths('money', {save: amount, on: amount, 'bad key': amount, nocheck: {label: 'x'}})).toEqual(['areas.money.save'])
    expect(registerPaths('nowhere', {save: amount})).toEqual([])
    const d = PATHS['areas.money.save']
    expect(d).toMatchObject({label: 'Saved a month', group: 'areas', area: 'money', hint: 'whole amount, 0 to 100,000'})
    expect(d.fmt(250)).toBe('250 a month')
    const c = plan(A)
    expect(d.check(250.4, c, A)).toEqual(ok(250))
    expect(bad(d.check(-5, c, A))).toBe('Between 0 and 100,000.')
    registerPaths('money', {save: {...amount, check: () => { throw new Error('boom') }}})
    expect(bad(PATHS['areas.money.save'].check(5, c, A))).toBe('That value cannot be read.')        // a faulty area check never throws
  })
  it('the value is set, read, checked in a change-set and kept by normConfig', () => {
    registerPaths('money', {save: amount})
    const c = plan(A)
    const r = checkChanges([{path: 'areas.money.save', to: 300}, {path: 'areas.money.on', to: true}, {path: 'areas.money.rate', to: 5}], c, A)
    expect(r.changes).toEqual([{path: 'areas.money.save', to: 300}, {path: 'areas.money.on', to: true}])
    expect(r.dropped).toEqual([{path: 'areas.money.rate', why: 'Not something a proposal can change.'}])
    expect(r.config.areas.money).toEqual({on: true, save: 300})
    expect(r.config).toBe(r.plan)
    expect(r.ops).toBe(r.changes)
    expect(getPath(r.config, 'areas.money.save')).toBe(300)
    expect(normConfig(JSON.parse(JSON.stringify(r.config)), A, {now: NOW}).areas.money).toEqual({on: true, save: 300})
    const stored = JSON.parse(JSON.stringify(r.config))
    stored.areas.money.save = -1
    expect(normConfig(stored, A, {now: NOW}).areas.money).toEqual({on: true})                       // a value that fails its check is dropped
  })
  it('an area module’s own `paths` and `defaults` reach the schema and a new definition through registerArea', () => {
    registerArea({id: 'money', paths: {save: amount, day: {label: 'Check day', hint: '0 to 6', fmt: v => String(v), check: v => (Number.isInteger(v) && v >= 0 && v <= 6 ? {ok: true, value: v} : {ok: false, why: 'A weekday.'})}}, defaults: () => ({on: true, save: 200, day: 9, other: 1})})
    expect(Object.keys(PATHS)).toEqual(expect.arrayContaining(['areas.money.save', 'areas.money.day']))
    expect(area('money').built).toBe(true)
    // defaults go through the registered checks: the bad weekday and the unregistered key are left out
    expect(plan(A).areas.money).toEqual({on: true, save: 200})
    expect(plan(A).why['areas.money.on']).toBe('On to start.')
  })
})
