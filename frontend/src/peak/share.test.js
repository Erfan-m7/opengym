import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { state, exportState, onSave, fresh, key, monday } from './core.js'
import { threeWeeks, seed, startEngine, PERSON } from './testing/fixture.js'
import {
  PLAN_FMT, PLAN_KIND, PLAN_MAX_BYTES,
  buildPlanBundle, planFileName, parsePlanBundle, previewPlanMerge, mergePlan, planPrintModel,
} from './share.js'
import { actProgram, programIsOwn, sessionIds } from './gym.js'
import { buildProgram } from './engine/program.js'
import { config, person, edit, setPerson, draft, revert } from './engine/commands.js'
import { nums } from './core.js'

const TODAY = new Date(2026, 10, 30, 12)      // a Monday
const D = n => key(new Date(2026, 10, 30 - n))
const MK = key(monday(TODAY))

// a profile with something in every corner of the state: plan parts and personal parts
function full() {
  const s = threeWeeks()
  Object.assign(s, {
    areas: ['sleep', 'train', 'fuel', 'people'],
    goals: { sleep: 'avg', train: 'lift3' },
    plans: { sleep: 'If it is 22:30, then the phone goes in the hallway', fuel: 'If I skip breakfast, then I have a shake at ten' },
    char: {
      who: 'Sleeps on schedule. Trains like it matters.', trainAt: '18:00', trainDays: [2, 4, 6],
      rules: [{ t: 'Same wake time every day.', m: 'wake' }, { t: 'Read 20 pages a day.', m: 'none', own: 1 }],
      wont: [{ t: 'No caffeine after {coffee}.', m: 'caf' }, { t: 'No caffeine after noon.', m: 'caf', own: 1 }],
    },
    profile: { kg: 83.4, cm: 187, bed: '22:45', wake: '06:30' },
    season: { name: 'Winter base', start: D(14), prio: ['Squat 100', 'Sleep by eleven', ''] },
    week: { [MK]: { pri: 'Finish the tax return', ok: 1 }, [D(7)]: { pri: 'Old priority' } },
    money: true,
    goal: 'Bench 60 kg for 8 by March',
    exps: [{ id: 'cafnoon', start: D(20), closed: true, kept: true }, { id: 'earlybed', start: D(9), closed: true }],
    gym: {
      goal: 'muscle', equip: 'gym', level: 'regular', restSec: 120,
      picks: { A: [{ id: '0334', sets: 2, reps: 12, hi: 15, rx: '2 × 12–15' }], B: [{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }] },
      workouts: [{ id: 'w1', d: D(3), start: 1, end: 2, name: 'Session A', session: 'A', entries: [{ id: '0043', sets: [{ w: 111.5, r: 5, done: true }] }] }],
      active: { id: 'w2', d: D(0), k: D(0), start: 5, name: 'Session B', session: 'B', cur: 0, entries: [] },
    },
    // personal: none of this may leave
    waist: { [D(2)]: 91.3 },
    notes: { [D(1)]: 'Argued with Priya about the wedding' },
    done: { [D(1)]: { wake: 1 } },
    moved: { [D(1)]: 1 },
    people: [{ id: 'p1', n: 'Priya Raman', r: 'partner', last: D(1) }, { id: 'p2', n: 'Tomasz', r: 'friend' }],
    pplAI: { text: 'Call Tomasz on Thursday', at: 5 },
    twin: { model: 'twin-of-me', traits: ['night owl'] },
    twinRuns: [{ q: 'What if I quit my job?', a: 'secret answer' }],
    skin: [{ k: D(4), finding: 'mole on left shoulder' }],
    claims: [{ q: 'Does ashwagandha work?', verdict: 'l' }],
    dismiss: { mv1: D(5) },
    cal: { added: D(6), n: 12 },
    ack: D(8), reviewed: D(7), xf: ['stress'], ex: { squat: 'Leg press' },
    prefs: { theme: 'light', accent: 'pink', body: 'female', sound: false },
  })
  return s
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(TODAY)
  seed(full())
})
afterEach(() => { vi.useRealTimers() })

describe('buildPlanBundle', () => {
  it('carries the plan, in a fixed shape', () => {
    expect(buildPlanBundle()).toEqual({
      fmt: 1, kind: 'peak-plan', app: 'Peak System', created: '2026-11-30',
      plan: {
        who: 'Sleeps on schedule. Trains like it matters.',
        rules: [{ t: 'Same wake time every day.', m: 'wake', own: 0 }, { t: 'Read 20 pages a day.', m: 'none', own: 1 }],
        wont: [{ t: 'No caffeine after {coffee}.', m: 'caf', own: 0 }, { t: 'No caffeine after noon.', m: 'caf', own: 1 }],
        day: { wake: '06:30', bed: '22:45', trainAt: '18:00', trainDays: [2, 4, 6] },
        areas: ['sleep', 'train', 'fuel', 'people'],
        goals: { sleep: 'avg', train: 'lift3' },
        plans: { sleep: 'If it is 22:30, then the phone goes in the hallway', fuel: 'If I skip breakfast, then I have a shake at ten' },
        season: { name: 'Winter base', prio: ['Squat 100', 'Sleep by eleven', ''] },
        priority: 'Finish the tax return',
        money: true,
        lifting: 'Bench 60 kg for 8 by March',
        kept: ['cafnoon'],
        gym: {
          goal: 'muscle', equip: 'gym', level: 'regular',
          picks: { A: [{ id: '0334', sets: 2, reps: 12, hi: 15, rx: '2 × 12–15' }], B: [{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }] },
        },
      },
    })
    expect(PLAN_FMT).toBe(1)
    expect(PLAN_KIND).toBe('peak-plan')
    expect(planFileName()).toBe('peak-plan-2026-11-30.json')
  })

  it('holds no log, measurement, body data, person, twin, skin check, claim, result or preference', () => {
    const text = JSON.stringify(buildPlanBundle())
    const s = exportState()
    // every logged day, weight, sleep time and lift of the seeded three weeks
    for (const k of Object.keys(s.log)) expect(text).not.toContain(k)
    for (const v of Object.values(s.w)) expect(text).not.toContain(String(v))
    expect(Object.keys(s.w).length).toBeGreaterThan(15)
    for (const needle of [
      '83.4', '187', '91.3', '111.5', '01:10', '09:20',                 // body, waist, a logged lift, logged sleep
      'Priya', 'Tomasz', 'Raman', 'wedding',                             // people and notes
      'twin', 'night owl', 'quit my job', 'secret',                      // the twin
      'mole', 'shoulder', 'ashwagandha',                                 // skin checks, claims
      'Old priority', 'Leg press', 'stress', 'pink', 'female', 'light',  // older weeks, form defaults, prefs
      'Session A', 'workouts', 'active', 'restSec', 'earlybed',          // gym history, experiment that was not kept
      D(14), D(20), D(9), D(6), D(8), D(7), D(5), D(3),                  // every date in the state
      '"log"', '"w"', '"waist"', '"lifts"', '"done"', '"moved"', '"profile"', '"prefs"', '"exps"', '"dismiss"', '"notes"', '"skin"', '"claims"', '"start"',
    ]) expect([needle, text.includes(needle)]).toEqual([needle, false])
    // the keys are the plan's and nothing else ("people" and "sleep" below are area ids, not the logs)
    const b = buildPlanBundle()
    expect(Object.keys(b)).toEqual(['fmt', 'kind', 'app', 'created', 'plan'])
    expect(Object.keys(b.plan)).toEqual(['who', 'rules', 'wont', 'day', 'areas', 'goals', 'plans', 'season', 'priority', 'money', 'lifting', 'kept', 'gym'])
    expect(Object.keys(b.plan.day)).toEqual(['wake', 'bed', 'trainAt', 'trainDays'])
    expect(Object.keys(b.plan.gym)).toEqual(['goal', 'equip', 'level', 'picks'])
    // the only date is the day the file was made
    expect(text.match(/\d{4}-\d\d-\d\d/g)).toEqual(['2026-11-30'])
    expect(text.length).toBeLessThan(2000)
  })

  it('does not change the state', () => {
    const before = JSON.stringify(exportState())
    buildPlanBundle()
    planPrintModel()
    previewPlanMerge(buildPlanBundle(), { replace: true })
    expect(JSON.stringify(exportState())).toBe(before)
  })

  it('builds from a fresh profile too', () => {
    seed(fresh())
    const { plan } = buildPlanBundle()
    expect(plan.rules).toHaveLength(8)
    expect(plan.wont).toHaveLength(8)
    expect(plan).toMatchObject({
      who: '', areas: ['sleep'], goals: {}, plans: {}, season: null, priority: '', money: false, lifting: '', kept: [],
      day: { wake: '07:00', bed: '23:00', trainAt: '17:30', trainDays: [1, 3, 5] },
      gym: { goal: null, equip: null, level: null, picks: { A: [], B: [] } },
    })
  })
})

