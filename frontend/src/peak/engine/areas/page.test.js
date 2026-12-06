// The Areas pages as data: the list of eighteen, and one page model for any area. A core area
// keeps what it showed before; an area built from the interface alone (a made-up one here) gets
// the whole page with no wiring of its own.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { areasModel, areaPageModel, areaWeekModel, actAreaSwitch, actKnow, actDecide, actWardrobeAdd, actWardrobeDone, actWardrobeDel } from './page.js'
import { AREA_IDS, CORE_IDS, GROUPS, area, registerArea } from './index.js'
import { state, AREA, vAreaModel, tileModel, setL, setToast, ciFields } from '../../core.js'
import { doStep } from '../../run.js'
import { config, person, edit, changesModel, setPerson, draft, setDraftSim, engineStatus } from '../commands.js'
import { seed, threeWeeks, startEngine, PERSON } from '../../testing/fixture.js'
import { registerFake } from '../../testing/fakearea.js'

const NOW = new Date(2026, 10, 30, 12)        // a Monday
const K = '2026-11-30'
let said = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  registerFake('leisure')
  registerArea({id: 'community', built: false})   // one area left as a stub
  said = []
  setToast(msg => said.push(msg))
})
afterEach(() => { vi.useRealTimers() })

describe('areasModel: the eighteen in six groups', () => {
  it('lists every area once, by group, with its state', () => {
    startEngine()
    const m = areasModel()
    expect(m.groups.map(g => [g.id, g.t])).toEqual(GROUPS.map(g => [g.id, g.t]))
    expect(m.groups.flatMap(g => g.areas.map(r => r.id))).toEqual(AREA_IDS)
    expect(m).toMatchObject({live: true, status: 'live', statusTxt: 'Running', on: 3, newer: ''})
    expect(m.working.map(r => r.id)).toEqual(['sleep', 'train', 'fuel'])
    const row = id => m.groups.flatMap(g => g.areas).find(r => r.id === id)
    expect(row('looks')).toMatchObject({t: 'Presentation', sub: 'Skin, grooming and outfits: how you are received', group: 'body', core: true, built: true, on: false, can: true, state: 'Off'})
    expect(row('sleep')).toMatchObject({on: true, state: 'On', core: true})
    expect(row('sleep').tile).toEqual(tileModel(AREA.sleep, m.e, m.n))            // the ring and line it has always had
    expect(row('sleep').line).toBe(row('sleep').tile.line)
    expect(row('leisure')).toMatchObject({core: false, built: true, on: false, can: true, state: 'Off', line: 'Play, hobbies, rest that actually restores'})
    expect(row('leisure').tile).toBeUndefined()
    expect(row('community')).toMatchObject({built: false, on: false, can: false, state: 'Not built yet'})
    edit('areas.leisure.on', true)
    expect(areasModel().working.map(r => r.id)).toEqual(['sleep', 'train', 'fuel', 'leisure'])
  })
  it('without a running plan a newer area cannot be switched, and the page says why', () => {
    seed(threeWeeks())
    const m = areasModel(), rows = m.groups.flatMap(g => g.areas)
    expect(m).toMatchObject({live: false, status: 'default', newer: 'The newer areas run on a plan. Start one with your Mentor, then switch this on.'})
    expect(rows.find(r => r.id === 'leisure')).toMatchObject({can: false, on: false, state: 'Off'})
    expect(rows.filter(r => r.core).every(r => r.can)).toBe(true)
    expect(m.note).toMatch(/General information, not medical advice\.$/)
  })
})

