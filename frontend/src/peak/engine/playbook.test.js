// The playbook: every core play well formed, the ranking monotonic in each factor, the list
// staggered by pace, starting a play, and the cost of waiting.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PLAY_WEIGHTS, playOk, playScore, playbook, startPlay, stopPlay, actStartPlay, waitingCost, playbookModel, areaPlaysModel } from './playbook.js'
import { AREAS, CORE_IDS, area, playById } from './areas/index.js'
import { CORE_PLAYS, FIRST, corePlays } from './areas/plays8.js'
import { state, HABITS, HAB_AREA, VLABEL, setL, key, addDays, startedPlays, ciFields, normalize, exportState, setToast } from '../core.js'
import { config, edit, accept, changesModel, person } from './commands.js'
import { checkChanges, PATHS } from './config.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import { registerFake } from '../testing/fakearea.js'

const NOW = new Date(2026, 10, 30, 12)        // a Monday
const K = '2026-11-30'
let said = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  registerFake('leisure')
  said = []
  setToast(msg => said.push(msg))
})
afterEach(() => { vi.useRealTimers() })

const base = (o = {}) => ({id: 'x-play', t: 'A play', area: 'leisure', size: 2, cost: {minutes: 60, money: 0, effort: 2}, benefit: 'A benefit.', first: 14, lasts: 'holds', evidence: 'w', start: () => [], ...o})
const score = o => playScore(base(o)).score
const ids = list => list.map(e => e.id)

describe('the core areas’ plays', () => {
  it('every core area has plays, and every one is well formed', () => {
    const seen = new Set()
    for (const id of CORE_IDS) {
      const plays = area(id).plays
      expect(plays.length, id).toBeGreaterThan(0)
      for (const p of plays) {
        expect(playOk(p), p.id).toBe(true)
        expect(p.area).toBe(id)
        expect(p.id.startsWith(id + '-')).toBe(true)
        expect(seen.has(p.id)).toBe(false)
        seen.add(p.id)
        expect(p.t.length).toBeGreaterThan(8)
        expect(p.benefit).toMatch(/[.]$/)
        expect(p.benefit.length).toBeLessThanOrEqual(200)
        expect(p.t + p.benefit).not.toMatch(/[<>!]|guarantee|proven|will make you|best/i)
        expect(Number.isInteger(p.cost.minutes) && p.cost.minutes >= 0 && p.cost.minutes <= 600).toBe(true)
        expect(p.cost.money === 0 || p.cost.money === null).toBe(true)      // free, or a cost the guide does not price
        expect([1, 2, 3]).toContain(p.cost.effort)
        expect(['w', 'l']).toContain(p.evidence)
        expect(VLABEL[p.evidence]).toBeTruthy()
        expect([1, 14, 28].concat(Object.values(FIRST))).toContain(p.first)   // the guide's figure, or the stated table
        expect(Array.isArray(p.start({}))).toBe(true)
        expect(typeof p.on({}, {})).toBe('boolean')
        if (p.field) expect(area(id).life().fields.concat(['phone', 'out', 'steps', 'stress', 'caf', 'blocks'])).toContain(p.field)
      }
    }
    expect(seen.size).toBe(18)
  })
  it('each is drawn from the ranked Protocol: its habit is one of that area’s, and its size follows the rank', () => {
    const rank = Object.fromEntries(HABITS.map((h, i) => [h.id, i + 1]))
    const used = new Set()
    for (const [id, plays] of Object.entries(CORE_PLAYS)) {
      for (const p of plays) {
        if (!p.habit) { expect([1, 2]).toContain(p.size); continue }
        used.add(p.habit)
        expect(rank[p.habit], p.id).toBeGreaterThan(0)
        // a habit sits in its own area; the daylight half of "move" is Mood's, and the phone is shown under Limits and Focus
        if (!['mood-daylight', 'limits-phone', 'focus-block'].includes(p.id)) expect(HAB_AREA[p.habit]).toBe(id)
        const want = rank[p.habit] <= 3 ? 3 : rank[p.habit] <= 7 ? 2 : 1
        if (p.id !== 'focus-block') expect(p.size, p.id).toBe(want)
      }
    }
    expect([...used].sort()).toEqual(HABITS.map(h => h.id).sort())           // every habit of the Protocol is a play
  })
  it('what starting one changes passes the schema’s check', () => {
    startEngine()
    for (const id of CORE_IDS) for (const p of area(id).plays) {
      const ops = p.start(config(), person())
      for (const o of ops) expect(PATHS[o.path], o.path).toBeTruthy()
      if (ops.length) expect(checkChanges(ops, config(), person()).dropped).toEqual([])
    }
    expect(area('looks').plays.find(p => p.id === 'looks-grooming').start(config())).toEqual([{path: 'areas.looks.on', to: true}, {path: 'areas.looks.haircut', to: 4}])
    expect(area('sleep').plays[0].start(config())).toEqual([])               // sleep is on already
  })
  it('corePlays hands out copies', () => {
    const a = corePlays('sleep'), b = corePlays('sleep')
    a[0].cost.minutes = 999
    expect(b[0].cost.minutes).toBe(0)
    expect(corePlays('nope')).toEqual([])
  })
})

