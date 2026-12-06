// The app while a definition is live: the day follows the schedule, the readers follow the
// definition, and every edit the app already allowed goes through the engine as a change by "you".
// (The same actions in the default state are covered, unchanged, by each module's own tests.)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state, ui, nums, setToast, exportState, policy, L } from '../core.js'
import { seed, threeWeeks, startEngine, PERSON } from '../testing/fixture.js'
import { CAP_CACHE } from '../cap.js'
import { LINK_CACHE } from '../links.js'
import { config, person, setPerson, draft, edit, revert, stop } from './commands.js'
import { buildProgram } from './program.js'
import { weeklyRules, READ_STEP } from './review.js'
import { arrangeModel, actLayoutMove, actLayoutHide, actLayoutReset, todayModules, DEFAULT_LAYOUT, normLayout } from './layout.js'
import { dayPlan, actWho, actCedit, actCadd, actClist, actTday, actCday, actProp, actProfile, vCharModel } from '../char.js'
import { doStep, stepState, dayScore, areaToday, MEALS, MEAL_STEPS } from '../run.js'
import { actAreaOn, actAreaOff } from '../lib.js'
import { actSeason } from '../system.js'
import { actGymPrefs, gymPrefs } from '../gymrec.js'
import { DEFAULT_PROGRAM, exTarget, program, actProgram, actProgramReset, setProgram, sessionIds } from '../gym.js'
import { waterTarget } from '../water.js'
import { liftStalled } from '../util.js'
import { AREA } from '../core.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const K = '2026-11-30', SUN = '2026-11-29', TUE = '2026-12-01'
const flush = () => {
  for (const k of Object.keys(CAP_CACHE)) delete CAP_CACHE[k]
  for (const k of Object.keys(LINK_CACHE)) delete LINK_CACHE[k]
}
const plan = k => dayPlan(nums(), k).items.map(x => [x.id, x.m])
const step = (k, id) => dayPlan(nums(), k).items.find(x => x.id === id)
const hm = (h, m) => h * 60 + m
const changes = () => state.engine.changes.map(c => [c.source, c.status, c.ops.map(o => o.path).join('+')])

let toasts
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  seed(threeWeeks())
  flush()
  ui.cedit = null
  ui.seasonEdit = false
  toasts = []
  setToast(msg => toasts.push(msg))
})
afterEach(() => {
  setToast(null)
  vi.useRealTimers()
})

