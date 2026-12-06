import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import * as store from './store.js'
import {
  LS, ui, fresh, normalize, save, touch, subscribe, getRev, replaceState, exportState, resetState, onSave, toast, setToast,
  L, setL, prevL, series, cnt, wStats, slept, sleepStats, trainDays, liftHist, nums, fill, weightTrend, weekNo, creaRecent, compare,
  FIELDS, SLOTS, AREA_IDS, charDefaults, normChar, CMKEYS_, normTargets
} from './store.js'
import { mentorDefaults, engineDefaults, normProfile } from './engine/person.js'
import { liftStalled } from './util.js'
import { threeWeeks, v14, seed } from './testing/fixture.js'

// every engine module (not the tests, not the fixtures)
const ENTRY_MODULES = Object.keys(import.meta.glob(['./*.js', './engine/**/*.js', '!./**/*.test.js']))

// Monday. The three-week fixture then covers Mon 9 Nov to Sun 29 Nov 2026, as fixture-v14.json does.
const NOW = new Date(2026, 10, 30, 12, 0, 0)
const TODAY = '2026-11-30'

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init))
  return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, map: m}
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  setToast(null)
})

describe('fresh', () => {
  it('has the prototype shape plus prefs and gym', () => {
    const s = fresh()
    expect(s).toMatchObject({
      v: 3, updated: 0, setup: false, started: TODAY, profile: {kg: 70, cm: 180, bed: '23:00', wake: '07:00'},
      areas: ['sleep'], goals: {}, plans: {}, log: {}, once: [], w: {}, waist: {}, sleep: {}, lifts: {}, ex: {},
      done: {}, moved: {}, dismiss: {}, week: {}, goal: '', reviewed: '',
      prefs: {theme: 'dark', accent: 'lime', body: 'male'}, gym: {}
    })
    expect(s.char).toEqual(charDefaults())
    expect(s.char.rules).toHaveLength(8)
    expect(s.char.wont).toHaveLength(8)
  })
  it('returns a new object every time', () => {
    const a = fresh(), b = fresh()
    a.prefs.theme = 'light'
    a.char.rules.pop()
    expect(b.prefs.theme).toBe('dark')
    expect(b.char.rules).toHaveLength(8)
  })
})

