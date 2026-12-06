// The area framework: what an area declares as data reaches the app with no further wiring.
// Signals (fieldDefs → FIELDS, the check-in, the log), the person model (modelDefs → person.areas),
// steps on Today's timeline and ticking them (done), the week scorecard.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  area, AREA_FIELDS, FIELD_AREA, CORE_FIELD_IDS, STEP_DONE, known, modelRows, normAnswers, cleanField, cleanModelDef,
  shownFields, stepArea, areasOnIn, playById, playsOf, registerArea,
} from './index.js'
import { state, ui, FIELDS, areaFieldIds, normalize, exportState, replaceState, L, setL, nums, ciFields, ciCount, ciStep, ciSet, liveAreas, extraFields, key, addDays } from '../../core.js'
import { dayPlan } from '../../char.js'
import { doStep, stepState, dayScore } from '../../run.js'
import { vWeekModel, areaDay } from '../../week.js'
import { normProfile, profileDefaults, normEngine } from '../person.js'
import { setPerson, person, edit, config, isLive } from '../commands.js'
import { PATHS, buildConfig } from '../config.js'
import { weekBudget } from '../schedule.js'
import { seed, threeWeeks, startEngine, PERSON } from '../../testing/fixture.js'
import { registerFake } from '../../testing/fakearea.js'

const NOW = new Date(2026, 10, 30, 12)        // a Monday
const K = '2026-11-30', SAT = '2026-12-05'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  registerFake('leisure')
  ui.allf = false
})
afterEach(() => { vi.useRealTimers() })

const live = () => { startEngine(); expect(edit('areas.leisure.on', true).ok).toBe(true) }

describe('signals: fields an area declares', () => {
  it('join the field table: FIELDS[id] finds them, the table’s own keys stay the core eighteen', () => {
    expect(Object.keys(FIELDS)).toHaveLength(18)
    expect(Object.keys(FIELDS).sort()).toEqual(CORE_FIELD_IDS.slice().sort())
    expect(FIELDS.fun).toEqual({t: 'Did the hobby', o: [[1, 'Yes'], [0, 'No']]})
    expect(FIELDS.rested).toEqual({t: 'Minutes of real rest', step: 5, unit: 'minute', max: 60})
    expect(areaFieldIds()).toEqual(expect.arrayContaining(['fun', 'rested']))
    expect(FIELD_AREA.fun).toBe('leisure')
    expect(area('leisure').fieldDefs).toEqual({fun: FIELDS.fun, rested: FIELDS.rested})
  })
  it('a clash with a core field, a bad id or a field with one option is ignored', () => {
    expect(FIELDS.mood.t).toBe('Mood')
    expect(AREA_FIELDS.mood).toBeUndefined()
    expect(AREA_FIELDS['Bad Id']).toBeUndefined()
    expect(AREA_FIELDS.one).toBeUndefined()
    // a field another area already declared stays with that area
    registerArea({id: 'home', fieldDefs: {fun: {t: 'Stolen', o: [[1, 'a'], [2, 'b']]}}})
    expect(FIELDS.fun.t).toBe('Did the hobby')
    expect(FIELD_AREA.fun).toBe('leisure')
  })
  it('cleanField bounds a definition: labels, options, steppers, multi', () => {
    expect(cleanField({t: 'x'.repeat(60), o: [[1, 'y'.repeat(40)], [0, 'No']]})).toEqual({t: 'x'.repeat(40), o: [[1, 'y'.repeat(24)], [0, 'No']]})
    expect(cleanField({t: 'Pages', step: 1, unit: 'page'})).toEqual({t: 'Pages', step: 1, unit: 'page'})
    expect(cleanField({t: 'Pages', step: 500, max: 5000})).toEqual({t: 'Pages', step: 1, unit: 'time'})
    expect(cleanField({t: 'Which', multi: 1, o: [[0, 'None'], [1, 'A'], [2, 'B']]})).toEqual({t: 'Which', multi: 1, o: [[0, 'None'], [1, 'A'], [2, 'B']]})
    expect(cleanField({t: 'Which', multi: 1, o: [['a', 'A'], ['b', 'B']]})).toBeNull()
    for (const bad of [null, {}, {t: 'x'}, {t: 'x', o: [[1, 'a'], [1, 'b']]}, {t: 'x', o: [[-1, 'a'], [200, 'b']]}, {o: [[1, 'a'], [2, 'b']]}]) expect(cleanField(bad)).toBeNull()
    expect(cleanField({t: 'x', o: Array.from({length: 9}, (_, i) => [i, 'o' + i])}).o).toHaveLength(6)
  })
  it('are asked in the check-in while the area is on and the engine live, and not otherwise', () => {
    seed(threeWeeks())
    expect(ciFields()).not.toContain('fun')
    expect(extraFields()).toEqual([])
    startEngine()
    expect(liveAreas()).toEqual([])
    expect(ciFields()).not.toContain('fun')
    const before = ciFields()
    edit('areas.leisure.on', true)
    expect(liveAreas().map(a => a.id)).toEqual(['leisure'])
    expect(ciFields()).toEqual(before.concat(['fun', 'rested']))
    expect(ciCount(K).n).toBe(before.filter(f => f !== 'water').length + 2 + 1)
    ui.allf = true
    expect(ciFields()).toEqual(Object.keys(FIELDS).concat(['fun', 'rested']))
    ui.allf = false
    edit('areas.leisure.on', false)
    expect(ciFields()).toEqual(before)
  })
  it('a weekly field leaves the check-in for six days once answered', () => {
    live()
    expect(ciFields()).toContain('rested')
    setL(key(addDays(NOW, -3)), 'rested', 20)
    expect(ciFields()).not.toContain('rested')
    expect(ciFields()).toContain('fun')
    setL(key(addDays(NOW, -3)), 'rested', undefined)
    setL(key(addDays(NOW, -7)), 'rested', 20)
    expect(ciFields()).toContain('rested')
    setL(K, 'rested', 10)                       // today's own answer stays on show
    expect(ciFields()).toContain('rested')
  })
  it('are stored in the day’s log, survive normalize() and a round trip, and step in their own unit', () => {
    live()
    ciSet('fun', K, 1)
    ciStep('rested', K, 1)
    ciStep('rested', K, 1)
    expect(L(K)).toMatchObject({fun: 1, rested: 10})
    for (let i = 0; i < 20; i++) ciStep('rested', K, 1)
    expect(L(K).rested).toBe(60)                // the field's own top
    ciStep('drinks', K, 1)
    expect(L(K).drinks).toBe(1)                 // a core stepper is as it was: 1, then up to 30
    const round = normalize(JSON.parse(JSON.stringify(exportState())))
    expect(round.log[K]).toMatchObject({fun: 1, rested: 60})
    replaceState(JSON.parse(JSON.stringify(exportState())), {persist: false})
    expect(L(K).fun).toBe(1)
    expect(isLive()).toBe(true)
    expect(ciFields()).toContain('fun')
  })
  it('are pruned with the day they belong to, like every other field', () => {
    live()
    const old = key(addDays(NOW, -401))
    setL(old, 'fun', 1)
    setL(K, 'fun', 1)
    edit('areas.leisure.minutes', 45)           // any save() prunes
    expect(state.log[old]).toBeUndefined()
    expect(L(K).fun).toBe(1)
  })
})

