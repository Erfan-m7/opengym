import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { tune, tuneStep, rehearse, rehearsalModel, simulateChange, REMEDIES, TUNE_ROUNDS } from './tune.js'
import { simulate } from './simulate.js'
import { buildConfig, setPath, checkChanges, getPath } from './config.js'
import { normProfile } from './person.js'
import { setPerson, draft, draftOf, goLive, goLiveBlock, propose, config, engineStatus } from './commands.js'
import { registerArea, area } from './areas/index.js'
import { state, exportState } from '../store.js'
import { seed, threeWeeks, startEngine, PERSON } from '../testing/fixture.js'
import './index.js'                                   // registers the hook that simulates every proposal

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const person = (o = {}) => normProfile({...PERSON, ...o})
const cfg = p => buildConfig(p, {now: NOW})
const OFFICE = person()
const OPTS = {from: MON, plays: []}
const forced = (p, edit) => { const c = cfg(p); edit(c); return c }
const blocks = sim => sim.flags.filter(f => f.level === 'block')
const run = (c, p = OFFICE) => tune(c, p, null, OPTS)
function standIn(def, fn) {
  const real = {...area(def.id)}
  registerArea(def)
  try { fn() } finally { registerArea(real) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('tune: each remedy, on a definition built to need it', () => {
  it('1 move: a session inside work hours goes to the nearest time that fits', () => {
    const c = forced(OFFICE, x => { x.train.at = '12:00' }), t = run(c)
    expect(t.tuning).toEqual([{path: 'train.at', from: '12:00', to: '07:30', why: 'Training moved from 12:00 pm to 7:30 am, the nearest time that fits. Training at 12:00 pm falls inside your work hours on a work day.'}])
    expect([t.rounds, t.blocked]).toEqual([1, []])
    expect(t.config.train.at).toBe('07:30')
    expect(c.train.at).toBe('12:00')                                       // the definition given is not touched
  })
  it('2 shorten: with no time for the whole session, the longest that fits', () => {
    const p = person({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '06:30', end: '20:00', commute: 0}})
    const c = forced(p, x => { x.sleep.wake = '06:00'; x.sleep.bed = '22:00'; x.train.at = '12:00'; x.train.minutes = 60 })
    const before = simulate(c, p, null, OPTS).flags.find(f => f.id === 'train-work')
    expect(before.fix).toBeUndefined()                                     // no time fits 60 minutes
    const t = run(c, p)
    expect(t.tuning.map(x => [x.path, x.from, x.to])).toEqual([['train.minutes', 60, 30], ['train.at', '12:00', '06:00']])
    expect(t.tuning[0].why).toMatch(/^Session shortened from 60 to 30 minutes, at 6:00 am: the longest that fits\. Training at 12:00 pm falls inside/)
    expect(t.sim.flags.some(f => /^train-/.test(f.id))).toBe(false)
  })
  it('3 drop-day: with no time at all on work days, those days go, with the split that fits', () => {
    const p = person({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '06:00', end: '20:00', commute: 0}, training: {daysPerWeek: 3, days: [1, 6, 0]}})
    const c = forced(p, x => { x.sleep.wake = '06:00'; x.sleep.bed = '22:00'; x.train.at = '12:00'; x.train.days = [0, 1, 6]; x.train.split = 'full3' })
    const t = run(c, p)
    expect(t.tuning.map(x => [x.path, x.from, x.to])).toEqual([['train.days', [0, 1, 6], [0, 6]], ['train.split', 'full3', 'full2']])
    expect(t.tuning[0].why).toMatch(/^Training cut from 3 days to 2: Monday left out, with full body, 2 days\./)
    expect(t.sim.flags.some(f => f.id === 'train-work')).toBe(false)
  })
  it('4 raise-kcal: calories under a guardrail move toward need until the schema accepts them', () => {
    const c = forced(OFFICE, x => { x.food.kcal = 1200 }), t = run(c)
    expect(t.tuning).toHaveLength(1)
    expect(t.tuning[0]).toMatchObject({path: 'food.kcal', from: 1200})
    expect(t.tuning[0].to).toBeGreaterThan(1200)
    expect(t.tuning[0].why).toMatch(/^Calories moved from 1,200 kcal to [\d,]+ kcal, the nearest the plan allows\. Under the floor of/)
    expect(t.blocked).toEqual([])
  })
  it('5 widen-sleep: a night shorter than the person needs gets an earlier bedtime', () => {
    const c = cfg(OFFICE)
    setPath(c, 'sleep.bed', '00:30')
    const t = run(c)
    expect(t.tuning).toEqual([{path: 'sleep.bed', from: '00:30', to: '23:30', why: 'Bedtime moved from 12:30 am to 11:30 pm. The night is 7 h 00, and you said you need 8 h 00.'}])
  })
  it('6 read: a reading block inside the phone-down window moves to end as the phone goes down', () => {
    const c = forced(OFFICE, x => { x.day.read = {at: '23:00', minutes: 20} }), t = run(c)
    expect(t.tuning.map(x => [x.path, x.to])).toEqual([['day.read', {at: '22:40', minutes: 20}]])
    expect(t.tuning[0].why).toMatch(/^Reading moved to 10:40 pm, 20 minutes, so it ends as the phone goes down\./)
  })
  it('7 area-off: a week over its 168 hours loses the lowest-priority optional area', () => {
    const on = def => !!(def.areas && def.areas.community && def.areas.community.on)
    standIn({id: 'community', built: true, defaults: () => ({on: true}), blocks: def => (on(def) ? [{id: 'club', kind: 'step', t: 'Club night', at: null, minutes: 900}] : []), steps: () => [], plays: [], simulate: () => ({flags: []})}, () => {
      const c = forced(OFFICE, x => { x.areas.community = {on: true} }), t = run(c)
      expect(t.tuning[0]).toMatchObject({path: 'areas.community.on', from: true, to: false})
      expect(t.tuning[0].why).toMatch(/^Community switched off for now\. The week as planned asks for/)
      expect(t.blocked).toEqual([])
      expect(t.sim.budget.over).toBe(0)
    })
  })
  it('8 phase: more areas than the pace allows start later, and the allowance itself is not raised', () => {
    const c = cfg(OFFICE)
    for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) setPath(c, `areas.${id}.on`, true)
    const t = run(c)
    expect(t.tuning.map(x => [x.path, x.to])).toEqual([['areas.looks.on', false], ['areas.limits.on', false], ['areas.people.on', false]])
    expect(t.tuning[0].why).toMatch(/^Presentation and Limits and People start later, once the first habits hold\. 8 areas start at once\./)
    expect(t.config.policy.newPerWeek).toBe(c.policy.newPerWeek)
    expect(t.sim.flags.some(f => f.id === 'too-many-new')).toBe(false)
  })
  it('several things at once: one adjustment a round, what blocks first', () => {
    const c = forced(OFFICE, x => { x.train.at = '12:00'; x.food.kcal = 1200; x.day.read = {at: '23:00', minutes: 20} })
    const t = run(c)
    expect(t.tuning.map(x => x.path)).toEqual(['train.at', 'food.kcal', 'day.read'])
    expect([t.rounds, t.blocked]).toEqual([3, []])
    expect(REMEDIES).toEqual(['move', 'shorten', 'drop-day', 'raise-kcal', 'widen-sleep', 'read', 'area-off', 'phase', 'fix'])
  })
})

