import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state } from '../store.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import { setPerson, replan, amend, propose, accept, decline, revert, edit, config, changesModel, stop } from './commands.js'
import { PATHS, buildConfig, getPath } from './config.js'
import { isGoalPath } from './simulate.js'
import './index.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const open = () => state.engine.changes.filter(c => c.status === 'open')
const tick = () => Promise.resolve()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('replan', () => {
  it('needs a running plan', () => {
    seed(threeWeeks())
    expect(replan()).toEqual({error: 'No plan is running yet. Start one from the Mentor first.'})
    startEngine()
    stop()
    expect(replan()).toEqual({error: 'No plan is running yet. Start one from the Mentor first.'})
  })
  it('files nothing while the plan already matches the answers', () => {
    startEngine()
    const before = JSON.stringify(state.engine)
    expect(replan()).toEqual({ok: true, same: true, filed: [], groups: [], kept: [], withdrawn: 0})
    expect(JSON.stringify(state.engine)).toBe(before)
  })
  it('files one planner proposal per section, each with what it would move, and applies nothing', async () => {
    startEngine()
    const live = JSON.stringify(config())
    setPerson({training: {daysPerWeek: 5}})
    expect(config().train.days).toEqual([1, 3, 5])                       // changing an answer does not move a running plan
    const r = replan()
    expect(r.ok).toBe(true)
    expect(r.same).toBe(false)
    expect(r.groups.map(g => g.id)).toEqual(['food', 'train', 'identity'])
    expect(r.filed).toEqual(r.groups.map(g => g.change))
    expect(JSON.stringify(config())).toBe(live)
    const rows = changesModel().open
    expect(rows.map(c => [c.source, c.title])).toEqual([
      ['planner', 'Food: calories, fat'],
      ['planner', 'Training: split, training days'],
      ['planner', 'Identity: rules'],
    ])
    expect(rows.every(c => c.why === 'Worked out again from your answers as they are now. Nothing moves until you accept it.')).toBe(true)
    const train = rows[1]
    expect(train.ops.map(o => [o.path, o.fromTxt, o.toTxt])).toEqual([
      ['train.split', 'Full body, 3 days', 'Upper / lower plus a fifth day'],
      ['train.days', 'Mon, Wed, Fri', 'Mon, Tue, Wed, Fri, Sat'],
    ])
    // every op of a proposal sits in its own section of the schema
    for (const c of rows) expect(new Set(c.ops.map(o => PATHS[o.path].group)).size).toBe(1)
    // simulated like any other proposal, once the command has finished
    await tick()
    const moved = changesModel().open[1].sim.after.moved
    expect(moved.find(m => m.id === 'sessions')).toMatchObject({fromTxt: '3', toTxt: '5'})
    // accept one, decline one: only the accepted section moves
    expect(accept(train.id)).toMatchObject({ok: true})
    expect(decline(rows[0].id)).toEqual({ok: true})
    expect(config().train.days).toEqual([1, 2, 3, 5, 6])
    expect(config().train.split).toBe('ulf5')
    expect(revert(train.id)).toEqual({ok: true})
    expect(config().train.days).toEqual([1, 3, 5])
  })
  it('leaves alone what the person set by hand while it is still in force, and says which', () => {
    startEngine()
    expect(edit('food.water', 10)).toMatchObject({ok: true})
    const e = edit('food.protein', 150)
    expect(e).toMatchObject({ok: true})
    expect(revert(e.id)).toEqual({ok: true})                              // no longer in force
    setPerson({objectives: ['muscle'], pace: 'hard'})
    const r = replan()
    expect(r.kept).toEqual([{path: 'food.water', label: 'Water'}])
    const food = changesModel().open.find(c => c.id === r.groups.find(g => g.id === 'food').change)
    expect(food.ops.map(o => o.path)).toEqual(['food.kcal', 'food.protein', 'food.fat'])
    expect(food.title).toBe('Food: calories, protein, fat')
    expect(config().food.water).toBe(10)
  })
  it('never proposes to move the mission, a goal, the KPIs, a sleep trade, the courses or an area’s switch', () => {
    startEngine({areas: {direction: {mission: 'Build tools people rely on', goal1: 'Run a 10 k'}}})
    expect(config().areas.direction.mission).toBe('Build tools people rely on')
    // values that arrived through accepted proposals of others, so "set by hand" does not cover them
    const take = ops => accept(propose({source: 'mentor', title: 'x', ops}))
    expect(take([{path: 'areas.direction.mission', to: 'Run my own studio'}])).toMatchObject({ok: true})
    expect(take([{path: 'areas.direction.goals', to: [{t: 'Win an Olympic medal', by: '', stretch: true}]}])).toMatchObject({ok: true})
    expect(take([{path: 'areas.career.shots', to: 7}])).toMatchObject({ok: true})
    expect(take([{path: 'sleep.trade', to: {hours: 6.5, until: '2026-12-10', play: 'the portfolio', why: ''}}])).toMatchObject({ok: true})
    expect(take([{path: 'areas.career.courses', to: [{name: 'Statistics', unlocks: 'the analyst role', cost: 0, hoursPerWeek: 3, weeks: 8}]}])).toMatchObject({ok: true})
    expect(take([{path: 'areas.money.on', to: true}])).toMatchObject({ok: true})
    setPerson({training: {daysPerWeek: 4}, areas: {direction: {mission: 'Something else', goal1: 'Another'}}})
    const r = replan()
    const paths = r.filed.flatMap(id => state.engine.changes.find(c => c.id === id).ops.map(o => o.path))
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.filter(p => isGoalPath(p) || ['sleep.trade', 'train.program', 'areas.career.courses', 'areas.looks.wardrobe'].includes(p) || /^areas\.[a-z]+\.on$/.test(p))).toEqual([])
    for (const id of r.filed) expect(accept(id)).toMatchObject({ok: true})
    expect(config().areas.direction.mission).toBe('Run my own studio')
    expect(config().areas.direction.goals).toEqual([{t: 'Win an Olympic medal', by: '', stretch: true}])
    expect(config().areas.career.shots).toBe(7)
    expect(config().sleep.trade).toMatchObject({hours: 6.5})
    expect(config().areas.career.courses).toHaveLength(1)
    expect(config().areas.money.on).toBe(true)
    // what is left to differ from a fresh plan is only what a re-plan keeps its hands off
    const fresh = buildConfig(state.engine.person)
    const left = Object.keys(PATHS).filter(p => JSON.stringify(getPath(config(), p) ?? null) !== JSON.stringify(getPath(fresh, p) ?? null))
    expect(left.sort()).toEqual(['areas.career.courses', 'areas.career.shots', 'areas.direction.goals', 'areas.direction.mission', 'areas.money.on', 'sleep.trade'])
  })
  it('asked twice, keeps the proposals it has; asked after another change of answers, replaces them', () => {
    startEngine()
    setPerson({training: {daysPerWeek: 5}})
    const a = replan(), n = state.engine.changes.length
    const b = replan()
    expect(b.filed).toEqual(a.filed)
    expect(b.withdrawn).toBe(0)
    expect(state.engine.changes).toHaveLength(n)
    setPerson({training: {daysPerWeek: 4}})
    const c = replan()
    expect(c.withdrawn).toBe(3)
    expect(open().map(x => x.title)).toEqual(['Food: calories, fat', 'Training: split, training days', 'Identity: rules'])
    expect(open().some(x => a.filed.includes(x.id))).toBe(false)
    expect(getPath({train: {days: open()[1].ops[1].to}}, 'train.days')).toHaveLength(4)
    // back to the answers the plan was built from: nothing differs, and the stale proposals go
    setPerson({training: {daysPerWeek: 3}})
    expect(replan()).toMatchObject({ok: true, same: true, filed: [], withdrawn: 3})
    expect(open()).toEqual([])
  })
  it('does not withdraw a planner proposal that came from somewhere else (a play started from the playbook)', () => {
    startEngine()
    const id = propose({source: 'planner', title: 'Start: a weekly money check', why: 'A play.', ops: [{path: 'areas.money.on', to: true}]})
    setPerson({training: {daysPerWeek: 5}})
    replan()
    setPerson({training: {daysPerWeek: 3}})
    replan()
    expect(open().map(c => c.id)).toEqual([id])
  })
})