describe('the model: what an area needs to know about the person', () => {
  it('modelDefs are cleaned at registration; an unknown kind is dropped', () => {
    const d = area('leisure').modelDefs
    expect(Object.keys(d)).toEqual(['hobby', 'hours', 'budget', 'when', 'at', 'solo', 'kit'])
    expect(d.hours).toEqual({t: 'Hours a week', kind: 'number', hint: 'What you can give it.', unit: 'hours', min: 0, max: 20, step: .5, def: 2})
    expect(d.budget).toEqual({t: 'Budget a month', kind: 'money', min: 0, max: 10000000, def: null})
    expect(d.when.options).toEqual([{id: 'am', t: 'Morning'}, {id: 'pm', t: 'Evening', sub: 'After work'}])
    expect(d.kit).toEqual({t: 'What you need', kind: 'list', maxLen: 10, max: 3, def: []})
    expect(cleanModelDef({t: 'x', kind: 'choice', options: [{id: 'a', t: 'A'}]})).toBeNull()
    expect(cleanModelDef({t: 'x', kind: 'text', maxLen: 9000, def: 'hello'})).toEqual({t: 'x', kind: 'text', maxLen: 400, def: 'hello'})
    expect(cleanModelDef({kind: 'bool'})).toBeNull()
  })
  it('the model face is made from them: one row per field, defaults until answered', () => {
    const rows = area('leisure').model(normProfile(PERSON))
    expect(rows.map(r => [r.id, r.kind, r.value, r.answered])).toEqual([
      ['hobby', 'text', '', false], ['hours', 'number', 2, false], ['budget', 'money', null, false], ['when', 'choice', 'pm', false],
      ['at', 'time', '', false], ['solo', 'bool', false, false], ['kit', 'list', [], false],
    ])
    expect(rows[1]).toMatchObject({t: 'Hours a week', unit: 'hours', hint: 'What you can give it.', min: 0, max: 20, step: .5})
    expect(rows[3].options).toHaveLength(2)
    expect(modelRows('nope', {})).toEqual([])
  })
  it('normPerson bounds person.areas from each area’s own table, answers only', () => {
    expect(profileDefaults().areas).toBeUndefined()
    expect(normProfile(PERSON).areas).toBeUndefined()            // absent until there is an answer
    const p = normProfile({...PERSON, areas: {
      leisure: {hobby: '  Chess <b>club</b> on Thursdays  ', hours: 99, budget: '120.456', when: 'noon', at: '25:00', solo: 'yes', kit: ['board', 'board', 'a very long name', '', 'clock', 'book'], bad: 1, extra: 2},
      nope: {x: 1},
    }})
    expect(p.areas).toEqual({leisure: {hobby: 'Chess <b>club</b> on', hours: 20, budget: 120.46, kit: ['board', 'a very lon', 'clock']}})
    expect(normProfile({...PERSON, areas: {leisure: {hours: -3, solo: true, when: 'am', at: '07:30', budget: -5}}}).areas.leisure).toEqual({hours: 0, budget: 0, when: 'am', at: '07:30', solo: true})
    expect(normProfile({...PERSON, areas: {leisure: {hours: 1.3}}}).areas.leisure).toEqual({hours: 1.5})   // on its step
    for (const bad of [null, 5, 'x', [], {leisure: null}, {leisure: []}, {leisure: {hours: 'abc', hobby: 7}}]) expect(normProfile({...PERSON, areas: bad}).areas).toBeUndefined()
    expect(normAnswers('leisure', {hours: null})).toEqual({})
  })
  it('known() reads an area’s answers over its defaults', () => {
    expect(known(normProfile(PERSON), 'leisure')).toEqual({hobby: '', hours: 2, budget: null, when: 'pm', at: '', solo: false, kit: []})
    expect(known({areas: {leisure: {hours: 5, kit: ['a']}}}, 'leisure')).toMatchObject({hours: 5, kit: ['a'], when: 'pm'})
    expect(known(null, 'leisure').hours).toBe(2)
    expect(known({}, 'nope')).toEqual({})
  })
  it('setPerson merges per area and per field; null clears an answer; it survives normalize()', () => {
    seed(threeWeeks())
    setPerson(PERSON)
    expect(setPerson({areas: {leisure: {hobby: 'Chess'}}}).ok).toBe(true)
    setPerson({areas: {leisure: {hours: 4}}})
    expect(person().areas).toEqual({leisure: {hobby: 'Chess', hours: 4}})
    setPerson({areas: {leisure: {hobby: null}}})
    expect(person().areas).toEqual({leisure: {hours: 4}})
    expect(person().body.kg).toBe(70)
    const round = normalize(JSON.parse(JSON.stringify(exportState())))
    expect(round.engine.person.areas).toEqual({leisure: {hours: 4}})
    setPerson({areas: {leisure: {hours: null}}})
    expect(person().areas).toBeUndefined()
  })
  it('answers of an area whose table is not registered yet are kept as bounded plain data', () => {
    registerArea({id: 'home', modelDefs: {}})
    const e = normEngine({person: {...PERSON, areas: {home: {rooms: 3, who: 'x'.repeat(900), tags: ['a', 5, 'b'], deep: {a: 1}, 'bad key': 1, ok: true}}}})
    expect(e.person.areas.home).toEqual({rooms: 3, who: 'x'.repeat(400), tags: ['a', 'b'], ok: true})
    registerArea({id: 'home', modelDefs: {rooms: {t: 'Rooms', kind: 'number', min: 1, max: 9, def: null}}})
    expect(normProfile(e.person).areas.home).toEqual({rooms: 3})   // checked against the real table on the next read
  })
  it('its definition values join the schema, with a reason each', () => {
    expect(PATHS['areas.leisure.minutes']).toMatchObject({label: 'Hobby block', group: 'areas', area: 'leisure'})
    const c = buildConfig(normProfile(PERSON), {now: NOW})
    expect(c.areas.leisure).toEqual({on: false, minutes: 30, day: 6, note: ''})
    expect(c.why['areas.leisure.minutes']).toBe('Half an hour to start.')
    expect(c.why['areas.leisure.day']).toBe('Hobby day: a starting value. Change it on the area’s page or through the Mentor.')
  })
})