describe('areaPageModel: a core area', () => {
  it('carries everything the page showed before, under the registry’s title', () => {
    startEngine()
    for (const id of CORE_IDS) {
      const m = areaPageModel(id)
      expect(m.legacy).toEqual(vAreaModel(AREA[id]))
      expect(m).toMatchObject({id, core: true, built: true, t: area(id).t, limits: area(id).limits, switch: {can: true, why: '', mentor: false}})
      expect(m.on).toBe(state.areas.includes(id))
      expect(m.plays.length).toBeGreaterThan(0)
      expect(m.limits).toMatch(/[.]$/)
    }
    expect(areaPageModel('looks').t).toBe('Presentation')
    expect(areaPageModel('limits').group).toEqual({id: 'self', t: 'Self'})
    expect(areaPageModel('nope')).toBeNull()
    expect(areaPageModel('toString')).toBeNull()
  })
  it('what the engine knows: the person’s answers for the area, each one editable', () => {
    startEngine()
    const rows = areaPageModel('sleep').knows.rows
    expect(rows.map(r => [r.id, r.kind, r.value, r.valueTxt, r.can])).toEqual([
      ['sleep.hours', 'number', 8, '8 hours', true], ['sleep.chronotype', 'choice', 'middle', 'In between', true], ['sleep.wake', 'time', '', 'Not answered', true],
    ])
    expect(rows[0]).toMatchObject({min: 7, max: 9.5, step: .5, unit: 'hours', answered: true})
    expect(rows[1].options.map(o => o.id)).toEqual(['early', 'middle', 'late'])
    const train = areaPageModel('train').knows.rows
    expect(train.find(r => r.id === 'training.avoid')).toMatchObject({kind: 'list', valueTxt: 'None', can: true})
    expect(train.find(r => r.id === 'training.at')).toMatchObject({kind: 'choice', valueTxt: 'Evening'})
    expect(areaPageModel('mood').knows).toEqual({rows: [], note: ''})

    expect(actKnow('sleep', 'sleep.hours', 8.5)).toEqual({ok: true})
    expect(person().sleep.hours).toBe(8.5)
    expect(areaPageModel('sleep').knows.rows[0].valueTxt).toBe('8.5 hours')
    expect(said.pop()).toBe('Saved. The engine uses it from now on.')
    actKnow('train', 'training.avoid', ['squat'])
    expect(areaPageModel('train').knows.rows.find(r => r.id === 'training.avoid').valueTxt).toBe('Squat')
    expect(actKnow('sleep', 'body.kg', 80)).toEqual({error: 'That is not something this page can change.'})
    expect(person().body.kg).toBe(70)
  })
  it('what has been decided: the definition’s values for the area, edited through edit() as your own change', () => {
    startEngine()
    const d = areaPageModel('sleep').decided
    expect(d.which).toBe('live')
    expect(d.rows.map(r => [r.path, r.kind, r.valueTxt, r.can])).toEqual([
      ['sleep.wake', 'time', '7:30 am', true], ['sleep.bed', 'time', '11:30 pm', true], ['sleep.trade', 'form', 'None', true],
    ])
    // a sleep trade is filed through its form as a proposal; while none runs the row opens a new one
    expect(d.rows[2]).toMatchObject({propose: true, set: false, action: {kind: 'open', label: 'Trade sleep for a deadline'}})
    expect(d.rows[0].why.length).toBeGreaterThan(20)
    expect(d.rows[0].hint.length).toBeGreaterThan(5)
    const before = changesModel().history.length
    expect(actDecide('sleep.bed', '23:00')).toEqual({ok: true})
    expect(config().sleep.bed).toBe('23:00')
    const c = changesModel().history[0]
    expect(changesModel().history).toHaveLength(before + 1)
    expect(c).toMatchObject({source: 'you', status: 'accepted'})
    expect(c.ops.map(o => [o.path, o.to])).toEqual([['sleep.bed', '23:00']])
    expect(said.pop()).toBe('Bed: 11:00 pm. Recorded as your change.')
    expect(areaPageModel('sleep').decided.rows[1].valueTxt).toBe('11:00 pm')
    // a refused value changes nothing and says why
    const r = actDecide('sleep.bed', '03:00')
    expect(r.error).toBeTruthy()
    expect(said.pop()).toBe(r.error)
    expect(config().sleep.bed).toBe('23:00')
    expect(actDecide('nope.path', 1).error).toBe('That is not something this page can change.')
    expect(actDecide('sleep.bed', '23:00')).toEqual({ok: true})
    expect(said.pop()).toBe('That is what it already is.')
    // values with an editor of their own link to it; a choice carries its options
    const t = areaPageModel('train').decided.rows
    expect(t.find(x => x.path === 'train.days')).toMatchObject({kind: 'days', can: false, link: {v: 'character', t: 'Change it on Him'}})
    // cardio holds an object: its form edits it here
    expect(t.find(x => x.path === 'train.cardio')).toMatchObject({kind: 'form', can: true, link: null, action: {kind: 'open', label: 'Change'}})
    expect(t.find(x => x.path === 'train.goal')).toMatchObject({kind: 'choice', can: true, link: null})
    expect(t.find(x => x.path === 'train.goal').options.map(o => o.id)).toContain('lean')
    expect(t.find(x => x.path === 'train.minutes')).toMatchObject({kind: 'number', value: 60, can: true})
    expect(areaPageModel('fuel').decided.rows.map(x => x.path)).toEqual(['food.kcal', 'food.protein', 'food.fat', 'food.water', 'food.meals'])
  })
  it('time, steps and signals', () => {
    startEngine()
    const m = areaPageModel('sleep')
    expect(m.time).toMatchObject({which: 'live', hours: 56, asked: 56, short: 0, line: '56 h a week', shortTxt: ''})
    expect(m.time.rows).toEqual([{id: 'sleep', t: 'Sleep', days: [1, 2, 3, 4, 5, 6, 0], at: '23:30', atTxt: '11:30 pm', minutes: 480, minTxt: '8 h', daysTxt: 'Every day'}])
    expect(areaWeekModel('train')).toMatchObject({line: '4 h a week'})
    expect(areaWeekModel('train').rows.map(r => [r.t, r.daysTxt, r.atTxt, r.minTxt])).toEqual([['Train', 'Mon, Wed, Fri', '6:00 pm', '1 h'], ['Cardio', 'Tue, Thu', 'any free time that day', '30 min']])
    expect(areaWeekModel('limits')).toMatchObject({hours: 0, line: 'No time of its own', rows: []})
    expect(areaWeekModel('nope')).toBeNull()
    expect(m.steps.rows.map(r => [r.id, r.at, r.st])).toEqual([['wake', '7:30 am', ''], ['wind', '10:30 pm', ''], ['bed', '11:30 pm', '']])
    doStep(K, 'wind', 'd')
    expect(areaPageModel('sleep').steps.rows[1].st).toBe('d')
    expect(m.signals).toMatchObject({k: K, fields: ['caf'], labels: ['Last caffeine'], today: 0})
    setL(K, 'caf', 1)
    expect(areaPageModel('sleep').signals.today).toBe(1)
  })
  it('the phone rule is presented under Limits, not Sleep; nothing stored moves', () => {
    startEngine()
    const limits = areaPageModel('limits'), sleep = areaPageModel('sleep')
    expect(limits.steps.rows.map(r => r.id)).toEqual(['phone'])              // Limits is off: its own drinks step is not planned
    expect(limits.signals.fields).toEqual(['drinks', 'vice', 'phone'])
    expect(limits.signals.labels[2]).toBe('Phone down by 11:00 pm')
    expect(limits.phone.line).toBe('Phone down at 11:00 pm, on the charger outside the bedroom. No phone in bed.')
    expect(limits.plays.map(c => c.id)).toContain('limits-phone')
    expect(sleep.steps.rows.map(r => r.id)).not.toContain('phone')
    expect(sleep.signals.fields).not.toContain('phone')
    expect(sleep.phone).toBeNull()
    doStep(K, 'phone', 'd')
    expect(state.log[K].phone).toBe(1)                                        // the same step id, the same field
    expect(areaPageModel('limits').steps.rows[0].st).toBe('d')
    expect(areaPageModel('limits').signals.asked).toEqual(['phone'])          // asked today through Sleep's check-in, as ever
    actAreaSwitch('limits', true)
    expect(areaPageModel('limits').steps.rows.map(r => r.id)).toEqual(['drinks', 'phone'])
    expect(areaPageModel('limits').signals.asked).toEqual(['drinks', 'vice', 'phone'])
  })
  it('a core area is switched as it always was, live or not', () => {
    startEngine()
    expect(actAreaSwitch('mood', true)).toEqual({ok: true})
    expect(state.areas).toContain('mood')
    expect(config().areas.mood.on).toBe(true)
    expect(changesModel().history[0]).toMatchObject({source: 'you'})
    actAreaSwitch('mood', false)
    expect(state.areas).not.toContain('mood')
    seed(threeWeeks())
    actAreaSwitch('mood', true)
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'mood'])
    expect(areaPageModel('mood')).toMatchObject({on: true, live: false, status: 'default'})
    expect(areaPageModel('mood').decided).toEqual({which: null, rows: [], note: 'Nothing is decided here until a plan is running.'})
    expect(areaPageModel('mood').time).toBeNull()
  })
})