describe('the ranking', () => {
  it('is 100 × the product of its factors', () => {
    const {score: s, parts} = playScore(base())
    expect(parts).toEqual({size: 2 / 3, evidence: 1, lasts: 1, first: 28 / 42, minutes: 300 / 360, money: 1, effort: .85, multiplier: 1})
    expect(s).toBe(Math.round(100 * (2 / 3) * (28 / 42) * (300 / 360) * .85 * 10) / 10)
    expect(PLAY_WEIGHTS.multiplier).toBe(1.5)
  })
  it('is monotonic in every factor: cheaper, larger, sooner, longer-lasting and firmer rank higher', () => {
    const falls = xs => xs.every((v, i) => i === 0 || v < xs[i - 1])
    expect(falls([0, 10, 60, 180, 600].map(minutes => score({cost: {minutes, money: 0, effort: 2}})))).toBe(true)
    expect(falls([0, 10, 50, 400].map(money => score({cost: {minutes: 60, money, effort: 2}})))).toBe(true)
    expect(falls([1, 2, 3].map(effort => score({cost: {minutes: 60, money: 0, effort}})))).toBe(true)
    expect(falls([3, 2, 1].map(size => score({size})))).toBe(true)
    expect(falls([1, 7, 14, 28, 84, 365].map(first => score({first})))).toBe(true)
    expect(falls(['compounds', 'holds', 'fades'].map(lasts => score({lasts})))).toBe(true)
    expect(falls(['w', 'l'].map(evidence => score({evidence})))).toBe(true)
    // an unpriced cost sits between free and anything dearer than 25
    expect(score({cost: {minutes: 60, money: null, effort: 2}})).toBe(score({cost: {minutes: 60, money: 25, effort: 2}}))
  })
  it('a multiplier gets the stated bonus, and still pays for its cost', () => {
    expect(score({multiplier: true})).toBeCloseTo(score() * 1.5, 0)
    expect(score({multiplier: true, cost: {minutes: 600, money: 0, effort: 3}})).toBeLessThan(score({cost: {minutes: 0, money: 0, effort: 1}}))
  })
  it('a play graded below Partly, or missing a fact, is never ranked', () => {
    expect(score({evidence: 's'})).toBe(0)
    expect(playOk(base({evidence: 'zz'}))).toBe(false)
    for (const bad of [{cost: null}, {cost: {minutes: -1, money: 0, effort: 1}}, {cost: {minutes: 1, money: 0, effort: 4}}, {first: 0}, {lasts: 'forever'}, {benefit: ''}, {start: null}, {t: ''}]) expect(playOk(base(bad))).toBe(false)
    startEngine()
    edit('areas.leisure.on', true)
    const all = ['now', 'next', 'later', 'inPlace', 'switchOn'].flatMap(b => ids(playbook()[b]))
    expect(all).not.toContain('leisure-broken')
    expect(all).not.toContain('leisure-myth')
    expect(all).toContain('leisure-block')
  })
})