describe('amend', () => {
  it('replaces the ops of an open change, checked like any other, and drops its old simulation', async () => {
    startEngine()
    const id = propose({source: 'mentor', title: 'More water', ops: [{path: 'food.water', to: 10}]})
    await tick()
    expect(state.engine.changes.find(c => c.id === id).sim).not.toBeNull()
    expect(amend(id, [{path: 'food.water', to: 99}])).toMatchObject({error: 'Between 6 and 14 glasses.'})
    expect(amend(id, [{path: 'food.water', to: config().food.water}])).toMatchObject({error: 'That would leave the plan as it is.'})
    expect(state.engine.changes.find(c => c.id === id).ops).toEqual([{path: 'food.water', to: 10}])
    expect(amend(id, [{path: 'food.water', to: 12}])).toEqual({ok: true})
    const c = state.engine.changes.find(x => x.id === id)
    expect(c.ops).toEqual([{path: 'food.water', to: 12}])
    expect(c.sim).toBeNull()
    await tick()
    expect(c.sim).not.toBeNull()
    expect(accept(id)).toMatchObject({ok: true})
    expect(config().food.water).toBe(12)
    expect(amend(id, [{path: 'food.water', to: 11}])).toEqual({error: 'That change is not open.'})
  })
  it('needs a running plan', () => {
    seed(threeWeeks())
    expect(amend('nope', [])).toEqual({error: 'That change is not open.'})
  })
})