describe('normalize', () => {
  it('turns anything that is not an object into a fresh state', () => {
    expect(normalize(null)).toEqual(fresh())
    expect(normalize('x')).toEqual(fresh())
  })

  it('keeps every field of the three-week fixture and fills in what it lacks', () => {
    const raw = threeWeeks(), n = normalize(JSON.parse(JSON.stringify(raw)))
    for (const k of Object.keys(raw)) expect(n[k]).toEqual(raw[k])
    expect(n).toMatchObject({waist: {}, done: {}, moved: {}, dismiss: {}, week: {}, xf: [], exps: [], gym: {}})
    expect(n.char).toEqual(charDefaults())
    expect(n.prefs).toEqual({theme: 'dark', accent: 'lime', body: 'male'})
    expect(Object.keys(n.log)).toHaveLength(21)
    expect(Object.keys(n.lifts)).toHaveLength(9)
  })

  it('survives a JSON round trip unchanged, and is stable from the second pass', () => {
    for (const raw of [threeWeeks(), v14()]) {
      const once = normalize(raw), again = normalize(JSON.parse(JSON.stringify(once)))
      expect(normalize(JSON.parse(JSON.stringify(again)))).toEqual(again)
      // the first pass only adds own: 0 to character lines that lacked it
      expect({...again, char: null}).toEqual({...once, char: null})
    }
  })

  it('loads the build-14 fixture as the prototype did', () => {
    const raw = v14(), n = normalize(v14())
    expect(n.areas).toEqual(['sleep', 'train', 'looks'])
    expect(n.goals).toEqual({looks: 'spf', sleep: 'regular'})
    expect(n.plans).toEqual(raw.plans)
    expect(n.started).toBe('2026-11-09')
    expect(n.updated).toBe(1796049647282)
    expect(n.setup).toBe(true)
    for (const k of ['log', 'w', 'sleep', 'lifts', 'profile', 'once', 'goal']) expect(n[k]).toEqual(raw[k])
    // every key the fixture carries is still there (twin, people, season and other part-owned data included)
    for (const k of Object.keys(raw)) expect(n).toHaveProperty(k)
    expect(n.char.trainDays).toEqual(raw.char ? raw.char.trainDays : [1, 3, 5])
    for (const r of n.char.rules.concat(n.char.wont)) {
      expect(CMKEYS_()).toContain(r.m)
      expect([0, 1]).toContain(r.own)
    }
    expect(n.prefs).toEqual({theme: 'dark', accent: 'lime', body: 'male'})
    expect(n.gym).toEqual({})
  })

  it('preserves prefs and gym, filling missing prefs', () => {
    const n = normalize({...threeWeeks(), prefs: {theme: 'light', accent: 'sky'}, gym: {goal: 'strength', saved: ['0001']}})
    expect(n.prefs).toEqual({theme: 'light', accent: 'sky', body: 'male'})
    expect(n.gym).toEqual({goal: 'strength', saved: ['0001']})
    expect(normalize({...threeWeeks(), prefs: 'x', gym: [1]})).toMatchObject({prefs: {theme: 'dark', accent: 'lime', body: 'male'}, gym: {}})
  })

  it('repairs broken containers and values', () => {
    const n = normalize({
      updated: 5, areas: ['sleep', 'nope', 'fuel'], log: [], w: null, lifts: 'x', profile: {kg: 82, wake: '7am'},
      xf: ['stress', 'bogus'], once: 'x', exps: [{id: 'cafnoon', start: '2026-11-01'}, {id: 'made-up', start: '2026-11-01'}, {id: 'earlybed'}, null]
    })
    expect(n.areas).toEqual(['sleep', 'fuel'])
    expect(n.log).toEqual({})
    expect(n.w).toEqual({})
    expect(n.lifts).toEqual({})
    expect(n.profile).toEqual({kg: 82, cm: 180, bed: '23:00', wake: '07:00'})
    expect(n.xf).toEqual(['stress'])
    expect(n.once).toEqual([])
    expect(n.exps).toEqual([{id: 'cafnoon', start: '2026-11-01'}])
    expect(n.setup).toBe(true)   // a saved state from before the setup flag existed
  })

  it('migrates the habit-list version', () => {
    const n = normalize({updated: 5, focus: ['sleep', 'lift', 'eat', 'phone', 'unknown'], plans: {lift: 'If Monday, then gym', phone: 'If 10 pm, then charger'}, days: {'2026-11-01': ['lift', 'sleep'], '2026-11-02': ['sleep']}})
    expect(n.areas).toEqual(['sleep', 'train', 'fuel'])
    expect(n.plans).toEqual({train: 'If Monday, then gym', sleep: 'If 10 pm, then charger'})
    expect(n.log).toEqual({'2026-11-01': {train: 'lift'}})
    expect(n).not.toHaveProperty('focus')
    expect(n).not.toHaveProperty('days')
    expect(normalize({updated: 5, focus: []}).areas).toEqual(['sleep'])
  })

  it('moves the old "people" goal out of mood', () => {
    const n = normalize({areas: ['sleep', 'mood'], goals: {mood: 'people'}})
    expect(n.goals).toEqual({people: 'people'})
    expect(n.areas).toEqual(['sleep', 'mood', 'people'])
    expect(normalize({areas: ['sleep', 'train', 'mood'], goals: {mood: 'people'}}).areas).toEqual(['sleep', 'train', 'mood'])
  })

  it('normChar renames old wordings, drops bad lines and unknown measures', () => {
    const c = normChar({who: 5, trainAt: '6pm', trainDays: [1, 9, 3], rules: [{t: 'Outside in daylight every day.', m: 'out'}, {t: 'Mine', m: 'zzz', own: true}, {m: 'wake'}, null], wont: 'x'})
    expect(c.who).toBe('')
    expect(c.trainAt).toBe('17:30')
    expect(c.trainDays).toEqual([1, 3])
    expect(c.rules).toEqual([{t: 'Daylight every day.', m: 'out', own: 0}, {t: 'Mine', m: 'none', own: 1}])
    expect(c.wont).toEqual(charDefaults().wont)
  })

  it('state tables agree with each other', () => {
    expect(AREA_IDS).toHaveLength(8)
    expect(Object.keys(FIELDS)).toHaveLength(18)
    expect(SLOTS.map(s => s[0])).toEqual(['squat', 'hinge', 'push', 'pull', 'press'])
  })
})

