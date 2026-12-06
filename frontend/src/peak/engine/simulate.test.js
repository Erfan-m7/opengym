import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { simulate, changeSim, readinessOf, priorAdherence, plannedSteps, leversOf, playsInPlace, trainSlot, baseOf, isGoalPath, kpisOf, SIM_RULES, NOTE } from './simulate.js'
import { buildConfig, setPath, checkChanges, PATHS } from './config.js'
import { normProfile } from './person.js'
import { weekSchedule, weekBudget } from './schedule.js'
import { registerArea, area } from './areas/index.js'
import { simAt, SIM_ASSUMED } from '../sim.js'
import { PERSON } from '../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const person = (o = {}) => normProfile({...PERSON, ...o})
const cfg = p => buildConfig(p, {now: NOW})
// three people
const OFFICE = person()                                                                                     // leaning out, 09:00 to 17:00
const SHIFT = person({objectives: ['muscle'], work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}, training: {daysPerWeek: 4}})
const FREE = person({objectives: ['mind', 'strength'], work: {kind: 'none'}, mind: {read: 30, readAt: 'bed'}, food: {meals: 5}})
const run = (p, c = cfg(p), model = null, o = {}) => simulate(c, p, model, {from: MON, plays: [], ...o})
const ids = s => s.flags.map(f => f.id)
// a definition with values put in place without the schema's check: what "somehow violates" means
const forced = (p, edit) => { const c = cfg(p); edit(c); return c }
// put a stand-in for an area in the registry for one test, and the real one back after it
function standIn(def, fn) {
  const real = {...area(def.id)}
  registerArea(def)
  try { fn() } finally { registerArea(real) }
}
const CAL = {n: 30, at: MON, adherence: {}, bedDrift: 0, trainRate: null, needAdj: 0}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('simulate: the shape', () => {
  it('returns every field of the plan’s section 6, for 12 weeks from the date given', () => {
    const s = run(OFFICE)
    expect(Object.keys(s)).toEqual(['weeks', 'from', 'week1', 'budget', 'series', 'returns', 'outcomes', 'firstBenefits', 'flags', 'gaps', 'kpis', 'readiness', 'readinessParts', 'energy', 'adherence', 'load', 'recovery', 'levers', 'trade', 'assumed', 'note'])
    expect([s.weeks, s.from, s.note]).toEqual([12, MON, NOTE])
    expect(s.week1.map(d => [d.dow, d.day])).toEqual([[1, '2026-11-30'], [2, '2026-12-01'], [3, '2026-12-02'], [4, '2026-12-03'], [5, '2026-12-04'], [6, '2026-12-05'], [0, '2026-12-06']])
    expect(s.week1[0].blocks.find(b => b.id === 'train')).toEqual({id: 'train', area: 'train', kind: 'train', t: 'Train', start: '18:00', minutes: 60})
    expect(s.week1[0].blocks.find(b => b.id === 'work')).toMatchObject({kind: 'work', start: '09:00', minutes: 480, fixed: true})
    expect(s.budget).toEqual(weekBudget(cfg(OFFICE), OFFICE, {from: MON}))
    expect(s.series.weight).toHaveLength(13)
    expect([s.series.kept, s.series.sleep, s.series.load].map(x => x.length)).toEqual([12, 12, 12])
    expect(s.outcomes.slice(0, 5).map(o => o.id)).toEqual(['strength', 'energy', 'mood', 'sleep', 'weight'])
  })
  it('is pure and deterministic: the same inputs give the same result, and nothing given is changed', () => {
    const c = cfg(OFFICE), before = JSON.stringify([c, OFFICE])
    expect(JSON.stringify(run(OFFICE, c))).toBe(JSON.stringify(run(OFFICE, c)))
    expect(JSON.stringify([c, OFFICE])).toBe(before)
    expect(JSON.parse(JSON.stringify(run(OFFICE, c)))).toEqual(run(OFFICE, c))        // plain data: it is stored on the draft
    expect(JSON.stringify(run(OFFICE, c)).length).toBeLessThan(40000)
  })
  it('never throws: no definition is one blocking flag and a readiness of 0', () => {
    for (const bad of [null, undefined, {}, {sleep: {wake: 'x'}}, 7]) {
      const s = simulate(bad, OFFICE, null)
      expect(s.flags).toEqual([{id: 'no-definition', level: 'block', path: '', text: 'There is no complete plan to rehearse yet.'}])
      expect(s.readiness).toBe(0)
    }
    expect(() => simulate(cfg(OFFICE), null, 'x', {weeks: -3, from: 'soon', base: 4, loadOf: () => { throw new Error('x') }})).not.toThrow()
  })
})

