import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { seed, threeWeeks } from '../testing/fixture.js'
import { state, exportState, replaceState } from '../store.js'
import {
  TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES, MENTOR_PAGES, DEFAULT_LAYOUT,
  normLayout, layoutNow, todayModules, systemModules, systemPages, adjJoined, halves,
  sysNavModel, mentorNavModel, layoutFor, sameLayout, arrangeModel,
  actLayoutMove, actLayoutHide, actLayoutReset,
} from './layout.js'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

const TODAY = ['timeline', 'kpi', 'targets', 'water', 'session', 'adjust', 'insights', 'close', 'review']
const SYSTEM = ['score', 'season', 'map', 'domains', 'experiments', 'rhythm', 'sleep', 'since', 'momentum', 'radar']
const NAV = ['overview', 'gym', 'areas', 'playbook', 'simulate', 'character', 'know']

describe('the registry', () => {
  it('lists the contract’s ids in the default order', () => {
    expect(Object.keys(TODAY_MODULES)).toEqual(TODAY)
    expect(Object.keys(SYSTEM_MODULES)).toEqual(SYSTEM)
    expect(Object.keys(SYSTEM_PAGES)).toEqual(NAV)
    expect(DEFAULT_LAYOUT).toEqual({today: TODAY, system: SYSTEM, nav: NAV, hidden: []})
  })
  it('locks the timeline, close-the-day, the score and the overview', () => {
    const locked = reg => Object.keys(reg).filter(id => reg[id].locked)
    expect(locked(TODAY_MODULES)).toEqual(['timeline', 'close'])
    expect(locked(SYSTEM_MODULES)).toEqual(['score'])
    expect(locked(SYSTEM_PAGES)).toEqual(['overview'])
  })
  it('gives every id a label and uses each id once across the lists', () => {
    const all = [TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES].flatMap(Object.entries)
    for (const [, x] of all) expect(x.t).toMatch(/\S/)
    expect(new Set(all.map(e => e[0])).size).toBe(all.length)
  })
  it('names a view for every page', () => {
    expect(Object.values(SYSTEM_PAGES).map(p => p.v)).toEqual(['system', 'gym', 'areas', 'playbook', 'simulate', 'character', 'protocol'])
    expect(Object.values(MENTOR_PAGES).map(p => p.v)).toEqual(['mentor', 'week', 'profile'])
  })
})