describe('save, touch, subscribe', () => {
  it('save stamps updated, prunes, persists, bumps the revision and runs the hooks', () => {
    const ls = fakeStorage()
    vi.stubGlobal('localStorage', ls)
    const s = seed(threeWeeks())
    s.log['2025-01-01'] = {mood: 3}          // older than 400 days
    s.w['2025-01-01'] = 70
    s.sleep['2025-01-01'] = {b: '23:00', w: '07:00'}
    s.lifts['2025-01-01'] = {squat: {ex: 'Back squat', kg: 50, reps: 8, sets: 3}}
    s.waist['2025-01-01'] = 80               // waist is never pruned
    s.log['2026-11-30'] = {}                 // an emptied day
    const seen = [], saved = []
    const un = subscribe(() => seen.push(getRev())), unHook = onSave(st => saved.push(st))
    const r0 = getRev()
    save()
    expect(store.state.updated).toBe(NOW.getTime())
    for (const m of ['log', 'w', 'sleep', 'lifts']) expect(store.state[m]).not.toHaveProperty('2025-01-01')
    expect(store.state.waist).toHaveProperty('2025-01-01')
    expect(store.state.log).not.toHaveProperty('2026-11-30')
    expect(Object.keys(store.state.log)).toHaveLength(21)
    expect(getRev()).toBe(r0 + 1)
    expect(seen).toEqual([r0 + 1])
    expect(saved).toEqual([store.state])
    expect(JSON.parse(ls.map.get(LS))).toEqual(exportState())
    un()
    unHook()
    save()
    expect(seen).toHaveLength(1)
    expect(saved).toHaveLength(1)
    expect(getRev()).toBe(r0 + 2)
  })

  it('keeps a day that is exactly 400 days old', () => {
    const s = seed(threeWeeks())
    s.w['2025-10-26'] = 70   // 400 days before 2026-11-30
    s.w['2025-10-25'] = 70
    save()
    expect(store.state.w).toHaveProperty('2025-10-26')
    expect(store.state.w).not.toHaveProperty('2025-10-25')
  })

  it('touch re-renders without saving', () => {
    const ls = fakeStorage()
    vi.stubGlobal('localStorage', ls)
    seed(threeWeeks())
    const before = store.state.updated, r0 = getRev()
    let calls = 0, hooks = 0
    const un = subscribe(() => calls++), unHook = onSave(() => hooks++)
    touch()
    touch()
    expect(getRev()).toBe(r0 + 2)
    expect(calls).toBe(2)
    expect(hooks).toBe(0)
    expect(store.state.updated).toBe(before)
    expect(ls.map.size).toBe(0)
    un()
    unHook()
  })

  it('save works with no localStorage at all, and when it throws', () => {
    seed(threeWeeks())
    expect(() => save()).not.toThrow()
    vi.stubGlobal('localStorage', {getItem() { throw new Error('denied') }, setItem() { throw new Error('quota') }})
    expect(() => save()).not.toThrow()
    expect(store.state.updated).toBe(NOW.getTime())
  })
})

describe('replaceState, exportState, resetState', () => {
  it('replaceState normalizes into the live binding, keeps updated, and skips the save hooks', () => {
    const ls = fakeStorage()
    vi.stubGlobal('localStorage', ls)
    let calls = 0, hooks = 0
    const un = subscribe(() => calls++), unHook = onSave(() => hooks++)
    const raw = v14(), r0 = getRev()
    const s = replaceState(raw)
    expect(s).toBe(store.state)
    expect(s).not.toBe(raw)
    expect(s.updated).toBe(1796049647282)
    expect(s.areas).toEqual(['sleep', 'train', 'looks'])
    expect(getRev()).toBe(r0 + 1)
    expect(calls).toBe(1)
    expect(hooks).toBe(0)
    expect(JSON.parse(ls.map.get(LS)).areas).toEqual(['sleep', 'train', 'looks'])
    un()
    unHook()
  })

  it('persist: false leaves localStorage alone (what seed() uses)', () => {
    const ls = fakeStorage()
    vi.stubGlobal('localStorage', ls)
    const s = seed(threeWeeks())
    expect(s).toBe(store.state)
    expect(s.setup).toBe(true)
    expect(ls.map.size).toBe(0)
  })

  it('exportState is a deep copy', () => {
    seed(threeWeeks())
    const x = exportState()
    expect(x).toEqual(JSON.parse(JSON.stringify(store.state)))
    x.log['2026-11-29'].mood = 1
    x.profile.kg = 99
    expect(store.state.log['2026-11-29'].mood).toBe(4)
    expect(store.state.profile.kg).toBe(70)
  })

  it('resetState goes back to a fresh, persisted state without running the save hooks', () => {
    const ls = fakeStorage()
    vi.stubGlobal('localStorage', ls)
    seed(threeWeeks())
    let hooks = 0
    const unHook = onSave(() => hooks++), r0 = getRev()
    const s = resetState()
    expect(s).toBe(store.state)
    expect(s).toEqual(fresh())
    expect(getRev()).toBe(r0 + 1)
    expect(hooks).toBe(0)
    expect(JSON.parse(ls.map.get(LS))).toEqual(JSON.parse(JSON.stringify(fresh())))
    unHook()
  })
})

