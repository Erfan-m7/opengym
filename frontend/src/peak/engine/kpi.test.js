// The KPI tracker: what the areas offer, what is tracked, a day against its target, the 14-day
// run, the week, and choosing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { KPI_MAX, kpiList, chosenKpis, chosen, kpiModel, kpiWeekModel, kpiChooseModel, actKpis, actKpiToggle, areaKpis } from './kpi.js'
import { CORE_IDS, area, registerArea, cleanKpi, allKpis } from './areas/index.js'
import { CORE_KPIS } from './areas/plays8.js'
import { state, setL, key, addDays, setToast, FIELDS } from '../core.js'
import { CM } from '../char.js'
import { doStep } from '../run.js'
import { config, edit, changesModel } from './commands.js'
import { todayModules, TODAY_MODULES } from './layout.js'
import { areaPageModel, missionText } from './areas/page.js'
import { playbookModel } from './playbook.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import { registerFake } from '../testing/fakearea.js'

const NOW = new Date(2026, 10, 30, 12)        // a Monday
const K = '2026-11-30'
const back = n => key(addDays(NOW, -n))
let said = []

// Direction as the tracker needs it: the list of chosen KPIs and the mission, as definition values
function direction() {
  registerArea({
    id: 'direction', built: true, defaults: () => ({on: false, kpis: [], mission: ''}),
    paths: {
      kpis: {label: 'Daily KPIs', hint: 'up to five ids', fmt: v => `${v.length} chosen`, check: v => (Array.isArray(v) && v.length <= 5 && v.every(x => typeof x === 'string') ? {ok: true, value: v} : {ok: false, why: 'Five KPIs at most.'})},
      mission: {label: 'Mission', hint: 'your own words', fmt: v => v || 'Not written', check: v => (typeof v === 'string' && v.length <= 300 ? {ok: true, value: v.trim()} : {ok: false, why: 'Too long.'})},
    },
    steps: () => [], blocks: () => [], fields: [], kpis: [], plays: [],
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  registerFake('leisure')
  registerArea({id: 'leisure', kpis: [
    {id: 'leisure-rest', t: 'Minutes of real rest', unit: 'minute', from: {field: 'rested'}, target: def => def.areas.leisure.minutes},
    {id: 'leisure-hobby', t: 'Hobby block done', unit: '', from: {step: 'leisure-hobby'}, target: () => true},
    {id: 'leisure-none', t: 'No target here', unit: '', from: {field: 'fun'}, target: () => null},
    {id: 'Bad Id', t: 'x', unit: '', from: {field: 'fun'}, target: () => true},
    {id: 'leisure-nofrom', t: 'x', unit: '', from: {}, target: () => true},
  ]})
  direction()
  said = []
  setToast(msg => said.push(msg))
})
afterEach(() => { vi.useRealTimers() })

describe('the kpis face', () => {
  it('is cleaned at registration: id, name, unit, one source, a target function, its area', () => {
    expect(area('leisure').kpis.map(k => k.id)).toEqual(['leisure-rest', 'leisure-hobby', 'leisure-none'])
    expect(area('leisure').kpis[0]).toEqual({id: 'leisure-rest', t: 'Minutes of real rest', unit: 'minute', from: {field: 'rested'}, target: expect.any(Function), area: 'leisure'})
    expect(cleanKpi({id: 'a-b', t: 'T', from: {field: 'drinks', step: 'x'}, target: () => 1, atMost: true}, 'limits')).toMatchObject({from: {field: 'drinks'}, unit: '', atMost: true})
    for (const bad of [null, {}, {id: 'a-b', t: 'T', from: {field: 'x'}}, {id: 'a-b', t: '', from: {field: 'ok'}, target: () => 1}, {id: 'a-b', t: 'T', from: {field: 'Bad Field'}, target: () => 1}]) expect(cleanKpi(bad, 'limits')).toBeNull()
    expect(allKpis().length).toBeGreaterThan(13)
  })
  it('each core area offers one or two, from what it already logs: something done today, never an outcome', () => {
    const ids = new Set()
    for (const id of CORE_IDS) {
      const ks = area(id).kpis
      expect(ks.length >= 1 && ks.length <= 2, id).toBe(true)
      for (const k of ks) {
        expect(k.area).toBe(id)
        expect(k.id.startsWith(id + '-')).toBe(true)
        expect(ids.has(k.id)).toBe(false)
        ids.add(k.id)
        expect(k.t.length).toBeGreaterThan(5)
        expect(k.t).not.toMatch(/weight|kg|strength|mood|energy|result|earn/i)
        expect(Object.keys(k.from)).toHaveLength(1)
        if (k.from.measure) expect(typeof CM[k.from.measure][1]).toBe('function')
        if (k.from.field) expect(FIELDS[k.from.field]).toBeTruthy()
        const t = k.target({})
        expect(t === true || t > 0).toBe(true)
      }
    }
    expect(Object.values(CORE_KPIS).flat().map(k => k.id)).toEqual([
      'sleep-bed', 'sleep-wake', 'train-session', 'train-steps', 'fuel-protein', 'fuel-veg', 'focus-block', 'focus-caffeine',
      'mood-daylight', 'people-contact', 'limits-drinks', 'limits-phone', 'looks-routine',
    ])
  })
})

describe('kpiList and chosenKpis', () => {
  it('lists the KPIs of the areas that are on, with their targets', () => {
    startEngine()                                   // sleep, train, fuel
    expect(kpiList().map(k => k.id)).toEqual(['sleep-bed', 'sleep-wake', 'train-session', 'train-steps', 'fuel-protein', 'fuel-veg'])
    expect(kpiList()[0]).toMatchObject({t: 'In bed on time', area: 'sleep', areaT: 'Sleep', target: true, yesNo: true, targetTxt: 'Every day it is asked for'})
    edit('areas.leisure.on', true)
    edit('areas.limits.on', true)
    const more = kpiList()
    expect(more.map(k => k.id).slice(6)).toEqual(['leisure-rest', 'leisure-hobby', 'limits-drinks', 'limits-phone'])   // a KPI with no target is not offered
    expect(more.find(k => k.id === 'leisure-rest')).toMatchObject({target: 30, yesNo: false, targetTxt: '30 minutes or more', areaT: 'Leisure'})
    expect(more.find(k => k.id === 'limits-drinks')).toMatchObject({target: 4, atMost: true, targetTxt: '4 drinks at most'})
    edit('areas.leisure.minutes', 45)
    expect(kpiList().find(k => k.id === 'leisure-rest').target).toBe(45)          // the target follows the definition
  })
  it('falls back to the first KPI of each of the person’s top areas, up to five', () => {
    startEngine()                                   // leaning out: food and training lead, after sleep
    expect(chosen()).toEqual({ids: ['sleep-bed', 'fuel-protein', 'train-session'], own: false})
    for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) edit(`areas.${id}.on`, true)
    expect(chosenKpis()).toHaveLength(KPI_MAX)
    expect(chosenKpis().slice(0, 3)).toEqual(['sleep-bed', 'fuel-protein', 'train-session'])
    expect(new Set(chosenKpis().map(id => kpiList().find(k => k.id === id).area)).size).toBe(5)   // one each
  })
  it('the person’s own choice wins: areas.direction.kpis, known ids only', () => {
    startEngine()
    expect(actKpis(['fuel-veg', 'sleep-wake', 'nope', 'fuel-veg', 'limits-drinks'])).toEqual({ok: true, ids: ['fuel-veg', 'sleep-wake']})   // Limits is off: not on offer
    expect(config().areas.direction.kpis).toEqual(['fuel-veg', 'sleep-wake'])
    expect(chosen()).toEqual({ids: ['fuel-veg', 'sleep-wake'], own: true})
    expect(changesModel().history[0]).toMatchObject({source: 'you', status: 'accepted'})
    expect(said.pop()).toBe('Tracking 2 of 5 on Today.')
    edit('areas.fuel.on', false)                    // an area switched off: its KPI is no longer tracked
    expect(chosenKpis()).toEqual(['sleep-wake'])
    actKpis([])
    expect(chosen().own).toBe(false)
    expect(said.pop()).toBe('Back to the engine’s pick.')
  })
  it('five at most; toggling one starts from what is tracked', () => {
    startEngine()
    for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) edit(`areas.${id}.on`, true)
    expect(actKpis(kpiList().map(k => k.id).slice(0, 6)).error).toBe('Five at most. Drop one before adding another.')
    const picked = chosenKpis()
    actKpiToggle(picked[4])                         // drop one of the engine's picks: the other four become the person's own
    expect(chosen()).toEqual({ids: picked.slice(0, 4), own: true})
    actKpiToggle('sleep-wake')
    expect(chosenKpis()).toEqual(picked.slice(0, 4).concat('sleep-wake'))
    expect(actKpiToggle('fuel-veg').error).toBe('Five at most. Drop one before adding another.')
    expect(chosenKpis()).toHaveLength(5)
  })
  it('cannot be saved without a running plan, or while Direction has no list', () => {
    seed(threeWeeks())
    expect(actKpis(['sleep-bed']).error).toBe('The tracker runs on a plan. Start one with your Mentor first.')
    expect(chosenKpis()).toEqual(['sleep-bed', 'train-session', 'fuel-protein'])   // still worked out, from the areas in use
    expect(kpiModel().show).toBe(false)                                            // but the card is for a running plan
    expect(kpiChooseModel().can).toBe(false)
    registerArea({id: 'direction', paths: {}, defaults: () => ({on: false})})
    startEngine()
    expect(kpiChooseModel()).toMatchObject({can: true, own: false})                // the path is still in the schema here
  })
})