describe('dayPlan', () => {
  it('is exactly what it was while the engine is in its default state or only rehearsing', () => {
    const days = [K, SUN, TUE, '2026-11-25'], before = JSON.stringify(days.map(k => dayPlan(nums(), k)))
    expect(plan(K)).toEqual([
      ['wake', hm(7, 0)], ['out', hm(7, 10)], ['breakfast', hm(7, 30)], ['lunch', hm(12, 30)], ['caf', hm(14, 0)], ['dip', hm(15, 0)],
      ['train', hm(17, 30)], ['dinner', hm(18, 30)], ['wind', hm(22, 0)], ['phone', hm(22, 30)], ['bed', hm(23, 0)],
    ])
    setPerson(PERSON)
    draft()                                                             // a person and a draft: still not live
    flush()
    expect(JSON.stringify(days.map(k => dayPlan(nums(), k)))).toBe(before)
    expect(plan(K).some(([id]) => ['read', 'snack', 'focus2'].includes(id))).toBe(false)
  })
  it('live: the focus block at its planned time, the reading step, and as many meals as the definition has', () => {
    startEngine()
    flush()
    expect(config().day).toMatchObject({focus: [{at: '09:15', minutes: 90}], read: {at: '22:10', minutes: 20}})
    expect(config().food.meals).toBe(4)
    expect(plan(K)).toEqual([
      ['wake', hm(7, 30)], ['out', hm(7, 40)], ['breakfast', hm(8, 0)], ['focus', hm(9, 15)], ['lunch', hm(13, 0)], ['caf', hm(14, 30)], ['dip', hm(15, 30)],
      ['snack', hm(16, 0)], ['train', hm(18, 0)], ['dinner', hm(19, 0)], ['read', hm(22, 10)], ['wind', hm(22, 30)], ['phone', hm(23, 0)], ['bed', hm(23, 30)],
    ])
    expect(step(K, 'focus')).toMatchObject({label: 'Focus block', area: 'focus', do: '90 minutes on one task. Notifications off.'})
    expect(step(K, 'read')).toMatchObject({label: 'Read', area: 'focus', do: '20 minutes of reading.', why: 'Ends as your wind-down starts. Paper or an e-reader keeps the light low.'})
    expect(step(K, 'snack')).toMatchObject({label: 'Afternoon meal', area: 'fuel', do: 'About 35 g of protein. Something you can carry counts: yoghurt, eggs, a shake.'})
    expect(step(K, 'breakfast').do).toMatch(/35 g of protein/)          // 140 g over 4 meals
    expect(READ_STEP).toBe('read')
  })
  it('live: the focus block belongs to the work days; the weekend has none', () => {
    startEngine()
    flush()
    expect(plan(SUN).map(x => x[0])).toEqual(['wake', 'out', 'breakfast', 'lunch', 'caf', 'dip', 'snack', 'dinner', 'read', 'wind', 'phone', 'bed'])
  })
  it('live: two focus blocks and five meals for someone with no job; reading belongs to Learning once it is on', () => {
    startEngine({objectives: ['mind', 'lean'], work: {kind: 'none'}, food: {meals: 5}, mind: {read: 30, readAt: 'morning'}})
    flush()
    expect(config().day).toEqual({work: null, focus: [{at: '09:30', minutes: 90}, {at: '11:15', minutes: 90}], read: {at: '08:00', minutes: 30}})
    expect(plan(TUE).filter(([id]) => ['focus', 'focus2', 'read'].concat(MEAL_STEPS).includes(id))).toEqual([
      ['read', hm(8, 0)], ['breakfast', hm(8, 30)], ['focus', hm(9, 30)], ['snack2', hm(11, 0)], ['focus2', hm(11, 15)], ['lunch', hm(13, 0)], ['snack', hm(16, 0)], ['dinner', hm(19, 0)],
    ])
    expect(step(TUE, 'focus2')).toMatchObject({label: 'Second focus block', do: '90 minutes on one task. Notifications off.'})
    expect(step(TUE, 'snack2').label).toBe('Second breakfast')
    expect(step(TUE, 'read').area).toBe('focus')
    edit('areas.learning.on', true)
    expect(step(TUE, 'read').area).toBe('learning')
  })
  it('live: two meals a day are lunch and dinner; with Food and Training off only the walk after lunch is left', () => {
    startEngine({food: {meals: 2}})
    flush()
    expect(plan(K).map(x => x[0]).filter(id => MEAL_STEPS.includes(id))).toEqual(['lunch', 'dinner'])
    edit('identity.areas', ['sleep'])
    expect(plan(K).map(x => x[0]).filter(id => MEAL_STEPS.includes(id))).toEqual(['lunch'])
    expect(step(K, 'lunch').label).toBe('Walk after lunch')
    expect(step(K, 'train')).toBeUndefined()
  })
  it('live: this week’s priority goes on the first focus block, at its planned length', () => {
    startEngine()
    edit('day.focus', [{at: '09:15', minutes: 60}])
    state.week = {'2026-11-30': {pri: 'Ship the draft'}}
    flush()
    expect(step(K, 'focus').do).toBe('60 minutes on this week’s priority: Ship the draft.')
  })
  it('live: a running sleep trade moves wind-down, phone and bed later, until its date', () => {
    startEngine()
    edit('sleep.trade', {hours: 6.5, until: '2026-12-02', play: 'Finish the portfolio'})
    flush()
    const tail = k => plan(k).filter(([id]) => ['wind', 'phone', 'bed'].includes(id))
    expect(tail('2026-12-02')).toEqual([['wind', hm(0, 0)], ['phone', hm(0, 30)], ['bed', hm(1, 0)]])
    expect(tail('2026-12-03')).toEqual([['wind', hm(22, 30)], ['phone', hm(23, 0)], ['bed', hm(23, 30)]])
    expect(step('2026-12-02', 'bed').do).toBe('6 h 30 before your 7:30 am wake-up.')
    expect(state.profile.bed).toBe('23:30')                             // the usual bedtime is not rewritten by a trade
  })
  it('live: the Him page, the day’s score and the area card read the same plan', () => {
    startEngine()
    flush()
    expect(vCharModel().day.map(x => x.id)).toEqual(plan(K).map(x => x[0]))
    expect(dayScore(K, nums()).n).toBe(14)
    expect(areaToday('fuel', nums())).toBe('35 g protein, 4 meals')
    expect(AREA.fuel.extraModel(K, nums()).facts[1]).toEqual(['35', 'g', 'at each of 4 meals'])
    edit('food.meals', 3)
    expect(AREA.fuel.extraModel(K, nums()).facts[1]).toEqual(['47', 'g', 'at each of 3 meals'])
  })
  it('after stop() the day goes back to the fixed offsets', () => {
    startEngine()
    stop()
    flush()
    expect(plan(K).map(x => x[0])).toEqual(['wake', 'out', 'breakfast', 'train', 'lunch', 'caf', 'dip', 'dinner', 'wind', 'phone', 'bed'].sort((a, b) => plan(K).findIndex(x => x[0] === a) - plan(K).findIndex(x => x[0] === b)))
    expect(plan(K).some(([id]) => id === 'read' || id === 'snack' || id === 'focus')).toBe(false)
  })
})