describe('first load', () => {
  afterEach(() => { vi.resetModules() })

  it('reads and normalizes the saved state from localStorage', async () => {
    vi.stubGlobal('localStorage', fakeStorage({[LS]: JSON.stringify(v14())}))
    vi.resetModules()
    const m = await import('./store.js')
    expect(m.state.setup).toBe(true)
    expect(m.state.areas).toEqual(['sleep', 'train', 'looks'])
    expect(m.state.prefs).toEqual({theme: 'dark', accent: 'lime', body: 'male'})
    expect(m.ui.day).toBe(TODAY)
  })

  it('loads a saved person and targets, whichever module is imported first', async () => {
    // saved by stage 1 (the person under state.mentor.profile) and by the engine (state.engine.person)
    const person = {body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean', 'bogus']}
    const cases = [
      [{...v14(), mentor: {profile: person}, targets: {kcal: 2030, protein: 140}}, ['./store.js', './engine/person.js', './engine/plan.js', './engine/review.js']],
      // every engine module, and every module beside this file, as the first one loaded: the import
      // cycles between them are safe only while nothing is called across them at load time
      [{...v14(), engine: {v: 1, person}, targets: {kcal: 2030, protein: 140}}, ENTRY_MODULES],
    ]
    expect(ENTRY_MODULES.length).toBeGreaterThan(50)
    for (const [saved, entries] of cases) {
      vi.stubGlobal('localStorage', fakeStorage({[LS]: JSON.stringify(saved)}))
      for (const first of entries) {
        vi.resetModules()
        await import(/* @vite-ignore */ first)
        const m = await import('./store.js')
        expect(m.state.setup, first).toBe(true)                // not a fresh state: normalize() did not throw on load
        expect(m.state.engine.person.body).toEqual({age: 22, sex: 'm', cm: 180, kg: 70, bf: null})
        expect(m.state.engine.person.objectives).toEqual(['lean'])
        expect(m.state.mentor).toEqual({chat: []})
        expect(m.state.targets).toEqual({kcal: 2030, protein: 140})
      }
    }
  }, 120000)

  it('starts fresh on corrupt data, or with no localStorage', async () => {
    vi.stubGlobal('localStorage', fakeStorage({[LS]: '{not json'}))
    vi.resetModules()
    expect((await import('./store.js')).state).toEqual(fresh())
    vi.unstubAllGlobals()
    vi.resetModules()
    expect((await import('./store.js')).state).toEqual(fresh())
  })
})

describe('ui and toast', () => {
  it('ui carries the transient fields the engine reads', () => {
    expect(ui).toMatchObject({q: '', fv: '', fc: -1, acc: null, all: false, allf: false, to: null, route: 'today'})
    expect(ui.day).toMatch(/^\d{4}-\d\d-\d\d$/)
  })
  it('toast delegates to the registered handler and is silent without one', () => {
    expect(() => toast('nobody listening')).not.toThrow()
    const got = []
    setToast((msg, opts) => got.push([msg, opts]))
    const undo = () => {}
    toast('Saved')
    toast('Moved', {undo})
    expect(got).toEqual([['Saved', undefined], ['Moved', {undo}]])
  })
})

// Expected numbers below were read from the prototype with the same fixture and the same date.
describe('data helpers on the three-week fixture', () => {
  beforeEach(() => { seed(threeWeeks()) })

  it('L, setL, prevL', () => {
    expect(L('2026-11-29')).toMatchObject({mood: 4, energy: 3, train: 'rest', drinks: 0})
    expect(L('2030-01-01')).toEqual({})
    expect(prevL('2026-11-28').drinks).toBe(6)   // Friday
    setL(TODAY, 'mood', 5)
    expect(store.state.log[TODAY]).toEqual({mood: 5})
    setL(TODAY, 'mood', undefined)
    expect(store.state.log[TODAY]).toEqual({})
  })

  it('series and cnt', () => {
    expect(series(TODAY, 7, 'protein')).toEqual([1, 1, 2, 1, 1, 2])
    expect(series(TODAY, 7, 'stress')).toEqual([])
    const c = cnt(TODAY, 'phone', v => v === 1, 6, (a, n) => a + ' of ' + n + ' nights')
    expect(c.now).toBe('4 of 6 nights')
    expect(c.p).toBeCloseTo(4 / 6, 10)
    expect(cnt(TODAY, 'stress', v => v === 3, 1, String)).toBeNull()
  })

  it('slept and sleepStats', () => {
    expect(slept('2026-11-29')).toBeCloseTo(8.1667, 4)   // 01:10 to 09:20
    expect(slept('2026-11-27')).toBeCloseTo(7.8333, 4)   // 23:15 to 07:05
    expect(slept(TODAY)).toBe(0)
    const s7 = sleepStats(TODAY)
    expect(s7.n).toBe(6)
    expect(s7.nb).toBe(6)
    expect(s7.spread).toBe(115)                          // 23:15 to 01:10
    expect(s7.avg).toBeCloseTo(7.847222222222222, 10)
    const s14 = sleepStats(TODAY, 14)
    expect([s14.n, s14.nb, s14.spread]).toEqual([13, 13, 115])
    expect(s14.avg).toBeCloseTo(7.846153846153845, 10)
    const y = sleepStats('2026-11-29')
    expect(y.n).toBe(7)
    expect(y.avg).toBeCloseTo(7.845238095238096, 10)
    expect(sleepStats('2026-01-01')).toEqual({n: 0, avg: 0, nb: 0, spread: null})
  })

  it('trainDays', () => {
    expect(trainDays(TODAY)).toEqual({c: 3, n: 6})             // Wed lift, Fri lift, Sat sport; today has no answer yet
    expect(trainDays(TODAY, 'lift')).toEqual({c: 2, n: 6})
    expect(trainDays(TODAY, 0, 14)).toEqual({c: 7, n: 13})
    expect(trainDays(TODAY, 'lift', 14)).toEqual({c: 5, n: 13})
    expect(trainDays('2026-11-27', 'lift', 7)).toEqual({c: 3, n: 7})
  })

  it('liftHist and liftStalled', () => {
    const sq = liftHist('squat')
    expect(sq.map(r => [r.k, r.kg, r.reps])).toEqual([
      ['2026-11-09', 55, 8], ['2026-11-11', 55, 8], ['2026-11-13', 57.5, 8], ['2026-11-16', 57.5, 8], ['2026-11-18', 60, 8],
      ['2026-11-20', 60, 8], ['2026-11-23', 62.5, 8], ['2026-11-25', 65, 8], ['2026-11-27', 65, 8]])
    expect(liftHist('push')).toHaveLength(9)
    expect(liftHist('push')[8]).toEqual({k: '2026-11-27', ex: 'Bench press', kg: 45, reps: 8, sets: 3})
    expect(liftHist('hinge')).toEqual([])
    expect(liftStalled(sq)).toBe(false)
    expect(liftStalled(liftHist('push'))).toBe(true)
    expect(liftStalled(liftHist('pull'))).toBe(true)
    // rows logged without a weight are left out of the history
    store.state.lifts['2026-11-28'] = {squat: {ex: 'Back squat', reps: 10, sets: 3, nokg: 1}}
    expect(liftHist('squat')).toHaveLength(9)
  })

  it('wStats and weightTrend', () => {
    const w = wStats(TODAY)
    expect(w.n).toBe(6)
    expect(w.avg).toBeCloseTo(70.9, 10)
    expect(wStats('2026-11-22').n).toBe(7)
    expect(wStats('2026-11-22').avg).toBeCloseTo(70.65714285714286, 10)
    expect(weightTrend(TODAY)).toBe('ok')
    expect(weightTrend('2026-11-29')).toBe('ok')
    expect(weightTrend('2026-11-12')).toBeNull()         // under 4 weigh-ins in the week before
    for (const k of Object.keys(store.state.w)) store.state.w[k] = 70.5
    expect(weightTrend(TODAY)).toBe('flat')
  })

  it('nums derives targets from the 7-day weight and the bedtime', () => {
    const n = nums()
    expect(n.kg).toBeCloseTo(70.9, 10)
    expect(n).toMatchObject({
      cm: 180, bed: '23:00', bedTxt: '11:00 pm', protein: 113, proteinMax: 156, meal: 28, gainLo: 177, gainHi: 354,
      coffee: {min: 840, txt: '2:00 pm', hhmm: '14:00'}, pre: {min: 600, txt: '10:00 am', hhmm: '10:00'},
      phone: {min: 1350, txt: '10:30 pm', hhmm: '22:30'}, train: {min: 1320, txt: '10:00 pm', hhmm: '22:00'}
    })
    expect(fill('Protein, about {p} g. No caffeine after {coffee}; phone down by {phone}; train at {train}', n))
      .toBe('Protein, about 113 g. No caffeine after 2:00 pm; phone down by 10:30 pm; train at 5:30 pm')
  })

  it('weekNo and creaRecent', () => {
    expect(weekNo()).toBe(4)
    expect(creaRecent()).toBe(true)
    store.state.started = TODAY
    expect(weekNo()).toBe(1)
  })

  it('compare needs enough days on both sides', () => {
    // every night in the fixture is over 7 hours, so there is no "after less" side
    expect(compare(TODAY, k => (slept(k) ? slept(k) >= 7 : null), k => L(k).energy)).toBeNull()
    const c = compare(TODAY, k => (L(k).caf === undefined ? null : L(k).caf !== 2), k => L(k).energy, 3)
    expect(c.n).toBe(21)
    expect(c.a).toBeGreaterThan(c.b)
  })
})

/* ---------- the engine's keys (docs/ENGINE_PLAN.md section 5) ---------- */

describe('engine, mentor, targets, layout and gym.program in the state', () => {
  const profile = {body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}}
  const program = {v: 1, split: 'full2', name: 'Full body', sessions: [{id: 'A', t: 'Session A', sub: '', main: [], acc: []}, {id: 'B', t: 'Session B', sub: '', main: [], acc: []}], order: ['A', 'B']}

  it('fresh() starts with an engine in its default state, no conversation, no targets and the default layout', () => {
    const s = fresh()
    expect(s.engine).toEqual({v: 1, person: null, status: 'default', config: null, draft: null, model: {n: 0, at: '', adherence: {}, bedDrift: 0, trainRate: null, needAdj: 0}, changes: [], runs: []})
    expect(s.engine).toEqual(engineDefaults())
    expect(s.mentor).toEqual({chat: []})
    expect(s.mentor).toEqual(mentorDefaults())
    expect(s.targets).toBeNull()
    expect(s.layout).toBeNull()
    expect(s.gym).toEqual({})
    s.engine.changes.push(1)
    expect(fresh().engine.changes).toEqual([])
  })

  it('a state saved before the engine existed gets the empty shape', () => {
    for (const raw of [threeWeeks(), v14()]) {
      const n = normalize(raw)
      expect(n.engine).toEqual(engineDefaults())
      expect(n.mentor).toEqual(mentorDefaults())
      expect(n.targets).toBeNull()
      expect(n.layout).toBeNull()
      expect(n.gym).not.toHaveProperty('program')
    }
  })

  it('a state saved by stage 1 is migrated: state.mentor’s profile, plan and proposals move into state.engine', () => {
    const plan = {v: 1, built: '2026-11-30', food: {kcal: 2030}, why: {'food.kcal': 'About 18% under.'}}
    const raw = {
      ...threeWeeks(),
      mentor: {
        profile, plan,
        proposals: [{id: 'p1', at: 5, source: 'weekly', title: 'Eat 120 kcal less', why: 'Flat.', changes: [{path: 'food.kcal', to: 1910}], status: 'open'}],
        chat: [{role: 'you', text: 'Why 2,030 kcal?', at: 6}, {role: 'mentor', text: 'It is 18% under your need.', at: 7, proposals: ['p1']}],
        weekly: '2026-11-23',
      },
      targets: {kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000},
      layout: {today: ['timeline', 'targets', 'water'], system: ['score'], nav: ['overview', 'gym'], hidden: ['radar']},
      gym: {goal: 'lean', program},
    }
    const n = normalize(JSON.parse(JSON.stringify(raw)))
    expect(n.engine.person).toEqual(normProfile(profile))
    // the plan was never applied to the rest of the app, so it waits as the draft: nothing is live
    expect(n.engine.status).toBe('rehearsal')
    expect(n.engine.config).toBeNull()
    expect(n.engine.draft).toEqual({config: plan, sim: null, tuning: [], readiness: null})
    expect(n.engine.changes).toEqual([{id: 'p1', at: 5, source: 'review', title: 'Eat 120 kcal less', why: 'Flat.', ops: [{path: 'food.kcal', to: 1910}], sim: null, status: 'open'}])
    expect(n.engine.runs).toEqual([{id: 'review-2026-11-23', at: '2026-11-23', kind: 'review', weeks: 0, readiness: null, flags: 0}])
    expect(n.engine.model).toEqual(engineDefaults().model)
    expect(n.mentor).toEqual({chat: [{role: 'you', text: 'Why 2,030 kcal?', at: 6}, {role: 'mentor', text: 'It is 18% under your need.', at: 7, changes: ['p1']}]})
    expect(n.targets).toEqual(raw.targets)
    expect(n.layout).toEqual(raw.layout)
    expect(n.gym).toEqual({goal: 'lean', program})
    // (char aside: the first pass over a state adds own: 0 to its default lines, as tested above)
    expect({...normalize(JSON.parse(JSON.stringify(n))), char: null}).toEqual({...n, char: null})
    // and through the live state: replaceState, exportState
    seed(raw)
    expect(exportState().engine).toEqual(n.engine)
    expect(exportState().mentor).toEqual(n.mentor)
    expect(exportState().targets).toEqual(raw.targets)
  })

  it('state.engine survives normalize() and a JSON round trip, and an engine value wins over old mentor fields', () => {
    const config = {v: 1, built: '2026-11-30', food: {kcal: 2030, meals: 3}, policy: {deloadPct: 15}}
    const person = {...profile, body: {...profile.body}}
    const engine = {
      v: 1, person, status: 'live', config, draft: {config, sim: {weeks: 12, flags: []}, tuning: [{path: 'train.at', from: '18:00', to: '17:30', why: 'Clear of work.'}], readiness: 82},
      model: {n: 21, at: '2026-11-30', adherence: {wake: .9}, bedDrift: 20, trainRate: .8, needAdj: -100},
      changes: [{id: 'c1', at: 5, source: 'you', title: 'Bed: 11:30 pm', why: '', ops: [{path: 'sleep.bed', to: '23:30'}], sim: null, status: 'accepted', before: [{path: 'sleep.bed', from: '23:00'}]}],
      runs: [{id: 'r1', at: 4, kind: 'rehearsal', weeks: 12, readiness: 82, flags: 0}],
    }
    const n = normalize(JSON.parse(JSON.stringify({...threeWeeks(), engine, mentor: {profile: {body: {age: 50}}, plan: {v: 1}, chat: [{role: 'you', text: 'hi', at: 1}]}})))
    expect(n.engine).toEqual({...engine, person: normProfile(person)})
    expect(n.mentor).toEqual({chat: [{role: 'you', text: 'hi', at: 1}]})
    expect(normalize(JSON.parse(JSON.stringify(n))).engine).toEqual(n.engine)
    seed({...threeWeeks(), engine})
    expect(exportState().engine).toEqual(n.engine)
    expect(store.engineLive()).toBe(true)
    expect(store.policy()).toEqual({deloadPct: 15, stallSessions: 3, adherence: .8, newPerWeek: 2, sleepFloor: {week: 6, night: 5}})
    seed(threeWeeks())
    expect(store.engineLive()).toBe(false)
    expect(store.policy()).toEqual({deloadPct: 10, stallSessions: 3, adherence: .8, newPerWeek: 2, sleepFloor: {week: 6, night: 5}})
  })

  it('bounds what it is given: garbage in, the empty shape out', () => {
    const n = normalize({
      ...threeWeeks(),
      mentor: {profile: {body: {age: 400, sex: 'x', kg: '70'}, objectives: ['lean', 'bogus'], pace: 'brutal'}, plan: {v: 7}, proposals: [{id: 'x'}, 5], chat: 'hello', weekly: 12},
      targets: {kcal: 'lots', protein: 140.4, fat: -5, carbs: 0, water: 99, steps: 9000, meals: 3, other: 1},
      layout: {today: ['timeline', 'timeline', 5, 'NOT AN ID', '<b>', 'x'.repeat(40)], system: 'score', hidden: [null]},
      gym: {goal: 'lean', program: {v: 1, sessions: [], order: []}},
    })
    expect(n.engine.person.body).toEqual({age: null, sex: '', cm: null, kg: 70, bf: null})
    expect(n.engine.person.objectives).toEqual(['lean'])
    expect(n.engine.person.pace).toBe('steady')
    expect(n.engine).toMatchObject({status: 'default', config: null, draft: null, changes: [], runs: []})
    expect(n.mentor).toEqual({chat: []})
    expect(n.targets).toEqual({protein: 140, carbs: 0, steps: 9000, meals: 3})
    expect(n.layout).toEqual({today: ['timeline'], system: [], nav: [], hidden: []})
    expect(n.gym).toEqual({goal: 'lean'})
    for (const v of [null, 'x', 5, [], [1]]) {
      const m = normalize({...threeWeeks(), engine: v, mentor: v, targets: v, layout: v, gym: {program: v}})
      expect(m.engine).toEqual(engineDefaults())
      expect(m.mentor).toEqual(mentorDefaults())
      expect(m.targets).toBeNull()
      expect(m.layout).toBeNull()
      expect(m.gym).toEqual({})
    }
  })

  it('normTargets keeps numbers in range, whole, and nothing else', () => {
    expect(normTargets({kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000})).toEqual({kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000})
    expect(normTargets({kcal: 2030.4, protein: NaN, fat: Infinity, steps: '9000'})).toEqual({kcal: 2030})
    expect(normTargets({kcal: 799, protein: 29, water: 3, steps: 999, meals: 6})).toBeNull()
    expect(normTargets({kcal: 6001, protein: 451})).toBeNull()
    for (const v of [null, undefined, 'x', [], 7]) expect(normTargets(v)).toBeNull()
  })

  it('gym.program passes through only in the version-1 shape, and the input is not changed', () => {
    const ok = p => normalize({...threeWeeks(), gym: {program: p}}).gym
    expect(ok(program)).toEqual({program})
    expect(ok({...program, extra: {anything: 1}}).program.extra).toEqual({anything: 1})
    for (const bad of [{...program, v: 2}, {...program, sessions: []}, {...program, order: ['A', 'C']}, {...program, order: []}, {...program, sessions: [{t: 'no id'}]}, {...program, sessions: 'x'}, 'A/B']) {
      expect(ok(bad)).toEqual({})
    }
    const raw = {...threeWeeks(), gym: {goal: 'lean', program: 'x'}}
    normalize(raw)
    expect(raw.gym).toEqual({goal: 'lean', program: 'x'})
  })
})