describe('tune: it stops', () => {
  it('a definition with nothing to fix is left alone', () => {
    const c = cfg(OFFICE), t = run(c)
    expect([t.tuning, t.rounds, t.blocked]).toEqual([[], 0, []])
    expect(t.config).toBe(c)
    expect(tuneStep(c, OFFICE, null, simulate(c, OFFICE, null, OPTS), OPTS)).toBeNull()
  })
  it('every adjustment passed the schema, and every round made the simulation better', () => {
    const c = forced(OFFICE, x => { x.train.at = '12:00'; x.food.kcal = 1200 })
    let cur = c, sim = simulate(c, OFFICE, null, OPTS), n = 0
    for (;;) {
      const step = tuneStep(cur, OFFICE, null, sim, OPTS)
      if (!step) break
      expect(checkChanges(step.adjustments.map(a => ({path: a.path, to: a.to})), cur, OFFICE).ok).toBe(true)
      expect(blocks(step.sim).length < blocks(sim).length || step.sim.readiness > sim.readiness).toBe(true)
      cur = step.config
      sim = step.sim
      expect(++n).toBeLessThanOrEqual(TUNE_ROUNDS)
    }
    expect(n).toBe(2)
  })
  it('never more than eight rounds, and never throws', () => {
    expect(TUNE_ROUNDS).toBe(8)
    for (const bad of [null, {}, {sleep: {}}]) {
      const t = tune(bad, OFFICE, null, OPTS)
      expect(t.rounds).toBe(0)
      expect(t.blocked).toEqual([{id: 'no-definition', path: '', text: 'There is no complete plan to rehearse yet.'}])
    }
  })
  it('what it cannot fix keeps its block, and says which', () => {
    // work that ends after bedtime: the person's own hours, which no remedy may move
    const p = person({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '23:45', commute: 0}})
    const t = run(cfg(p), p)
    expect(t.blocked.map(b => [b.id, b.path])).toContainEqual(['night-cut', 'sleep.bed'])
    expect(t.sim.readiness).toBeLessThanOrEqual(40)
  })
})