describe('simulate: three people', () => {
  it('an office worker leaning out', () => {
    const s = run(OFFICE)
    // need 2,460 (Mifflin-St Jeor × 1.43), 2,030 planned: −430 × 7 ÷ 7,700
    expect(s.energy).toEqual({need: 2460, needAdj: 0, kcal: 2030, perWeek: -0.39, lo: -0.66, hi: -0.12, range: 300, calibrated: false})
    expect(s.series.weight[0]).toEqual({w: 0, v: 70, lo: 70, hi: 70})
    expect(s.series.weight[12]).toEqual({w: 12, v: 65.31, lo: 62.04, hi: 68.58})
    expect(s.budget.byArea).toMatchObject({sleep: 56, career: 45, train: 4})
    expect([s.budget.free, s.budget.over]).toEqual([53.33, 0])
    expect(s.week1.map(d => d.free)).toEqual([4.83, 5.33, 4.83, 5.33, 4.83, 14.08, 14.08])
    expect(s.series.kept.map(x => x.v)).toEqual(new Array(12).fill(0.8))
    expect(s.series.sleep[0]).toEqual({w: 1, v: 8, plan: 8})
    expect(s.series.load[0]).toMatchObject({w: 1, sessions: 3})
    expect(s.flags.filter(f => !f.area || f.area === 'train' || f.area === 'sleep' || f.area === 'fuel')).toEqual([{id: 'slow-pay', level: 'warn', path: 'identity.areas', text: 'Slow to pay: nothing in this plan has a first benefit you would notice inside the first two weeks.'}])
    expect(readinessOf({flags: [{id: 'slow-pay', level: 'warn'}], kept: 0.8})).toEqual({score: 82, parts: [{id: 'slow-pay', t: 'Nothing pays inside two weeks', minus: 10}, {id: 'warn', t: 'One warning', minus: 8}]})
  })
  it('a shift worker building muscle', () => {
    const s = run(SHIFT)
    expect(s.energy).toMatchObject({need: 2434, kcal: 2610, perWeek: 0.16, lo: -0.11, hi: 0.43})
    expect(s.series.weight[12]).toEqual({w: 12, v: 71.92, lo: 68.65, hi: 75.19})
    expect(s.budget.byArea).toMatchObject({sleep: 56, career: 34.67, train: 4})
    expect([s.budget.free, s.budget.over]).toEqual([62.92, 0])
    expect(s.series.load[0]).toMatchObject({sessions: 4})
    expect(s.recovery).toMatchObject({recover: 0, of: 4})
    expect(ids(s).filter(id => /^(train|clash|night|over|guard|short|read|no-)/.test(id))).toEqual([])
  })
  it('someone with no job, training for strength', () => {
    const s = run(FREE)
    expect(s.energy).toMatchObject({need: 2374, kcal: 2370, perWeek: 0, lo: -0.28, hi: 0.27})
    expect(s.series.weight[12]).toEqual({w: 12, v: 69.96, lo: 66.68, hi: 73.23})
    expect(s.budget.byArea).toMatchObject({sleep: 56, train: 3})
    expect(s.budget.byArea.career).toBeUndefined()
    expect([s.budget.free, s.budget.over]).toEqual([71.67, 0])
    expect(ids(s).filter(id => /^(train|clash|night|over|guard|short|read|no-)/.test(id))).toEqual([])
  })
  it('with early wins in place and nothing flagged, readiness is 100', () => {
    const s = run(OFFICE, undefined, null, {plays: [{id: 'sleep-regular', t: 'Same bed and wake time', area: 'sleep', first: 7}]})
    expect(s.firstBenefits).toEqual([{id: 'sleep-regular', t: 'Same bed and wake time', day: 7, area: 'sleep'}])
    expect(s.flags.filter(f => f.level !== 'note' && !/^[a-z]+-\d+$/.test(f.id))).toEqual([])
    expect(readinessOf({flags: [], kept: 0.8})).toEqual({score: 100, parts: []})
  })
})

