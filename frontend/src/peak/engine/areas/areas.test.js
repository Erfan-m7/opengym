import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { AREAS, GROUPS, AREA_IDS, CORE_IDS, area, areasIn, registerArea, onArea } from './index.js'
import { LIFE, AREA, FIELDS, nums } from '../../core.js'
import * as store from '../../store.js'
import { dayPlan } from '../../char.js'
import { buildConfig } from '../config.js'
import { normProfile } from '../person.js'
import { KINDS } from '../schedule.js'
import { seed, threeWeeks, startEngine, PERSON } from '../../testing/fixture.js'

const NOW = new Date(2026, 10, 30, 12)        // a Monday
const P = normProfile(PERSON)
const cfg = (o = {}) => buildConfig(normProfile({...PERSON, ...o}), {now: NOW})
const FACES = ['model', 'defaults', 'blocks', 'steps', 'simulate', 'review']

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('the registry', () => {
  it('holds the eighteen areas in six groups, in order', () => {
    expect(AREA_IDS).toEqual(['sleep', 'train', 'fuel', 'health', 'looks', 'focus', 'mood', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'people', 'community', 'direction', 'leisure', 'limits'])
    expect(AREAS.map(a => a.id)).toEqual(AREA_IDS)
    expect(GROUPS.map(g => g.id)).toEqual(['body', 'mind', 'edge', 'work', 'people', 'self'])
    expect(GROUPS.map(g => areasIn(g.id).map(a => a.id))).toEqual([
      ['sleep', 'train', 'fuel', 'health', 'looks'], ['focus', 'mood'], ['learning', 'comms', 'ai'],
      ['career', 'money', 'home'], ['people', 'community'], ['direction', 'leisure', 'limits'],
    ])
    expect(area('looks').t).toBe('Presentation')
    expect(area('nope')).toBeNull()
    expect(area('toString')).toBeNull()
  })
  it('the core eight are the LIFE areas, and say so', () => {
    expect(CORE_IDS.slice().sort()).toEqual(store.AREA_IDS.slice().sort())
    expect(AREAS.filter(a => a.core).map(a => a.id)).toEqual(CORE_IDS)
    for (const id of CORE_IDS) expect(area(id).built).toBe(true)
  })
  it('every area has every face, a title, a one-line sub and its limits as text', () => {
    for (const a of AREAS) {
      for (const f of FACES) expect(typeof a[f], `${a.id}.${f}`).toBe('function')
      expect(Array.isArray(a.fields)).toBe(true)
      expect(Array.isArray(a.plays)).toBe(true)
      expect(a.paths && typeof a.paths).toBe('object')
      expect(a.t).toMatch(/^[A-Z]/)
      expect(a.sub.length).toBeGreaterThan(10)
      expect(a.limits).toMatch(/\.$/)
      expect(a.limits).not.toMatch(/[<>!]|undefined/)
      expect(GROUPS.map(g => g.id)).toContain(a.group)
      expect(a.simulate(cfg(), {})).toEqual({flags: []})
      expect(a.review(cfg(), {})).toEqual([])
    }
  })
  it('the ten newer areas are written against the interface: off by default, every face in shape', () => {
    const newer = AREAS.filter(a => !a.core)
    expect(newer.map(a => a.id)).toEqual(['health', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'community', 'direction', 'leisure'])
    const c = cfg(), playIds = new Set()
    for (const a of newer) {
      expect(a.built, a.id).toBe(true)
      expect(a.defaults(P).on).toBe(false)
      expect(c.areas[a.id].on).toBe(false)
      for (const k of Object.keys(a.defaults(P))) if (k !== 'on') expect(a.paths, `${a.id}.${k}`).toHaveProperty(k)   // each value is a registered path
      for (const r of a.model(P)) expect(r).toMatchObject({id: expect.any(String), t: expect.any(String), kind: expect.any(String)})
      expect(a.model(P).map(r => r.id)).toEqual(Object.keys(a.modelDefs))                // the model face is its modelDefs
      for (let d = 0; d < 7; d++) expect(Array.isArray(a.blocks(c, d, P, {}))).toBe(true)   // off, it may still hold its time (work hours)
      for (const f of a.fields) expect(FIELDS[f], `${a.id}: ${f}`).toBeTruthy()           // every field it logs exists
      for (const f of Object.keys(a.fieldDefs)) expect(a.fields).toContain(f)
      for (const p of a.plays) {
        expect(p.area).toBe(a.id)
        expect(p.id.startsWith(a.id + '-'), p.id).toBe(true)
        expect(playIds.has(p.id)).toBe(false)
        playIds.add(p.id)
      }
    }
    expect(area('health').limits).toMatch(/organises care and never gives it/)
    expect(area('money').limits).toMatch(/No investment, tax, debt or product advice/)
  })
  it('registerArea fills an area in place; id, group and core cannot be changed', () => {
    const before = area('leisure'), seen = []
    const was = before.built
    onArea(a => { if (a.id === 'leisure') seen.push(a.built) })
    expect(seen).toEqual([was])                                      // replayed for what is registered already
    const r = registerArea({id: 'leisure', group: 'body', core: true, plays: [{id: 'walk'}]})
    expect(r).toBe(before)
    expect(area('leisure')).toMatchObject({group: 'self', core: false, built: true, plays: [{id: 'walk'}]})
    expect(AREAS[16]).toBe(before)
    expect(seen).toEqual([was, true])
    expect(registerArea({id: 'unknown'})).toBeNull()
    expect(registerArea(null)).toBeNull()
    registerArea({id: 'leisure', built: false, plays: []})
    expect(area('leisure').built).toBe(false)
  })
})