describe('rehearse: the command', () => {
  const begin = (who = {}) => { seed(threeWeeks()); setPerson({...PERSON, ...who}); return draft() }
  it('with no draft, or a stale one, it says so and changes nothing', () => {
    seed(threeWeeks())
    expect(rehearse()).toEqual({error: 'There is no plan to rehearse. Build one first.'})
    begin()
    setPerson({body: {kg: 71}})
    expect(rehearse()).toEqual({error: 'Your answers changed since this plan was built. Build it again first.'})
    expect(draftOf().sim).toBeNull()
  })
  it('stores the simulation, the readiness and a run on the draft; a plan that holds can start', () => {
    begin()
    const r = rehearse({now: NOW}), d = draftOf()
    expect(r).toMatchObject({ok: true, tuning: [], rounds: 0, blocked: [], canStart: true, why: ''})
    expect(d.sim).toMatchObject({weeks: 12, from: MON})
    expect(d.readiness).toBe(d.sim.readiness)
    expect(r.readiness).toBe(d.readiness)
    expect(d.sim.assumed).toEqual([])                                      // the baselines are the person's own last 14 days
    expect(d.sim.adherence.calibrated).toBe(true)                          // and their own rates: rehearsal learns first
    expect(state.engine.runs[state.engine.runs.length - 1]).toMatchObject({kind: 'rehearsal', weeks: 12, readiness: d.readiness, flags: d.sim.flags.length})
    expect(engineStatus()).toBe('rehearsal')
    expect(goLive()).toEqual({ok: true})
  })
  it('a draft it adjusts: the tuned definition replaces the draft’s, with what changed and why', () => {
    begin()
    state.engine.draft.config = JSON.parse(JSON.stringify(state.engine.draft.config))
    setPath(state.engine.draft.config, 'sleep.bed', '00:30')
    const r = rehearse({now: NOW}), d = draftOf()
    expect(r.tuning).toEqual([{path: 'sleep.bed', from: '00:30', to: '23:30', why: 'Bedtime moved from 12:30 am to 11:30 pm. The night is 7 h 00, and you said you need 8 h 00.'}])
    expect(d.config.sleep.bed).toBe('23:30')
    expect(d.tuning).toEqual(r.tuning)
    expect(d.sim.flags.some(f => f.id === 'short-night')).toBe(false)
    // rehearsing again keeps the record of what was changed, and changes nothing more
    const again = rehearse({now: NOW})
    expect(again.tuning).toEqual(r.tuning)
    expect(again.rounds).toBe(0)
  })
  it('the same draft and logs give the same result', () => {
    const once = () => { begin(); rehearse({now: NOW}); return JSON.stringify(exportState().engine.draft) }
    expect(once()).toBe(once())
  })
  it('a draft it cannot fix keeps its block and cannot go live', () => {
    begin({work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '23:45', commute: 0}})
    const r = rehearse({now: NOW})
    expect(r.canStart).toBe(false)
    expect(r.blocked.map(b => b.id)).toContain('night-cut')
    expect(r.why).toMatch(/^Rehearsal found something that has to be fixed first: /)
    expect(goLiveBlock()).toBe(r.why)
    expect(goLive()).toEqual({error: r.why})
    expect(engineStatus()).toBe('rehearsal')
  })
  it('for a grid of people: it ends with nothing blocking, or says exactly which path blocks', () => {
    const works = [
      {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', commute: 30},
      {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20},
      {kind: 'fixed', days: [1, 2, 3, 4, 5, 6], start: '07:00', end: '19:30', commute: 45},
      {kind: 'none'},
    ]
    let n = 0
    for (const body of [{age: 16, sex: 'f', cm: 165, kg: 52}, {age: 22, sex: 'm', cm: 180, kg: 70}, {age: 47, sex: 'f', cm: 170, kg: 95}]) {
      for (const objectives of [['lean'], ['muscle'], ['mind', 'strength']]) {
        for (const work of works) {
          for (const [daysPerWeek, pace, at] of [[2, 'gentle', 'morning'], [4, 'steady', 'evening'], [6, 'hard', 'lunch']]) {
            seed(threeWeeks())
            setPerson({body, objectives, work, pace, training: {daysPerWeek, at}})
            expect(draft().ok).toBe(true)
            const r = rehearse({now: NOW}), d = draftOf()
            expect(r.ok).toBe(true)
            expect(r.rounds).toBeLessThanOrEqual(TUNE_ROUNDS)
            const left = blocks(d.sim)
            expect(r.blocked).toEqual(left.map(f => ({id: f.id, path: f.path, text: f.text})))
            expect(r.canStart).toBe(left.length === 0)
            for (const b of r.blocked) expect(typeof b.path === 'string' && b.path.length > 0 && b.text.length > 0).toBe(true)
            for (const t of d.tuning) expect(getPath(d.config, t.path) !== undefined || t.to === null).toBe(true)
            n++
          }
        }
      }
    }
    expect(n).toBe(108)
  })
})