describe('areaPageModel: Presentation and its wardrobe', () => {
  it('has a grooming cadence and a wardrobe list in the definition', () => {
    startEngine()
    expect(config().areas.looks).toEqual({on: false, wardrobe: [], haircut: 0, shave: 'none'})
    const d = areaPageModel('looks').decided.rows
    expect(d.map(r => [r.path, r.label, r.kind, r.valueTxt, r.can])).toEqual([
      ['areas.looks.haircut', 'Haircut every', 'number', 'Not tracked', true],
      ['areas.looks.shave', 'Shave or trim', 'choice', 'Not tracked', true],
      ['areas.looks.wardrobe', 'Wardrobe list', 'wardrobe', 'Empty', false],
    ])
    expect(actDecide('areas.looks.haircut', 4)).toEqual({ok: true})
    expect(said.pop()).toBe('Haircut every: 4 weeks. Recorded as your change.')
    expect(actDecide('areas.looks.haircut', 40).error).toBe('Between 2 and 12 weeks, or 0 for not tracked.')
    expect(actDecide('areas.looks.shave', 'twice')).toEqual({ok: true})
    expect(actDecide('areas.looks.shave', 'hourly').error).toBe('Not a known rhythm.')
    expect(areaPageModel('looks').decided.rows.map(r => r.valueTxt).slice(0, 2)).toEqual(['4 weeks', 'Twice a week'])
  })
  it('the wardrobe: add, tick as sorted, remove; twenty items; plain text', () => {
    startEngine()
    expect(areaPageModel('looks').wardrobe).toMatchObject({live: true, items: [], full: false, max: 20, line: 'What fits, what to replace, what to add. Twenty items at most.'})
    expect(actWardrobeAdd('  Navy blazer  ', 'have')).toEqual({ok: true})
    actWardrobeAdd('Work shoes', 'replace')
    actWardrobeAdd('A winter coat', 'add')
    expect(config().areas.looks.wardrobe).toEqual([{t: 'Navy blazer', state: 'have'}, {t: 'Work shoes', state: 'replace'}, {t: 'A winter coat', state: 'add'}])
    let w = areaPageModel('looks').wardrobe
    expect(w.items.map(x => [x.i, x.t, x.stateT, x.done, x.canTick])).toEqual([[0, 'Navy blazer', 'Fits and works', false, false], [1, 'Work shoes', 'To replace', false, true], [2, 'A winter coat', 'To add', false, true]])
    expect(w.line).toBe('3 of 20 items, 2 still to sort')
    expect(areaPageModel('looks').decided.rows[2].valueTxt).toBe('3 items, 1 to replace, 1 to add')
    actWardrobeDone(1, true)
    expect(config().areas.looks.wardrobe[1]).toEqual({t: 'Work shoes', state: 'replace', done: true})
    expect(areaPageModel('looks').wardrobe.line).toBe('3 of 20 items, 1 still to sort')
    actWardrobeDone(1, false)
    expect(config().areas.looks.wardrobe[1]).toEqual({t: 'Work shoes', state: 'replace'})
    actWardrobeDel(0)
    expect(config().areas.looks.wardrobe.map(x => x.t)).toEqual(['Work shoes', 'A winter coat'])
    expect(changesModel().history.every(c => c.source === 'you')).toBe(true)
    expect(actWardrobeAdd('<b>Shirt</b>', 'add').error).toBe('Plain text only.')
    expect(actWardrobeAdd('', 'add').error).toBe('Each item needs a name.')
    expect(actWardrobeAdd('Shirt', 'maybe').error).toBe('An item fits, is to replace, or is to add.')
    expect(actWardrobeDone(9, true).error).toBeTruthy()
    for (let i = 0; i < 18; i++) actWardrobeAdd('Item ' + i, 'have')
    expect(areaPageModel('looks').wardrobe.full).toBe(true)
    expect(actWardrobeAdd('One more', 'have').error).toBe('The list holds 20 items. Remove one first.')
    expect(JSON.stringify(areaPageModel('looks'))).not.toMatch(/brand(?!s)|shop(?!s)|retailer/i)
  })
  it('the budget line reads the self-investment budget from Money’s definition when there is one', () => {
    registerArea({id: 'money', built: true, defaults: () => ({on: false}), paths: {}})
    startEngine()
    const none = areaPageModel('looks').wardrobe.budget
    registerArea({id: 'money', paths: {selfInvest: {label: 'Self-investment budget', hint: '', fmt: v => (v ? `${v} a month` : 'None'), check: v => (typeof v === 'number' && v >= 0 ? {ok: true, value: v} : {ok: false, why: 'An amount.'})}}, defaults: () => ({on: false, selfInvest: 0})})
    startEngine()
    expect(areaPageModel('looks').wardrobe.budget).toBe('Self-investment budget is not set yet. Set it in Money to give this list a number.')
    edit('areas.money.selfInvest', 150)
    expect(areaPageModel('looks').wardrobe.budget).toBe('Self-investment budget: 150 a month, set in Money. What you replace or add comes out of it.')
    expect(typeof none).toBe('string')
  })
  it('without a running plan the list cannot be kept, and says so', () => {
    seed(threeWeeks())
    expect(areaPageModel('looks').wardrobe).toMatchObject({live: false, items: [], note: 'The wardrobe list is part of your plan. Start one with your Mentor to keep it.'})
    expect(actWardrobeAdd('Shirt', 'add').error).toBe('The wardrobe list is part of your plan. Start one with your Mentor to keep it.')
  })
})