describe('parsePlanBundle', () => {
  const text = () => JSON.stringify(buildPlanBundle())

  it('round-trips a bundle', () => {
    const r = parsePlanBundle(text())
    expect(r.ok).toBe(true)
    expect(r.dropped).toBe(0)
    expect(r.bundle).toEqual(buildPlanBundle())
  })

  it('rejects what is not a plan, and says what it is instead', () => {
    const err = t => parsePlanBundle(t).error
    expect(err('')).toBe('That file is empty.')
    expect(err(undefined)).toBe('That file is empty.')
    expect(err('{not json')).toMatch(/not readable JSON/)
    expect(err('[1,2]')).toBe('That file is not a Peak System plan.')
    expect(err('"peak-plan"')).toBe('That file is not a Peak System plan.')
    expect(err(JSON.stringify({ fmt: 1, plan: {} }))).toBe('That file is not a Peak System plan.')
    expect(err(JSON.stringify({ fmt: 1, kind: 'peak-backup', plan: {} }))).toBe('That file is not a Peak System plan.')
    expect(err(JSON.stringify(exportState()))).toMatch(/full backup, not a plan/)
    expect(err(JSON.stringify({ opengym_plan: 1, routines: [] }))).toMatch(/openGym routine file/)
    expect(err(JSON.stringify({ kind: 'peak-plan', plan: {} }))).toMatch(/no format number/)
    expect(err(JSON.stringify({ kind: 'peak-plan', fmt: '1', plan: {} }))).toMatch(/no format number/)
    expect(err(JSON.stringify({ kind: 'peak-plan', fmt: 2, plan: {} }))).toMatch(/newer version/)
    expect(err(JSON.stringify({ kind: 'peak-plan', fmt: 1 }))).toMatch(/no plan inside/)
    expect(err(JSON.stringify({ kind: 'peak-plan', fmt: 1, plan: [] }))).toMatch(/no plan inside/)
    expect(err(' '.repeat(PLAN_MAX_BYTES + 1) + '{}')).toBe('That file is too large to be a plan.')
  })

  it('ignores fields it does not know, at any level', () => {
    const b = buildPlanBundle()
    b.extra = { log: { '2026-01-01': { mood: 1 } } }
    b.plan.people = [{ n: 'Priya' }]
    b.plan.gym.workouts = [{ d: '2026-01-01' }]
    b.plan.day.kg = 83.4
    const r = parsePlanBundle(JSON.stringify(b))
    expect(r.ok).toBe(true)
    expect(r.bundle).toEqual(buildPlanBundle())
    expect(JSON.stringify(r.bundle)).not.toMatch(/Priya|83\.4|workouts|extra/)
  })

  it('never trusts a shared file: every string and list is cut to the app’s bounds', () => {
    const long = 'x'.repeat(5000)
    const r = parsePlanBundle(JSON.stringify({
      kind: 'peak-plan', fmt: 1, created: '<script>', app: long,
      plan: {
        who: long,
        rules: [{ t: long, m: 'hack', own: 'yes' }, { t: '  Two\n\tlines\u0000 here  ', m: 'wake' }, { t: 'two LINES here' }, null, 'text', { t: 7 }, { t: '' },
          { t: 'Same wake time every day, weekends too.' }]
          .concat(Array.from({ length: 80 }, (_, i) => ({ t: 'Rule ' + i }))),
        wont: 'none',
        day: { wake: '25:00', bed: '9pm', trainAt: '18:61', trainDays: [1, 1, 9, '2', -1, 6, 0] },
        areas: ['looks', 'sleep', 'money', 'sleep', { id: 'fuel' }],
        goals: { sleep: 'nope', train: 'lift3', money: 'rich', looks: { a: 1 } },
        plans: { sleep: long, money: 'x', train: 12, fuel: '  spaced   out  ' },
        season: { name: long, prio: [long, 5, 'ok', 'fourth'], start: '2020-01-01' },
        priority: long, money: 'yes', lifting: long,
        kept: ['cafnoon', 'cafnoon', 'rm -rf', 4],
        gym: {
          goal: 'world-domination', equip: 'gym', level: ['new'],
          picks: {
            A: [{ id: '0334', sets: 99, reps: 12.6, hi: 1e9, sec: -4, rx: long }, { id: '../../etc', sets: 3, reps: 8 }, { id: '0334', sets: 1, reps: 1 }, null,
              { id: '0025', sets: '3', reps: '8–12 each side, slowly and then some more' }]
              .concat(Array.from({ length: 60 }, (_, i) => ({ id: 'x' + i, sets: 3, reps: 10 }))),
            B: { id: '0025' }, C: [{ id: '0025' }],
          },
        },
      },
    }))
    expect(r.ok).toBe(true)
    const p = r.bundle.plan
    expect(r.bundle.created).toBe('')
    expect(r.bundle.app).toBe('Peak System')
    expect(p.who).toHaveLength(160)
    expect(p.rules).toHaveLength(40)
    expect(p.rules[0]).toEqual({ t: 'x'.repeat(120), m: 'none', own: 1 })
    expect(p.rules[1]).toEqual({ t: 'Two lines here', m: 'wake', own: 0 })      // and its case-different twin is gone
    expect(p.rules[2]).toEqual({ t: 'Same wake time every day.', m: 'none', own: 0 })   // an old wording, renamed as normalize() does
    expect(p.rules[3].t).toBe('Rule 0')
    expect(p.wont).toEqual([])
    expect(p.day).toEqual({ wake: null, bed: null, trainAt: null, trainDays: [0, 1, 6] })
    expect(p.areas).toEqual(['sleep', 'looks'])
    expect(p.goals).toEqual({ train: 'lift3' })
    expect(p.plans).toEqual({ sleep: 'x'.repeat(160), fuel: 'spaced out' })
    expect(p.season).toEqual({ name: 'x'.repeat(40), prio: ['x'.repeat(60), '', 'ok'] })
    expect(p.priority).toHaveLength(60)
    expect(p.money).toBe(false)
    expect(p.lifting).toHaveLength(80)
    expect(p.kept).toEqual(['cafnoon'])
    expect(p.gym.goal).toBe(null)
    expect(p.gym.equip).toBe('gym')
    expect(p.gym.level).toBe(null)
    expect(p.gym.picks.A).toHaveLength(30)
    expect(p.gym.picks.A[0]).toEqual({ id: '0334', sets: 10, reps: 13, hi: 200, rx: 'x'.repeat(40) })
    expect(p.gym.picks.A[1]).toEqual({ id: '0025', sets: 3, reps: '8–12 each side, slow' })
    expect(p.gym.picks.B).toEqual([])
    expect(Object.keys(p.gym.picks)).toEqual(['A', 'B'])
    expect(JSON.stringify(r.bundle)).not.toMatch(/script|etc|2020-01-01|domination|fourth/)
  })

  it('leaves out picks the library does not have, when it is told which those are', () => {
    const b = buildPlanBundle()
    b.plan.gym.picks.A.push({ id: '9999', sets: 3, reps: 10 })
    const r = parsePlanBundle(JSON.stringify(b), { known: id => id !== '9999' })
    expect(r.dropped).toBe(1)
    expect(r.bundle.plan.gym.picks.A.map(p => p.id)).toEqual(['0334'])
    expect(parsePlanBundle(JSON.stringify(b)).bundle.plan.gym.picks.A).toHaveLength(2)
  })
})