describe('playbook(): this person’s list', () => {
  it('ranks the plays of the areas that are on, best first, and leaves out what is in place', () => {
    startEngine()                                              // sleep, train and fuel on; three weeks of logs
    const pb = playbook()
    expect(pb).toMatchObject({live: true, perWeek: 2, slots: 2, startedThisWeek: 0})
    const open = pb.now.concat(pb.next, pb.later)
    expect(open.every(e => ['sleep', 'train', 'fuel'].includes(e.area))).toBe(true)
    for (let i = 1; i < open.length; i++) expect(open[i - 1].score).toBeGreaterThanOrEqual(open[i].score)
    expect(ids(pb.inPlace)).toEqual(expect.arrayContaining(['sleep-regular', 'train-lift', 'fuel-protein']))   // their areas are on
    expect(ids(pb.inPlace)).toContain('limits-phone')          // kept on most of the last seven days, whatever is switched on
    expect(ids(open)).not.toContain('sleep-regular')
    expect(ids(pb.inPlace)[0]).toBe('sleep-regular')           // the multiplier leads
  })
  it('staggers by policy.newPerWeek: that many now, as many next, the rest later', () => {
    startEngine({pace: 'gentle'})
    for (const id of ['focus', 'mood', 'people', 'limits', 'looks']) edit(`areas.${id}.on`, true)
    edit('areas.leisure.on', true)
    state.log = {}                                             // nothing kept yet
    const one = playbook()
    expect(one.perWeek).toBe(1)
    expect([one.now.length, one.next.length]).toEqual([1, 1])
    expect(one.later.length).toBeGreaterThan(3)
    edit('policy.newPerWeek', 3)
    const three = playbook()
    expect([three.now.length, three.next.length]).toEqual([3, 3])
    expect(ids(three.now.concat(three.next, three.later))).toEqual(ids(one.now.concat(one.next, one.later)))   // the same order, cut differently
    expect(three.switchOn.every(e => !CORE_IDS.includes(e.area) && e.area !== 'leisure')).toBe(true)   // every core area is on
  })
  it('a play started this week uses one of the week’s slots; one started longer ago does not', () => {
    startEngine()
    state.log = {}
    const first = playbook().now[0]
    expect(startPlay(first.id)).toEqual({ok: true, started: true})
    let pb = playbook()
    expect(pb).toMatchObject({startedThisWeek: 1, slots: 1})
    expect(pb.now).toHaveLength(1)
    expect(ids(pb.inPlace)).toContain(first.id)
    state.engine.plays[first.id] = key(addDays(NOW, -9))
    pb = playbook()
    expect(pb).toMatchObject({startedThisWeek: 0, slots: 2})
    expect(ids(pb.inPlace)).toContain(first.id)
  })
  it('lists the best play of up to three areas that are off as worth switching on', () => {
    startEngine()
    const pb = playbook()
    expect(pb.switchOn.length).toBe(3)
    expect(new Set(pb.switchOn.map(e => e.area)).size).toBe(3)
    for (const e of pb.switchOn) expect(state.areas).not.toContain(e.area)
    for (let i = 1; i < pb.switchOn.length; i++) expect(pb.switchOn[i - 1].score).toBeGreaterThanOrEqual(pb.switchOn[i].score)
  })
  it('works without a live definition: the core areas that are on, the default pace', () => {
    seed(threeWeeks())
    const pb = playbook()
    expect(pb).toMatchObject({live: false, perWeek: 2})
    expect(pb.now.concat(pb.next, pb.later, pb.inPlace).every(e => CORE_IDS.includes(e.area))).toBe(true)
    expect(pb.switchOn.every(e => CORE_IDS.includes(e.area))).toBe(true)
  })
})