describe('simulate: feasibility, one flag at a time', () => {
  it('a session inside work hours blocks, and the fix is the nearest time that fits', () => {
    const c = forced(OFFICE, x => { x.train.at = '12:00' })
    const f = run(OFFICE, c).flags.find(x => x.id === 'train-work')
    expect(f).toEqual({id: 'train-work', level: 'block', path: 'train.at', text: 'Training at 12:00 pm falls inside your work hours on a work day.', area: 'train', fix: [{path: 'train.at', to: '07:30'}]})
    expect(checkChanges(f.fix, c, OFFICE).ok).toBe(true)
    expect(run(OFFICE, c).readiness).toBe(40)
    expect(trainSlot(c, OFFICE)).toBe('07:30')
  })
  it('a session within two hours of bed blocks', () => {
    const c = forced(OFFICE, x => { x.train.at = '21:30' })
    const f = run(OFFICE, c).flags.find(x => x.id === 'train-bed')
    expect(f).toMatchObject({level: 'block', path: 'train.at', text: 'Training at 9:30 pm for 60 minutes ends within 2 hours of bed, or during sleep.', fix: [{path: 'train.at', to: '20:30'}]})
  })
  it('two fixed blocks that overlap block: work that runs into the night cuts it short', () => {
    const p = person({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', commute: 30}})
    const c = forced(p, x => { x.day.work.end = '23:45' })
    const s = run(p, c)
    expect(s.flags.find(x => x.id === 'night-cut')).toMatchObject({level: 'block', path: 'sleep.bed', area: 'sleep'})
    expect(s.flags.find(x => x.id === 'night-cut').text).toMatch(/^Work runs into the night on Mon, Tue, Wed, Thu and Fri: 15 minutes of the 8 h 00 of sleep planned are not there\.$/)
    expect(s.budget.clashes.length).toBeGreaterThan(0)
  })
  it('two movable blocks that overlap are a warning', () => {
    const c = forced(FREE, x => { x.day.read = {at: x.train.at, minutes: 30} })
    const f = run(FREE, c).flags.find(x => x.id === 'clash')
    expect(f).toMatchObject({level: 'warn', path: 'day.read'})
    expect(f.text).toMatch(/overlap by 30 minutes on Mon, Wed and Fri\.$/)
  })
  it('a week that asks for more than 168 hours blocks, on the block that found no room', () => {
    standIn({id: 'community', built: true, defaults: () => ({on: true}), blocks: () => [{id: 'club', kind: 'step', t: 'Club night', at: null, minutes: 900}], simulate: () => ({flags: []}), steps: () => [], plays: []}, () => {
      const c = forced(OFFICE, x => { x.areas.community = {on: true} })
      const s = run(OFFICE, c), f = s.flags.find(x => x.id === 'over')
      expect(s.budget.over).toBeGreaterThan(0)
      expect(f).toMatchObject({level: 'block', path: 'areas.community.on', area: 'community', fix: [{path: 'areas.community.on', to: false}]})
      expect(f.text).toMatch(/^The week as planned asks for .+ more than its 168 hours: there is no room left for club night\.$/)
      expect(s.flags.find(x => x.id === 'no-free')).toMatchObject({level: 'warn', text: 'No free time is left on every day.'})
    })
  })
  it('a night shorter than the sleep the person needs warns, and the fix moves bedtime earlier', () => {
    const c = cfg(OFFICE)
    setPath(c, 'sleep.bed', '00:30')
    const f = run(OFFICE, c).flags.find(x => x.id === 'short-night')
    expect(f).toEqual({id: 'short-night', level: 'warn', path: 'sleep.bed', text: 'The night is 7 h 00, and you said you need 8 h 00.', area: 'sleep', fix: [{path: 'sleep.bed', to: '23:30'}]})
  })
  it('no meal after training warns, with a time that has one', () => {
    const c = forced(OFFICE, x => { x.train.at = '20:15' })
    const f = run(OFFICE, c).flags.find(x => x.id === 'no-meal-after')
    expect(f).toMatchObject({level: 'warn', path: 'train.at', area: 'fuel', text: 'No meal is planned after training on Mon, Wed and Fri: the session ends at 9:15 pm.'})
    expect(f.fix).toEqual([{path: 'train.at', to: trainSlot(c, OFFICE, {mealAfter: true})}])
    expect(run(OFFICE).flags.some(x => x.id === 'no-meal-after')).toBe(false)
  })
  it('a reading block inside the phone-down window warns, and the fix ends it as the phone goes down', () => {
    const c = forced(OFFICE, x => { x.day.read = {at: '23:00', minutes: 20} })
    const f = run(OFFICE, c).flags.find(x => x.id === 'read-phone')
    expect(f).toEqual({id: 'read-phone', level: 'warn', path: 'day.read', text: 'Reading at 11:00 pm runs past the time the phone goes down, 30 minutes before bed.', area: 'learning', fix: [{path: 'day.read', to: {at: '22:40', minutes: 20}}]})
  })
})

describe('simulate: energy and the guardrails', () => {
  it('a guardrail the schema enforces comes back as a block in the schema’s own words', () => {
    const c = forced(OFFICE, x => { x.food.kcal = 1200 })
    const why = PATHS['food.kcal'].check(1200, c, OFFICE).why
    const f = run(OFFICE, c).flags.find(x => x.id === 'guard-food.kcal')
    expect(f).toMatchObject({level: 'block', path: 'food.kcal', text: why, area: 'fuel'})
    expect(why).toMatch(/^Under the floor of/)
    // the fix: the nearest value toward need that the schema accepts
    expect(f.fix[0].path).toBe('food.kcal')
    expect(PATHS['food.kcal'].check(f.fix[0].to, c, OFFICE).ok).toBe(true)
    expect(PATHS['food.kcal'].check(f.fix[0].to - 10, c, OFFICE).ok).toBe(false)
  })
  it('no deficit under 18: the same wording, fixed by going to need', () => {
    const teen = person({body: {age: 16, sex: 'm', cm: 175, kg: 62}})
    const c = forced(teen, x => { x.food.kcal = x.food.need - 400 })
    const f = run(teen, c).flags.find(x => x.id === 'guard-food.kcal')
    expect(f.text).toBe('No deficit is planned under 18. A doctor is the right person to ask about losing weight.')
    expect(f.fix).toEqual([{path: 'food.kcal', to: Math.round(c.food.need / 10) * 10}])
  })
  it('the range contains the point, widens every week, and narrows once the need is calibrated', () => {
    const w = run(OFFICE).series.weight
    for (let i = 1; i < w.length; i++) {
      expect(w[i].lo).toBeLessThan(w[i].v)
      expect(w[i].hi).toBeGreaterThan(w[i].v)
      expect(w[i].hi - w[i].lo).toBeGreaterThan(w[i - 1].hi - w[i - 1].lo)
    }
    const cal = run(OFFICE, undefined, {...CAL, needAdj: -150})
    expect(cal.energy).toEqual({need: 2310, needAdj: -150, kcal: 2030, perWeek: -0.25, lo: -0.39, hi: -0.12, range: 150, calibrated: true})
    // an adjustment learned from too few days is not used
    expect(run(OFFICE, undefined, {...CAL, n: 9, needAdj: -150}).energy.need).toBe(2460)
  })
})

describe('simulate: adherence', () => {
  it('the prior: clamp(adherence − 0.05 × max(0, extra − newPerWeek × week), 0.3, 0.95)', () => {
    const pol = {adherence: .8, newPerWeek: 2}
    expect([0, 1, 2, 3, 4, 6].map(x => priorAdherence(pol, x, 1))).toEqual([.8, .8, .8, .75, .7, .6])
    expect([1, 2, 3].map(w => priorAdherence(pol, 6, w))).toEqual([.6, .7, .8])
    expect(priorAdherence({adherence: 1, newPerWeek: 1}, 0)).toBe(.95)
    expect(priorAdherence({adherence: .5, newPerWeek: 1}, 40)).toBe(.3)
  })
  it('is monotonic: never higher with more new habits, never lower with a later week or a larger allowance', () => {
    for (const a of [.5, .65, .8, 1]) {
      for (let x = 0; x < 12; x++) {
        expect(priorAdherence({adherence: a, newPerWeek: 2}, x + 1, 1)).toBeLessThanOrEqual(priorAdherence({adherence: a, newPerWeek: 2}, x, 1))
        expect(priorAdherence({adherence: a, newPerWeek: 2}, x, 2)).toBeGreaterThanOrEqual(priorAdherence({adherence: a, newPerWeek: 2}, x, 1))
        expect(priorAdherence({adherence: a, newPerWeek: 3}, x, 1)).toBeGreaterThanOrEqual(priorAdherence({adherence: a, newPerWeek: 2}, x, 1))
        expect(priorAdherence({adherence: a, newPerWeek: 2}, x, 1)).toBeGreaterThanOrEqual(.3)
        expect(priorAdherence({adherence: a, newPerWeek: 2}, x, 1)).toBeLessThanOrEqual(.95)
      }
    }
  })
  it('the planned steps are the day plan’s own, counted over the week', () => {
    const c = cfg(OFFICE), st = Object.fromEntries(plannedSteps(c, OFFICE, weekSchedule(c, OFFICE, {from: MON})).map(x => [x.id, x.n]))
    expect(st).toMatchObject({wake: 7, bed: 7, wind: 7, phone: 7, out: 7, caf: 7, breakfast: 7, lunch: 7, dinner: 7, train: 3, cardio: 2, focus: 5, read: 7})
  })
  it('too many areas at once warns, lowers the share kept until the pace catches up, and the fix phases them', () => {
    const c = cfg(OFFICE)                                                 // steady pace: 2 new a week; the plan starts with 3 areas
    for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) setPath(c, `areas.${id}.on`, true)
    const s = run(OFFICE, c), f = s.flags.find(x => x.id === 'too-many-new')
    expect(s.adherence).toMatchObject({extra: 5, prior: .65, calibrated: false})
    expect(s.series.kept.slice(0, 4).map(x => x.v)).toEqual([.65, .75, .8, .8])
    expect(f).toMatchObject({level: 'warn', path: 'policy.newPerWeek'})
    expect(f.text).toBe('8 areas start at once. A plan begins with 3, and your pace adds 2 a week, so 3 start later: Presentation, Limits, People.')
    expect(f.fix).toEqual([{path: 'areas.looks.on', to: false}, {path: 'areas.limits.on', to: false}, {path: 'areas.people.on', to: false}])
    const next = checkChanges(f.fix, c, OFFICE)
    expect(next.ok).toBe(true)
    expect(run(OFFICE, next.config).flags.some(x => x.id === 'too-many-new')).toBe(false)
  })
  it('once calibrated, a step’s own rate replaces the prior', () => {
    const s = run(OFFICE, undefined, {...CAL, adherence: {wind: .4, train: 1, bed: .5}})
    const p = Object.fromEntries(s.adherence.steps.map(x => [x.id, x.p]))
    expect([p.wind, p.train, p.bed, p.wake]).toEqual([.4, 1, .5, .8])
    expect(s.adherence.calibrated).toBe(true)
    expect(s.series.kept[0].v).toBeLessThan(.8)
    // under 14 days the rates are ignored
    expect(run(OFFICE, undefined, {...CAL, n: 13, adherence: {wind: .4}}).series.kept[0].v).toBe(.8)
  })
  it('a calibrated late bedtime shortens the simulated nights and is noted', () => {
    const s = run(OFFICE, undefined, {...CAL, bedDrift: 45})
    expect(s.series.sleep[0]).toEqual({w: 1, v: 7.25, plan: 8})
    expect(s.flags.find(x => x.id === 'late-bed')).toMatchObject({level: 'note', path: 'sleep.bed', text: 'You are usually in bed about 45 minutes after the planned time, so the nights are simulated at 7 h 15, not 8 h 00.'})
  })
})

describe('simulate: load and recovery', () => {
  it('without the dataset: hard sets a week from the program in force', () => {
    const s = run(OFFICE)
    expect(s.load.muscles).toBeNull()
    expect(s.load.perSession).toBeGreaterThan(5)
    expect(s.series.load.every(x => x.sessions === 3 && x.sets > 15)).toBe(true)
  })
  it('with loadOf injected: sets per major muscle a week, and a note under the guide’s 10', () => {
    const loadOf = items => ({chest: items.reduce((a, x) => a + x.sets, 0), quadriceps: 3})
    const s = run(OFFICE, undefined, null, {loadOf})
    expect(s.load.muscles.chest).toBe(s.series.load[0].sets)
    expect(s.load.muscles.quadriceps).toBe(3)
    expect(s.flags.find(x => x.id === 'sets-low')).toMatchObject({level: 'note', path: 'train.split', area: 'train'})
    expect(s.flags.find(x => x.id === 'sets-low').text).toMatch(/^Under 10 hard sets a week for quadriceps, /)
  })
  it('training after nights under the app’s own Recover line warns', () => {
    const c = cfg(OFFICE)
    setPath(c, 'sleep.bed', '01:15')                                       // 6 h 15: under 6 h 30, where capacity turns to Recover
    const s = run(OFFICE, c)
    expect(s.recovery).toEqual({nights: [{dow: 1, hours: 6.25, score: -2}, {dow: 3, hours: 6.25, score: -2}, {dow: 5, hours: 6.25, score: -2}], recover: 3, of: 3})
    expect(s.flags.find(x => x.id === 'recover')).toMatchObject({level: 'warn', path: 'sleep.bed', area: 'train', text: '3 of 3 training days in the first week follow a night of about 6 h 15. By the app’s own capacity rule that makes them Recover days: the easy version of the session.'.replace('’', "'")})
    setPath(c, 'sleep.bed', '01:00')                                       // 6 h 30: steady
    expect(run(OFFICE, c).recovery.recover).toBe(0)
  })
})

describe('simulate: outcomes follow peak/sim.js', () => {
  const B = {sleep: 6.5, sleepN: 10, energy: 3, enN: 10, mood: 3.2, moN: 10, drinksWk: 0, lateCaf: .25, kg: 72, sessions: 0, novice: true}
  it('the levers a definition turns on, and how fully', () => {
    expect(leversOf(cfg(OFFICE), baseOf(OFFICE, B))).toEqual([{id: 'train3', dose: 1}, {id: 'sleep8', dose: 1}, {id: 'protein', dose: 1}, {id: 'cafnoon', dose: 1}, {id: 'light', dose: 1}, {id: 'steps', dose: 1}])
    const c = cfg(person({training: {daysPerWeek: 2}, objectives: ['strength']}))
    setPath(c, 'sleep.bed', '00:15')                                       // 7 h 15 planned from 6 h 30: half the way to 8
    expect(leversOf(c, baseOf(OFFICE, B)).slice(0, 2)).toEqual([{id: 'train3', dose: 2 / 3}, {id: 'sleep8', dose: .5}])
    expect(leversOf(c, baseOf(OFFICE, {...B, sleep: 8.2})).some(l => l.id === 'sleep8')).toBe(false)
  })
  it('at 80% follow-through and a full dose, the numbers are that model’s own', () => {
    const s = run(OFFICE, undefined, null, {base: B})
    const d = simAt(new Set(s.levers.map(l => l.id)), baseOf(OFFICE, B), 84)
    expect(s.levers.every(l => l.dose === 1 && l.follow === .8)).toBe(true)
    const o = Object.fromEntries(s.outcomes.map(x => [x.id, x]))
    expect([o.strength.lo, o.strength.hi]).toEqual([Math.round(d.strength[0] * 100), Math.round(d.strength[1] * 100)])
    expect([o.energy.now, o.energy.lo, o.energy.hi]).toEqual([3, Math.round((3 + d.energy[0]) * 10) / 10, Math.round((3 + d.energy[1]) * 10) / 10])
    expect([o.mood.lo, o.mood.hi]).toEqual([Math.round((3.2 + d.mood[0]) * 10) / 10, Math.round((3.2 + d.mood[1]) * 10) / 10])
    expect([o.sleep.now, o.sleep.lo, o.sleep.hi]).toEqual([6.5, Math.round((6.5 + d.sleep[0]) * 100) / 100, Math.round((6.5 + d.sleep[1]) * 100) / 100])
    expect(o.weight).toEqual({id: 'weight', label: 'Body weight', now: 72, lo: 64, hi: 70.6, unit: 'kg'})
  })
  it('lower follow-through scales a lever’s effect down in proportion', () => {
    const full = run(OFFICE, undefined, null, {base: B}), half = run(OFFICE, undefined, {...CAL, adherence: {bed: .4}}, {base: B})
    const gain = s => s.outcomes.find(x => x.id === 'sleep').hi - 6.5
    expect(half.levers.find(l => l.id === 'sleep8').follow).toBe(.4)
    expect(gain(half)).toBeLessThan(gain(full))
    expect(gain(full)).toBeGreaterThan(0)
  })
  it('with no logs the baselines are that model’s assumptions, and the result says which', () => {
    const s = run(OFFICE)
    expect(s.assumed).toEqual(['sleep', 'energy', 'mood'])
    expect(s.outcomes.slice(1, 4).map(o => o.now)).toEqual([SIM_ASSUMED.energy, SIM_ASSUMED.mood, SIM_ASSUMED.sleep])
    expect(run(OFFICE, undefined, null, {base: B}).assumed).toEqual([])
  })
})

describe('simulate: return over time and early wins', () => {
  it('what accumulates: a week, at the horizon, in a year, and for someone who starts a year later', () => {
    const r = Object.fromEntries(run(OFFICE).returns.map(x => [x.id, x]))
    // 5 focus blocks of 90 minutes and 7 × 20 minutes of reading, at 80% follow-through
    expect(r.focus).toEqual({area: 'focus', id: 'focus', t: 'Focus blocks', unit: 'hours', perWeek: 6, atHorizon: 72, atYear: 312, ifStartedAYearLater: 0})
    expect(r.read).toEqual({area: 'focus', id: 'read', t: 'Reading', unit: 'hours', perWeek: 1.9, atHorizon: 22.4, atYear: 97.1, ifStartedAYearLater: 0})
    expect(r.sessions).toEqual({area: 'train', id: 'sessions', t: 'Training sessions', unit: 'sessions', perWeek: 2.4, atHorizon: 28.8, atYear: 124.8, ifStartedAYearLater: 0})
    expect(run(OFFICE, undefined, null, {weeks: 60}).returns.find(x => x.id === 'read')).toMatchObject({atHorizon: 112, ifStartedAYearLater: 14.9})
  })
  it('plays in place bring their first benefit and what they accumulate', () => {
    const plays = [
      {id: 'learning-recall', t: 'Recall before rereading', area: 'learning', first: 7, accrues: () => ({unit: 'minutes', per: 'day', amount: 20})},
      {id: 'money-buffer', t: 'A safety margin', area: 'money', first: 60, accrues: () => ({unit: 'saved', per: 'month', amount: 260})},
      {id: 'slow', t: 'Slow', area: 'train', first: 28},
    ]
    const s = run(OFFICE, undefined, null, {plays})
    expect(s.firstBenefits).toEqual([{id: 'learning-recall', t: 'Recall before rereading', day: 7, area: 'learning'}])
    expect(s.returns.find(x => x.id === 'learning-recall')).toEqual({area: 'learning', id: 'learning-recall', t: 'Recall before rereading', unit: 'hours', perWeek: 1.9, atHorizon: 22.4, atYear: 97.1, ifStartedAYearLater: 0})
    expect(s.returns.find(x => x.id === 'money-buffer')).toMatchObject({unit: 'saved', perWeek: 48, atHorizon: 576, atYear: 2496})
    expect(s.flags.some(x => x.id === 'slow-pay')).toBe(false)
  })
  it('nothing inside 14 days is flagged as slow to pay', () => {
    const s = run(OFFICE, undefined, null, {plays: [{id: 'slow', t: 'Slow', area: 'train', first: 28}]})
    expect(s.firstBenefits).toEqual([])
    expect(s.flags.find(x => x.id === 'slow-pay')).toMatchObject({level: 'warn', text: 'Slow to pay: nothing in this plan has a first benefit you would notice inside the first two weeks.'})
  })
  it('playsInPlace: the plays of the areas that are on, by their own test or by what start() would change', () => {
    const c = cfg(OFFICE)
    const mine = playsInPlace(c, OFFICE).map(p => p.id)
    expect(mine.every(id => ['sleep', 'train', 'fuel'].includes(id.split('-')[0]))).toBe(true)
    const off = area('mood').plays[0]
    if (off) expect(playsInPlace(c, OFFICE, {started: {[off.id]: MON}}).map(p => p.id)).not.toContain(off.id)   // its area is off
  })
  it('an area’s own simulation is merged: flags with their area, outcomes, series, returns', () => {
    const usual = run(OFFICE).readiness
    standIn({
      id: 'money', built: true, defaults: () => ({on: true}), blocks: () => [], steps: () => [], plays: [],
      simulate: (def, ctx) => ({
        flags: [{level: 'warn', path: 'areas.money.on', text: `Fixed costs are above income over ${ctx.weeks} weeks.`}, {level: 'loud', text: 'A note.'}, {text: ''}],
        outcomes: [{id: 'runway', label: 'Months covered', now: 1, lo: 2, hi: 3, unit: 'months'}, {id: 'bad', lo: 'x', hi: 2}],
        series: {saved: [{w: 0, v: 0}, {w: 1, v: 60}], 'no good': [{w: 0, v: 1}]},
        returns: [{id: 'money-saved', t: 'Saved', unit: 'saved', perWeek: 60}],
      }),
    }, () => {
      const c = forced(OFFICE, x => { x.areas.money = {on: true} }), s = run(OFFICE, c)
      expect(s.flags.filter(x => x.area === 'money')).toEqual([
        {id: 'money-1', level: 'warn', path: 'areas.money.on', area: 'money', text: 'Fixed costs are above income over 12 weeks.'},
        {id: 'money-2', level: 'note', path: 'areas.money.on', area: 'money', text: 'A note.'},
      ])
      expect(s.outcomes.find(x => x.area === 'money')).toEqual({id: 'money.runway', area: 'money', label: 'Months covered', now: 1, lo: 2, hi: 3, unit: 'months'})
      expect(s.series['money.saved']).toEqual([{w: 0, v: 0}, {w: 1, v: 60}])
      expect(Object.keys(s.series)).not.toContain('money.no good')
      expect(s.returns.find(x => x.id === 'money-saved')).toMatchObject({area: 'money', perWeek: 60, atHorizon: 720, atYear: 3120})
      expect(s.readiness).toBe(usual - 8)
    })
  })
})

describe('simulate: goals are never judged, gaps are arithmetic', () => {
  it('isGoalPath: the mission, the goals, the KPIs, the shots, and anything named as a goal or target', () => {
    for (const p of ['areas.direction.mission', 'areas.direction.goals', 'areas.direction.kpis', 'areas.direction.paths', 'areas.career.shots', 'areas.career.goalHours', 'areas.money.goal', 'areas.learning.targetHours', 'areas.train.stretchLift']) expect(isGoalPath(p)).toBe(true)
    for (const p of ['food.kcal', 'sleep.bed', 'train.at', 'train.days', 'areas.direction.on', 'areas.direction.lookDay', 'areas.money.save', 'policy.newPerWeek', undefined]) expect(isGoalPath(p)).toBe(false)
  })
  it('an area’s figures come through as it gave them: one number or a range, a list of numbers as a series', () => {
    standIn({
      id: 'money', built: true, defaults: () => ({on: true}), blocks: () => [], steps: () => [], plays: [],
      simulate: () => ({flags: [], outcomes: [{id: 'money.year', label: 'Saved in a year at this rate', value: 3120, unit: 'money', text: 'No interest is assumed.'}, {id: 'none', value: null}], series: {saved: [60, 120, 180]}}),
    }, () => {
      const s = run(OFFICE, forced(OFFICE, x => { x.areas.money = {on: true} }))
      expect(s.outcomes.filter(o => o.area === 'money')).toEqual([{id: 'money.year', area: 'money', label: 'Saved in a year at this rate', now: null, lo: 3120, hi: 3120, unit: 'money', text: 'No interest is assumed.'}])
      expect(s.series['money.saved']).toEqual([{w: 1, v: 60}, {w: 2, v: 120}, {w: 3, v: 180}])
    })
  })
  it('a gap an area reports is carried as given, and is never a block or a warning', () => {
    standIn({
      id: 'direction', built: true, defaults: () => ({on: true}), blocks: () => [], steps: () => [], plays: [],
      simulate: () => ({
        flags: [
          {level: 'block', gap: true, path: 'areas.direction.on', text: 'A 300 kg deadlift is far past where this plan lands.'},
          {level: 'warn', path: 'areas.direction.goals', text: 'The date on this goal is close.', fix: [{path: 'areas.direction.goals', to: []}]},
        ],
        gaps: [{id: 'direction-goal1', goal: 'Deadlift 300 kg', lands: 'three years', changes: ['a fourth training day', {t: 'eating at a small surplus'}]}, {goal: '', lands: 'x'}],
        outcomes: [{id: 'direction.goal2', label: 'Weeks to it', value: 40, unit: 'weeks', goal: 'Run a marathon'}],
      }),
    }, () => {
      const s = run(OFFICE, forced(OFFICE, x => { x.areas.direction = {on: true} }))
      expect(s.gaps).toEqual([
        {id: 'direction-goal1', area: 'direction', goal: 'Deadlift 300 kg', lands: 'three years', changes: ['a fourth training day', 'eating at a small surplus'], text: ''},
        {id: 'direction.goal2', area: 'direction', goal: 'Run a marathon', lands: '40 weeks', changes: [], text: ''},
      ])
      expect(s.flags.filter(f => f.area === 'direction').map(f => f.level)).toEqual(['note', 'note'])
      expect(s.flags.some(f => f.level === 'block')).toBe(false)
      expect(s.readiness).toBe(run(OFFICE).readiness)                      // a gap costs no readiness
    })
  })
  it('the chosen KPIs: an expected hit rate a week, from the adherence of the step behind each', () => {
    const kpis = [{id: 'sleep-bed', t: 'In bed on time', area: 'sleep', from: {step: 'bed'}}, {id: 'fuel-protein', t: 'Protein hit', area: 'fuel', from: {field: 'protein'}}, {id: 'focus-blocks', t: 'Focus blocks', area: 'focus', from: {measure: 'blocks'}}, {id: 'x-other', t: 'Something else', from: {field: 'zzz'}}]
    const s = run(OFFICE, undefined, {...CAL, adherence: {bed: .5, dinner: .9}}, {kpis})
    expect(s.kpis).toEqual([
      {id: 'sleep-bed', t: 'In bed on time', area: 'sleep', step: 'bed', p: .5},
      {id: 'fuel-protein', t: 'Protein hit', area: 'fuel', step: 'dinner', p: .9},
      {id: 'focus-blocks', t: 'Focus blocks', area: 'focus', step: 'focus', p: .8},
      {id: 'x-other', t: 'Something else', area: null, step: '', p: s.adherence.kept},      // nothing behind it: the plan as a whole
    ])
    expect(s.series['kpi.sleep-bed']).toEqual(Array.from({length: 12}, (_, i) => ({w: i + 1, v: .5})))
    expect(run(OFFICE, undefined, null, {kpis: []}).kpis).toEqual([])
  })
  it('kpisOf: the ids a definition chose among what its areas offer; with none, the first of each area in pay-out order', () => {
    standIn({id: 'leisure', built: true, defaults: () => ({on: true}), blocks: () => [], steps: () => [], plays: [], simulate: () => ({flags: []}),
      kpis: [{id: 'leisure-hobby', t: 'Hobby time', unit: 'min', from: {step: 'leisure-hobby'}, target: () => 30}, {id: 'leisure-none', t: 'No target', unit: '', from: {step: 'x'}, target: () => null}]}, () => {
      const c = forced(OFFICE, x => { x.areas.leisure = {on: true}; x.areas.direction = {on: true, kpis: ['leisure-hobby', 'leisure-none', 'nope']} })
      expect(kpisOf(c, OFFICE)).toEqual([{id: 'leisure-hobby', t: 'Hobby time', area: 'leisure', unit: 'min', from: {step: 'leisure-hobby'}}])
      expect(run(OFFICE, c).kpis).toEqual([{id: 'leisure-hobby', t: 'Hobby time', area: 'leisure', step: '', p: .8}])
      // an area that is off offers nothing, and with nothing chosen the default list is used
      c.areas.leisure.on = false
      expect(kpisOf(c, OFFICE).some(k => k.area === 'leisure')).toBe(false)
    })
    const def = kpisOf(cfg(OFFICE), OFFICE)
    expect(def.length).toBeLessThanOrEqual(5)
    expect(new Set(def.map(k => k.area)).size).toBe(def.length)            // one an area
    expect(def.every(k => ['sleep', 'fuel', 'train'].includes(k.area))).toBe(true)
  })
  it('for a running plan the list is the one engine/kpi.js tracks on Today', async () => {
    const { chosenKpis } = await import('./kpi.js').catch(() => ({}))
    if (!chosenKpis) return                                                // the tracker is not built yet
    const { startEngine } = await import('../testing/fixture.js'), { config, person } = await import('./commands.js')
    startEngine()
    expect(kpisOf(config(), person()).map(k => k.id)).toEqual(chosenKpis())
  })
})

describe('simulate: a sleep trade is priced', () => {
  const traded = (hours = 6.5, until = '2026-12-13') => { const c = cfg(OFFICE); setPath(c, 'sleep.trade', {hours, until, play: 'the certificate course', why: ''}); return c }
  it('the hours bought, the play they go to, and the cost in the guide’s own words', () => {
    const s = run(OFFICE, traded())
    expect(s.trade).toMatchObject({hours: 6.5, usual: 8, until: '2026-12-13', play: 'the certificate course', nights: 14, perNight: 1.5, bought: 21, own: []})
    expect(s.trade.cost).toEqual([
      'Two weeks at 6 hours a night impaired thinking as much as up to two nights without sleep, while people barely felt sleepier (trial, 48 adults).',
      '385 more calories eaten a day after short sleep, with no extra burned (meta-analysis).',
      'People sleeping under 6 hours were about 4 times as likely to catch a cold after exposure as those sleeping over 7 (164 adults).',
    ])
    const f = s.flags.find(x => x.id === 'trade')
    expect(f).toMatchObject({level: 'note', path: 'sleep.trade', area: 'sleep'})
    expect(f.text).toBe(`Sleep is planned at 6 h 30 instead of 8 h 00 until 2026-12-13: about 21 hours over 14 nights, for the certificate course. What it may cost, in your guide's words: ${s.trade.cost[0]}`)
    expect(s.returns.find(x => x.id === 'trade')).toEqual({area: 'sleep', id: 'trade', t: 'the certificate course', unit: 'hours', perWeek: 10.5, atHorizon: 21, atYear: 21, ifStartedAYearLater: null, weeksRunning: 2})
    expect(s.series.sleep.slice(0, 3).map(x => x.plan)).toEqual([6.5, 6.5, 8])
    expect(s.flags.some(x => x.id === 'trade-own')).toBe(false)
    expect(s.flags.filter(x => x.level === 'block')).toEqual([])
  })
  it('the person’s own days after short nights are added once calibration has them, and a clear drop warns', () => {
    const short = {energy: {short: 2.9, usual: 3.8, n: 6, of: 12, clear: true}, mood: {short: 3.1, usual: 3.3, n: 6, of: 12, clear: false}}
    const s = run(OFFICE, traded(), {...CAL, short})
    expect(s.trade.own.map(x => x.text)).toEqual([
      'In your own days, energy the day after a night under 7 hours averaged 2.9 of 5, against 3.8 after a longer one (6 and 12 days). A pattern in your logs, not proof of cause.',
      'In your own days, mood the day after a night under 7 hours averaged 3.1 of 5, against 3.3 after a longer one (6 and 12 days). A pattern in your logs, not proof of cause.',
    ])
    expect(s.flags.find(x => x.id === 'trade-own')).toMatchObject({level: 'warn', path: 'sleep.trade', text: `${s.trade.own[0].text} This trade plans 14 such nights.`})
    // a trade that stays at 7 hours or more is not what those days measured
    expect(run(OFFICE, traded(7.25), {...CAL, short}).trade.own).toEqual([])
  })
  it('a trade under 6 h 30 puts the training days in Recover', () => {
    const s = run(OFFICE, traded(6))
    expect(s.flags.find(x => x.id === 'recover')).toMatchObject({level: 'warn', path: 'sleep.trade'})
    expect(s.recovery.recover).toBe(3)
  })
  it('blocks only what the schema refuses: below the floor, under 18', () => {
    const c = forced(OFFICE, x => { x.sleep.trade = {hours: 5.5, until: '2026-12-13', play: 'the course', why: ''} })
    const f = run(OFFICE, c).flags.find(x => x.id === 'guard-sleep.trade')
    expect(f).toMatchObject({level: 'block', path: 'sleep.trade', text: 'Under the floor of 6 hours a night. The engine does not plan below it.', fix: [{path: 'sleep.trade', to: {hours: 6, until: '2026-12-13', play: 'the course', why: ''}}]})
    const teen = person({body: {age: 17, sex: 'm', cm: 175, kg: 62}})
    const t = forced(teen, x => { x.sleep.trade = {hours: 7, until: '2026-12-13', play: 'exams', why: ''} })
    expect(run(teen, t).flags.find(x => x.id === 'guard-sleep.trade')).toMatchObject({level: 'block', text: 'No sleep trades under 18. Sleep comes first while you are still growing.', fix: [{path: 'sleep.trade', to: null}]})
    // a trade that has ended is not running: nothing to price, nothing to block
    const done = forced(OFFICE, x => { x.sleep.trade = {hours: 5.5, until: '2026-11-20', play: 'x', why: ''} })
    expect(run(OFFICE, done).trade).toBeNull()
    expect(run(OFFICE, done).flags.some(x => /trade/.test(x.id))).toBe(false)
  })
})

describe('readinessOf', () => {
  const w = id => ({id, level: 'warn'})
  it('100 − 8 a warning − 10 no free time − 10 slow to pay − points under 80% kept; a block caps it at 40', () => {
    expect(readinessOf({flags: [], kept: .8}).score).toBe(100)
    expect(readinessOf({flags: [], kept: .95}).score).toBe(100)
    expect(readinessOf({flags: [w('x'), w('y')], kept: .8}).score).toBe(84)
    expect(readinessOf({flags: [w('no-free')], kept: .8}).score).toBe(82)
    expect(readinessOf({flags: [w('slow-pay'), w('no-free')], kept: .8}).score).toBe(64)
    expect(readinessOf({flags: [{id: 'n', level: 'note'}], kept: .65})).toEqual({score: 85, parts: [{id: 'kept', t: 'About 65% of the plan expected to be kept', minus: 15}]})
    expect(readinessOf({flags: [{id: 'b', level: 'block'}], kept: .8})).toEqual({score: 40, parts: [{id: 'block', t: 'One thing has to be fixed first', minus: 60}]})
    expect(readinessOf({flags: [{id: 'b', level: 'block'}].concat(new Array(9).fill(w('x'))), kept: .5}).score).toBe(0)
    expect(SIM_RULES.readiness).toEqual({warn: 8, noFree: 10, slow: 10, keptRef: .8, blockCap: 40})
  })
})

describe('changeSim: a change, before and after, over four weeks', () => {
  it('the numbers that moved, and the flags that appear or go', () => {
    const c = cfg(OFFICE)
    const r = changeSim(c, OFFICE, null, [{path: 'food.kcal', to: 2200}, {path: 'train.days', to: [1, 5]}, {path: 'train.split', to: 'full2'}], {from: MON, plays: []})
    expect(r.ok).toBe(true)
    expect(r.before).toMatchObject({kgPerWeek: -0.39, sessions: 3, free: 53.33, sleep: 8, kept: .8})
    expect(r.after).toMatchObject({sessions: 2, sleep: 8})
    expect(r.moved.map(m => m.id)).toEqual(['kgPerWeek', 'free', 'sets', 'sessions'])
    expect(r.moved.find(m => m.id === 'sessions')).toEqual({id: 'sessions', t: 'Sessions a week', from: 3, to: 2, fromTxt: '3', toTxt: '2'})
    expect(r.moved.find(m => m.id === 'kgPerWeek')).toMatchObject({from: -0.39, fromTxt: '−0.39 kg'})
    expect(r.dropped).toEqual([])
    expect(JSON.stringify(c)).toBe(JSON.stringify(cfg(OFFICE)))
  })
  it('a change that brings a warning says so; an op the schema refuses is dropped and changes nothing', () => {
    const c = cfg(OFFICE)
    const r = changeSim(c, OFFICE, null, [{path: 'sleep.bed', to: '00:30'}], {from: MON, plays: []})
    expect(r.appear).toEqual(['The night is 7 h 00, and you said you need 8 h 00.'])
    expect(r.gone).toEqual([])
    expect(r.after.readiness).toBe(r.before.readiness - 8)
    const bad = changeSim(c, OFFICE, null, [{path: 'food.kcal', to: 900}], {from: MON, plays: []})
    expect(bad.ok).toBe(false)
    expect(bad.moved).toEqual([])
    expect(bad.dropped).toEqual([{path: 'food.kcal', why: expect.stringMatching(/^Under the floor/)}])
  })
})