describe('mergePlan', () => {
  const shared = () => parsePlanBundle(JSON.stringify(buildPlanBundle())).bundle

  it('fills a fresh profile with the whole plan', () => {
    const b = shared()
    seed(fresh())
    const pv = previewPlanMerge(b, { nameOf: id => ({ '0334': 'dumbbell lateral raise' })[id] })
    expect(pv.replace).toBe(false)
    expect(pv.nothing).toBe(false)
    expect(pv.rows).toEqual([
      { k: 'rules', label: 'His rules', add: ['Read 20 pages a day.'], drop: 0 },
      { k: 'wont', label: 'What he won’t do', add: ['No caffeine after noon.'], drop: 0 },
      { k: 'areas', label: 'Areas', add: ['Training', 'Food', 'People'], drop: 0 },
      { k: 'who', label: 'Who you’re becoming', add: ['Sleeps on schedule. Trains like it matters.'], drop: 0 },
      { k: 'day', label: 'His day', add: ['Wake up 6:30 am', 'In bed 10:45 pm', 'Train at 6:00 pm', 'Training days: Tue, Thu, Sat'], drop: 0 },
      { k: 'goals', label: 'Goals', add: ['Sleep: Average 7.5 hours a night', 'Training: Lift 3 times a week'], drop: 0 },
      { k: 'plans', label: 'If-then plans', add: ['Sleep: If it is 22:30, then the phone goes in the hallway', 'Food: If I skip breakfast, then I have a shake at ten'], drop: 0 },
      { k: 'season', label: 'Season', add: ['Winter base · Squat 100 · Sleep by eleven'], drop: 0 },
      { k: 'priority', label: 'This week’s priority', add: ['Finish the tax return'], drop: 0 },
      { k: 'money', label: 'Week', add: ['Money check on Sunday evening'], drop: 0 },
      { k: 'lifting', label: 'Lifting goal', add: ['Bench 60 kg for 8 by March'], drop: 0 },
      { k: 'gym', label: 'Gym', add: ['Goal: Build muscle', 'Equipment: Full gym', 'Level: Training regularly'], drop: 0 },
      { k: 'picksA', label: 'Session A extras', add: ['dumbbell lateral raise, 2 × 12–15'], drop: 0 },
      { k: 'picksB', label: 'Session B extras', add: ['Exercise 2135, 3 × 30–45 s'], drop: 0 },
    ])
    expect(pv.changes).toBe(23)
    const saves = []
    const off = onSave(() => saves.push(1))
    const r = mergePlan(b)
    off()
    expect(saves).toHaveLength(1)
    expect(r.changes).toBe(23)
    // the defaults stay and the two own lines arrive
    expect(state.char.rules).toHaveLength(9)
    expect(state.char.rules[8]).toEqual({ t: 'Read 20 pages a day.', m: 'none', own: 1 })
    expect(state.char.wont[8]).toEqual({ t: 'No caffeine after noon.', m: 'caf', own: 1 })
    expect(state.char.who).toBe('Sleeps on schedule. Trains like it matters.')
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'people'])
    expect(state.goals).toEqual({ sleep: 'avg', train: 'lift3' })
    expect(state.plans.fuel).toBe('If I skip breakfast, then I have a shake at ten')
    expect(state.profile).toEqual({ kg: 70, cm: 180, bed: '22:45', wake: '06:30' })     // times arrive, body data is his own
    expect(state.char.trainAt).toBe('18:00')
    expect(state.char.trainDays).toEqual([2, 4, 6])
    expect(state.season).toEqual({ name: 'Winter base', start: MK, prio: ['Squat 100', 'Sleep by eleven', ''] })
    expect(state.week[MK].pri).toBe('Finish the tax return')
    expect(state.money).toBe(true)
    expect(state.goal).toBe('Bench 60 kg for 8 by March')
    expect(state.gym).toEqual({
      goal: 'muscle', equip: 'gym', level: 'regular',
      picks: { A: [{ id: '0334', sets: 2, reps: 12, hi: 15, rx: '2 × 12–15' }], B: [{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }] },
    })
    // nothing personal came along, and setup is still his to do
    expect(state.setup).toBe(false)
    expect(state.log).toEqual({})
    expect(state.w).toEqual({})
    expect(state.exps).toEqual([])
    expect(state.people).toBeUndefined()
  })

  it('is idempotent: the same plan again changes nothing and does not save', () => {
    const b = shared()
    seed(fresh())
    mergePlan(b)
    const before = JSON.stringify(exportState())
    const saves = []
    const off = onSave(() => saves.push(1))
    expect(previewPlanMerge(b)).toEqual({ rows: [], changes: 0, nothing: true, replace: false })
    expect(mergePlan(b)).toEqual({ rows: [], changes: 0, nothing: true, replace: false })
    off()
    expect(saves).toHaveLength(0)
    expect(JSON.stringify(exportState())).toBe(before)
    // and a profile's own plan merged into itself is nothing new either
    seed(full())
    expect(mergePlan(buildPlanBundle()).nothing).toBe(true)
  })

  it('merges into a profile that has a plan: adds what is new, keeps everything he has', () => {
    const b = shared()
    const mine = threeWeeks()
    Object.assign(mine, {
      areas: ['sleep', 'looks'], goals: { sleep: 'phone' }, plans: { sleep: 'If it is ten, then lights out' },
      season: { name: 'Mine', start: D(30), prio: ['a', 'b', 'c'] }, week: { [MK]: { pri: 'My priority' } },
      gym: { goal: 'strength', picks: { A: [{ id: '0334', sets: 4, reps: 20, mine: 1 }, { id: '0025', sets: 3, reps: 8 }] }, workouts: [{ id: 'w', d: D(1), entries: [] }] },
    })
    mine.char = {
      who: 'My own line.', trainAt: '07:00', trainDays: [1, 3, 5],
      rules: [{ t: 'READ 20 PAGES A DAY.', m: 'none', own: 1 }], wont: [{ t: 'No sugar.', m: 'none', own: 1 }],
    }
    seed(mine)
    const logs = JSON.stringify([state.log, state.w, state.sleep, state.lifts])
    const r = mergePlan(b)
    expect(r.rows.map(x => [x.k, x.add.length, x.drop])).toEqual([
      ['rules', 1, 0], ['wont', 2, 0], ['areas', 3, 0], ['goals', 1, 0], ['plans', 1, 0], ['money', 1, 0],
      ['gym', 2, 0], ['picksB', 1, 0],
    ])
    // same text in other capitals is the same rule
    expect(state.char.rules.map(x => x.t)).toEqual(['READ 20 PAGES A DAY.', 'Same wake time every day.'])
    expect(state.char.wont.map(x => x.t)).toEqual(['No sugar.', 'No caffeine after {coffee}.', 'No caffeine after noon.'])
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'people', 'looks'])
    // single values: his own win, gaps are filled
    expect(state.char.who).toBe('My own line.')
    expect(state.goals).toEqual({ sleep: 'phone', train: 'lift3' })
    expect(state.plans).toEqual({ sleep: 'If it is ten, then lights out', fuel: 'If I skip breakfast, then I have a shake at ten' })
    expect(state.season).toEqual({ name: 'Mine', start: D(30), prio: ['a', 'b', 'c'] })
    expect(state.week[MK].pri).toBe('My priority')
    expect(state.goal).toBe('Bench 60 kg for 8 by March')       // the fixture's own
    // he is set up, so his times and training days are his
    expect(state.profile).toEqual({ kg: 70, cm: 180, bed: '23:00', wake: '07:00' })
    expect(state.char.trainAt).toBe('07:00')
    expect(state.char.trainDays).toEqual([1, 3, 5])
    // gym: his goal stays, the rest fills in; picks merge per session without duplicates, his rows untouched
    expect(state.gym.goal).toBe('strength')
    expect(state.gym.equip).toBe('gym')
    expect(state.gym.picks.A).toEqual([{ id: '0334', sets: 4, reps: 20, mine: 1 }, { id: '0025', sets: 3, reps: 8 }])
    expect(state.gym.picks.B).toEqual([{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }])
    expect(state.gym.workouts).toHaveLength(1)
    expect(JSON.stringify([state.log, state.w, state.sleep, state.lifts])).toBe(logs)
  })

  it('replaces the plan when asked, and still leaves the logs alone', () => {
    const b = shared()
    const mine = threeWeeks()
    Object.assign(mine, {
      areas: ['sleep', 'looks'], goals: { sleep: 'phone', looks: 'sun' }, plans: { looks: 'If UV is 3, then SPF' },
      money: false, week: { [MK]: { pri: 'My priority', ok: 1 } },
      gym: { goal: 'strength', restSec: 60, picks: { A: [{ id: '0025', sets: 3, reps: 8 }], B: [] }, workouts: [{ id: 'w', d: D(1), entries: [] }] },
    })
    mine.char = { who: 'My own line.', trainAt: '07:00', trainDays: [1, 3, 5], rules: [{ t: 'Mine.', m: 'none', own: 1 }], wont: [{ t: 'No sugar.', m: 'none', own: 1 }] }
    seed(mine)
    const logs = JSON.stringify([state.log, state.w, state.sleep, state.lifts, state.profile.kg, state.profile.cm])
    const pv = previewPlanMerge(b, { replace: true })
    expect(pv.replace).toBe(true)
    expect(pv.rows.find(r => r.k === 'rules')).toEqual({ k: 'rules', label: 'His rules', add: ['Same wake time every day.', 'Read 20 pages a day.'], drop: 1 })
    expect(pv.rows.find(r => r.k === 'areas')).toMatchObject({ add: ['Training', 'Food', 'People'], drop: 1 })
    expect(pv.rows.find(r => r.k === 'goals')).toMatchObject({ add: ['Sleep: Average 7.5 hours a night', 'Training: Lift 3 times a week'], drop: 1 })
    expect(pv.rows.find(r => r.k === 'picksA')).toMatchObject({ drop: 1 })
    const r = mergePlan(b, { replace: true })
    expect(r).toEqual(pv)
    expect(buildPlanBundle().plan).toEqual(Object.assign({}, b.plan, { kept: [] }))
    expect(state.char.rules.map(x => x.t)).toEqual(['Same wake time every day.', 'Read 20 pages a day.'])
    expect(state.goals).toEqual({ sleep: 'avg', train: 'lift3' })
    expect(state.plans.looks).toBeUndefined()
    expect(state.profile.wake).toBe('06:30')
    expect(state.char.trainDays).toEqual([2, 4, 6])
    expect(state.week[MK]).toEqual({ pri: 'Finish the tax return', ok: 1 })
    expect(state.gym.restSec).toBe(60)
    expect(state.gym.workouts).toHaveLength(1)
    expect(JSON.stringify([state.log, state.w, state.sleep, state.lifts, state.profile.kg, state.profile.cm])).toBe(logs)
    // replacing with the same plan again is nothing new
    expect(mergePlan(b, { replace: true }).nothing).toBe(true)
  })

  it('replace with a thin plan clears what the plan does not have, but never the areas or the day', () => {
    const thin = parsePlanBundle(JSON.stringify({ kind: 'peak-plan', fmt: 1, plan: { rules: [{ t: 'One rule.' }] } })).bundle
    mergePlan(thin, { replace: true })
    expect(state.char.rules).toEqual([{ t: 'One rule.', m: 'none', own: 0 }])
    expect(state.char.wont).toEqual([])
    expect(state.char.who).toBe('')
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'people'])
    expect(state.profile.wake).toBe('06:30')
    expect(state.char.trainDays).toEqual([2, 4, 6])
    expect(state.goals).toEqual({})
    expect(state.plans).toEqual({})
    expect(state.season).toBeUndefined()
    expect(state.money).toBe(false)
    expect(state.goal).toBe('')
    expect(state.gym.goal).toBeUndefined()
    expect(state.gym.picks).toEqual({ A: [], B: [] })
    expect(state.gym.workouts).toHaveLength(1)
    // a thin plan merged (not replaced) into a full one only adds its rule
    seed(full())
    expect(mergePlan(thin).rows).toEqual([{ k: 'rules', label: 'His rules', add: ['One rule.'], drop: 0 }])
  })
})