describe('kpiModel: a day against its target, and the last 14 days', () => {
  it('a yes / no measure from the character measures: hit, missed or not logged', () => {
    startEngine()
    actKpis(['fuel-protein', 'sleep-bed'])
    let m = kpiModel(K)
    expect(m).toMatchObject({show: true, live: true, day: K, own: true, max: 5, done: 0, line: '0 of 2 done today', note: ''})
    expect(m.choose).toEqual({v: 'direction', to: 'kpis', label: 'Change'})
    const p = m.rows[0]
    expect(p).toMatchObject({id: 'fuel-protein', t: 'Protein hit', areaT: 'Food', yesNo: true, state: 'none', done: false, valueTxt: 'Not yet'})
    expect(p.run).toHaveLength(14)
    expect(p.run[13]).toEqual({k: K, st: 'none'})
    expect(p.run[12]).toEqual({k: back(1), st: 'miss'})                 // the fixture: protein close on day 1, hit every third day
    expect(p.run.map(c => c.st).slice(0, 13).filter(s => s === 'hit')).toHaveLength(4)
    expect(p).toMatchObject({hits: 4, logged: 13, runTxt: '4/13', streak: 0})
    expect(p.runAria).toBe('Protein hit: hit on 4 of the last 13 days it was logged')
    setL(K, 'protein', 2)
    m = kpiModel(K)
    expect(m.rows[0]).toMatchObject({state: 'hit', done: true, valueTxt: 'Done', hits: 5, streak: 1})
    expect(m).toMatchObject({done: 1, line: '1 of 2 done today'})
    setL(K, 'protein', 1)
    expect(kpiModel(K).rows[0]).toMatchObject({state: 'miss', valueTxt: 'Missed'})
  })
  it('a number against its target, from a field; at most for a ceiling', () => {
    startEngine()
    edit('areas.leisure.on', true)
    edit('areas.limits.on', true)
    actKpis(['leisure-rest', 'limits-drinks'])
    let [rest, drinks] = kpiModel(K).rows
    expect(rest).toMatchObject({yesNo: false, target: 30, value: null, state: 'none', valueTxt: 'Not logged · 30 minutes'})
    expect(drinks).toMatchObject({target: 4, state: 'none', valueTxt: 'Not logged · at most 4 drinks'})
    setL(K, 'rested', 20)
    setL(K, 'drinks', 2)
    ;[rest, drinks] = kpiModel(K).rows
    expect(rest).toMatchObject({value: 20, state: 'miss', done: false, valueTxt: '20 of 30 minutes'})
    expect(drinks).toMatchObject({value: 2, state: 'hit', done: true, valueTxt: '2 of 4 drinks at most'})
    setL(K, 'rested', 35)
    setL(K, 'drinks', 6)
    ;[rest, drinks] = kpiModel(K).rows
    expect(rest).toMatchObject({state: 'hit', valueTxt: '35 of 30 minutes'})
    expect(drinks).toMatchObject({state: 'miss', valueTxt: '6 of 4 drinks at most'})
    expect(drinks.run.map(c => c.st).slice(0, 13)).toEqual(['hit', 'hit', 'hit', 'miss', 'hit', 'hit', 'hit', 'hit', 'hit', 'hit', 'miss', 'hit', 'hit'])   // the Fridays' six
  })
  it('a step: done, skipped, or not asked for that day', () => {
    startEngine()
    edit('areas.leisure.on', true)
    actKpis(['leisure-hobby', 'train-session'])
    let [hobby, train] = kpiModel(K).rows
    expect(hobby).toMatchObject({state: 'none', valueTxt: 'Not yet'})
    doStep(K, 'leisure-hobby', 'd')
    expect(kpiModel(K).rows[0]).toMatchObject({state: 'hit', done: true, valueTxt: 'Done'})
    doStep(K, 'leisure-hobby', 's')
    expect(kpiModel(K).rows[0]).toMatchObject({state: 'miss', valueTxt: 'Missed'})
    // training: Monday, Wednesday and Friday ask for it; a rest day is not a miss
    expect(train.run.map(c => c.st)).toEqual(['none', 'hit', 'none', 'hit', 'none', 'none', 'hit', 'none', 'hit', 'none', 'hit', 'none', 'none', 'none'])
    expect(train).toMatchObject({hits: 5, logged: 5, runTxt: '5/5', streak: 9})   // nine sessions in the three weeks logged, none missed
    expect(kpiModel(back(1)).rows[1].state).toBe('none')                 // Sunday
    ;[hobby, train] = kpiModel(K).rows
    doStep(K, 'train', 's')
    expect(kpiModel(K).rows[1]).toMatchObject({state: 'miss', streak: 0})
  })
  it('a run counts hits back from the day, skips days not logged and ends at a miss', () => {
    startEngine()
    actKpis(['fuel-veg'])
    for (let i = 0; i < 30; i++) setL(back(i), 'veg', undefined)
    for (const i of [0, 1, 3, 4]) setL(back(i), 'veg', 2)               // day 2 not logged
    setL(back(5), 'veg', 0)
    setL(back(6), 'veg', 3)
    expect(kpiModel(K).rows[0]).toMatchObject({streak: 4, hits: 5, logged: 6, runTxt: '5/6'})
    expect(kpiModel(back(5)).rows[0].streak).toBe(0)
    expect(kpiModel(back(6)).rows[0].streak).toBe(1)
  })
  it('with nothing chosen yet the engine’s pick is shown, and says so', () => {
    startEngine()
    const m = kpiModel()
    expect(m).toMatchObject({show: true, own: false, note: 'The engine picked these from your areas. Keep up to five of your own.'})
    expect(m.rows.map(r => r.id)).toEqual(['sleep-bed', 'fuel-protein', 'train-session'])
    expect(m.choose.label).toBe('Choose yours')
    expect(m.day).toBe(K)
  })
})