describe('the eight wrappers', () => {
  it('delegate to the LIFE entries: the entry itself, its goals, its fields', () => {
    for (const id of CORE_IDS) {
      const a = area(id)
      expect(a.life()).toBe(AREA[id])
      expect(a.goals()).toBe(AREA[id].goals)
      expect(a.fields).toEqual(AREA[id].fields)
      for (const f of a.fields) expect(FIELDS).toHaveProperty(f)
    }
    expect(LIFE.map(a => a.id).sort()).toEqual(CORE_IDS.slice().sort())
  })
  it('coach() returns the area’s own insights for a day', () => {
    seed(threeWeeks())
    for (const id of CORE_IDS) expect(area(id).coach('2026-11-30')).toEqual(AREA[id].rules('2026-11-30', nums()))
    expect(area('sleep').coach('2026-11-30').length).toBeGreaterThan(0)
  })
  it('steps() are the day plan’s steps that belong to the area', () => {
    startEngine()
    const day = '2026-11-30', items = dayPlan(nums(), day).items
    expect(area('sleep').steps(null, day).map(s => [s.id, s.at])).toEqual([['wake', '07:30'], ['wind', '22:30'], ['phone', '23:00'], ['bed', '23:30']])
    expect(area('train').steps(null, day)).toEqual([{id: 'train', at: '18:00', label: 'Train', do: 'Your session is below. Stop 1 to 2 reps short of failure.', why: expect.stringContaining('Progressive overload')}])
    expect(area('fuel').steps(null, day).map(s => s.id)).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
    let n = 0
    for (const id of CORE_IDS) n += area(id).steps(null, day).length
    expect(n).toBe(items.length)                                     // every step of the day belongs to one core area
  })
  it('model() lists what the engine knows about the person in that area', () => {
    expect(area('sleep').model(P).map(f => [f.id, f.value])).toEqual([['sleep.hours', 8], ['sleep.chronotype', 'middle'], ['sleep.wake', '']])
    expect(area('train').model(P).find(f => f.id === 'training.daysPerWeek').value).toBe(3)
    expect(area('fuel').model(P).find(f => f.id === 'food.meals').value).toBe(4)
    for (const id of CORE_IDS) for (const f of area(id).model(P)) expect(f).toEqual({id: expect.any(String), t: expect.any(String), kind: expect.any(String), value: expect.anything()})
  })

  describe('blocks(def, dow)', () => {
    const c = cfg()                                                  // wake 07:30, bed 23:30, train Mon Wed Fri 18:00, 4 meals, focus 09:15
    it('sleep: the night, bed to wake', () => {
      for (let d = 0; d < 7; d++) expect(area('sleep').blocks(c, d, P, {day: '2026-11-30'})).toEqual([{id: 'sleep', kind: 'sleep', t: 'Sleep', at: '23:30', minutes: 480}])
      expect(area('sleep').blocks({}, 1, P, {})).toEqual([])
    })
    it('sleep: a running trade shortens the night by moving bed later, until its date', () => {
      const t = cfg()
      t.sleep.trade = {hours: 6.5, until: '2026-12-07', play: 'Portfolio', why: ''}
      expect(area('sleep').blocks(t, 1, P, {day: '2026-12-07'})).toEqual([{id: 'sleep', kind: 'sleep', t: 'Sleep (trade running)', at: '01:00', minutes: 390}])
      expect(area('sleep').blocks(t, 2, P, {day: '2026-12-08'})).toEqual([{id: 'sleep', kind: 'sleep', t: 'Sleep', at: '23:30', minutes: 480}])
      expect(area('sleep').blocks(t, 1, P, {})[0].minutes).toBe(390)   // no date given: today, 30 November
    })
    it('train: the session on its days; cardio as time to find on the first days without one', () => {
      expect(c.train.cardio).toEqual({perWeek: 2, minutes: 30, kind: 'steady'})
      expect(area('train').blocks(c, 1, P, {})).toEqual([{id: 'train', kind: 'train', t: 'Train', at: '18:00', minutes: 60}])
      expect(area('train').blocks(c, 2, P, {})).toEqual([{id: 'cardio', kind: 'train', t: 'Cardio', at: null, minutes: 30}])
      expect(area('train').blocks(c, 4, P, {})).toEqual([{id: 'cardio', kind: 'train', t: 'Cardio', at: null, minutes: 30}])
      expect(area('train').blocks(c, 6, P, {})).toEqual([])
      expect(area('train').blocks(c, 0, P, {})).toEqual([])
      expect(area('train').blocks(cfg({objectives: ['strength']}), 2, P, {})).toEqual([])          // no cardio planned
    })
    it('fuel: food.meals meals, clear of training, the focus blocks and reading', () => {
      const at = (cf, d) => area('fuel').blocks(cf, d, P, {}).map(b => [b.id, b.at, b.minutes])
      expect(at(c, 1)).toEqual([['breakfast', '08:00', 20], ['lunch', '13:00', 30], ['snack', '16:00', 15], ['dinner', '19:00', 30]])
      expect(at(cfg({food: {meals: 2}}), 1)).toEqual([['lunch', '13:00', 30], ['dinner', '19:00', 30]])
      expect(at(cfg({food: {meals: 3}}), 2)).toEqual([['breakfast', '08:00', 20], ['lunch', '13:00', 30], ['dinner', '19:00', 30]])
      // five meals with no job: two focus blocks (09:30 and 11:15); the mid-morning meal waits for the first to end
      const free = cfg({food: {meals: 5}, work: {kind: 'none'}, objectives: ['mind', 'strength']})
      expect(free.day.focus).toEqual([{at: '09:30', minutes: 90}, {at: '11:15', minutes: 90}])
      expect(at(free, 2)).toEqual([['breakfast', '08:00', 20], ['snack2', '11:00', 15], ['lunch', '13:00', 30], ['snack', '16:00', 15], ['dinner', '19:00', 30]])
      // a 90-minute session from 18:00: dinner moves to 15 minutes after it
      expect(at(cfg({training: {daysPerWeek: 3, minutes: 90}}), 1)[3]).toEqual(['dinner', '19:45', 30])
      // a morning session: breakfast 15 minutes after it ends
      const early = cfg({training: {daysPerWeek: 3, at: 'morning'}})
      expect(early.train.at).toBe('06:45')
      expect(at(early, 1)[0]).toEqual(['breakfast', '08:00', 20])
      expect(at(early, 2)[0]).toEqual(['breakfast', '06:45', 20])
      for (const b of area('fuel').blocks(c, 1, P, {})) expect(b.kind).toBe('meal')
    })
    it('focus: the planned blocks, on work days when there is work', () => {
      expect(area('focus').blocks(c, 1, P, {})).toEqual([{id: 'focus', kind: 'focus', t: 'Focus block', at: '09:15', minutes: 90}])
      expect(area('focus').blocks(c, 6, P, {})).toEqual([])
      const free = cfg({work: {kind: 'none'}, objectives: ['mind']})
      expect(area('focus').blocks(free, 0, P, {}).map(b => [b.id, b.t, b.at])).toEqual([['focus', 'Focus block', '09:30'], ['focus2', 'Second focus block', '11:15']])
    })
    it('looks and people: their step, only while the area is on', () => {
      expect(area('looks').blocks(c, 1, P, {})).toEqual([])
      expect(area('people').blocks(c, 1, P, {})).toEqual([])
      const on = cfg()
      on.areas.looks.on = true
      on.areas.people.on = true
      expect(area('looks').blocks(on, 1, P, {})).toEqual([{id: 'skin', kind: 'routine', t: 'Cleanse, moisturise, SPF', at: '07:50', minutes: 5}])
      expect(area('people').blocks(on, 1, P, {})).toEqual([{id: 'social', kind: 'step', t: 'Reach out', at: '17:30', minutes: 15}])
    })
    it('mood and limits claim no time', () => {
      for (let d = 0; d < 7; d++) {
        expect(area('mood').blocks(c, d, P, {})).toEqual([])
        expect(area('limits').blocks(c, d, P, {})).toEqual([])
      }
    })
    it('every block is well formed, for every area and weekday', () => {
      const all = cfg()
      for (const id of CORE_IDS) all.areas[id].on = true
      for (const a of AREAS) for (let d = 0; d < 7; d++) for (const b of a.blocks(all, d, P, {day: '2026-11-30'})) {
        expect(KINDS).toContain(b.kind)
        expect(b.id).toMatch(/^[a-z][a-z0-9]*$/)
        expect(b.at === null || /^\d\d:\d\d$/.test(b.at)).toBe(true)
        expect(b.minutes).toBeGreaterThan(0)
        expect(b.minutes).toBeLessThanOrEqual(600)
      }
    })
  })
})
