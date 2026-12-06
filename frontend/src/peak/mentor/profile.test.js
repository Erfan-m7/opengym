import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  SEXES, OBJECTIVES, IDENTITIES, WORK_KINDS, DIETS, CHRONOTYPES, PACES, TRAIN_TIMES, READ_TIMES, EQUIP_OPTS, LEVEL_OPTS, AVOID_OPTS,
  PROFILE_BOUNDS, PROFILE_REQUIRED, MENTOR_BOUNDS,
  isTime, cleanText, profileDefaults, normProfile, profileMissing, profileComplete, bmiOf, profileFromState, mentorDefaults, normMentor,
} from './profile.js'
import { EQUIPS, LEVELS, GOALS } from '../gymrec.js'
import { SLOTS, fresh } from '../store.js'
import { threeWeeks, seed } from '../testing/fixture.js'
import source from './profile.js?raw'

const NOW = new Date(2026, 10, 30, 12, 0, 0)   // Monday

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

const full = (o = {}) => ({
  body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, ...o,
})

describe('the module', () => {
  it('imports util.js and nothing else, so store.js can import it without a cycle', () => {
    const from = [...source.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map(m => m[1])
    expect(from).toEqual(['../util.js'])
    expect(source).not.toMatch(/\bimport\(/)
  })
})

describe('vocabulary', () => {
  it('every option table is [{id, t, sub?}] with unique ids and plain labels', () => {
    for (const table of [SEXES, OBJECTIVES, IDENTITIES, WORK_KINDS, DIETS, CHRONOTYPES, PACES, TRAIN_TIMES, READ_TIMES, EQUIP_OPTS, LEVEL_OPTS, AVOID_OPTS]) {
      expect(table.length).toBeGreaterThan(1)
      expect(new Set(table.map(x => x.id)).size).toBe(table.length)
      for (const x of table) {
        expect(x.id).toMatch(/^[a-z]+$/)
        expect(x.t).toMatch(/^[A-Z]/)
        expect(x.t).not.toMatch(/[<>{}]/)
        if (x.sub !== undefined) expect(typeof x.sub).toBe('string')
      }
    }
  })
  it('has the ids the plan and the layout module use', () => {
    expect(OBJECTIVES.map(x => x.id)).toEqual(['lean', 'muscle', 'strength', 'fitness', 'mind', 'sleep', 'mood', 'social', 'career'])
    expect(IDENTITIES.map(x => x.id)).toEqual(['athlete', 'shredded', 'strong', 'intellectual', 'builder', 'calm', 'social'])
    expect(WORK_KINDS.map(x => x.id)).toEqual(['fixed', 'flexible', 'shift', 'none'])
    expect(CHRONOTYPES.map(x => x.id)).toEqual(['early', 'middle', 'late'])
    expect(PACES.map(x => x.id)).toEqual(['gentle', 'steady', 'hard'])
    expect(TRAIN_TIMES.map(x => x.id)).toEqual(['morning', 'lunch', 'evening'])
    expect(READ_TIMES.map(x => x.id)).toEqual(['morning', 'lunch', 'evening', 'bed'])
    expect(DIETS.map(x => x.id)).toContain('vegan')
  })
  it('equipment, level and movement ids are the ones gymrec and the store use', () => {
    expect(EQUIP_OPTS.map(x => [x.id, x.t])).toEqual(EQUIPS)
    expect(LEVEL_OPTS.map(x => [x.id, x.t])).toEqual(LEVELS)
    expect(AVOID_OPTS.map(x => x.id)).toEqual(SLOTS.map(s => s[0]))
    // the four training objectives are gymrec goals
    for (const id of ['lean', 'muscle', 'strength', 'fitness']) expect(GOALS.map(g => g[0])).toContain(id)
  })
  it('the required answers are the six the planner cannot do without', () => {
    expect(PROFILE_REQUIRED.map(x => x.id)).toEqual(['body.age', 'body.sex', 'body.cm', 'body.kg', 'objectives', 'training.daysPerWeek'])
  })
})

describe('isTime and cleanText', () => {
  it('isTime accepts real clock times only', () => {
    for (const t of ['00:00', '07:30', '23:59']) expect(isTime(t)).toBe(true)
    for (const t of ['24:00', '99:99', '7:30', '07:60', '', null, 730, '07:30:00', 'morning']) expect(isTime(t)).toBe(false)
  })
  it('cleanText keeps strings, drops control characters, collapses space and caps the length', () => {
    expect(cleanText('  Builds\tthings\n\nthat  last \u0000 ', 160)).toBe('Builds things that last')
    expect(cleanText('x'.repeat(500), 160)).toHaveLength(160)
    for (const v of [null, undefined, 5, {}, ['a']]) expect(cleanText(v, 10)).toBe('')
  })
})

describe('profileDefaults', () => {
  it('leaves the required answers empty and every setting at its default', () => {
    expect(profileDefaults()).toEqual({
      v: 1,
      body: {age: null, sex: '', cm: null, kg: null, bf: null},
      objectives: [], identities: [], who: '',
      work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', commute: 30},
      training: {daysPerWeek: null, days: [], minutes: 60, equip: 'gym', level: 'new', at: 'evening', avoid: [], injuries: ''},
      food: {diet: 'any', meals: 4, avoid: ''},
      sleep: {chronotype: 'middle', hours: 8, wake: ''},
      mind: {read: 20, readAt: 'evening', topics: ''},
      pace: 'steady',
    })
    const a = profileDefaults()
    a.work.days.pop()
    expect(profileDefaults().work.days).toHaveLength(5)
  })
  it('is its own normal form', () => {
    expect(normProfile(profileDefaults())).toEqual(profileDefaults())
  })
})

describe('normProfile', () => {
  it('turns garbage into a blank profile without throwing', () => {
    const hostile = {get body() { throw new Error('boom') }}
    for (const v of [null, undefined, 0, 'x', [], [1, 2], () => 1, NaN, {body: 'x', work: 7, training: [], food: null, sleep: 'late', mind: 3}, hostile]) {
      expect(() => normProfile(v)).not.toThrow()
      expect(normProfile(v)).toEqual(profileDefaults())
    }
  })
  it('keeps a valid profile as it is, and is stable from the first pass', () => {
    const p = {
      v: 1,
      body: {age: 31, sex: 'f', cm: 168, kg: 61.5, bf: 24.5},
      objectives: ['muscle', 'mind', 'sleep'], identities: ['strong', 'intellectual'], who: 'Finishes what she starts.',
      work: {kind: 'shift', days: [0, 2, 4, 6], start: '22:00', end: '06:00', commute: 45},
      training: {daysPerWeek: 4, days: [1, 3, 5, 6], minutes: 75, equip: 'dumbbells', level: 'regular', at: '06:15', avoid: ['press', 'hinge'].sort(), injuries: 'Left shoulder'},
      food: {diet: 'vegetarian', meals: 3, avoid: 'peanuts'},
      sleep: {chronotype: 'late', hours: 8.5, wake: '14:00'},
      mind: {read: 45, readAt: 'bed', topics: 'Statistics'},
      pace: 'hard',
    }
    const n = normProfile(p)
    expect(n).toEqual({...p, training: {...p.training, avoid: ['hinge', 'press']}})
    expect(normProfile(JSON.parse(JSON.stringify(n)))).toEqual(n)
  })
  it('required body numbers outside their range are not answers', () => {
    const b = v => normProfile({body: v}).body
    expect(b({age: 12, sex: 'x', cm: 139, kg: 39.9, bf: 2})).toEqual({age: null, sex: '', cm: null, kg: null, bf: null})
    expect(b({age: 91, sex: 'M', cm: 221, kg: 200.1, bf: 61})).toEqual({age: null, sex: '', cm: null, kg: null, bf: null})
    expect(b({age: 13, sex: 'f', cm: 140, kg: 40, bf: 3})).toEqual({age: 13, sex: 'f', cm: 140, kg: 40, bf: 3})
    expect(b({age: 90, sex: 'm', cm: 220, kg: 200, bf: 60})).toEqual({age: 90, sex: 'm', cm: 220, kg: 200, bf: 60})
    // numeric strings from a form, rounding: whole years (down), whole cm, 0.1 kg
    expect(b({age: '22.9', sex: 'm', cm: '180.4', kg: '70.26', bf: '15.55'})).toEqual({age: 22, sex: 'm', cm: 180, kg: 70.3, bf: 15.6})
    expect(b({age: Infinity, cm: NaN, kg: '', bf: true})).toEqual({age: null, sex: '', cm: null, kg: null, bf: null})
  })
  it('drops unknown ids and duplicates, and caps objectives and identities at three', () => {
    const n = normProfile({objectives: ['lean', 'bogus', 'lean', 'mind', 'sleep', 'social', 7, null], identities: ['calm', 'calm', 'wizard', 'social', 'builder', 'strong']})
    expect(n.objectives).toEqual(['lean', 'mind', 'sleep'])
    expect(n.identities).toEqual(['calm', 'social', 'builder'])
    expect(normProfile({objectives: 'lean', identities: {0: 'calm'}})).toMatchObject({objectives: [], identities: []})
    expect(PROFILE_BOUNDS.pick).toBe(3)
  })
  it('bounds work: kind, days, times, commute and the length of the day', () => {
    const w = v => normProfile({work: v}).work
    expect(w({kind: 'remote', days: [5, 1, 1, 9, -1, 2.5, '3'], start: '25:00', end: 'noon', commute: 999})).toEqual({kind: 'fixed', days: [1, 5], start: '09:00', end: '17:00', commute: 180})
    expect(w({kind: 'none', days: [], commute: -5})).toEqual({kind: 'none', days: [], start: '09:00', end: '17:00', commute: 0})
    expect(w({kind: 'flexible', days: 'weekdays', commute: '12.4'})).toMatchObject({kind: 'flexible', days: [1, 2, 3, 4, 5], commute: 12})
    // a night shift is fine; no length, or more than 16 hours, is read as a mistake and becomes 8 hours
    expect(w({start: '22:00', end: '06:00'})).toMatchObject({start: '22:00', end: '06:00'})
    expect(w({start: '08:00', end: '08:00'})).toMatchObject({start: '08:00', end: '16:00'})
    expect(w({start: '06:00', end: '23:30'})).toMatchObject({start: '06:00', end: '14:00'})
    expect(w({start: '06:00', end: '22:00'})).toMatchObject({start: '06:00', end: '22:00'})
  })
  it('bounds training', () => {
    const t = v => normProfile({training: v}).training
    expect(t({daysPerWeek: 9, minutes: 500, equip: 'yacht', level: 'elite', at: 'midnight', avoid: ['push', 'jump', 'push'], days: [7, 6, 6, 0], injuries: 'x'.repeat(999)}))
      .toEqual({daysPerWeek: 6, days: [0, 6], minutes: 120, equip: 'gym', level: 'new', at: 'evening', avoid: ['push'], injuries: 'x'.repeat(300)})
    expect(t({daysPerWeek: 1, minutes: 10})).toMatchObject({daysPerWeek: 2, minutes: 30})
    expect(t({daysPerWeek: '4', minutes: 47, at: '06:30'})).toMatchObject({daysPerWeek: 4, minutes: 45, at: '06:30'})
    expect(t({daysPerWeek: 'many'}).daysPerWeek).toBeNull()
    for (const at of ['morning', 'lunch', 'evening']) expect(t({at}).at).toBe(at)
    expect(t({at: '24:10'}).at).toBe('evening')
  })
  it('bounds food, sleep, mind and pace', () => {
    const n = normProfile({
      food: {diet: 'carnivore', meals: 9, avoid: 7}, sleep: {chronotype: 'owl', hours: 4, wake: '7am'},
      mind: {read: 500, readAt: 'night', topics: ' ' + 'a'.repeat(300)}, pace: 'brutal',
    })
    expect(n.food).toEqual({diet: 'any', meals: 5, avoid: ''})
    expect(n.sleep).toEqual({chronotype: 'middle', hours: 7, wake: ''})
    expect(n.mind).toEqual({read: 120, readAt: 'evening', topics: 'a'.repeat(200)})
    expect(n.pace).toBe('steady')
    const m = normProfile({food: {diet: 'halal', meals: 1}, sleep: {chronotype: 'early', hours: 12, wake: '05:45'}, mind: {read: -3, readAt: 'bed'}, pace: 'gentle'})
    expect(m.food).toMatchObject({diet: 'halal', meals: 2})
    expect(m.sleep).toEqual({chronotype: 'early', hours: 9.5, wake: '05:45'})
    expect(m.mind).toMatchObject({read: 0, readAt: 'bed'})
    expect(m.pace).toBe('gentle')
    expect(normProfile({sleep: {hours: 7.7}, mind: {read: 23}})).toMatchObject({sleep: {hours: 7.5}, mind: {read: 25}})
  })
  it('caps and cleans the who-statement', () => {
    expect(normProfile({who: '  Lean\nand   well read  '}).who).toBe('Lean and well read')
    expect(normProfile({who: 'w'.repeat(400)}).who).toHaveLength(160)
    expect(normProfile({who: {toString: () => 'x'}}).who).toBe('')
  })
  it('ignores keys it does not know', () => {
    const n = normProfile({...full(), __proto__: {evil: 1}, extra: 'x', body: {age: 22, sex: 'm', cm: 180, kg: 70, password: 'x'}})
    expect(Object.keys(n)).toEqual(Object.keys(profileDefaults()))
    expect(Object.keys(n.body)).toEqual(['age', 'sex', 'cm', 'kg', 'bf'])
  })
})

describe('profileMissing and profileComplete', () => {
  it('lists every required answer for a blank profile', () => {
    expect(profileMissing(profileDefaults())).toEqual(['body.age', 'body.sex', 'body.cm', 'body.kg', 'objectives', 'training.daysPerWeek'])
    expect(profileMissing(null)).toHaveLength(6)
    expect(profileComplete(null)).toBe(false)
  })
  it('lists only what is still empty', () => {
    expect(profileMissing(full())).toEqual([])
    expect(profileComplete(full())).toBe(true)
    expect(profileMissing(full({objectives: []}))).toEqual(['objectives'])
    expect(profileMissing(full({body: {age: 22, sex: 'm', cm: 180}}))).toEqual(['body.kg'])
    expect(profileMissing(full({body: {age: 9, sex: '', cm: 180, kg: 70}, training: {}}))).toEqual(['body.age', 'body.sex', 'training.daysPerWeek'])
    expect(profileComplete(full({objectives: ['nope']}))).toBe(false)
  })
  it('bmiOf', () => {
    expect(bmiOf(full())).toBeCloseTo(21.6, 1)
    expect(bmiOf({body: {kg: 54, cm: 175}})).toBeCloseTo(17.63, 2)
    expect(bmiOf({body: {kg: 70}})).toBeNull()
    expect(bmiOf(null)).toBeNull()
  })
})

describe('profileFromState', () => {
  it('takes nothing but logged weight from a state that was never set up', () => {
    expect(profileFromState(fresh())).toEqual(profileDefaults())
    const s = fresh()
    s.w['2026-11-29'] = 81.24
    expect(profileFromState(s).body).toEqual({age: null, sex: '', cm: null, kg: 81.2, bf: null})
    for (const v of [null, undefined, 'x', 5, []]) expect(profileFromState(v)).toEqual(profileDefaults())
  })
  it('seeds weight, height, sleep, training and objectives from the three-week fixture', () => {
    const p = profileFromState(seed(threeWeeks()), {now: NOW})
    expect(p.body).toEqual({age: null, sex: '', cm: 180, kg: 70.9, bf: null})      // the 7-day average, as nums() uses
    expect(p.sleep).toEqual({chronotype: 'middle', hours: 8, wake: '07:00'})      // 23:00 to 07:00
    expect(p.training).toMatchObject({daysPerWeek: 3, days: [1, 3, 5], at: '17:30', equip: 'gym', level: 'new'})
    expect(p.objectives).toEqual(['strength', 'sleep'])                           // "Bench 60 kg for 8 by March"; the sleep area
    expect(profileMissing(p)).toEqual(['body.age', 'body.sex'])
  })
  it('reads the Gym choices, the who-statement and the areas', () => {
    const raw = threeWeeks()
    raw.gym = {goal: 'lean', equip: 'home', level: 'regular'}
    raw.char = {who: 'Shows up.', trainAt: '06:30', trainDays: [1, 2, 4, 5]}
    raw.areas = ['focus', 'people', 'mood', 'train']
    raw.profile = {kg: 82, cm: 175, bed: '22:15', wake: '06:00'}
    raw.w = {}
    const p = profileFromState(seed(raw), {now: NOW})
    expect(p.body.kg).toBe(82)
    expect(p.sleep).toMatchObject({wake: '06:00', hours: 8})                       // 7 h 45 on the half-hour grid
    expect(p.training).toMatchObject({daysPerWeek: 4, days: [1, 2, 4, 5], at: '06:30', equip: 'home', level: 'regular'})
    expect(p.who).toBe('Shows up.')
    expect(p.objectives).toEqual(['lean', 'mind', 'social'])
  })
  it('keeps the count but not the days when there are too few or too many of them', () => {
    const raw = threeWeeks()
    raw.char = {trainDays: [0, 1, 2, 3, 4, 5, 6]}
    expect(profileFromState(seed(raw), {now: NOW}).training).toMatchObject({daysPerWeek: 6, days: []})
    raw.char = {trainDays: [3]}
    expect(profileFromState(seed(raw), {now: NOW}).training).toMatchObject({daysPerWeek: 2, days: []})
  })
})

describe('normMentor', () => {
  const plan = {v: 1, built: '2026-11-30', food: {kcal: 2030}}
  it('gives the empty shape for anything that is not one', () => {
    expect(mentorDefaults()).toEqual({profile: null, plan: null, proposals: [], chat: [], weekly: ''})
    for (const v of [null, undefined, 'x', 4, [], {profile: 'x', plan: [1], proposals: 'x', chat: {}, weekly: 20261130}]) expect(normMentor(v)).toEqual(mentorDefaults())
  })
  it('normalizes the profile and keeps a version-1 plan', () => {
    const m = normMentor({profile: {body: {age: 22, sex: 'm', cm: 180, kg: 70, x: 1}, objectives: ['lean', 'nope']}, plan, weekly: '2026-11-30'})
    expect(m.profile).toEqual(normProfile({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean']}))
    expect(m.plan).toEqual(plan)
    expect(m.weekly).toBe('2026-11-30')
    expect(normMentor({plan: {v: 2}}).plan).toBeNull()
    expect(normMentor({plan: {v: 1, why: {x: 'y'.repeat(MENTOR_BOUNDS.plan)}}}).plan).toBeNull()
    expect(normMentor({weekly: 'Monday'}).weekly).toBe('')
  })
  it('bounds proposals: well-formed only, sources and statuses from the contract, the newest 60', () => {
    const ok = {id: 'p1', at: 1796000000000, source: 'weekly', title: 'Eat 120 kcal less', why: 'Flat two weeks.', changes: [{path: 'food.kcal', to: 1910}], status: 'accepted', before: [{path: 'food.kcal', from: 2030}]}
    const m = normMentor({proposals: [
      ok,
      {id: 'p2', at: '2026-11-30T10:00:00Z', source: 'claude', title: 5, why: 'w'.repeat(900), changes: [{path: 'train.cardio', to: null}, {path: 7, to: 1}, {path: 'x', to: 'y'.repeat(7000)}, null, {path: 'no-to'}], status: 'maybe', extra: 1},
      {id: '', changes: [{path: 'food.kcal', to: 1}]}, {id: 'p4'}, {id: 'p5', changes: []}, null, 'x',
    ]})
    expect(m.proposals).toEqual([
      ok,
      {id: 'p2', at: '2026-11-30T10:00:00Z', source: 'mentor', title: '', why: 'w'.repeat(400), changes: [{path: 'train.cardio', to: null}], status: 'open'},
    ])
    const many = Array.from({length: 80}, (_, i) => ({id: 'p' + i, changes: [{path: 'food.kcal', to: 2000 + i}]}))
    const n = normMentor({proposals: many}).proposals
    expect(n).toHaveLength(60)
    expect(n[0].id).toBe('p20')
    expect(n[59]).toEqual({id: 'p79', at: 0, source: 'mentor', title: '', why: '', changes: [{path: 'food.kcal', to: 2079}], status: 'open'})
  })
  it('keeps the last 30 chat turns, bounded', () => {
    const chat = Array.from({length: 40}, (_, i) => ({role: i % 2 ? 'mentor' : 'you', text: 't' + i, at: i}))
    const m = normMentor({chat: chat.concat({role: 'system', text: 'x'}, {role: 'you'}, null, {role: 'mentor', text: 'z'.repeat(9000), at: 'now', proposals: ['p1', 7, '', null, {}], junk: 1})})
    expect(m.chat).toHaveLength(30)
    expect(m.chat[0]).toEqual({role: 'mentor', text: 't11', at: 11})
    expect(m.chat[29]).toEqual({role: 'mentor', text: 'z'.repeat(4000), at: 'now', proposals: ['p1', '7']})
  })
  it('is stable on its own output', () => {
    const m = normMentor({profile: full(), plan, proposals: [{id: 'a', changes: [{path: 'food.kcal', to: 2000}]}], chat: [{role: 'you', text: 'why 2,030?', at: 5}], weekly: '2026-11-23'})
    expect(normMentor(JSON.parse(JSON.stringify(m)))).toEqual(m)
  })
})