describe('startPlay', () => {
  it('a play that changes the definition is filed as a proposal from the planner', () => {
    startEngine()
    edit('areas.leisure.on', true)
    const r = startPlay('leisure-block')
    expect(r).toEqual({ok: true, proposal: expect.any(String)})
    const c = changesModel().open.find(x => x.id === r.proposal)
    expect(c).toMatchObject({source: 'planner', title: 'Start: An hour of the hobby a week', status: 'open'})
    expect(c.why).toBe('Rest that restores is planned, not left over. Cost: 1 h a week, free, easy to keep up.')
    expect(c.ops.map(o => [o.path, o.to])).toEqual([['areas.leisure.minutes', 60]])
    expect(config().areas.leisure.minutes).toBe(30)            // nothing moved yet
    expect(startPlay('leisure-block')).toEqual(r)              // asking again files nothing new
    expect(changesModel().open).toHaveLength(1)
    const pb = playbook()
    expect(pb.now[0]).toMatchObject({id: 'leisure-block', pending: r.proposal})
    expect(pb.slots).toBe(1)                                   // a waiting proposal uses a slot
    accept(r.proposal)
    expect(config().areas.leisure.minutes).toBe(60)
    expect(ids(playbook().inPlace)).toContain('leisure-block')
  })
  it('for an area that is off, the proposal switches it on first', () => {
    startEngine()
    const r = startPlay('leisure-block')
    expect(changesModel().open.find(x => x.id === r.proposal).ops.map(o => [o.path, o.to])).toEqual([['areas.leisure.on', true], ['areas.leisure.minutes', 60]])
    const g = startPlay('looks-grooming')
    expect(changesModel().open.find(x => x.id === g.proposal).ops.map(o => o.path)).toEqual(['areas.looks.on', 'areas.looks.haircut'])
    // both wait in Now as proposed, and use the week's two slots; neither is offered again as worth switching on
    const pb = playbook()
    expect(pb.now.filter(e => e.pending).map(e => e.id).sort()).toEqual(['leisure-block', 'looks-grooming'])
    expect(pb.slots).toBe(0)
    expect(ids(pb.switchOn)).not.toContain('leisure-block')
    expect(playbookModel().sections[0].cards.find(c => c.id === 'looks-grooming').action).toEqual({kind: 'pending', label: 'Review in Mentor', note: 'Proposed. It starts when you accept it.'})
  })
  it('a play that changes nothing is recorded as started: in place, and its field asked for', () => {
    startEngine()
    state.log = {}
    edit('areas.mood.on', true)
    expect(ciFields()).not.toContain('out')                    // daylight is not one of Mood's own check-in fields
    expect(startPlay('mood-daylight', {now: NOW})).toEqual({ok: true, started: true})
    expect(startedPlays()).toEqual({'mood-daylight': K})
    expect(ids(playbook().inPlace)).toContain('mood-daylight')
    expect(ciFields()).toContain('out')
    expect(normalize(JSON.parse(JSON.stringify(exportState()))).engine.plays).toEqual({'mood-daylight': K})
    expect(stopPlay('mood-daylight')).toEqual({ok: true})
    expect(startedPlays()).toEqual({})
    expect(state.engine.plays).toBeUndefined()
    expect(ids(playbook().inPlace)).not.toContain('mood-daylight')
    expect(ciFields()).not.toContain('out')
  })
  it('without a live definition: a core area is switched on and the play recorded; a newer area needs a plan', () => {
    seed(threeWeeks())
    expect(state.areas).toEqual(['sleep', 'train', 'fuel'])
    expect(startPlay('mood-breathing')).toEqual({ok: true, started: true})
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'mood'])
    expect(ciFields()).toContain('stress')
    expect(startPlay('leisure-block')).toEqual({error: 'Start a plan with your Mentor first. The newer areas run on it.'})
    expect(startPlay('nope')).toEqual({error: 'That play is not in the playbook.'})
    expect(startPlay('leisure-myth').error).toBeTruthy()
  })
  it('actStartPlay says what happened', () => {
    startEngine()
    state.log = {}
    actStartPlay('train-move')
    expect(said.pop()).toBe('Started: 7,000 steps and a walk after lunch. It counts from today.')
    actStartPlay('leisure-block')
    expect(said.pop()).toBe('Filed as a proposal. Accept it in the Mentor to start.')
    actStartPlay('nope')
    expect(said.pop()).toBe('That play is not in the playbook.')
  })
  it('the engine’s stored plays are bounded: ids and days only', () => {
    const e = normalize({engine: {plays: {'ok-play': '2026-11-30', 'Bad Id': '2026-11-30', other: 'yesterday', n: 5}}}).engine
    expect(e.plays).toEqual({'ok-play': '2026-11-30'})
    expect(normalize({engine: {plays: []}}).engine.plays).toBeUndefined()
  })
})