describe('planPrintModel', () => {
  it('lays the plan out for paper: two days, the week, the rules, the areas', () => {
    const m = planPrintModel({ nameOf: id => ({ '0334': 'dumbbell lateral raise', '2135': 'weighted front plank' })[id] })
    expect(m).toMatchObject({
      title: 'The plan', app: 'Peak System', created: '2026-11-30',
      who: 'Sleeps on schedule. Trains like it matters.',
      season: { name: 'Winter base', prio: ['Squat 100', 'Sleep by eleven'] },
      priority: 'Finish the tax return', money: true, lifting: 'Bench 60 kg for 8 by March',
      gym: { goal: 'Build muscle', equip: 'Full gym', level: 'Training regularly' },
    })
    expect(m.days.map(d => [d.k, d.title, d.sub])).toEqual([
      ['train', 'Training day', 'Tue, Thu, Sat'], ['rest', 'Rest day', 'Mon, Wed, Fri, Sun'],
    ])
    const [train, rest] = m.days
    expect(train.items.map(x => x.id)).toEqual(['wake', 'out', 'breakfast', 'lunch', 'caf', 'dip', 'social', 'train', 'dinner', 'wind', 'phone', 'bed'])
    expect(rest.items.map(x => x.id)).toEqual(['wake', 'out', 'breakfast', 'lunch', 'caf', 'dip', 'social', 'dinner', 'wind', 'phone', 'bed'])
    expect(train.items[0]).toEqual({ id: 'wake', area: 'sleep', m: 390, time: '6:30 am', label: 'Wake up', do: 'Up at 6:30 am, then a glass of water. Same time on weekends.' })
    expect(train.items.find(x => x.id === 'train').time).toBe('6:00 pm')
    expect(train.items.find(x => x.id === 'bed').time).toBe('10:45 pm')
    expect(m.week.days.filter(d => d.train).map(d => d.label)).toEqual(['Tue', 'Thu', 'Sat'])
    expect(m.week.sub).toBe('Tue, Thu, Sat at 6:00 pm · A and B alternate')
    expect(m.week.sessions).toEqual([
      {
        session: 'A', title: 'Session A', sub: 'Squat, bench, row',
        main: [{ slot: 'squat', ex: 'Back squat', rx: '3 × 5–8' }, { slot: 'push', ex: 'Bench press', rx: '3 × 6–10' }, { slot: 'pull', ex: 'Barbell row', rx: '3 × 8–12' }],
        acc: [{ name: 'Lateral raise', rx: '2 × 12–15' }, { name: 'Plank', rx: '3 × 30–45 s' }],
        picks: [{ id: '0334', name: 'dumbbell lateral raise', rx: '2 × 12–15' }],
      },
      {
        session: 'B', title: 'Session B', sub: 'Deadlift, press, pull-up',
        main: [{ slot: 'hinge', ex: 'Romanian deadlift', rx: '3 × 6–10' }, { slot: 'press', ex: 'Overhead press', rx: '3 × 6–10' }, { slot: 'pull', ex: 'Pull-up', rx: '3 × 5–10' }],
        acc: [{ name: 'Split squat', rx: '2 × 8–12 each leg' }, { name: 'Curl, then triceps pushdown', rx: '2 × 10–15' }],
        picks: [{ id: '2135', name: 'weighted front plank', rx: '3 × 30–45 s' }],
      },
    ])
    expect(m.week.rulesTitle).toBe('How the weights move')
    expect(m.week.rules).toHaveLength(5)
    expect(m.rules).toEqual(['Same wake time every day.', 'Read 20 pages a day.'])
    expect(m.wont).toEqual(['No caffeine after 1:45 pm.', 'No caffeine after noon.'])      // {coffee}: 9 hours before a 22:45 bed
    expect(m.areas).toEqual([
      { id: 'sleep', title: 'Sleep', goal: 'Average 7.5 hours a night', plan: 'If it is 22:30, then the phone goes in the hallway' },
      { id: 'train', title: 'Training', goal: 'Lift 3 times a week', plan: '' },
      { id: 'fuel', title: 'Food', goal: 'Gain 0.25 to 0.5% of weight a week', plan: 'If I skip breakfast, then I have a shake at ten' },
      { id: 'people', title: 'People', goal: 'Time with people 4 days a week', plan: '' },
    ])
  })

  it('prints no weight, no body-derived number and no person', () => {
    const m = planPrintModel(), text = JSON.stringify(m)
    // sessions are sets × rep range; kg only shows in the program's general rules and his own goal line
    expect(JSON.stringify([m.week.sessions, m.days, m.areas, m.rules, m.wont])).not.toMatch(/kg|@/)
    expect(text.match(/\d+(\.\d+)? kg/g)).toEqual(['5 kg', '2.5 kg', '60 kg'])
    expect(text).not.toMatch(/g of protein/)
    expect(text).not.toMatch(/Priya|Tomasz|83\.4|187/)
    expect(text).toContain('Reach out to one person')
  })

  it('shows the template day, not what the last weeks did to it', () => {
    // three late weeknights would move tonight's bedtime; a running experiment would rewrite the caffeine step
    for (let i = 1; i <= 10; i++) state.sleep[D(i)] = { b: '00:45', w: '06:30' }
    state.exps = [{ id: 'cafnoon', start: D(0) }]
    const m = planPrintModel()
    for (const d of m.days) {
      expect(d.items.find(x => x.id === 'bed').time).toBe('10:45 pm')
      expect(d.items.find(x => x.id === 'caf').do).toBe('Last coffee or energy drink of the day.')
    }
  })

  it('has one day for someone who does not train, and none of the gym choices he has not made', () => {
    seed(fresh())
    const m = planPrintModel()
    expect(m.days.map(d => [d.k, d.title, d.sub])).toEqual([['rest', 'Every day', '']])
    expect(m.week.daysTxt).toBe('')
    expect(m.week.sub).toBe('A and B alternate')
    expect(m.gym).toBe(null)
    expect(m.season).toBe(null)
    expect(m.areas).toEqual([{ id: 'sleep', title: 'Sleep', goal: 'In bed on time, 6 nights a week', plan: '' }])
    expect(m.rules).toHaveLength(8)
  })
})