describe('ticking the planned steps', () => {
  it('the reading step is ticked like any other, and the weekly review’s reading rule reads it', () => {
    startEngine({mind: {read: 40, readAt: 'evening'}}, threeWeeks())
    flush()
    expect(stepState(K, 'read')).toBe('')
    doStep(K, 'read', 'd')
    expect(state.done[K].read).toBe('d')
    expect(stepState(K, 'read')).toBe('d')
    expect(toasts.pop()).toBe('Read: done')
    doStep(K, 'read', '')
    expect(stepState(K, 'read')).toBe('')

    // a week on: four active days, the reading block never ticked → the rule proposes half the block
    const cfg = JSON.parse(JSON.stringify(config()))
    cfg.built = '2026-11-09'
    state.engine.config = cfg
    for (const d of ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']) state.done[d] = {wake: 'd'}
    const r = weeklyRules({now: NOW})
    expect(r.proposals.map(p => p.title)).toContain('Read for 20 minutes, not 40')
    expect(r.proposals.find(p => /^Read for/.test(p.title)).ops).toEqual([{path: 'day.read', to: {at: '22:10', minutes: 20}}])
    // one tick of the step in that week and the rule is quiet
    doStep('2026-11-28', 'read', 'd')
    expect(state.done['2026-11-28'].read).toBe('d')
    expect(weeklyRules({now: NOW}).proposals.some(p => /^Read for/.test(p.title))).toBe(false)
  })
  it('the second focus block has its own tick and adds to the day’s focus blocks', () => {
    startEngine({objectives: ['mind', 'lean'], work: {kind: 'none'}})
    flush()
    doStep(TUE, 'focus', 'd')
    expect(L(TUE).blocks).toBe(1)
    doStep(TUE, 'focus2', 'd')
    expect(L(TUE).blocks).toBe(2)
    expect(stepState(TUE, 'focus2')).toBe('d')
    doStep(TUE, 'focus2', '')
    expect(L(TUE).blocks).toBe(1)
    expect(stepState(TUE, 'focus2')).toBe('')
    expect(stepState(TUE, 'focus')).toBe('d')
  })
  it('protein from the meals ticked: all of the planned meals is a hit, all but one is close', () => {
    startEngine()                                                       // four meals
    flush()
    expect(MEALS).toEqual(['breakfast', 'lunch', 'dinner'])
    for (const id of ['breakfast', 'lunch']) doStep(TUE, id, 'd')
    expect(L(TUE).protein).toBeUndefined()
    doStep(TUE, 'snack', 'd')
    expect(L(TUE).protein).toBe(1)
    doStep(TUE, 'dinner', 'd')
    expect(L(TUE).protein).toBe(2)
  })
})

describe('readers of the definition', () => {
  it('water: the definition’s rest-day glasses, plus the usual two on a training day', () => {
    expect(waterTarget('2026-12-01')).toBe(9)                           // default: 70.9 kg × 30 ml in 250 ml glasses, a rest day
    startEngine()
    expect(waterTarget('2026-12-01')).toBe(8)                           // the definition's own figure (70 kg)
    edit('food.water', 10)
    expect(waterTarget('2026-12-01')).toBe(10)
    expect(waterTarget('2026-12-02')).toBe(12)                          // Wednesday: a training day
    edit('food.water', 14)
    expect(waterTarget('2026-12-02')).toBe(14)                          // still capped at 14
  })
  it('progression: exTarget reads the policy, with the same results at the defaults', () => {
    const bench = DEFAULT_PROGRAM.sessions[0].main[1]
    const def = exTarget(bench, K)
    expect(def).toEqual({id: 'push', ex: 'Bench press', sets: 3, lo: 6, hi: 10, kg: 40, reps: 8, adj: 'Stalled 3 sessions at 45 kg × 8, so 10% lighter.'})
    expect(policy()).toEqual({deloadPct: 10, stallSessions: 3, adherence: .8, newPerWeek: 2, sleepFloor: {week: 6, night: 5}})
    startEngine()
    expect(exTarget(bench, K)).toEqual(def)                             // live, at the default policy: identical
    edit('policy.deloadPct', 15)
    expect(exTarget(bench, K)).toEqual({...def, kg: 37.5, adj: 'Stalled 3 sessions at 45 kg × 8, so 15% lighter.'})
    edit('policy.stallSessions', 2)
    expect(exTarget(bench, K).adj).toBe('Stalled 2 sessions at 45 kg × 8, so 15% lighter.')
    edit('policy.stallSessions', 5)
    expect(liftStalled([1, 2, 3, 4].map(() => ({ex: 'Bench press', kg: 45, reps: 8})), 5)).toBe(false)
    stop()
    expect(exTarget(bench, K)).toEqual(def)                             // back in the default state: the constants again
  })
  it('liftStalled(h, n): three sessions unless told otherwise', () => {
    const h = n => Array.from({length: n}, () => ({ex: 'Bench press', kg: 45, reps: 8}))
    expect(liftStalled(h(3))).toBe(true)
    expect(liftStalled(h(2))).toBe(false)
    expect(liftStalled(h(2), 2)).toBe(true)
    expect(liftStalled(h(4), 5)).toBe(false)
    expect(liftStalled(h(5), 5)).toBe(true)
    expect(liftStalled(h(4).concat({ex: 'Bench press', kg: 45, reps: 9}), 5)).toBe(false)
  })
})

describe('the app’s own edits go through the engine while it is live', () => {
  beforeEach(() => {
    startEngine()
    flush()
  })

  it('Settings and "Your details": a bedtime is a change by you, and Today follows it; reverting restores it', () => {
    expect(actProfile({bed: '23:00'})).toEqual({ok: true})
    expect(state.profile.bed).toBe('23:00')
    expect(config().sleep.bed).toBe('23:00')
    expect(state.engine.changes).toHaveLength(1)
    expect(state.engine.changes[0]).toMatchObject({source: 'you', status: 'accepted', title: 'Bed: 11:00 pm', ops: [{path: 'sleep.bed', to: '23:00'}]})
    flush()
    expect(plan(K).find(x => x[0] === 'bed')).toEqual(['bed', hm(23, 0)])
    expect(nums().bed).toBe('23:00')
    expect(revert(state.engine.changes[0].id)).toEqual({ok: true})
    expect(state.profile.bed).toBe('23:30')
    flush()
    expect(plan(K).find(x => x[0] === 'bed')).toEqual(['bed', hm(23, 30)])
    expect(actProfile({wake: '07:00'})).toEqual({ok: true})
    expect(state.profile.wake).toBe('07:00')
  })
  it('Settings: a bedtime the checks refuse changes nothing and says why', () => {
    const before = JSON.stringify(exportState())
    expect(actProfile({bed: '03:00'})).toEqual({error: 'That leaves under 6 hours in bed.'})
    expect(toasts).toEqual(['That leaves under 6 hours in bed.'])
    expect(JSON.stringify(exportState())).toBe(before)
    expect(actProfile({bed: 'late'})).toEqual({ok: true})               // not a time: ignored, as always
    expect(actProfile({bed: '23:30'})).toEqual({ok: true})              // unchanged: no change recorded
    expect(state.engine.changes).toEqual([])
  })
  it('Settings: weight and height are answers about the person, and the definition’s numbers follow', () => {
    const need = config().food.need
    expect(actProfile({kg: 75, cm: 181})).toEqual({ok: true})
    expect(person().body).toMatchObject({kg: 75, cm: 181})
    expect(state.profile).toMatchObject({kg: 75, cm: 181})
    expect(config().food.need).toBeGreaterThan(need)
    expect(state.engine.changes).toEqual([])
    expect(actProfile({kg: 500})).toEqual({ok: true})                   // out of range: ignored, as always
    expect(state.profile.kg).toBe(75)
  })
  it('Him: times and training time', () => {
    expect(actCday({wake: '07:00', bed: '23:00', train: '18:30'})).toEqual({ok: true})
    expect(state.profile).toMatchObject({wake: '07:00', bed: '23:00'})
    expect(state.char.trainAt).toBe('18:30')
    expect(changes()).toEqual([['you', 'accepted', 'sleep.wake+sleep.bed+train.at']])
    expect(actCday({wake: '07:00', bed: '23:00', train: '18:30'})).toEqual({ok: true})   // nothing new: nothing recorded
    expect(state.engine.changes).toHaveLength(1)
    expect(actCday({train: '22:00'})).toEqual({error: 'That ends within 2 hours of bed, or during sleep.'})
    expect(state.char.trainAt).toBe('18:30')
    expect(toasts.pop()).toBe('That ends within 2 hours of bed, or during sleep.')
  })
  it('Him: a training day more or fewer brings the split that fits', () => {
    expect(actTday(2)).toEqual({ok: true})
    expect(state.char.trainDays).toEqual([1, 2, 3, 5])
    expect(config().train).toMatchObject({days: [1, 2, 3, 5], split: 'ul4'})
    expect(state.gym.program.split).toBe('ul4')
    expect(actTday(2)).toEqual({ok: true})
    expect(config().train).toMatchObject({days: [1, 3, 5], split: 'full3'})
    actTday(1)
    expect(actTday(3)).toEqual({error: 'Between 2 and 6 training days.'})
    expect(state.char.trainDays).toEqual([3, 5])
  })
  it('Him: the who-statement and the rule lists', () => {
    expect(actWho('  Shows up every day  ')).toEqual({ok: true})
    expect(state.char.who).toBe('Shows up every day')
    expect(config().identity.who).toBe('Shows up every day')
    expect(toasts.pop()).toBe('Saved')
    expect(actWho('<b>bold</b>')).toEqual({error: 'Plain text only.'})
    expect(state.char.who).toBe('Shows up every day')

    actCedit('rules')
    const n = state.char.rules.length, rows = state.char.rules.map(r => ({t: r.t, m: r.m}))
    actCadd('rules', rows)
    expect(state.char.rules).toHaveLength(n + 1)                         // in memory only, as before
    expect(config().identity.rules).toHaveLength(n)
    expect(actClist('rules', rows.concat({t: 'Read before bed.', m: 'none'}))).toEqual({ok: true})
    expect(ui.cedit).toBeNull()
    expect(config().identity.rules[n]).toEqual({t: 'Read before bed.', m: 'none', own: 1})
    expect(state.char.rules[n]).toEqual({t: 'Read before bed.', m: 'none', own: 1})
    expect(changes().map(c => c[2])).toEqual(['identity.who', 'identity.rules'])
    // a list the checks refuse stays in the editor, unsaved
    actCedit('wont')
    const w = state.char.wont.map(r => ({t: r.t, m: r.m}))
    w[0].t = 'No <script>.'
    expect(actClist('wont', w)).toEqual({error: 'Plain text only.'})
    expect(ui.cedit).toBe('wont')
    expect(config().identity.wont[0].t).toBe('No phone in bed.')
  })
  it('adapt’s "move the training day" proposal', () => {
    actProp(5, 6)
    expect(state.char.trainDays).toEqual([1, 3, 6])
    expect(config().train.days).toEqual([1, 3, 6])
    expect(state.engine.changes[0]).toMatchObject({source: 'you', why: 'Moved to the day you actually train.'})
    expect(toasts.pop()).toMatch(/^Training moved from Friday to Saturday/)
  })
  it('areas on and off', () => {
    actAreaOn('focus')
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'focus'])
    expect(config().areas.focus.on).toBe(true)
    expect(toasts.pop()).toMatch(/^Added Focus and energy\. That is 4 areas/)
    actAreaOff('train')
    expect(state.areas).toEqual(['sleep', 'fuel', 'focus'])
    expect(toasts.pop()).toBe('Training removed from your check-in. Its data stays.')
    actAreaOff('sleep')
    actAreaOff('fuel')
    actAreaOff('focus')
    expect(toasts.pop()).toBe('At least one area stays on.')
    expect(state.areas).toEqual(['focus'])
    expect(changes().map(c => c[2])).toEqual(['areas.focus.on', 'areas.train.on', 'areas.sleep.on', 'areas.fuel.on'])
  })
  it('the season', () => {
    const start = state.season.start
    ui.seasonEdit = true
    expect(actSeason({name: ' Winter cut ', p0: 'Protein', p1: '', p2: 'Steps'})).toEqual({ok: true})
    expect(state.season).toEqual({name: 'Winter cut', start, prio: ['Protein', '', 'Steps']})
    expect(config().identity.season).toEqual({name: 'Winter cut', prio: ['Protein', '', 'Steps']})
    expect(ui.seasonEdit).toBe(false)
    ui.seasonEdit = true
    expect(actSeason({name: '<i>x</i>'})).toEqual({error: 'Plain text only.'})
    expect(ui.seasonEdit).toBe(true)
    expect(state.season.name).toBe('Winter cut')
  })
  it('the Gym choices: goal, equipment and level, and the program follows', () => {
    expect(actGymPrefs({goal: 'strength', equip: 'dumbbells'})).toEqual({ok: true})
    expect(state.gym).toMatchObject({goal: 'strength', equip: 'dumbbells', level: 'new'})
    expect(gymPrefs()).toMatchObject({set: true, goal: 'strength', equip: 'dumbbells'})
    expect(state.gym.program).toEqual(buildProgram(config().train))
    expect(changes()).toEqual([['you', 'accepted', 'train.goal+train.equip']])
    expect(actGymPrefs({goal: 'nope'})).toEqual({ok: true})
    expect(state.engine.changes).toHaveLength(1)
  })
  it('arrange this page: move, hide and reset', () => {
    expect(todayModules().slice(0, 4)).toEqual(['timeline', 'targets', 'water', 'session'])
    actLayoutMove('today', 'water', -1)
    expect(todayModules().slice(0, 3)).toEqual(['timeline', 'water', 'targets'])
    expect(config().layout.today.slice(0, 3)).toEqual(['timeline', 'water', 'targets'])
    actLayoutHide('water', true)
    expect(todayModules()).not.toContain('water')
    expect(config().layout.hidden).toEqual(['water'])
    expect(arrangeModel('today').changed).toBe(true)
    actLayoutReset()
    expect(state.layout).toEqual(normLayout(DEFAULT_LAYOUT))
    expect(config().layout).toEqual(normLayout(DEFAULT_LAYOUT))
    expect(changes().map(c => c[2])).toEqual(['layout.today', 'layout.hidden', 'layout.today+layout.system+layout.nav+layout.hidden'])
    actLayoutMove('today', 'timeline', 1)                               // the fixed first card: nothing happens
    expect(state.engine.changes).toHaveLength(3)
  })
  it('a program put in force from outside becomes the definition’s program, and reset goes back to the generated one', () => {
    const generated = state.gym.program
    const own = buildProgram({...config().train, split: 'full2', days: [1, 4]})
    expect(actProgram(own)).toEqual({ok: true})
    expect(config().train.program).toEqual(own)
    expect(state.gym.program).toEqual(own)
    expect(sessionIds()).toEqual(['A', 'B'])
    expect(state.engine.changes[0]).toMatchObject({source: 'you', title: 'Program: Full body, 2 days'})
    expect(actProgram({v: 1, sessions: []})).toEqual({error: 'That program has no session that can be used.'})
    expect(actProgramReset()).toEqual({ok: true})
    expect(config().train.program).toBeNull()
    expect(state.gym.program).toEqual(generated)
    expect(program()).not.toBe(DEFAULT_PROGRAM)
  })
  it('setProgram writes without saving or going through the engine (the projection uses it)', () => {
    const before = state.engine.changes.length, updated = state.updated
    vi.setSystemTime(new Date(2026, 10, 30, 13))
    expect(setProgram(null)).toEqual({ok: true})
    expect(program()).toBe(DEFAULT_PROGRAM)
    expect(setProgram({v: 1})).toEqual({error: 'That program has no session that can be used.'})
    expect(state.engine.changes).toHaveLength(before)
    expect(state.updated).toBe(updated)
  })
})