describe('rehearsal judges the week, never the size of a goal', () => {
  const GOALS = [{t: 'Deadlift 300 kg', by: '2027-06-01', stretch: true}, {t: 'A company of my own', by: '2031-01-01', stretch: true}]
  const any = v => ({ok: true, value: v})
  // Direction with a mission and far-out goals, a gap reported as arithmetic, and flags whose
  // "fixes" would lower a goal or drop Direction: none of them may be applied
  const DIRECTION = {
    id: 'direction', built: true, blocks: () => [], steps: () => [], plays: [], kpis: [],
    defaults: () => ({on: true, mission: 'Be the strongest founder in the room', goals: GOALS}),
    paths: {mission: {label: 'Mission', hint: '', fmt: String, check: any}, goals: {label: 'Goals', hint: '', fmt: v => v.map(g => g.t).join(', '), check: any}},
    simulate: () => ({
      flags: [
        {level: 'warn', path: 'areas.direction.goals', text: 'A 300 kg deadlift by June 2027 is far past where this plan lands.', fix: [{path: 'areas.direction.goals', to: [GOALS[1]]}]},
        {level: 'warn', path: 'areas.direction.on', text: 'These goals ask a lot.', fix: [{path: 'areas.direction.mission', to: 'Lift a bit'}]},
        {level: 'warn', path: 'areas.direction.lookDay', text: 'Direction takes time.', fix: [{path: 'areas.direction.on', to: false}]},
      ],
      gaps: [{id: 'direction-goal1', goal: 'Deadlift 300 kg', lands: 'three years', changes: ['a fourth training day', 'a small surplus']}],
    }),
  }
  it('no remedy is tried on a goal, the mission, or Direction itself', () => {
    standIn(DIRECTION, () => {
      const c = cfg(OFFICE)
      expect([c.areas.direction.mission, c.areas.direction.goals]).toEqual(['Be the strongest founder in the room', GOALS])
      const t = run(c)
      expect(t.tuning).toEqual([])
      expect(t.config.areas.direction).toEqual(c.areas.direction)
      expect(t.blocked).toEqual([])
      // and with something real to fix beside it, only that is fixed
      const both = forced(OFFICE, x => { x.day.read = {at: '23:00', minutes: 20} }), u = run(both)
      expect(u.tuning.map(x => x.path)).toEqual(['day.read'])
      expect(u.config.areas.direction).toEqual(c.areas.direction)
    })
  })
  it('rehearse on a draft with a far-out stretch goal: the goals come back untouched, and it can start', () => {
    standIn(DIRECTION, () => {
      seed(threeWeeks())
      setPerson(PERSON)
      draft()
      const before = JSON.parse(JSON.stringify(draftOf().config.areas.direction))
      expect(before.goals).toEqual(GOALS)
      const r = rehearse({now: NOW}), d = draftOf()
      expect(r).toMatchObject({ok: true, canStart: true, blocked: []})
      expect(d.config.areas.direction).toEqual(before)
      expect(d.tuning.some(t => /direction|goal|mission|shots/.test(t.path))).toBe(false)
      // the gap is shown as arithmetic, and the flag about the goal is a note at most
      expect(d.sim.gaps).toEqual([{id: 'direction-goal1', area: 'direction', goal: 'Deadlift 300 kg', lands: 'three years', changes: ['a fourth training day', 'a small surplus'], text: ''}])
      expect(d.sim.flags.find(f => f.path === 'areas.direction.goals')).toMatchObject({level: 'note'})
      expect(rehearsalModel('draft').gaps).toEqual([{id: 'direction-goal1', area: 'direction', areaT: 'Direction', goal: 'Deadlift 300 kg', txt: 'At this rate, about three years. These changes would shorten it: a fourth training day; a small surplus.'}])
      expect(goLive()).toEqual({ok: true})
      expect(config().areas.direction.goals).toEqual(GOALS)
    })
  })
  it('too many areas at once: Direction is never the one put off', () => {
    standIn(DIRECTION, () => {
      const c = cfg(OFFICE)
      for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) setPath(c, `areas.${id}.on`, true)
      const t = run(c)
      expect(t.tuning.length).toBeGreaterThan(0)
      expect(t.tuning.some(x => x.path === 'areas.direction.on')).toBe(false)
      expect(t.config.areas.direction.on).toBe(true)
      expect(t.config.areas.direction.goals).toEqual(GOALS)
    })
  })
})