describe('a plan with its own program', () => {
  const UL = () => buildProgram({ days: [1, 2, 4, 5], split: 'ul4', goal: 'muscle', equip: 'gym', level: 'regular', minutes: 60, avoid: [], cardio: null })
  const withProgram = () => {
    actProgram(UL())
    state.gym.picks = { upperA: [{ id: '0334', sets: 2, reps: 12, hi: 15, rx: '2 × 12–15' }], lowerB: [{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }], A: [{ id: '0025', sets: 3, reps: 8 }] }
  }

  it('carries the program, and picks for its sessions only', () => {
    // the default A/B is not written out
    expect(buildPlanBundle().plan.gym.program).toBeUndefined()
    withProgram()
    const b = buildPlanBundle()
    expect(Object.keys(b.plan.gym)).toEqual(['goal', 'equip', 'level', 'picks', 'program'])
    expect(b.plan.gym.program).toEqual(UL())
    expect(Object.keys(b.plan.gym.picks)).toEqual(['upperA', 'lowerA', 'upperB', 'lowerB'])
    expect(b.plan.gym.picks.upperA.map(p => p.id)).toEqual(['0334'])
    // sets and rep ranges travel; weights, history and the workout in progress do not
    const text = JSON.stringify(b)
    expect(text).not.toMatch(/111\.5|workouts|active|83\.4/)
    expect(parsePlanBundle(text)).toEqual({ ok: true, bundle: b, dropped: 0 })
  })

  it('cleans a program that comes in from a file', () => {
    withProgram()
    const b = buildPlanBundle()
    b.plan.gym.program.sessions[0].main[0].sets = 500
    b.plan.gym.program.sessions[0].t = 'Upper A' + '\u0007'.repeat(3) + ' <b>x</b>'.repeat(20)
    b.plan.gym.program.junk = { deep: true }
    b.plan.gym.picks.nope = [{ id: '0025', sets: 3, reps: 8 }]
    const r = parsePlanBundle(JSON.stringify(b), { known: id => id !== '0150' && id !== '0868' })
    const P = r.bundle.plan.gym.program
    expect(P.junk).toBeUndefined()
    expect(P.sessions[0].main[0].sets).toBe(10)
    expect(P.sessions[0].t).toHaveLength(40)
    // the pulldown and the cable curl are not in this library: two exercises left out, and counted
    expect(P.sessions[0].main.map(m => m.ex)).toEqual(['Bench press', 'Barbell row', 'Overhead press'])
    expect(P.sessions[0].acc.map(a => a.name)).toEqual(['Triceps pushdown'])
    expect(r.dropped).toBe(2)
    expect(Object.keys(r.bundle.plan.gym.picks)).toEqual(['upperA', 'lowerA', 'upperB', 'lowerB'])
    // a program with nothing usable in it is as good as none: the plan is on the default A/B
    b.plan.gym.program = { sessions: [{ id: 'X' }] }
    const none = parsePlanBundle(JSON.stringify(b)).bundle.plan.gym
    expect(none.program).toBeUndefined()
    expect(Object.keys(none.picks)).toEqual(['A', 'B'])
  })

  it('is taken on a merge only by someone still on the default program', () => {
    withProgram()
    const b = buildPlanBundle()
    seed(full())
    const pv = previewPlanMerge(b)
    expect(pv.rows).toEqual([
      { k: 'program', label: 'Program', add: ['Upper / lower, 4 days: Upper A, Lower A, Upper B, Lower B'], drop: 0 },
      { k: 'picksupperA', label: 'Upper A extras', add: ['Exercise 0334, 2 × 12–15'], drop: 0 },
      { k: 'pickslowerB', label: 'Lower B extras', add: ['Exercise 2135, 3 × 30–45 s'], drop: 0 },
      // his own extras were for sessions the new program does not have
      { k: 'picksA', label: 'Session A extras', add: [], drop: 1 },
      { k: 'picksB', label: 'Session B extras', add: [], drop: 1 },
    ])
    expect(programIsOwn()).toBe(false)
    mergePlan(b)
    expect(state.gym.program).toEqual(UL())
    expect(sessionIds()).toEqual(['upperA', 'lowerA', 'upperB', 'lowerB'])
    expect(state.gym.picks).toEqual({
      upperA: [{ id: '0334', sets: 2, reps: 12, hi: 15, rx: '2 × 12–15' }], lowerA: [], upperB: [],
      lowerB: [{ id: '2135', sets: 3, reps: 0, sec: 30, rx: '3 × 30–45 s' }],
    })
    expect(state.gym.workouts).toHaveLength(1)        // history stays
    expect(mergePlan(b).nothing).toBe(true)

    // someone who already has a program of their own keeps it
    actProgram(buildProgram({ split: 'full3', equip: 'home' }))
    const mine = JSON.stringify(state.gym.program)
    expect(previewPlanMerge(b).rows.some(r => r.k === 'program')).toBe(false)
    mergePlan(b)
    expect(JSON.stringify(state.gym.program)).toBe(mine)
  })

  it('replaces the program on a replace, back to the default when the plan has none', () => {
    const plain = buildPlanBundle()
    withProgram()
    const b = buildPlanBundle()
    const pv = previewPlanMerge(plain, { replace: true })
    expect(pv.rows.map(r => [r.k, r.add, r.drop])).toEqual([
      ['program', ['Full body, A and B: Session A, Session B'], 0],
      ['picksA', ['Exercise 0334, 2 × 12–15'], 0],
      ['picksB', ['Exercise 2135, 3 × 30–45 s'], 0],
      ['picksupperA', [], 1],
      ['pickslowerB', [], 1],
    ])
    mergePlan(plain, { replace: true })
    expect(state.gym.program).toBeUndefined()
    expect(Object.keys(state.gym.picks)).toEqual(['A', 'B'])
    mergePlan(b, { replace: true })
    expect(state.gym.program).toEqual(UL())
    expect(Object.keys(state.gym.picks)).toEqual(['upperA', 'lowerA', 'upperB', 'lowerB'])
  })

  it('prints every session of the program in its own order', () => {
    withProgram()
    state.char.trainDays = [1, 2, 4, 5]
    const m = planPrintModel({ nameOf: id => ({ '0334': 'dumbbell lateral raise' })[id] })
    expect(m.week.sub).toBe('Mon, Tue, Thu, Fri at 6:00 pm · 4 sessions in turn')
    expect(m.week.program).toBe('Upper / lower, 4 days')
    expect(m.week.sessions.map(s => [s.session, s.title])).toEqual([['upperA', 'Upper A'], ['lowerA', 'Lower A'], ['upperB', 'Upper B'], ['lowerB', 'Lower B']])
    expect(m.week.sessions[0]).toEqual({
      session: 'upperA', title: 'Upper A', sub: 'Bench press, barbell row, overhead press',
      main: [
        { slot: 'push', ex: 'Bench press', rx: '3 × 8–12' }, { slot: 'pull', ex: 'Barbell row', rx: '3 × 8–12' },
        { slot: 'press', ex: 'Overhead press', rx: '3 × 8–12' }, { slot: 'pull2', ex: 'Lat pulldown', rx: '3 × 8–12' },
      ],
      acc: [{ name: 'Cable curl', rx: '3 × 8–12' }, { name: 'Triceps pushdown', rx: '3 × 8–12' }],
      picks: [{ id: '0334', name: 'dumbbell lateral raise', rx: '2 × 12–15' }],
    })
    expect(m.week.sessions[3].picks).toEqual([{ id: '2135', name: 'Exercise 2135', rx: '3 × 30–45 s' }])
    expect(JSON.stringify(m.week.sessions)).not.toMatch(/kg|@/)
    // the default program prints as before
    seed(full())
    expect(planPrintModel().week).toMatchObject({ program: '', sub: 'Tue, Thu, Sat at 6:00 pm · A and B alternate' })
  })
})