describe('the cost of waiting', () => {
  it('is arithmetic on the person’s own numbers: a year, and five years now against a year later', () => {
    const p = playById('leisure-block')
    expect(waitingCost(p, {areas: {leisure: {minutes: 30}}})).toEqual({unit: 'hours', perYear: 26, nowVsLater: {startNow: 130, startInAYear: 104, horizonYears: 5}})
    expect(waitingCost(p, {areas: {leisure: {minutes: 60}}}, null, {horizonYears: 10}).nowVsLater).toEqual({startNow: 520, startInAYear: 468, horizonYears: 10})
    const money = base({accrues: () => ({unit: 'money', per: 'month', amount: 250})})
    expect(waitingCost(money, {})).toEqual({unit: 'money', perYear: 3000, nowVsLater: {startNow: 15000, startInAYear: 12000, horizonYears: 5}})
    expect(waitingCost(base({accrues: () => ({unit: 'minutes', per: 'day', amount: 20})}), {}).perYear).toBe(122)   // 20 × 365 / 60
    expect(waitingCost(base({accrues: () => ({unit: 'pages', per: 'day', amount: 10})}), {})).toMatchObject({unit: 'pages', perYear: 3650})
  })
  it('is nothing for a play with no accumulating quantity, or a faulty one', () => {
    expect(waitingCost(playById('leisure-tick'), {})).toBeNull()
    expect(waitingCost(null, {})).toBeNull()
    for (const q of [null, {}, {unit: 'minutes', per: 'year', amount: 5}, {unit: 'minutes', per: 'day', amount: 0}, {unit: '', per: 'day', amount: 5}, {unit: 'minutes', per: 'day', amount: NaN}]) expect(waitingCost(base({accrues: () => q}), {})).toBeNull()
    expect(waitingCost(base({accrues: () => { throw new Error('x') }}), {})).toBeNull()
  })
  it('the core plays that accumulate read the definition’s own hours', () => {
    startEngine()
    expect(waitingCost(playById('train-lift'), config())).toEqual({unit: 'hours', perYear: 156, nowVsLater: {startNow: 780, startInAYear: 624, horizonYears: 5}})   // 3 × 60 min a week
    expect(waitingCost(playById('focus-block'), config()).perYear).toBe(390)   // 90 minutes on 5 work days
    expect(waitingCost(playById('train-lift'), {})).toBeNull()
  })
})