describe('kpiWeekModel', () => {
  it('the last seven days per KPI, and the longest run still going', () => {
    startEngine()
    actKpis(['train-session', 'fuel-protein', 'sleep-bed'])
    const w = kpiWeekModel({now: NOW})
    expect(w.days).toEqual([6, 5, 4, 3, 2, 1, 0].map(back))
    expect(w.rows.map(r => [r.id, r.hits, r.logged, r.countTxt, r.streak, r.streakTxt])).toEqual([
      ['train-session', 2, 2, '2 of 2 days', 9, '9 in a row'],
      ['fuel-protein', 2, 6, '2 of 6 days', 0, ''],
      ['sleep-bed', 4, 6, '4 of 6 days', 0, ''],   // the two weekend nights were late
    ])
    expect(w.rows[0].cells).toHaveLength(7)
    // what the Week page needs to show it: whether to, and a spoken line per row
    expect(w.show).toBe(true)
    expect(w.rows.map(r => r.aria)).toEqual([
      'Session done: hit on 2 of the 2 days logged this week, 9 in a row',
      `${w.rows[1].t}: hit on 2 of the 6 days logged this week`,
      `${w.rows[2].t}: hit on 4 of the 6 days logged this week`,
    ])
    expect(w.choose).toEqual({v: 'direction', to: 'kpis', label: 'Change'})
    expect(w.longest).toEqual({id: 'train-session', t: 'Session done', days: 9})
    expect(w.line).toBe('Longest run going: Session done, 9 in a row.')
    actKpis(['fuel-protein'])
    expect(kpiWeekModel({now: NOW})).toMatchObject({longest: null, line: 'No run going yet. One hit starts one.'})
  })
  it('is not shown without a running plan', () => {
    seed(threeWeeks())
    expect(kpiWeekModel({now: NOW}).show).toBe(false)
  })
})