describe('steps: an area on Today’s timeline', () => {
  it('appear when the area is on and the engine live, as timeline items, and only then', () => {
    seed(threeWeeks())
    expect(dayPlan(nums(), K).items.some(x => x.area === 'leisure')).toBe(false)
    startEngine()
    const base = dayPlan(nums(), K).items
    expect(base.some(x => x.area === 'leisure')).toBe(false)
    edit('areas.leisure.on', true)
    const p = dayPlan(nums(), K), mine = p.items.filter(x => x.area === 'leisure')
    expect(mine).toEqual([
      {m: 900, id: 'leisure-hobby', label: 'Hobby block', area: 'leisure', do: '30 minutes on the hobby.', why: 'Rest that restores is planned, not left over.', note: '30 minutes on the hobby. Rest that restores is planned, not left over.'},
      {m: p.bedM - 120, id: 'leisure-late', label: 'No real time', area: 'leisure', do: 'Bed is 23:30.', why: 'x', note: 'Bed is 23:30. x'},
    ])
    expect(p.items).toHaveLength(base.length + 2)
    expect(p.items.filter(x => x.id === 'wake')).toHaveLength(1)                  // the day's own step is not doubled
    const order = p.items.map(x => x.id)
    expect(order.indexOf('leisure-hobby')).toBeGreaterThan(order.indexOf('lunch'))  // sorted by time with the rest
    expect(area('leisure').steps(config(), K, {bed: '23:30'})).toHaveLength(5)
  })
  it('a faulty area adds nothing rather than breaking the day', () => {
    live()
    const n = dayPlan(nums(), K).items.length
    registerArea({id: 'leisure', steps: () => { throw new Error('boom') }})
    expect(dayPlan(nums(), K).items).toHaveLength(n - 2)
    registerArea({id: 'leisure', steps: () => 'nope'})
    expect(dayPlan(nums(), K).items).toHaveLength(n - 2)
  })
  it('ticking one writes the field its area mapped it to; the log then wins over the tick', () => {
    live()
    expect(STEP_DONE['leisure-hobby']).toEqual({field: 'fun', value: 1, skip: 0, area: 'leisure'})
    expect(stepState(K, 'leisure-hobby')).toBe('')
    doStep(K, 'leisure-hobby', 'd')
    expect(L(K).fun).toBe(1)
    expect(stepState(K, 'leisure-hobby')).toBe('d')
    doStep(K, 'leisure-hobby', 's')
    expect(L(K).fun).toBe(0)
    expect(stepState(K, 'leisure-hobby')).toBe('s')
    doStep(K, 'leisure-hobby', '')
    expect(L(K).fun).toBeUndefined()
    expect(stepState(K, 'leisure-hobby')).toBe('')
    // with a skip value, an answer between skip and done leaves the tick to decide; without one, lower is skipped
    registerArea({id: 'leisure', done: {'leisure-hobby': {field: 'rested', value: 30, skip: 0}}})
    setL(K, 'rested', 10)
    expect(stepState(K, 'leisure-hobby')).toBe('')
    setL(K, 'rested', 30)
    expect(stepState(K, 'leisure-hobby')).toBe('d')
    registerArea({id: 'leisure', done: {'leisure-hobby': {field: 'rested', value: 30}}})
    setL(K, 'rested', 10)
    expect(stepState(K, 'leisure-hobby')).toBe('s')
    setL(K, 'rested', undefined)
    registerArea({id: 'leisure', done: {'leisure-hobby': {field: 'fun', value: 1, skip: 0}}})
    ciSet('fun', K, 1)                                   // answered in the check-in: the step shows done
    expect(stepState(K, 'leisure-hobby')).toBe('d')
    // a step with no mapping is a plain tick
    doStep(K, 'leisure-late', 'd')
    expect(stepState(K, 'leisure-late')).toBe('d')
    expect(state.done[K]['leisure-late']).toBe('d')
    doStep(K, 'leisure-late', '')
    expect(stepState(K, 'leisure-late')).toBe('')
  })
  it('the mapping is the area’s only while it is on, and never overrides a core step', () => {
    live()
    registerArea({id: 'leisure', done: {'leisure-hobby': {field: 'fun', value: 1}, phone: {field: 'fun', value: 1}, 'Bad': {field: 'fun', value: 1}, x: {field: 'Bad Field', value: 1}}})
    expect(Object.keys(area('leisure').done)).toEqual(['leisure-hobby', 'phone'])
    doStep(K, 'phone', 'd')
    expect(L(K).phone).toBe(1)                           // the core table's
    expect(L(K).fun).toBeUndefined()
    edit('areas.leisure.on', false)
    setL(K, 'fun', 1)
    expect(stepState(K, 'leisure-hobby')).toBe('')       // off: the field is not read as a tick
  })
  it('count in the day’s score and get a row on the week scorecard', () => {
    live()
    const s0 = dayScore(K, nums())
    doStep(K, 'leisure-hobby', 'd')
    expect(dayScore(K, nums()).c).toBe(s0.c + 1)
    expect(areaDay('leisure', K, nums())).toBe(.5)        // one of its two steps
    const w = vWeekModel()
    expect(w.grid.rows.map(r => r.id)).toEqual(state.areas.concat('leisure'))
    expect(w.grid.rows.find(r => r.id === 'leisure').label).toBe('Leisure')
    edit('areas.leisure.on', false)
    expect(vWeekModel().grid.rows.map(r => r.id)).toEqual(state.areas)
  })
  it('the older Sunday money check steps aside once Money is on', () => {
    startEngine()
    state.money = 1
    const sun = '2026-12-06'
    expect(dayPlan(nums(), sun).items.some(x => x.id === 'money')).toBe(true)
    registerArea({id: 'money', built: true, steps: () => [], defaults: () => ({on: false})})
    edit('areas.money.on', true)
    expect(dayPlan(nums(), sun).items.some(x => x.id === 'money')).toBe(false)
  })
})