describe('nums with the Mentor’s targets', () => {
  const targets = {kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000}
  beforeEach(() => { seed(threeWeeks()) })

  it('with no targets it returns exactly what it always did', () => {
    const n = nums()
    expect(Object.keys(n)).toEqual(['kg', 'cm', 'bed', 'bedTxt', 'protein', 'proteinMax', 'meal', 'gainLo', 'gainHi', 'coffee', 'pre', 'phone', 'train'])
    expect(n).toMatchObject({protein: 113, proteinMax: 156, meal: 28, gainLo: 177, gainHi: 354})
    store.state.targets = {}
    expect(nums()).toEqual(n)
    store.state.targets = {kcal: 'x', protein: -1}
    expect(nums()).toEqual(n)
    delete store.state.targets
    expect(nums()).toEqual(n)
  })

  it('the targets win, and the new fields are there for the views', () => {
    const before = nums()
    store.state.targets = {...targets}
    const n = nums()
    expect(n).toMatchObject({protein: 140, meal: 35, meals: 4, kcal: 2030, fat: 56, carbs: 242, steps: 9000, waterGlasses: 8})
    // what does not come from the plan is as it was: body weight, the guide's ceiling, the clock cut-offs
    for (const k of ['kg', 'cm', 'bed', 'bedTxt', 'proteinMax', 'gainLo', 'gainHi', 'coffee', 'pre', 'phone', 'train']) expect(n[k]).toEqual(before[k])
    expect(fill('Protein, about {p} g', n)).toBe('Protein, about 140 g')
  })

  it('protein a meal follows the meals in the live definition, or in the targets', () => {
    store.state.targets = {...targets}
    store.state.engine = {...store.state.engine, status: 'live', config: {v: 1, food: {meals: 3}}}
    expect(nums()).toMatchObject({meals: 3, meal: 47})
    store.state.targets.meals = 5
    expect(nums()).toMatchObject({meals: 5, meal: 28})
    store.state.engine.config = {v: 1, food: {meals: 40}}
    delete store.state.targets.meals
    expect(nums()).toMatchObject({meals: 4, meal: 35})
  })

  it('a missing or bad field falls back on its own', () => {
    store.state.targets = {kcal: 2030, protein: 'x', carbs: 0}
    const n = nums()
    expect(n).toMatchObject({kcal: 2030, protein: 113, meal: 28, carbs: 0})
    for (const k of ['fat', 'steps', 'waterGlasses']) expect(n).not.toHaveProperty(k)
  })
})
