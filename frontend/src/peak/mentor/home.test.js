import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state, fresh, setToast } from '../store.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import '../engine/index.js'
import { setPerson, draft, propose, config, edit, engineStatus, changesModel } from '../engine/commands.js'
import { rehearse } from '../engine/tune.js'
import { PATHS } from '../engine/config.js'
import {
  mentorHomeModel, POLICY_T, actSimulate, actAccept, actDecline, actRevert, actPlanEdit, actEndTrade, actFloor, actFirstSeed, mentorLive,
} from './home.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const tick = () => Promise.resolve()
const COURSE = {
  name: 'Statistics', provider: 'Open University', unlocks: 'the analyst role', cost: 400, hoursPerWeek: 4, weeks: 12, firstBenefit: 3,
  alternatives: [{name: 'Free textbook', cost: 0, hoursPerWeek: 4, weeks: 16}], verify: ['Current price', 'Start date', 'Recognised by employers'], status: 'weighing',
}
let said = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  said = []
  setToast(msg => said.push(msg))
})
afterEach(() => { vi.useRealTimers(); setToast(null) })

describe('the Mentor’s home, by status', () => {
  it('not started: what the Mentor is, in two sentences, and nothing else to decide', () => {
    seed(fresh())
    const m = mentorHomeModel()
    expect(m).toMatchObject({status: 'default', statusTxt: 'Not started', live: false, learned: null, plan: null, open: []})
    expect(m.state).toMatchObject({line: 'Not started. The app runs on its defaults.', rehearsal: false})
    expect(m.first.lead).toHaveLength(2)
    expect(m.first).toMatchObject({seed: false, known: false})
    expect(m.mission).toMatchObject({text: '', set: false})
    expect(m.links.map(l => l.v)).toEqual(['playbook', 'simulate', 'profile', 'week'])
    expect(mentorLive()).toBe(false)
  })
  it('not started, with history: "Start from what the app already knows" fills in and says what is still needed', () => {
    seed(threeWeeks())
    expect(mentorHomeModel().first.seed).toBe(true)
    expect(actFirstSeed()).toEqual({ok: true, go: 'profile', text: 'Filled in from the app. Still needed: age, sex.'})
    expect(said).toEqual(['Filled in from the app. Still needed: age, sex.'])
    expect(engineStatus()).toBe('default')
    expect(mentorHomeModel().first).toMatchObject({known: true, missing: [{id: 'body.age', t: 'Age'}, {id: 'body.sex', t: 'Sex'}]})
    setPerson({body: {age: 22, sex: 'm'}})
    expect(actFirstSeed()).toEqual({ok: true, go: 'simulate', text: ''})
    expect(engineStatus()).toBe('rehearsal')
  })
  it('rehearsing: the readiness, the mission from the answers, and the draft read-only', () => {
    seed(threeWeeks())
    setPerson({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, areas: {direction: {mission: 'Build tools people rely on'}}})
    draft()
    expect(mentorHomeModel().state).toMatchObject({line: 'A plan is built and not rehearsed yet.', rehearsal: true, readiness: null})
    rehearse()
    const m = mentorHomeModel()
    expect(m.state).toMatchObject({line: 'Rehearsing. Readiness 97 of 100.', sub: 'Read the rehearsal, then start it there.', readiness: 97})
    expect(m.mission).toEqual({text: 'Build tools people rely on', set: true, where: 'answers', prompt: expect.any(String)})
    expect(m.first).toBeNull()
    expect(m.learned.lines[0]).toBe('The engine knows you from 21 days.')
    expect(m.plan).toMatchObject({which: 'draft', live: false})
    expect(m.plan.sections.flatMap(s => s.rows.concat((s.groups || []).flatMap(g => g.rows))).some(r => r.can)).toBe(false)
    setPerson({body: {kg: 71}})
    expect(mentorHomeModel().state).toMatchObject({line: 'Rehearsing. Your answers changed since this plan was built.', sub: 'Build it again from your profile.', stale: true})
  })
  it('running: since when, what it has learned, the plan by section with how each value is edited', () => {
    startEngine({areas: {direction: {mission: 'M'}}})
    const m = mentorHomeModel({now: new Date(2026, 11, 3, 12)})
    expect(m.state.line).toBe(`Running since ${new Date(2026, 10, 30).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})} (3 days).`)
    expect(m).toMatchObject({live: true, mission: {text: 'M', where: 'plan'}, openNote: expect.stringMatching(/^Nothing is waiting/)})
    expect(mentorLive()).toBe(true)
    const p = mentorHomeModel().plan
    expect(p.sections.map(s => s.id)).toEqual(['food', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout'])
    const rows = Object.fromEntries(p.sections.flatMap(s => s.rows.concat((s.groups || []).flatMap(g => g.rows.concat(g.onRow)))).map(r => [r.path, r]))
    // every value of the schema is there, once
    expect(Object.keys(rows).sort()).toEqual(Object.keys(PATHS).filter(path => !/^areas\.(sleep|train|fuel|focus|mood|people|limits)\.on$/.test(path)).sort())
    const kinds = path => [rows[path].kind, rows[path].can]
    expect(kinds('food.kcal')).toEqual(['number', true])
    expect(kinds('sleep.bed')).toEqual(['time', true])
    expect(kinds('sleep.trade')).toEqual(['trade', true])                    // no trade: the button that opens the trade form
    expect(rows['sleep.trade'].action).toEqual({kind: 'open', label: 'Trade sleep for a deadline'})
    expect(kinds('train.split')).toEqual(['choice', true])
    expect(kinds('train.days')).toEqual(['days', true])
    expect(kinds('train.avoid')).toEqual(['list', true])
    expect(kinds('identity.who')).toEqual(['long', true])
    expect(kinds('identity.areas')).toEqual(['list', true])
    expect(kinds('areas.learning.recall')).toEqual(['bool', true])
    expect(kinds('areas.money.on')).toEqual(['bool', true])
    expect(kinds('policy.sleepFloor')).toEqual(['floor', true])
    expect(rows['policy.sleepFloor'].floor).toEqual({week: 6, night: 5, weekMin: 5, weekMax: 8, nightMin: 4, step: .25})
    expect(rows['policy.adherence']).toMatchObject({kind: 'choice', valueTxt: '80%', can: true})
    expect(rows['policy.adherence'].options.map(o => o.t)).toEqual(['50%', '55%', '60%', '65%', '70%', '75%', '80%', '85%', '90%', '95%', '100%'])
    // objects and lists with an editor on another page link to it
    expect(rows['train.program']).toMatchObject({kind: 'link', can: false, link: {v: 'gym', t: 'Gym', label: 'Change it on Gym'}})
    expect(rows['identity.rules'].link).toMatchObject({v: 'character', to: 'c-rule'})
    expect(rows['identity.season'].link).toMatchObject({v: 'system', t: 'Overview'})
    // and the ones whose path declares a form are edited here, with it
    for (const path of ['train.cardio', 'day.focus', 'day.read', 'areas.direction.goals', 'areas.direction.paths', 'areas.career.courses', 'areas.ai.tasks', 'areas.health.routines', 'areas.home.tasks', 'areas.home.admin', 'areas.comms.rehearse']) {
      expect(rows[path], path).toMatchObject({kind: 'form', can: true, link: null})
    }
    expect(rows['areas.career.courses']).toMatchObject({count: 0, max: 5, action: {kind: 'open', label: 'Add a course'}})
    expect(kinds('areas.career.goalDays')).toEqual(['days', true])
    // nothing that holds objects is left without an editor
    expect(Object.values(rows).filter(r => r.kind === 'fixed').map(r => r.path)).toEqual([])
    expect(rows['layout.today']).toMatchObject({kind: 'arrange', can: false, arrange: ['today']})
    // rules and won'ts are shown with their placeholders filled in
    expect(rows['identity.wont'].valueTxt).toMatch(/No caffeine after \d/)
    expect(rows['identity.wont'].valueTxt).not.toMatch(/[{}]/)
    // each engine setting is explained in one plain line
    const policy = p.sections.find(s => s.id === 'policy').rows
    expect(policy.map(r => r.explain)).toEqual(Object.values(POLICY_T))
    expect(policy.every(r => r.explain && r.can)).toBe(true)
    // the areas: one group each, the ones that are on first; the core eight are switched under Identity
    const groups = p.sections.find(s => s.id === 'areas').groups
    expect(groups.map(g => g.id)).toEqual(['health', 'looks', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'community', 'direction', 'leisure'])
    edit('areas.money.on', true)
    expect(mentorHomeModel().plan.sections.find(s => s.id === 'areas').groups[0]).toMatchObject({id: 'money', on: true, line: 'On · 5 values'})
  })
})

describe('proposals', () => {
  it('an ordinary change: source, every value as from → to, the simulated before and after, the limits', async () => {
    startEngine()
    const rules = config().identity.rules.filter(r => !/Steps/.test(r.t)).concat({t: 'No caffeine after {coffee}.', m: 'none'})
    const id = propose({source: 'review', title: 'Eat a little more', why: 'Your weight is falling faster than planned.', ops: [{path: 'food.kcal', to: 2100}, {path: 'identity.rules', to: rules}]})
    let c = mentorHomeModel().open[0]
    expect(c).toMatchObject({id, kind: 'change', title: 'Eat a little more', why: 'Your weight is falling faster than planned.', source: 'review', sourceTxt: 'Weekly review', whenTxt: 'Today', sim: null, canSimulate: true, trade: null, course: null, confirm: null, acceptLabel: 'Accept'})
    expect(c.ops[0]).toEqual({path: 'food.kcal', label: 'Calories', fromTxt: '2,030 kcal', toTxt: '2,100 kcal', known: true, wide: false})
    expect(c.ops[1]).toMatchObject({label: 'Rules', lines: true, removed: ['Steps target every day.']})
    expect(c.ops[1].added).toEqual([expect.stringMatching(/^No caffeine after \d+:\d\d [ap]m\.$/)])
    expect(c.limits).toMatch(/^Never below the calorie floor/)
    await tick()                                                               // the engine simulates every proposal once it is filed
    c = mentorHomeModel().open[0]
    expect(c.canSimulate).toBe(false)
    expect(c.sim.moved).toEqual([{id: 'kgPerWeek', t: 'Weight a week', fromTxt: '−0.39 kg', toTxt: '−0.33 kg'}])
    expect(c.sim).toMatchObject({appear: [], gone: [], quiet: ''})
    // a proposal that arrived without a simulation gets one from the button
    state.engine.changes[state.engine.changes.length - 1].sim = null
    expect(mentorHomeModel().open[0].canSimulate).toBe(true)
    expect(actSimulate(id)).toEqual({ok: true})
    expect(mentorHomeModel().open[0].sim.moved).toHaveLength(1)
    expect(actAccept(id)).toEqual({ok: true, dropped: []})
    expect(config().food.kcal).toBe(2100)
    expect(said).toEqual(['Accepted. It is in your history and can be reverted'])
    const h = mentorHomeModel().history
    expect(h.rows[0]).toMatchObject({id, title: 'Eat a little more', sourceTxt: 'Weekly review', status: 'accepted', statusTxt: 'Accepted', canRevert: true})
    expect(h.rows[0].summary).toBe('Calories: 2,030 kcal → 2,100 kcal; Rules: 1 line added, 1 removed')
    expect(actRevert(id)).toEqual({ok: true})
    expect(config().food.kcal).toBe(2030)
    expect(mentorHomeModel().history.rows[0]).toMatchObject({statusTxt: 'Reverted', canRevert: false})
    expect(actRevert(id)).toEqual({error: 'Only an accepted change can be reverted.'})
  })
  it('a sleep trade: what the hours are for, how long it runs, the priced cost, what would end it early', () => {
    startEngine()
    const id = propose({source: 'mentor', title: 'Trade sleep for the portfolio', why: 'Ten days to the deadline.', ops: [{path: 'sleep.trade', to: {hours: 6.5, until: '2026-12-10', play: 'the portfolio', why: 'The deadline is the 11th.'}}]})
    const c = mentorHomeModel().open[0], until = new Date(2026, 11, 10).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})
    expect(c).toMatchObject({id, kind: 'trade', ops: [], acceptLabel: 'Start the trade', confirm: null})
    expect(c.trade).toMatchObject({
      play: 'the portfolio', why: 'The deadline is the 11th.', hoursTxt: '6 h 30 a night', usualTxt: 'instead of 8 h',
      runsTxt: `11 nights, until ${until}`, boughtTxt: 'About 16.5 hours for the portfolio',
      floorTxt: 'Never planned under 6 h a night on average, or 5 h on any one night.',
      limits: 'A floor the engine will not plan below. No driving tired. Trouble sleeping that goes on for weeks is one for a doctor.',
    })
    expect(c.trade.cost).toHaveLength(3)                                        // the guide's own sentences on short sleep
    expect(c.trade.cost[0]).toMatch(/6 hours a night/)
    expect(c.trade.ends).toEqual([
      `It ends by itself on ${until}. Extending it is a new proposal.`,
      'The engine watches your energy, mood, focus blocks, training and illness against your usual. If 2 of them slip for 3 logged days running, it proposes ending the trade, with 2 recovery nights.',
      'You can end it any day, from Your plan.',
    ])
    expect(actAccept(id)).toMatchObject({ok: true})
    const row = () => mentorHomeModel().plan.sections.find(s => s.id === 'sleep').rows.find(r => r.path === 'sleep.trade')
    expect(row()).toMatchObject({kind: 'trade', running: true, can: true})
    expect(actEndTrade()).toEqual({ok: true})
    expect(config().sleep.trade).toBeNull()
    expect(row()).toMatchObject({running: false, can: true, action: {kind: 'open'}})
  })
  it('a course: the worth-it facts, what to check before paying, and no accepting a priced one unconfirmed', () => {
    startEngine()
    const id = propose({source: 'mentor', title: 'A course: Statistics', why: 'It is what the analyst role asks for.', ops: [{path: 'areas.career.courses', to: [COURSE]}]})
    const c = mentorHomeModel().open[0], x = c.course.items[0]
    expect(c).toMatchObject({id, kind: 'course', ops: [], acceptLabel: 'Accept'})
    expect(x).toMatchObject({name: 'Statistics', provider: 'Open University', unlocks: 'the analyst role', statusT: 'Weighing it', takes: false, confirmed: false, needsConfirm: true})
    expect(x.facts.map(f => [f.t, f.v])).toEqual([
      ['Price', '400'], ['Time', '4 h a week, 12 weeks'], ['In all', '48 hours'], ['First benefit', 'about 3 weeks, as estimated'],
      ['Fits your week', 'Yes'], ['Fits your budget', 'No'],
    ])
    expect(x.verify).toEqual(['Current price', 'Start date', 'Recognised by employers'])
    expect(x.notes).toContain('Free textbook is free (64 hours in all). If it gets you the same thing, it is the one to take.')
    expect(x.notes.some(n => /^Before paying/.test(n))).toBe(false)
    expect(c.confirm).toMatchObject({need: true, label: 'I have checked these myself, with the provider, today.'})
    expect(c.course.limits).toBe('Every named course or qualification says what to verify before paying. No promised outcomes.')
    // unconfirmed: refused, nothing changes
    expect(actAccept(id)).toEqual({error: 'Check the price, the dates and the recognition yourself first, then tick the box.'})
    expect(config().areas.career.courses).toEqual([])
    expect(changesModel().open).toHaveLength(1)
    // ticked: the course is marked confirmed on the proposal, then accepted
    expect(actAccept(id, {confirmed: true})).toEqual({ok: true, dropped: []})
    expect(config().areas.career.courses).toMatchObject([{name: 'Statistics', confirmed: true, status: 'weighing'}])
    // taking it is then a change of its own, and needs no second tick
    const take = propose({source: 'planner', title: 'Start: Statistics', ops: [{path: 'areas.career.courses', to: [{...config().areas.career.courses[0], status: 'accepted'}]}]})
    const t = mentorHomeModel().open[0]
    expect(t).toMatchObject({id: take, kind: 'course', confirm: null, acceptLabel: 'Take it'})
    expect(t.course.items[0]).toMatchObject({takes: true, needsConfirm: false, effect: 'Accepting starts it: 4 h a week go into your week.'})
    expect(actDecline(take)).toEqual({ok: true})
    // a declined change never replaced anything: its row says what it would have set, with no "from"
    expect(mentorHomeModel().history.rows[0]).toMatchObject({id: take, statusTxt: 'Declined', canRevert: false, summary: 'Courses and qualifications: Statistics (taking it)'})
  })
  it('a free course needs no tick; the engine itself refuses to file "take it" for a priced one that is unconfirmed', () => {
    startEngine()
    expect(propose({source: 'mentor', title: 'x', ops: [{path: 'areas.career.courses', to: [{...COURSE, status: 'accepted'}]}]})).toBeNull()
    const id = propose({source: 'mentor', title: 'A free course', ops: [{path: 'areas.career.courses', to: [{...COURSE, cost: 0, verify: []}]}]})
    expect(mentorHomeModel().open[0]).toMatchObject({kind: 'course', confirm: null})
    expect(actAccept(id)).toMatchObject({ok: true})
  })
})

describe('editing the plan from the page', () => {
  it('goes through edit(): checked, recorded as your change, and refused with the schema’s reason', () => {
    startEngine()
    expect(actPlanEdit('food.water', 10)).toEqual({ok: true})
    expect(config().food.water).toBe(10)
    expect(actPlanEdit('food.water', 99)).toEqual({error: 'Between 6 and 14 glasses.'})
    expect(actFloor(6.5, 5.5)).toEqual({ok: true})
    expect(config().policy.sleepFloor).toEqual({week: 6.5, night: 5.5})
    expect(actFloor(3, 3)).toMatchObject({error: expect.any(String)})
    const h = mentorHomeModel().history.rows
    expect(h.map(r => [r.sourceTxt, r.statusTxt])).toEqual([['You', 'Accepted'], ['You', 'Accepted']])
    expect(h[1].summary).toBe('Water: 8 glasses → 10 glasses')
    expect(mentorHomeModel().history.first).toHaveLength(2)
    for (let i = 0; i < 5; i++) actPlanEdit('food.water', 9 + (i % 2) * 2)
    const m = mentorHomeModel().history
    expect(m.first).toHaveLength(5)                                             // the rest is folded
    expect(m.rest.length).toBe(m.rows.length - 5)
  })
})