describe('rehearsalModel', () => {
  it('null without a definition; a draft not yet rehearsed says so', () => {
    seed(threeWeeks())
    expect(rehearsalModel('draft')).toBeNull()
    expect(rehearsalModel('live')).toBeNull()
    setPerson(PERSON)
    draft()
    expect(rehearsalModel('draft')).toMatchObject({which: 'draft', simulated: false, week: [], readiness: null, canStart: true, blocked: ''})
  })
  it('the rehearsed draft: the week as days of blocks, hours per area, projections, flags, tuning, readiness, Start', () => {
    seed(threeWeeks())
    setPerson(PERSON)
    draft()
    rehearse({now: NOW})
    const m = rehearsalModel('draft')
    expect(m).toMatchObject({which: 'draft', simulated: true, stale: false, weeks: 12, canStart: true, blocked: ''})
    expect(m.week.map(d => d.name)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    const mon = m.week[0], sleep = mon.blocks.find(b => b.id === 'sleep'), work = mon.blocks.find(b => b.id === 'work')
    expect(sleep).toMatchObject({kind: 'sleep', startTxt: '11:30 pm', minutes: 480, left: 66.67, width: 33.33})
    expect(work).toMatchObject({startTxt: '9:00 am', left: 6.25, width: 33.33})
    for (const d of m.week) for (const b of d.blocks) expect(b.left >= 0 && b.left + b.width <= 100.01).toBe(true)
    expect(m.week[1].loose).toEqual([{id: 'cardio', t: 'Cardio', minutes: 30}])
    expect(m.budget.rows[0]).toEqual({area: 'sleep', t: 'Sleep', hours: 56, txt: '56 h', pct: 33.3})
    expect(m.budget.rows[m.budget.rows.length - 1]).toMatchObject({area: 'free', t: 'Free'})
    expect(Math.round(m.budget.rows.reduce((a, r) => a + r.hours, 0))).toBe(168)
    expect(m.projections.slice(0, 5).map(p => p.label)).toEqual(['Strength', 'Energy', 'Mood', 'Sleep', 'Body weight'])
    expect(m.projections[4].txt).toMatch(/^\d+\.\d to \d+\.\d kg$/)
    expect(m.projections[0].txt).toMatch(/^\+\d+% to \+\d+%$/)
    // the fixture's 21 days were learned first: the person's own rates, not the 80% assumed
    expect(state.engine.model).toMatchObject({n: 21, at: MON})
    expect(m.kept).toEqual({v: .77, txt: 'About 77% of the plan kept'})
    expect(m.chart).toMatchObject({T: 84, metric: 'kg'})
    expect(m.chart.rows).toHaveLength(25)
    expect(m.energy).toMatch(/^2030 kcal against an estimated need of 2460 kcal: about −0\.39 kg a week \(−0\.66 to −0\.12\)\. The range is the need estimate being off by up to 300 kcal a day\.$/)
    expect(m.flags.n).toBe(m.flags.block.length + m.flags.warn.length + m.flags.note.length)
    expect(m.flags.block).toEqual([])
    expect(m.tuning).toEqual([])
    expect(m.readiness).toMatchObject({score: draftOf().readiness})
    expect(['Ready', 'Workable']).toContain(m.readiness.txt)
    expect(m.returns.every(r => /a week: .+ in 12 weeks, .+ in a year$/.test(r.txt))).toBe(true)
  })
  it('a blocked draft: Start is not allowed, with the one sentence why, and the flag names its area', () => {
    seed(threeWeeks())
    setPerson({...PERSON, work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '23:45', commute: 0}})
    draft()
    rehearse({now: NOW})
    const m = rehearsalModel('draft')
    expect(m.canStart).toBe(false)
    expect(m.blocked).toMatch(/^Rehearsal found something that has to be fixed first: /)
    expect(m.flags.block.find(f => f.id === 'night-cut')).toMatchObject({area: 'sleep', areaT: 'Sleep', path: 'sleep.bed', label: 'Bed'})
    expect(m.readiness).toMatchObject({c: 'a', txt: 'Not ready'})
    expect(m.readiness.score).toBeLessThanOrEqual(40)
  })
  it('the live definition: the same view, simulated now, with no Start', () => {
    startEngine()
    const m = rehearsalModel('live')
    expect(m).toMatchObject({which: 'live', simulated: true, canStart: false, blocked: '', tuning: []})
    expect(m.week).toHaveLength(7)
    expect(rehearsalModel('live')).toEqual(m)
  })
})