describe('on the pages', () => {
  it('Today has a card for it right under the timeline', () => {
    expect(Object.keys(TODAY_MODULES).slice(0, 2)).toEqual(['timeline', 'kpi'])
    startEngine()
    expect(todayModules().slice(0, 2)).toEqual(['timeline', 'kpi'])
    expect(todayModules({evening: true})[1]).toBe('kpi')
  })
  it('an area’s page offers its lead measures; Direction’s page lists them all', () => {
    startEngine()
    actKpis(['sleep-bed', 'fuel-protein'])
    const sleep = areaPageModel('sleep').kpis
    expect(sleep).toMatchObject({can: true, count: 2, max: 5, own: true, all: false, off: false, why: ''})
    expect(sleep.rows).toEqual([
      {id: 'sleep-bed', t: 'In bed on time', areaT: 'Sleep', targetTxt: 'Every day it is asked for', chosen: true, full: false},
      {id: 'sleep-wake', t: 'Up on time', areaT: 'Sleep', targetTxt: 'Every day it is asked for', chosen: false, full: false},
    ])
    expect(sleep.note).toBe('You track 2 of 5. They are on Today every day.')
    const dir = areaPageModel('direction').kpis
    expect(dir.all).toBe(true)
    expect(dir.rows.map(r => r.id)).toEqual(kpiList().map(k => k.id))
    const off = areaPageModel('limits').kpis                             // an area that is off: what it would offer
    expect(off).toMatchObject({can: false, off: true, why: 'It can be tracked once this area is on.'})
    expect(off.rows.map(r => [r.id, r.targetTxt])).toEqual([['limits-drinks', '4 drinks at most'], ['limits-phone', 'Every day it is asked for']])
    expect(areaKpis('nope')).toEqual([])
    expect(areaKpis('leisure').map(k => k.id)).toEqual(['leisure-rest', 'leisure-hobby'])
  })
  it('the mission is Direction’s, in the person’s own words: on its page and at the top of the playbook', () => {
    startEngine()
    expect(areaPageModel('sleep').mission).toBeNull()
    let m = areaPageModel('direction').mission
    expect(m).toMatchObject({set: false, text: '', can: true, path: 'areas.direction.mission'})
    expect(m.empty).toMatch(/^No mission yet\. Say what you want, in your own words\./)
    expect(playbookModel().mission).toBe('')
    expect(missionText()).toBe('')
    edit('areas.direction.mission', '  Build things people use, and be strong at forty.  ')
    m = areaPageModel('direction').mission
    expect(m).toMatchObject({set: true, text: 'Build things people use, and be strong at forty.'})
    expect(playbookModel().mission).toBe('Build things people use, and be strong at forty.')
    expect(missionText()).toBe(m.text)
    seed(threeWeeks())
    expect(areaPageModel('direction').mission).toMatchObject({set: false, can: false, why: 'It is kept with your plan. Start one with your Mentor, then write it here.'})
    expect(state.engine.status).toBe('default')
  })
})