describe('normLayout', () => {
  it('turns anything that is not a layout into the default', () => {
    for (const raw of [undefined, null, 0, 'x', [], {}, {today: 'nope', system: 5, nav: {}, hidden: 'all'}, [1, 2]]) {
      expect(normLayout(raw)).toEqual(DEFAULT_LAYOUT)
    }
  })
  it('returns fresh arrays, never the frozen defaults', () => {
    const l = normLayout(null)
    expect(l.today).not.toBe(DEFAULT_LAYOUT.today)
    expect(() => l.today.push('x')).not.toThrow()
    expect(() => l.hidden.push('x')).not.toThrow()
  })
  it('keeps a valid order', () => {
    const raw = {today: ['timeline', 'water', 'kpi', 'targets', 'insights', 'adjust', 'session', 'review', 'close'], system: [...SYSTEM].reverse(), nav: ['overview', 'know', 'gym', 'areas', 'playbook', 'simulate', 'character'], hidden: ['water', 'radar', 'simulate']}
    const l = normLayout(raw)
    expect(l.today).toEqual(raw.today)
    expect(l.nav).toEqual(raw.nav)
    expect(l.hidden).toEqual(['water', 'radar', 'simulate'])
  })
  it('the KPI tracker sits right under the timeline in a layout stored before it existed, and stays where it was put', () => {
    const old = ['timeline', 'water', 'targets', 'insights', 'adjust', 'session', 'review', 'close']
    expect(normLayout({today: old}).today).toEqual(['timeline', 'kpi', 'water', 'targets', 'insights', 'adjust', 'session', 'review', 'close'])
    expect(normLayout({today: ['timeline', 'water', 'kpi']}).today.slice(0, 3)).toEqual(['timeline', 'water', 'kpi'])
    expect(normLayout({today: ['kpi', 'water']}).today.slice(0, 3)).toEqual(['timeline', 'kpi', 'water'])
    for (const p of [{objectives: ['lean']}, {objectives: ['mind', 'strength']}, {identities: ['athlete']}, {}]) expect(layoutFor(p).today.slice(0, 2)).toEqual(['timeline', 'kpi'])
  })
  it('drops unknown ids and duplicates, and appends missing ids in default order', () => {
    const l = normLayout({today: ['water', 'bogus', 'water', 7, null, 'review'], system: ['sleep'], nav: ['know', 'score']})
    expect(l.today).toEqual(['timeline', 'kpi', 'water', 'review', 'targets', 'session', 'adjust', 'insights', 'close'])
    expect(l.system).toEqual(['score', 'sleep', 'season', 'map', 'domains', 'experiments', 'rhythm', 'since', 'momentum', 'radar'])
    expect(l.nav).toEqual(['overview', 'know', 'gym', 'areas', 'playbook', 'simulate', 'character'])
  })
  it('forces the fixed first ids to the front', () => {
    const l = normLayout({today: ['water', 'timeline'], system: ['radar', 'sleep', 'score'], nav: ['gym', 'overview']})
    expect(l.today[0]).toBe('timeline')
    expect(l.system.slice(0, 3)).toEqual(['score', 'radar', 'sleep'])
    expect(l.nav.slice(0, 2)).toEqual(['overview', 'gym'])
  })
  it('never hides a locked id, and drops unknown or repeated hidden ids', () => {
    const l = normLayout({hidden: ['timeline', 'close', 'score', 'overview', 'water', 'water', 'bogus', 3, 'gym']})
    expect(l.hidden).toEqual(['water', 'gym'])
  })
  it('does not put an id in a list it does not belong to', () => {
    const l = normLayout({today: ['score', 'gym'], system: ['water', 'know'], nav: ['timeline']})
    expect(l).toEqual(DEFAULT_LAYOUT)
  })
  it('is idempotent', () => {
    const once = normLayout({today: ['review', 'x', 'water'], hidden: ['review', 'close']})
    expect(normLayout(once)).toEqual(once)
  })
})

describe('the lists the views map over', () => {
  it('fall back to the default when the state has no layout', () => {
    delete state.layout
    expect(todayModules()).toEqual(TODAY)
    expect(systemModules()).toEqual(SYSTEM)
    expect(systemPages()).toEqual(NAV)
    expect(layoutNow()).toEqual(DEFAULT_LAYOUT)
  })
  it('follow state.layout: order and hidden ids', () => {
    state.layout = {today: ['timeline', 'water', 'insights'], system: ['score', 'sleep', 'rhythm'], nav: ['overview', 'know'], hidden: ['targets', 'season', 'simulate']}
    expect(todayModules()).toEqual(['timeline', 'kpi', 'water', 'insights', 'session', 'adjust', 'close', 'review'])
    expect(systemModules()).toEqual(['score', 'sleep', 'rhythm', 'map', 'domains', 'experiments', 'since', 'momentum', 'radar'])
    expect(systemPages()).toEqual(['overview', 'know', 'gym', 'areas', 'playbook', 'character'])
  })
  it('survive a broken layout in the state', () => {
    state.layout = 'broken'
    expect(todayModules()).toEqual(TODAY)
    state.layout = {today: [{}], hidden: [['timeline']]}
    expect(todayModules()).toEqual(TODAY)
  })
  it('in the evening, close-the-day moves above the reading cards', () => {
    expect(todayModules({evening: true})).toEqual(['timeline', 'kpi', 'targets', 'water', 'close', 'session', 'adjust', 'insights', 'review'])
    state.layout = {today: ['timeline', 'insights', 'water', 'session', 'close']}
    expect(todayModules({evening: true}).slice(0, 4)).toEqual(['timeline', 'kpi', 'close', 'insights'])
  })
  it('in the evening, a close-the-day that is already above them stays where it is', () => {
    state.layout = {today: ['timeline', 'close', 'water', 'session']}
    expect(todayModules({evening: true})).toEqual(todayModules())
    state.layout = {hidden: ['session', 'adjust', 'insights', 'review']}
    expect(todayModules({evening: true})).toEqual(['timeline', 'kpi', 'targets', 'water', 'close'])
  })
})