/* ---------- the engine in a shared plan ---------- */

describe('a plan from a live engine', () => {
  const start = () => {
    startEngine({who: 'Builds things that last', identities: ['strong']})
    edit('sleep.trade', {hours: 6.5, until: '2026-12-10', play: 'Ship the site', why: 'A deadline.'})
    edit('policy.deloadPct', 15)
    edit('areas.money.on', true)
    state.engine.model = {n: 21, at: '2026-11-30', adherence: {wake: .9}, bedDrift: 20, trainRate: .8, needAdj: -100}
    state.mentor = {chat: [{role: 'you', text: 'I weigh 70 kg and want to lose 5', at: 1}]}
  }

  it('carries the live definition without food, the trade or the food reasons; nothing without a live engine', () => {
    expect(buildPlanBundle()).not.toHaveProperty('definition')           // the default state: the bundle is what it always was
    setPerson(PERSON)
    draft()
    expect(buildPlanBundle()).not.toHaveProperty('definition')           // a draft is not a plan in force
    start()
    const b = buildPlanBundle(), c = config()
    expect(Object.keys(b)).toEqual(['fmt', 'kind', 'app', 'created', 'plan', 'definition'])
    expect(Object.keys(b.definition)).toEqual(['v', 'built', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout', 'why'])
    expect(b.definition).not.toHaveProperty('food')
    expect(b.definition.sleep).toEqual({wake: c.sleep.wake, bed: c.sleep.bed, hours: c.sleep.hours, caffeine: c.sleep.caffeine})
    expect(b.definition.train).toEqual(c.train)
    expect(b.definition.day).toEqual(c.day)
    expect(b.definition.identity).toEqual(c.identity)
    // which areas are on, and nothing an area holds (money amounts, wardrobe, courses, mission, goals)
    expect(b.definition.areas).toEqual(Object.fromEntries(Object.entries(c.areas).map(([id, v]) => [id, {on: !!v.on}])))
    expect(Object.keys(b.definition.why).filter(k => /^areas\.[a-z]+\.(?!on$)/.test(k))).toEqual([])
    expect(b.definition.policy).toEqual({...c.policy, deloadPct: 15})
    expect(b.definition.layout).toEqual(c.layout)
    expect(Object.keys(b.definition.why).some(k => k.startsWith('food.') || k === 'sleep.trade')).toBe(false)
    expect(b.definition.why['train.days']).toBe(c.why['train.days'])
    // the classic plan in the same bundle is the projection of the same definition
    expect(b.plan.day).toEqual({wake: '07:30', bed: '23:30', trainAt: '18:00', trainDays: [1, 3, 5]})
    expect(b.plan.who).toBe('Lifts heavy. Builds things that last.')
  })
  it('never carries the person, the calibration, the history, the runs, the targets or the conversation', () => {
    start()
    const bundle = buildPlanBundle(), text = JSON.stringify(bundle), keys = new Set()
    const walk = v => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (!Array.isArray(v)) keys.add(k); walk(x) } }
    walk(bundle)
    for (const k of ['person', 'model', 'changes', 'runs', 'draft', 'status', 'targets', 'chat', 'mentor', 'food', 'trade', 'bmr', 'need', 'kcal', 'protein', 'fat', 'carbs', 'body', 'age', 'kg', 'cm']) expect(keys.has(k), k).toBe(false)
    // body data and the numbers worked out from it, the trade, what was said to the Mentor
    for (const s of ['2030', '2,030', '1720', 'Mifflin', 'g per kg', 'Ship the site', 'A deadline', 'I weigh', 'adherence":{', 'bedDrift', 'needAdj']) expect(text).not.toContain(s)
    expect(text).toContain('"policy"')
    expect(text).toContain('"areas"')
  })
  it('a full backup carries everything, and restores to the same engine', () => {
    start()
    const backup = JSON.parse(JSON.stringify(exportState()))
    expect(Object.keys(backup.engine)).toEqual(['v', 'person', 'status', 'config', 'draft', 'model', 'changes', 'runs'])
    expect(backup.engine.person.body).toEqual({age: 22, sex: 'm', cm: 180, kg: 70, bf: null})
    expect(backup.engine.config.food.kcal).toBe(2030)
    expect(backup.engine.config.sleep.trade).toMatchObject({hours: 6.5, play: 'Ship the site'})
    expect(backup.engine.changes).toHaveLength(3)
    expect(backup.engine.runs).toHaveLength(1)
    expect(backup.engine.model.n).toBe(21)
    expect(backup.mentor.chat).toHaveLength(1)
    expect(backup.targets.kcal).toBe(2030)
    seed(threeWeeks())
    expect(state.engine.status).toBe('default')
    seed(backup)
    expect(exportState().engine).toEqual(backup.engine)
    expect(exportState().mentor).toEqual(backup.mentor)
    expect(config()).toMatchObject({policy: {deloadPct: 15}, areas: {money: {on: true}}})
    expect(revert(backup.engine.changes[1].id)).toEqual({ok: true})      // the history still works after a restore
    expect(config().policy.deloadPct).toBe(10)
  })
  it('parsePlanBundle keeps a definition only as bounded data: known sections, no food, no trade', () => {
    start()
    const b = buildPlanBundle()
    const tampered = {...b, definition: {...b.definition, food: {kcal: 900}, person: {body: {kg: 1}}, changes: [1], sleep: {...b.definition.sleep, trade: {hours: 2, until: '2099-01-01', play: 'x'}}, why: {'food.kcal': 'Eat less.', 'train.at': 'x'.repeat(900), 7: 7}}}
    const r = parsePlanBundle(JSON.stringify(tampered))
    expect(r.ok).toBe(true)
    expect(Object.keys(r.bundle.definition)).toEqual(['v', 'built', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout', 'why'])
    expect(r.bundle.definition.sleep).not.toHaveProperty('trade')
    expect(r.bundle.definition.why).toEqual({'train.at': 'x'.repeat(300)})
    expect(parsePlanBundle(JSON.stringify(b)).bundle.definition).toEqual(b.definition)
    for (const d of [null, 'x', [], {v: 2}, {v: 1, why: {a: 'y'.repeat(70000)}}]) expect(parsePlanBundle(JSON.stringify({...b, definition: d})).bundle).not.toHaveProperty('definition')
  })
})

describe('importing a plan while a definition is live', () => {
  // a plan from someone else: their own rules, times, training days, Gym choices and engine settings
  function theirs() {
    startEngine({objectives: ['strength'], training: {daysPerWeek: 4, minutes: 45}, who: 'Shows up', sleep: {hours: 8, wake: '06:30'}, mind: {read: 30, readAt: 'morning'}})
    edit('policy.deloadPct', 15)
    edit('train.steps', 12000)
    edit('areas.learning.on', true)
    edit('food.kcal', config().food.kcal + 100)
    state.plans = {sleep: 'If it is 22:00, then the phone goes in the hallway'}
    state.goal = 'Squat 140'
    return JSON.parse(JSON.stringify(buildPlanBundle()))
  }

  it('merge: what is new is filed as one change by you and projected; nothing I had is changed', () => {
    const bundle = theirs()
    startEngine()
    const mine = JSON.parse(JSON.stringify(config())), rules = state.char.rules.length
    const out = mergePlan(bundle)
    expect(out.nothing).toBe(false)
    expect(out.rows.map(r => r.k)).toEqual(expect.arrayContaining(['rules', 'plans']))
    expect(out.rows.map(r => r.k)).not.toContain('definition')           // a merge takes no engine settings
    const c = state.engine.changes[state.engine.changes.length - 1]
    expect(c).toMatchObject({source: 'you', title: 'A shared plan, imported', status: 'accepted'})
    expect(out.engine.id).toBe(c.id)
    expect(c.ops.map(o => o.path)).toContain('identity.rules')
    expect(config().identity.rules.length).toBeGreaterThan(rules)
    expect(state.char.rules).toEqual(config().identity.rules.map(r => ({t: r.t, m: r.m, own: r.own ? 1 : 0})))   // written by the projection
    // mine stay mine
    expect(config().sleep).toEqual(mine.sleep)
    expect(config().train).toEqual(mine.train)
    expect(config().food).toEqual(mine.food)
    expect(config().policy).toEqual(mine.policy)
    expect(state.profile).toMatchObject({wake: '07:30', bed: '23:30'})
    // what the definition does not own is written directly, as before
    expect(state.plans.sleep).toBe('If it is 22:00, then the phone goes in the hallway')
    expect(state.goal).toBe('Bench 60 kg for 8 by March')                // I had a lifting goal already
    expect(mergePlan(bundle).nothing).toBe(true)                         // and again changes nothing
  })
  it('replace: their plan and engine settings, wherever they pass my own checks; never their food', () => {
    const bundle = theirs()
    expect(bundle.definition.train).toMatchObject({days: [1, 2, 4, 5], split: 'ul4', steps: 12000, minutes: 45})
    startEngine()
    const food = JSON.parse(JSON.stringify(config().food)), before = state.engine.changes.length
    const pre = previewPlanMerge(bundle, {replace: true})
    expect(pre.rows.find(r => r.k === 'definition')).toMatchObject({label: 'Plan settings', drop: 0})
    expect(pre.rows.find(r => r.k === 'definition').add).toEqual(expect.arrayContaining(['Deload size: 15%', 'Steps: 12,000 steps', 'Session length: 45 min', 'Learning: On']))
    expect(state.engine.changes).toHaveLength(before)                    // a preview files nothing
    const out = mergePlan(bundle, {replace: true})
    expect(out.replace).toBe(true)
    expect(state.engine.changes).toHaveLength(before + 1)
    expect(config().train).toMatchObject({days: [1, 2, 4, 5], split: 'ul4', steps: 12000, minutes: 45, goal: 'strength'})
    expect(config().sleep).toMatchObject({wake: '06:30', bed: '22:30'})
    expect(config().policy.deloadPct).toBe(15)
    expect(config().areas.learning.on).toBe(true)
    expect(config().identity.who).toBe('Shows up.')
    // projected
    expect(state.char.trainDays).toEqual([1, 2, 4, 5])
    expect(state.profile).toMatchObject({wake: '06:30', bed: '22:30', kg: 70})
    expect(state.gym.program.split).toBe('ul4')
    expect(state.goal).toBe('Squat 140')
    // food is mine: the calories they chose never arrive; only need follows the new days and steps
    expect(config().food.kcal).toBe(food.kcal)
    expect(config().food.protein).toBe(food.protein)
    expect(person().body.kg).toBe(70)
    expect(nums().kcal).toBe(food.kcal)
    // one revert undoes the whole import of what the definition owns
    const c = state.engine.changes[state.engine.changes.length - 1]
    expect(revert(c.id)).toEqual({ok: true})
    expect(config().train).toMatchObject({days: [1, 3, 5], split: 'full3', steps: 9000})
    expect(state.profile).toMatchObject({wake: '07:30', bed: '23:30'})
  })
  it('a value of theirs that my checks refuse is left out, and the rest still arrives', () => {
    const bundle = theirs()
    bundle.definition.policy.deloadPct = 90                               // not something any engine accepts
    bundle.definition.train.minutes = 500
    bundle.plan.day.bed = '03:30'                                         // 3 hours before their wake time
    startEngine()
    const out = mergePlan(bundle, {replace: true})
    expect(config().policy.deloadPct).toBe(10)
    expect(config().train.minutes).toBe(60)
    expect(config().sleep.bed).not.toBe('03:30')
    expect(config().train.steps).toBe(12000)
    expect(config().sleep.wake).toBe('06:30')
    // and what was left out is said, each with the reason the schema gave
    expect(out.engine.refused.map(r => [r.path, r.label])).toEqual(expect.arrayContaining([
      ['policy.deloadPct', 'Deload size'], ['train.minutes', 'Session length'], ['sleep.bed', 'Bed'],
    ]))
    expect(out.engine.refused.find(r => r.path === 'train.minutes').why).toBe('Between 30 and 120 minutes.')
    expect(out.engine.refusedTxt).toMatch(/^\d+ values were not applied, because your own limits refuse them: /)
    expect(out.engine.refusedTxt).toContain('session length (Between 30 and 120 minutes)')
  })
  it('an import that the schema takes whole says nothing was refused', () => {
    const bundle = theirs()
    startEngine()
    expect(mergePlan(bundle).engine).toMatchObject({refused: [], refusedTxt: ''})
  })
  it('the printed page follows the live plan: planned meals without their grams, the reading step, no body numbers', () => {
    startEngine()
    const m = planPrintModel(), day = m.days.find(d => d.k === 'train')
    expect(day.items.map(x => x.id)).toEqual(expect.arrayContaining(['focus', 'read', 'snack']))
    for (const id of ['breakfast', 'lunch', 'snack', 'dinner']) expect(day.items.find(x => x.id === id).do).toBe('')
    expect(day.items.find(x => x.id === 'read')).toMatchObject({label: 'Read', time: '10:10 pm'})
    expect(JSON.stringify(m)).not.toMatch(/2,?030|140 g|35 g|70 kg/)
    expect(m.week.program).toBe('Full body, 3 days')
  })
})