describe('simulateChange', () => {
  it('needs a live definition and a change', () => {
    seed(threeWeeks())
    expect(simulateChange({ops: [{path: 'food.kcal', to: 2100}]})).toEqual({error: 'No plan is running yet. Start one from the Mentor first.'})
    startEngine()
    expect(simulateChange('nope')).toEqual({error: 'That change is not in the history.'})
    expect(simulateChange({ops: []})).toEqual({error: 'A change needs at least one value to set.'})
  })
  it('ops not filed yet: the before and after, and nothing stored', () => {
    startEngine()
    const before = JSON.stringify(exportState().engine)
    const r = simulateChange({ops: [{path: 'train.days', to: [1, 5]}, {path: 'train.split', to: 'full2'}]}, {now: NOW})
    expect(r.ok).toBe(true)
    expect(r.before.sessions).toBe(3)
    expect(r.after.sessions).toBe(2)
    expect(r.moved.map(m => m.id)).toEqual(expect.arrayContaining(['sessions', 'sets', 'free']))
    expect(JSON.stringify(exportState().engine)).toBe(before)
  })
  it('an open change gets its before and after stored on it', () => {
    startEngine()
    const id = propose({source: 'mentor', title: 'Later nights', ops: [{path: 'sleep.bed', to: '00:30'}]})
    const r = simulateChange(id, {now: NOW}), c = state.engine.changes.find(x => x.id === id)
    expect(c.sim.before).toEqual(r.before)
    expect(c.sim.after).toMatchObject({...r.after, moved: r.moved, appear: ['The night is 7 h 00, and you said you need 8 h 00.'], gone: []})
    expect(r.moved.map(m => m.id)).toContain('sleep')
    expect(r.after.readiness).toBe(r.before.readiness - 8)
    expect(config().sleep.bed).toBe('23:30')                               // simulated, not applied
  })
  it('every proposal filed through propose() is simulated once the command has finished', async () => {
    startEngine()
    const id = propose({source: 'review', title: 'Eat a little more', ops: [{path: 'food.kcal', to: 2100}]})
    expect(state.engine.changes.find(x => x.id === id).sim).toBeNull()
    await Promise.resolve()
    const c = state.engine.changes.find(x => x.id === id)
    expect(c.sim.before.kgPerWeek).toBe(-0.39)
    expect(c.sim.after.kgPerWeek).toBe(-0.33)
    expect(c.sim.after.moved).toEqual([{id: 'kgPerWeek', t: 'Weight a week', from: -0.39, to: -0.33, fromTxt: '−0.39 kg', toTxt: '−0.33 kg'}])
  })
})