describe('adjJoined and halves', () => {
  it('joins "For today" only while adjust and insights are neighbours', () => {
    expect(adjJoined(TODAY)).toBe(true)
    expect(adjJoined(['timeline', 'insights', 'adjust'])).toBe(true)
    expect(adjJoined(['timeline', 'insights', 'water', 'adjust'])).toBe(false)
    expect(adjJoined(['timeline', 'adjust'])).toBe(false)
    expect(adjJoined([])).toBe(false)
  })
  it('splits a list into two columns, the first one longer', () => {
    expect(halves(SYSTEM)).toEqual([SYSTEM.slice(0, 5), SYSTEM.slice(5)])
    expect(halves(['a', 'b', 'c'])).toEqual([['a', 'b'], ['c']])
    expect(halves([])).toEqual([[], []])
  })
})

describe('the switchers', () => {
  it('lists System’s pages with the view each opens', () => {
    expect(sysNavModel('gym').map(x => [x.id, x.v, x.t, x.on])).toEqual([
      ['overview', 'system', 'Overview', false], ['gym', 'gym', 'Gym', true], ['areas', 'areas', 'Areas', false], ['playbook', 'playbook', 'Playbook', false],
      ['simulate', 'simulate', 'Rehearsal', false], ['character', 'character', 'Him', false], ['know', 'protocol', 'Know', false],
    ])
  })
  it('marks Know on both of its pages', () => {
    expect(sysNavModel('protocol').find(x => x.on).id).toBe('know')
    expect(sysNavModel('verdicts').find(x => x.on).id).toBe('know')
    expect(sysNavModel('system').find(x => x.on).id).toBe('overview')
    expect(sysNavModel('sleep').some(x => x.on)).toBe(false)
  })
  it('follows the stored page order and leaves hidden pages out', () => {
    state.layout = {nav: ['overview', 'know', 'gym'], hidden: ['simulate']}
    expect(sysNavModel('system').map(x => x.id)).toEqual(['overview', 'know', 'gym', 'areas', 'playbook', 'character'])
  })
  it('lists the Mentor’s pages: Plan, Week, Profile', () => {
    expect(mentorNavModel('week')).toEqual([
      {id: 'mentor', v: 'mentor', t: 'Plan', on: false}, {id: 'week', v: 'week', t: 'Week', on: true}, {id: 'profile', v: 'profile', t: 'Profile', on: false},
    ])
  })
})