describe('time, on and off, presentation', () => {
  it('its blocks are in the week’s budget while it is on', () => {
    live()
    expect(weekBudget(config(), person(), {from: K}).asked.leisure).toBe(.5)
    edit('areas.leisure.minutes', 90)
    expect(weekBudget(config(), person(), {from: K}).asked.leisure).toBe(1.5)
    expect(areasOnIn(config()).map(a => a.id)).toEqual(['leisure'])
    expect(areasOnIn(null)).toEqual([])
    expect(SAT).toBe('2026-12-05')
  })
  it('the phone rule is shown under Limits; nothing stored moves', () => {
    expect(shownFields('sleep')).toEqual(['caf'])
    expect(shownFields('limits')).toEqual(['drinks', 'vice', 'phone'])
    expect(area('sleep').fields).toEqual(['phone', 'caf'])             // the stored home of the field is unchanged
    expect(stepArea('phone', 'sleep')).toBe('limits')
    expect(stepArea('bed', 'sleep')).toBe('sleep')
    seed(threeWeeks())
    const plain = dayPlan(nums(), K).items.find(x => x.id === 'phone')
    expect(plain.area).toBe('sleep')
    expect(plain.show).toBeUndefined()                                 // default status: exactly as before
    startEngine()
    const x = dayPlan(nums(), K).items.find(y => y.id === 'phone')
    expect([x.area, x.show]).toEqual(['sleep', 'limits'])
    expect(dayPlan(nums(), K).items.filter(y => y.show)).toHaveLength(1)
    // with Limits on and Sleep off, the check-in still asks for it
    edit('areas.limits.on', true)
    edit('areas.sleep.on', false)
    expect(state.areas).not.toContain('sleep')
    expect(ciFields()).toContain('phone')
    edit('areas.limits.on', false)
    expect(ciFields()).not.toContain('phone')
  })
  it('plays carry their area, and playsFor gives the plays for one definition', () => {
    expect(playById('leisure-block').area).toBe('leisure')
    expect(playById('nope')).toBeNull()
    registerArea({id: 'leisure', playsFor: def => area('leisure').plays.concat(def && def.extra ? [{id: 'leisure-extra', t: 'Extra'}] : [])})
    expect(playsOf(area('leisure'), {extra: 1}).map(p => [p.id, p.area]).pop()).toEqual(['leisure-extra', 'leisure'])
    expect(playById('leisure-extra')).toBeNull()
    expect(playById('leisure-extra', {extra: 1}).t).toBe('Extra')
    registerArea({id: 'leisure', playsFor: () => { throw new Error('boom') }})
    expect(playsOf(area('leisure'), {}).map(p => p.id)).toEqual(['leisure-block', 'leisure-tick', 'leisure-broken', 'leisure-myth'])
    registerArea({id: 'leisure', playsFor: undefined})
  })
})

describe('the reading block', () => {
  it('is one step however many blocks of reading time an area lays out', () => {
    live()
    registerArea({id: 'leisure', blocks: () => [{id: 'read', kind: 'read', t: 'Read', at: '21:00', minutes: 20}, {id: 'review', kind: 'read', t: 'Weekly review', at: '20:40', minutes: 20}]})
    const items = dayPlan(nums(), K).items
    expect(items.filter(x => x.id === 'read')).toHaveLength(1)
    expect(new Set(items.map(x => x.id)).size).toBe(items.length)        // ids are unique on the timeline
  })
})
