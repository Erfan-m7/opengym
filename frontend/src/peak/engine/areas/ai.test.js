import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { area } from './index.js'
import { buildConfig, checkChanges, PATHS } from '../config.js'
import { normProfile } from '../person.js'
import { weekBudget } from '../schedule.js'
import { state } from '../../store.js'
import { startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const MON = '2026-11-30'
const ID = 'ai', A = area(ID)
const person = (answers, o = {}) => normProfile({...PERSON, ...o, ...(answers ? {areas: {[ID]: answers}} : null)})
const cfg = p => buildConfig(p, {now: NOW})
// the definition with the area on and some values set through their checks
function on(p, set = {}) {
  const r = checkChanges([{path: `areas.${ID}.on`, to: true}].concat(Object.entries(set).map(([k, to]) => ({path: k.includes('.') ? k : `areas.${ID}.${k}`, to}))), cfg(p), p)
  expect(r.dropped).toEqual([])
  return r.config
}
const PLAIN = person()
const check = (k, v) => PATHS[`areas.${ID}.${k}`].check(v, cfg(PLAIN), PLAIN)
const rows = (c, d, p, day) => A.blocks(c, d, p, {day}).map(b => [b.id, b.kind, b.at, b.minutes])
const at = (c, day, p) => A.steps(c, day, {person: p}).map(s => [s.id, s.at])
// the engine live for the fixture's person with three weeks of logs; → their definition with the area on
const live = (answers, set) => { startEngine(answers ? {areas: {[ID]: answers}} : {}); return on(state.engine.person, set) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

const MINE = {handover: ['Meeting notes', 'First drafts'], approved: 'no'}
const RICH = person(MINE)
const FREE = person(null, {work: {kind: 'none'}})
const TASKS = [{t: 'Meeting notes', worked: 'yes', saves: 60}, {t: 'First drafts', worked: 'partly', saves: 30}, {t: 'Spreadsheet checks', worked: 'no', saves: 120}, {t: 'Slides', worked: '', saves: 45}]

describe('ai: the definition', () => {
  it('starts off: a daily task, a Saturday build, and the tasks the person would hand over, untried', () => {
    expect(A.defaults(PLAIN)).toEqual({on: false, daily: true, buildDay: 6, buildMinutes: 60, tasks: []})
    expect(A.defaults(RICH).tasks).toEqual([{t: 'Meeting notes', worked: '', saves: 0}, {t: 'First drafts', worked: '', saves: 0}])
  })
  it('checks accept, round and refuse', () => {
    expect(check('daily', false)).toEqual({ok: true, value: false})
    expect(check('buildDay', null)).toEqual({ok: true, value: null})
    expect(check('buildMinutes', 50)).toEqual({ok: true, value: 45})
    expect(check('buildMinutes', 20)).toEqual({ok: false, why: 'Between 30 and 120 minutes.'})
    expect(check('tasks', [{t: ' Meeting  notes ', worked: 'yes', saves: 62}, {t: 'Slides'}])).toEqual({ok: true, value: [{t: 'Meeting notes', worked: 'yes', saves: 60}, {t: 'Slides', worked: '', saves: 0}]})
    expect(check('tasks', [{t: 'Slides', worked: 'maybe'}])).toEqual({ok: false, why: 'Whether it worked is "" (not tried), yes, partly or no.'})
    expect(check('tasks', [{t: 'Slides', saves: 700}]).ok).toBe(false)
    expect(check('tasks', [{t: 'Slides', saves: -5}]).ok).toBe(false)
    expect(check('tasks', [{t: '<i>Slides</i>'}]).ok).toBe(false)
    expect(check('tasks', new Array(11).fill({t: 'Slides'})).why).toBe('10 at most.')
    expect(PATHS['areas.ai.tasks'].fmt(TASKS.slice(0, 2))).toBe('Meeting notes (worked, 1 h a week); First drafts (partly, 0 h 30 a week)')
  })
})

describe('ai: time and steps', () => {
  it('the daily task sits inside work and takes no extra time; the weekly build is an hour to find', () => {
    const c = on(RICH)
    expect(rows(c, 1, RICH, MON)).toEqual([['aitask', 'step', '10:00', 15]])
    expect(rows(c, 6, RICH, MON)).toEqual([['aibuild', 'step', null, 60]])
    expect(rows(c, 0, RICH, MON)).toEqual([])
    const b = weekBudget(c, RICH, {from: MON})
    expect(b.minutes.byArea.ai).toBe(60)                                 // the five tasks stay work's time
    expect(b.asked.ai).toBe(2.25)
    expect(b.clashes).toEqual([])
    const free = on(FREE)                                              // no job: every day, as time to find
    expect(rows(free, 0, FREE, MON)).toEqual([['aitask', 'step', null, 15]])
    expect(rows(on(RICH, {daily: false, buildDay: null}), 1, RICH, MON)).toEqual([])
  })
  it('today’s task with AI, checked before it is used; the next untried task is named', () => {
    const c = on(RICH)
    expect(A.steps(c, MON, {person: RICH})).toEqual([{
      id: 'ai-task', at: '10:00', label: 'One task with AI',
      do: 'Try: Meeting notes. State it precisely, do it with AI, and check the result before you use it.',
      why: 'AI help raised output on some tasks in studies; the size depends on the task and the person. What you use is your responsibility. Keep confidential and other people’s personal data out of tools not approved for it.',
    }])
    const ok = person({approved: 'yes'})
    expect(A.steps(on(ok), MON, {person: ok})[0]).toMatchObject({do: 'Pick one real task from today. State it precisely, do it with AI, and check the result before you use it.', why: 'AI help raised output on some tasks in studies; the size depends on the task and the person. What you use is your responsibility.'})
    expect(at(c, '2026-12-05', RICH)).toEqual([['ai-build', '12:00']])
    expect(at(on(RICH, {buildDay: 2}), '2026-12-01', RICH)).toEqual([['ai-task', '10:00'], ['ai-build', '20:45']])
    expect(at(on(FREE), MON, FREE)).toEqual([['ai-task', '13:30']])
    expect(A.done).toEqual({'ai-task': {field: 'aitask', value: 1, skip: 0, area: 'ai'}})
  })
})

describe('ai: simulate uses the person’s own estimates, and says so', () => {
  it('hours a week freed by the tasks that worked, less the hour the build takes', () => {
    const out = A.simulate(on(RICH, {tasks: TASKS}), {person: person({approved: 'yes'}), weeks: 2})
    expect(out).toEqual({
      outcomes: [
        {id: 'ai.saved', label: 'Hours a week freed, by your own estimate', value: 1.5, unit: 'hours', estimate: true},     // 60 + 30 minutes; the one that did not work and the untried one do not count
        {id: 'ai.cost', label: 'Hours a week the weekly build takes', value: 1, unit: 'hours'},
        {id: 'ai.net', label: 'Net, by your own estimate', value: 0.5, unit: 'hours', estimate: true},
        {id: 'ai.tried', label: 'Tasks tried', value: 3, unit: 'tasks', worked: 2, listed: 4},
      ],
      flags: [],
      series: {savedHours: [1.5, 3]},
    })
  })
  it('with no estimate there is nothing to project; unapproved tools are noted', () => {
    expect(A.simulate(on(RICH), {person: RICH}).flags).toEqual([
      {level: 'note', path: 'areas.ai.tasks', text: 'No task on your list has worked with a time-saved estimate yet, so no hours are projected. The figure is only ever your own estimate.'},
      {level: 'note', path: 'areas.ai.daily', text: 'You said no tool is approved for your work’s data. Keep confidential and other people’s personal data out of tools not approved for it.'},
    ])
    expect(A.simulate(on(RICH), {person: RICH, weeks: 8})).not.toHaveProperty('series')
  })
})

describe('ai: review', () => {
  it('the task hardly tried: drop the weekly build and keep the task', () => {
    const c = live(MINE)
    for (const [k, v] of [['2026-11-27', 0], ['2026-11-26', 1], ['2026-11-25', 0], ['2026-11-24', 0]]) state.log[k].aitask = v
    expect(A.review(c, state)).toEqual([{
      title: 'Drop the weekly build for now',
      why: 'You logged a task tried with AI on 1 of the 4 days you answered last week. One thing at a time: keep the daily task, and add the 1 h build back once that holds.',
      ops: [{path: 'areas.ai.buildDay', to: null}],
    }])
  })
  it('tasks working most days with no build planned: add one, quoting the person’s own estimate', () => {
    const c = live(MINE, {buildDay: null})
    for (let i = 1; i <= 4; i++) { state.log[`2026-11-${30 - i}`].aitask = 2; state.log[`2026-11-${30 - i}`].aisaved = 15 }
    expect(A.review(c, state)).toEqual([{
      title: 'Add a small build on Saturday',
      why: 'You logged a task that worked, checked, on 4 of the last 7 days, and about 1 h saved by your own estimate. The next step is 1 h a week automating one thing you do by hand.',
      ops: [{path: 'areas.ai.buildDay', to: 6}],
    }])
    expect(A.review(live(MINE), state)).toEqual([])
  })
})

describe('ai: plays', () => {
  it('use it daily on real work, always check, state the task precisely, build something small', () => {
    expect(A.plays.map(p => [p.id, p.cost.minutes, p.cost.money, p.first, p.lasts, p.evidence])).toEqual([
      ['ai-daily', 75, null, 7, 'holds', 'l'], ['ai-check', 0, 0, 1, 'holds', 'l'], ['ai-brief', 0, 0, 7, 'holds', 'l'], ['ai-build', 60, null, 28, 'holds', 'l'],
    ])
    expect(A.plays[0].benefit).toBe('In one study of about 5,200 support agents, an AI assistant raised issues resolved per hour by about 14%, and by more for the least experienced. Gains exist on some tasks; the size depends on the task and the person.')
    expect(A.plays[1].benefit).toMatch(/the authors caution the tasks were simpler than real work/)
    expect(A.plays[1].start(cfg(PLAIN))).toEqual([])
    expect(A.plays[3].start(on(PLAIN, {buildDay: null}))).toEqual([{path: 'areas.ai.buildDay', to: 6}])
    expect(A.plays[3].accrues(on(PLAIN, {buildMinutes: 90}))).toEqual({unit: 'minutes', per: 'week', amount: 90})
    expect(A.plays[0].on(on(PLAIN, {daily: false}))).toBe(false)
  })
})