describe('layoutFor', () => {
  it('gives the default for no profile, an empty one or unknown ids', () => {
    for (const p of [undefined, null, 'x', {}, {objectives: [], identities: []}, {objectives: ['bogus', 4, null], identities: 'athlete'}]) {
      expect(layoutFor(p)).toEqual(DEFAULT_LAYOUT)
    }
  })
  it('always returns a valid layout that hides nothing', () => {
    const ids = ['lean', 'muscle', 'strength', 'fitness', 'mind', 'sleep', 'mood', 'social', 'career']
    const idents = ['athlete', 'shredded', 'strong', 'intellectual', 'builder', 'calm', 'social']
    for (const a of ids) for (const b of idents) {
      const l = layoutFor({objectives: [a], identities: [b]})
      expect(normLayout(l)).toEqual(l)
      expect(l.hidden).toEqual([])
      expect(l.today[0]).toBe('timeline')
      expect(l.system[0]).toBe('score')
      expect(l.nav[0]).toBe('overview')
    }
  })
  it('leaning out: targets and water right under the timeline, Gym first after the overview', () => {
    const l = layoutFor({objectives: ['lean'], identities: []})
    expect(l.today).toEqual(['timeline', 'kpi', 'targets', 'water', 'session', 'adjust', 'insights', 'close', 'review'])
    expect(l.system.slice(0, 3)).toEqual(['score', 'since', 'momentum'])
    expect(l.nav).toEqual(NAV)
    expect(layoutFor({identities: ['shredded']})).toEqual(l)
  })
  it('a sharper mind: insights up on Today, experiments and rhythm up, Know early', () => {
    const l = layoutFor({objectives: ['mind']})
    expect(l.today).toEqual(['timeline', 'kpi', 'insights', 'adjust', 'targets', 'water', 'session', 'close', 'review'])
    expect(l.system.slice(0, 4)).toEqual(['score', 'experiments', 'rhythm', 'map'])
    expect(l.nav).toEqual(['overview', 'know', 'simulate', 'gym', 'areas', 'playbook', 'character'])
    expect(layoutFor({identities: ['intellectual']})).toEqual(l)
  })
  it('better sleep: the sleep and rhythm sections first, Areas early', () => {
    const l = layoutFor({objectives: ['sleep']})
    expect(l.system.slice(0, 3)).toEqual(['score', 'sleep', 'rhythm'])
    expect(l.today.slice(0, 4)).toEqual(['timeline', 'kpi', 'adjust', 'insights'])
    expect(l.nav.slice(0, 2)).toEqual(['overview', 'areas'])
  })
  it('building muscle or strength: the session first on Today', () => {
    expect(layoutFor({objectives: ['muscle']}).today.slice(0, 4)).toEqual(['timeline', 'kpi', 'session', 'targets'])
    expect(layoutFor({objectives: ['strength']}).today.slice(0, 4)).toEqual(['timeline', 'kpi', 'session', 'targets'])
    expect(layoutFor({identities: ['athlete']}).today.slice(0, 4)).toEqual(['timeline', 'kpi', 'session', 'water'])
  })
  it('ranks: the first objective wins, later ones and identities fill in behind it', () => {
    const l = layoutFor({objectives: ['lean', 'mind'], identities: ['intellectual', 'shredded']})
    expect(l.today).toEqual(['timeline', 'kpi', 'targets', 'water', 'insights', 'adjust', 'session', 'close', 'review'])
    expect(l.nav).toEqual(['overview', 'gym', 'know', 'simulate', 'areas', 'playbook', 'character'])
    expect(l.system.slice(0, 6)).toEqual(['score', 'since', 'momentum', 'experiments', 'rhythm', 'map'])
    const r = layoutFor({objectives: ['mind', 'lean']})
    expect(r.today.slice(0, 6)).toEqual(['timeline', 'kpi', 'insights', 'adjust', 'targets', 'water'])
    expect(r.nav.slice(0, 4)).toEqual(['overview', 'know', 'simulate', 'gym'])
  })
  it('is pure: the same profile gives the same layout and the defaults are untouched', () => {
    const p = {objectives: ['sleep', 'mood'], identities: ['calm']}
    expect(layoutFor(p)).toEqual(layoutFor(p))
    expect(p).toEqual({objectives: ['sleep', 'mood'], identities: ['calm']})
    expect(DEFAULT_LAYOUT.today).toEqual(TODAY)
  })
})

describe('sameLayout', () => {
  it('compares after normalizing', () => {
    expect(sameLayout(null, DEFAULT_LAYOUT)).toBe(true)
    expect(sameLayout({today: ['timeline']}, {})).toBe(true)
    expect(sameLayout({hidden: ['water']}, {})).toBe(false)
    expect(sameLayout({nav: ['overview', 'know']}, {})).toBe(false)
  })
})