describe('playbookModel and areaPlaysModel', () => {
  it('four sections of cards, each with its facts in words and why it is ranked where it is', () => {
    startEngine()
    edit('areas.leisure.on', true)
    state.log = {}
    const m = playbookModel()
    expect(m.sections.map(s => [s.id, s.t])).toEqual([['now', 'Now'], ['next', 'Next'], ['later', 'Later'], ['inPlace', 'In place']])
    expect(m.pace).toBe('Two new things a week, from your plan’s pace. Starting everything at once rarely holds, so the list is staggered: two now, two next week, the rest later.')
    expect(m.sections[0].cards).toHaveLength(2)
    const all = m.sections.flatMap(s => s.cards).concat(m.switchOn)
    for (const c of all) {
      expect(c.why).toMatch(/^(Ranked up because|Nothing lifts it).*[.]$/)
      expect(c.cost.minutesTxt).toMatch(/No extra time|a week$/)
      expect(['Free', 'Costs money: check the price']).toContain(c.cost.moneyTxt)
      expect(c.first.txt.length).toBeGreaterThan(8)
      expect(c.lasts.txt.length).toBeGreaterThan(8)
      expect(c.evidence.t).toBe(VLABEL[c.evidence.c])
      expect(AREAS.find(a => a.id === c.area).t).toBe(c.areaT)
    }
    const block = all.find(c => c.id === 'leisure-block')
    expect(block).toMatchObject({
      t: 'An hour of the hobby a week', areaT: 'Leisure',
      cost: {minutes: 60, minutesTxt: '1 h a week', moneyTxt: 'Free', effortTxt: 'Easy to keep up'},
      first: {days: 7, txt: 'Within about a week'}, lasts: {id: 'holds', txt: 'Holds while you keep it up'}, evidence: {c: 'l', t: 'Partly'},
      why: 'Ranked up because it pays within a week; held back because the evidence is partial.',
      wait: 'About 26 hours a year. Over 5 years that is 130 hours starting now, against 104 hours starting in a year.',
      action: {kind: 'propose', label: 'Start'},
    })
    const lift = all.find(c => c.id === 'train-lift')
    expect(lift.why).toBe('Ranked up because the benefit is large, it compounds and the evidence holds up; held back because it takes 3 h a week and it is hard work.')
    expect(lift.action).toEqual({kind: 'none', label: '', note: 'Already part of your days'})
    expect(all.find(c => c.id === 'sleep-regular')).toMatchObject({multiplier: true})
    expect(m.switchOn.every(c => c.action.kind === 'propose')).toBe(true)
  })
  it('says so when the week’s slots are used', () => {
    startEngine()
    state.log = {}
    for (const e of playbook().now) startPlay(e.id)
    const m = playbookModel()
    expect(m.sections[0].cards).toEqual([])
    expect(m.slotsNote).toBe('You have started 2 this week. The next ones wait until those have settled.')
    expect(m.sections[0].empty).toBe(m.slotsNote)
    expect(m.sections[3].cards.filter(c => c.canStop)).toHaveLength(2)
    expect(m.sections[3].cards.find(c => c.canStop).action.note).toMatch(/^Started (30 November|November 30)$/)
  })
  it('one area’s plays, each with where it stands', () => {
    startEngine()
    state.log = {}
    expect(areaPlaysModel('sleep').map(c => [c.id, c.bucket])).toEqual([['sleep-regular', 'inPlace']])
    expect(areaPlaysModel('looks').map(c => c.bucket)).toEqual(['off', 'off', 'off'])
    expect(areaPlaysModel('leisure').map(c => [c.id, c.bucket])).toEqual([['leisure-block', 'off'], ['leisure-tick', 'off']])
    edit('areas.leisure.on', true)
    expect(areaPlaysModel('leisure').map(c => c.bucket).every(b => ['now', 'next', 'later'].includes(b))).toBe(true)
    expect(areaPlaysModel('nope')).toEqual([])
    setL(K, 'veg', 2)
    expect(areaPlaysModel('fuel').map(c => c.id).sort()).toEqual(['fuel-creatine', 'fuel-protein', 'fuel-real'])
  })
})