describe('areaPageModel: an area built from the interface alone', () => {
  it('gets the whole page: on / off, knows, decided, time, steps, signals, simulation, plays, limits', () => {
    startEngine()
    let m = areaPageModel('leisure')
    expect(m).toMatchObject({id: 'leisure', t: 'Leisure', core: false, built: true, live: true, on: false, legacy: null, wardrobe: null, phone: null, limits: 'None. This area is for the tests.'})
    expect(m.switch).toEqual({can: true, why: '', mentor: false})
    expect(m.steps.rows).toEqual([])
    expect(m.steps.note).toBe('Nothing while this area is off.')
    expect(m.signals.fields).toEqual(['fun', 'rested'])
    expect(m.signals.asked).toEqual([])
    expect(m.knows.rows.map(r => [r.id, r.kind, r.valueTxt, r.answered, r.can])).toEqual([
      ['hobby', 'text', 'Not answered', false, true], ['hours', 'number', '2 hours', false, true], ['budget', 'money', 'Not answered', false, true],
      ['when', 'choice', 'Evening', false, true], ['at', 'time', 'Not answered', false, true], ['solo', 'bool', 'No', false, true], ['kit', 'list', 'None', false, true],
    ])
    expect(m.decided.rows.map(r => [r.path, r.kind, r.valueTxt, r.can])).toEqual([
      ['areas.leisure.minutes', 'number', '30 min', true], ['areas.leisure.day', 'choice', 'Sat', true], ['areas.leisure.note', 'text', 'None', true],
    ])
    expect(m.decided.rows[0].why).toBe('Half an hour to start.')
    expect(m.time).toMatchObject({hours: 0, rows: []})
    expect(m.plays.map(c => [c.id, c.bucket, c.bucketT])).toEqual([['leisure-block', 'off', 'When this area is on'], ['leisure-tick', 'off', 'When this area is on']])

    expect(actAreaSwitch('leisure', true)).toEqual({ok: true})
    expect(said.pop()).toBe('Leisure is on. Its steps and check-in start today.')
    expect(changesModel().history[0]).toMatchObject({source: 'you', status: 'accepted'})
    m = areaPageModel('leisure')
    expect(m.on).toBe(true)
    expect(m.steps.rows.map(r => [r.id, r.at, r.label])).toEqual([['leisure-hobby', '3:00 pm', 'Hobby block'], ['leisure-late', '9:30 pm', 'No real time']])
    expect(m.signals.asked).toEqual(['fun', 'rested'])
    expect(ciFields()).toContain('fun')
    expect(m.time).toMatchObject({hours: .5, asked: .5, line: '0.5 h a week'})
    expect(m.time.rows).toEqual([{id: 'hobby', t: 'Hobby', days: [6], at: '15:00', atTxt: '3:00 pm', minutes: 30, minTxt: '30 min', daysTxt: 'Sat'}])
    expect(m.sim).toMatchObject({source: 'live', sourceT: 'From the plan as it stands', flags: [], outcomes: [{label: 'Hobby hours in a year', txt: '26 hours', sub: ''}]})
    expect(m.plays.map(c => c.bucket).every(b => b !== 'off')).toBe(true)
    actDecide('areas.leisure.minutes', 100)
    expect(areaPageModel('leisure').sim.flags).toEqual([{level: 'warn', levelT: 'Worth a look', text: 'A long block for one day.'}])
    expect(actDecide('areas.leisure.minutes', 500).error).toBe('Between 10 and 120 minutes.')
    actDecide('areas.leisure.day', 3)
    expect(areaPageModel('leisure').time.rows[0].daysTxt).toBe('Wed')

    actAreaSwitch('leisure', false)
    expect(said.pop()).toBe('Leisure is off. What you logged stays.')
    expect(config().areas.leisure.on).toBe(false)
  })
  it('its answers are edited in place: person.areas, merged per field', () => {
    startEngine()
    expect(actKnow('leisure', 'hobby', 'Chess')).toEqual({ok: true})
    actKnow('leisure', 'hours', 99)
    actKnow('leisure', 'kit', ['board', 'clock'])
    actKnow('leisure', 'solo', true)
    expect(person().areas.leisure).toEqual({hobby: 'Chess', hours: 20, solo: true, kit: ['board', 'clock']})
    const rows = areaPageModel('leisure').knows.rows
    expect(rows.map(r => [r.id, r.valueTxt, r.answered])).toEqual([['hobby', 'Chess', true], ['hours', '20 hours', true], ['budget', 'Not answered', false], ['when', 'Evening', false], ['at', 'Not answered', false], ['solo', 'Yes', true], ['kit', 'board, clock', true]])
    actKnow('leisure', 'hobby', null)
    expect(person().areas.leisure.hobby).toBeUndefined()
    expect(actKnow('leisure', 'nope', 1).error).toBeTruthy()
    expect(engineStatus()).toBe('live')
  })
  it('cannot be switched on without a running plan; a stub cannot be switched at all', () => {
    seed(threeWeeks())
    const m = areaPageModel('leisure')
    expect(m.switch).toEqual({can: false, why: 'The newer areas run on a plan. Start one with your Mentor, then switch this on.', mentor: true})
    expect(actAreaSwitch('leisure', true).error).toBe(m.switch.why)
    expect(m.knows.note).toMatch(/^Nothing saved yet/)
    const stub = areaPageModel('community')
    expect(stub).toMatchObject({built: false, on: false, plays: [], time: null, sim: null})
    expect(stub.switch).toMatchObject({can: false, why: 'Not built yet. It is in the list so the week can account for it.'})
    expect(stub.knows.rows).toEqual([])
    expect(stub.decided.rows).toEqual([])
    expect(actAreaSwitch('community', true).error).toBe('That area is not built yet.')
    expect(stub.limits.length).toBeGreaterThan(0)
  })
  it('while a plan is rehearsed the page shows the draft’s values, read-only, and what the rehearsal found', () => {
    seed(threeWeeks())
    setPerson(PERSON)
    draft()
    let m = areaPageModel('leisure')
    expect(m).toMatchObject({live: false, status: 'rehearsal'})
    expect(m.decided.which).toBe('draft')
    expect(m.decided.rows.map(r => r.can)).toEqual([false, false, false])
    expect(m.decided.note).toBe('From the plan being rehearsed. It can be changed once the plan is running.')
    expect(m.time.which).toBe('draft')
    setDraftSim({weeks: 12, flags: [{level: 'block', path: 'areas.leisure.minutes', text: 'No room for it on Saturday.'}, {level: 'warn', path: 'food.kcal', text: 'Not this area.'}, {level: 'note', area: 'leisure', text: 'By area.'}],
      outcomes: [{id: 'x', label: 'Hobby hours', now: 0, lo: 20, hi: 26, unit: 'hours', area: 'leisure'}, {id: 'w', label: 'Weight', lo: 68, hi: 70, unit: 'kg'}],
      returns: [{area: 'leisure', id: 'r', t: 'Hours on the hobby', unit: 'hours', perWeek: .5, atHorizon: 6, atYear: 26, ifStartedAYearLater: 0}]}, [], 80)
    m = areaPageModel('leisure')
    expect(m.sim).toEqual({
      source: 'rehearsal', sourceT: 'From the last rehearsal',
      flags: [{level: 'block', levelT: 'Has to be fixed', text: 'No room for it on Saturday.'}, {level: 'note', levelT: 'Note', text: 'By area.'}],
      outcomes: [{label: 'Hobby hours', txt: '20 to 26 hours', sub: ''}, {label: 'Hours on the hobby', txt: '26 hours in a year', sub: 'Over the simulated weeks: 6 hours. Started a year later, the first year adds 0 hours.'}],
      note: 'Projections are ranges worked out from your own numbers, not promises.',
    })
    expect(areaPageModel('fuel').sim.flags.map(f => f.text)).toEqual(['Not this area.'])
  })
})