describe('arranging by hand', () => {
  it('lists every card with what can be done to it', () => {
    const m = arrangeModel('today')
    expect(m.title).toBe('Today')
    expect(m.changed).toBe(false)
    expect(m.rows.map(r => r.id)).toEqual(TODAY)
    expect(m.rows[0]).toEqual({id: 'timeline', t: 'Your day', locked: true, hidden: false, canUp: false, canDown: false})
    expect(m.rows[1]).toMatchObject({id: 'kpi', t: 'KPI tracker', locked: false, canUp: false, canDown: true})
    expect(m.rows[2]).toMatchObject({id: 'targets', locked: false, canUp: true, canDown: true})
    expect(m.rows[3]).toMatchObject({id: 'water', canUp: true, canDown: true})
    expect(m.rows[7]).toMatchObject({id: 'close', locked: true, canUp: true, canDown: true})
    expect(m.rows[8]).toMatchObject({id: 'review', canUp: true, canDown: false})
    expect(arrangeModel('nope')).toBe(null)
  })
  it('moves a card down and up, and saves', () => {
    const before = state.updated
    vi.advanceTimersByTime(1000)
    actLayoutMove('today', 'water', 1)
    expect(state.layout.today).toEqual(['timeline', 'kpi', 'targets', 'session', 'water', 'adjust', 'insights', 'close', 'review'])
    expect(state.updated).toBeGreaterThan(before)
    actLayoutMove('today', 'water', -1)
    expect(state.layout.today).toEqual(TODAY)
    expect(arrangeModel('today').changed).toBe(false)
  })
  it('never moves the fixed first card, or anything above it or off the end', () => {
    actLayoutMove('today', 'timeline', 1)
    actLayoutMove('today', 'kpi', -1)
    actLayoutMove('today', 'review', 1)
    actLayoutMove('system', 'score', 1)
    actLayoutMove('nav', 'gym', -1)
    actLayoutMove('today', 'bogus', 1)
    actLayoutMove('bogus', 'water', 1)
    expect(layoutNow()).toEqual(DEFAULT_LAYOUT)
  })
  it('moves sections and pages in their own lists', () => {
    actLayoutMove('system', 'sleep', -1)
    expect(systemModules().slice(4, 7)).toEqual(['experiments', 'sleep', 'rhythm'])
    actLayoutMove('nav', 'know', -1)
    expect(systemPages()).toEqual(['overview', 'gym', 'areas', 'playbook', 'simulate', 'know', 'character'])
    expect(todayModules()).toEqual(TODAY)
  })
  it('hides and shows a card; locked ones stay', () => {
    actLayoutHide('water', true)
    actLayoutHide('water', true)
    expect(state.layout.hidden).toEqual(['water'])
    expect(todayModules()).not.toContain('water')
    expect(arrangeModel('today').rows[3]).toMatchObject({id: 'water', hidden: true})
    expect(arrangeModel('today').changed).toBe(true)
    actLayoutHide('timeline', true)
    actLayoutHide('close', true)
    actLayoutHide('overview', true)
    actLayoutHide('bogus', true)
    expect(state.layout.hidden).toEqual(['water'])
    actLayoutHide('water', false)
    expect(todayModules()).toEqual(TODAY)
  })
  it('hides a System page from the switcher', () => {
    actLayoutHide('simulate', true)
    expect(systemPages()).toEqual(['overview', 'gym', 'areas', 'playbook', 'character', 'know'])
  })
  it('resets to the default', () => {
    actLayoutMove('today', 'water', 1)
    actLayoutHide('radar', true)
    actLayoutMove('nav', 'know', -1)
    actLayoutReset()
    expect(state.layout).toEqual(DEFAULT_LAYOUT)
    expect(arrangeModel('system').changed).toBe(false)
  })
  it('a hand-made layout survives a save and reload of the state', () => {
    actLayoutMove('today', 'water', 1)
    actLayoutHide('targets', true)
    const copy = exportState()
    replaceState(copy, {persist: false})
    expect(todayModules()).toEqual(['timeline', 'kpi', 'session', 'water', 'adjust', 'insights', 'close', 'review'])
  })
})
