// The engine as tools: what Claude can call, and above all what it cannot.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import { state, setL } from '../core.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import { config, accept, changesModel } from './commands.js'
import { PATHS, getPath } from './config.js'
import { SURVIVORSHIP } from './areas/direction.js'
import { engineTools, toolsBrief, TOOL_RESULT_MAX, PROPOSALS_PER_TURN, PROPOSE_TOOLS, LOG_DAYS_MAX } from './tools.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const NAMES = [
  'get_person', 'get_definition', 'get_status', 'get_logs', 'get_playbook', 'get_kpis', 'list_options', 'lookup_guide', 'get_area',
  'simulate_change', 'propose_change', 'propose_sleep_trade', 'propose_course', 'save_goal_path',
]
const READS = NAMES.slice(0, 10)
const utf8 = s => new TextEncoder().encode(s).length
const kit = opts => Object.fromEntries(engineTools(opts).map(t => [t.name, t.execute]))
const changes = () => state.engine.changes.map(c => [c.source, c.status, c.ops.map(o => o.path).join('+')])
// what a tool gets when the model, or anything else, sends nonsense
const JUNK = [undefined, null, 0, 'text', [], [1, 2], {}, {path: 7, ops: 'x', days: 'many', id: {a: 1}, q: ['a'], group: null}, {ops: [null, 3, {}, {path: 'nope', to: {a: [1, {b: 2}]}}], title: {}, why: 9, hours: 'six', until: 20261214, play: null, name: [], cost: '-4', milestones: 'soon', goal: 5}]

const COURSE = {
  name: 'Data analysis certificate', provider: 'A university', unlocks: 'SQL and statistics for analyst roles', cost: 300, hoursPerWeek: 5, weeks: 8, firstBenefit: 2,
  alternatives: [{name: 'A free SQL course', cost: 0, hoursPerWeek: 3, weeks: 6}], verify: ['Current price', 'Next start date', 'Whether employers near you recognise it'],
}
const TRADE = {hours: 6.5, until: '2026-12-14', play: 'the thesis chapter', why: 'It is due on the 15th.'}

beforeEach(() => {
  vi.useFakeTimers({toFake: ['Date']})
  vi.setSystemTime(NOW)
})
afterEach(() => { vi.useRealTimers() })

describe('the tool set', () => {
  it('is these fourteen tools, and none of them can accept, decline or revert', () => {
    const tools = engineTools()
    expect(tools.map(t => t.name)).toEqual(NAMES)
    for (const t of tools) expect(t.name).not.toMatch(/accept|decline|revert|apply|go_?live|start|stop|edit|set_|delete|remove/i)
    expect(PROPOSE_TOOLS).toEqual(NAMES.filter(n => !READS.includes(n)))
  })
  it('imports no command that changes the plan: propose is the only one that writes', () => {
    // the code without its comments (which name the commands it must not call)
    const src = fs.readFileSync(new URL('./tools.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
    expect(src).toMatch(/\bpropose\(\{source: 'mentor'/)
    const imported = [...src.matchAll(/^import \{([^}]+)\} from '\.\/commands\.js'/gm)].flatMap(m => m[1].split(',').map(x => x.trim()))
    expect(imported.sort()).toEqual(['changesModel', 'config', 'definitionModel', 'engineHomeModel', 'engineStatus', 'person', 'propose'])
    for (const banned of ['accept', 'decline', 'revert', 'editAll', 'goLive', 'setPerson', 'startPlay', 'stopPlay', 'setL', 'save', 'replaceState']) {
      expect(src).not.toMatch(new RegExp(`\\b${banned}\\s*\\(`))
    }
    expect(src).not.toMatch(/state\.[a-zA-Z.[\]]+\s*=[^=]/)          // nothing is assigned into the state
    expect(src).not.toMatch(/\bfetch\s*\(|localStorage|document\.|window\./)
  })
  it('each has a name, a description and an object schema the relay accepts', () => {
    for (const t of engineTools()) {
      expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
      expect(t.description.trim().length).toBeGreaterThan(40)
      expect(utf8(t.description)).toBeLessThanOrEqual(1024)              // api/ai.js maxToolDescriptionBytes
      expect(t.inputSchema.type).toBe('object')
      expect(typeof t.inputSchema.properties).toBe('object')
      expect(utf8(JSON.stringify(t.inputSchema))).toBeLessThanOrEqual(4096)    // maxToolSchemaBytes
      for (const k of t.inputSchema.required || []) expect(Object.keys(t.inputSchema.properties)).toContain(k)
      expect(typeof t.execute).toBe('function')
    }
    expect(engineTools().length).toBeLessThanOrEqual(16)                 // api/ai.js maxTools
  })
})

describe('every tool, on any engine and any input', () => {
  const setups = {
    'a live engine': () => startEngine(),
    'a default engine with three weeks of logs': () => seed(threeWeeks()),
    'a blank state': () => seed({}),
    'a state someone edited by hand': () => seed({engine: {status: 'live', config: {v: 1, food: 'x'}, changes: 'no', person: 7}, log: {'2026-11-29': {mood: {a: 1}, train: '<b>', nope: 3}}, sleep: {'2026-11-29': {b: 'late'}}, lifts: {'2026-11-29': {squat: 'heavy'}}, done: {'2026-11-29': 5}, people: [{n: 'Sam Lastname', r: 'friend'}], w: {'2026-11-29': 'x'}}),
  }
  for (const [name, setup] of Object.entries(setups)) {
    it(`returns bounded JSON and never throws: ${name}`, async () => {
      setup()
      for (const t of engineTools({maxProposals: 99})) {
        for (const input of JUNK.concat([{days: 28}, {days: 9999}, {group: 'areas'}, {group: 'areas', area: 'career'}, {id: 'people'}, {path: 'sleep.trade'}, {q: 'creatine'}])) {
          const out = await t.execute(input)
          expect(out, t.name).toBeTypeOf('object')
          expect(out).not.toBeNull()
          const text = JSON.stringify(out)
          expect(text.length, `${t.name} ${JSON.stringify(input)}`).toBeLessThanOrEqual(TOOL_RESULT_MAX)
          expect(JSON.parse(text)).toEqual(out)                          // plain JSON: nothing lost on the wire
        }
      }
    })
  }
  it('says so, as {error}, when nothing is running', async () => {
    seed(threeWeeks())
    const T = kit()
    for (const n of ['simulate_change', 'propose_change', 'propose_sleep_trade', 'propose_course', 'save_goal_path']) {
      const out = await T[n]({ops: [{path: 'sleep.bed', to: '23:00'}], ...TRADE, ...COURSE, goal: 'x', milestones: [{t: 'y'}], title: 't'})
      expect(out.error, n).toMatch(/No plan is running yet/)
    }
    expect(state.engine.changes).toEqual([])
    expect((await T.get_status()).canPropose).toBe(false)
    expect((await T.get_definition()).error).toMatch(/no plan yet/)
    // reading the person's logs needs no plan
    expect((await T.get_logs({days: 7})).rows.length).toBe(6)
  })
})

describe('reading', () => {
  beforeEach(() => { startEngine() })

  it('get_person: the person model the engine holds', async () => {
    const out = await kit().get_person()
    expect(out).toMatchObject({known: true, complete: true, missing: [], person: {body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], pace: 'steady'}})
  })
  it('get_definition: everything at a glance, or one group with its values and reasons', async () => {
    const T = kit(), all = await T.get_definition()
    expect(all.which).toBe('live')
    expect(all.sections.map(s => s.id)).toEqual(['food', 'sleep', 'train', 'day', 'identity', 'areas', 'policy', 'layout'])
    expect(all.sections[1].rows).toEqual([{path: 'sleep.wake', label: 'Wake', valueTxt: '7:30 am'}, {path: 'sleep.bed', label: 'Bed', valueTxt: '11:30 pm'}, {path: 'sleep.trade', label: 'Sleep trade', valueTxt: 'None'}])
    expect(all.areasOff).toContain('career')
    const sleep = await T.get_definition({group: 'sleep'})
    expect(sleep.rows[1]).toEqual({path: 'sleep.bed', label: 'Bed', value: '23:30', valueTxt: '11:30 pm', why: '8 hours before your wake time. Last caffeine at 2:30 pm, 9 hours before bed.'})
    const career = await T.get_definition({group: 'areas', area: 'career'})
    expect(career.rows.map(r => r.path)).toContain('areas.career.courses')
    expect(career.rows.every(r => r.path.startsWith('areas.career.'))).toBe(true)
    expect((await T.get_definition({group: 'nope'})).error).toBe('Not a group.')
  })
  it('get_status: the engine, the latest simulation, what it learned, last week, and what is waiting', async () => {
    const T = kit()
    await T.propose_change({title: 'Bed at half past midnight', why: 'A test.', ops: [{path: 'sleep.bed', to: '00:30'}]})
    const out = await T.get_status()
    expect(out).toMatchObject({today: '2026-11-30', weekday: 'Monday', engine: 'live', canPropose: true, person: {complete: true}})
    expect(out.rehearsal.readiness).toEqual({score: 100, txt: 'Ready', lostTo: []})
    expect(out.rehearsal.flags).toEqual({block: [], warn: [], note: []})
    expect(out.learned[0]).toMatch(/21 days of your logs/)
    expect(out.lastWeek.rows.map(r => r.id)).toEqual(['kept', 'weight', 'sleep', 'sessions'])
    expect(out.open).toEqual([{id: state.engine.changes[0].id, from: 'Your mentor', title: 'Bed at half past midnight', sets: ['sleep.bed → 12:30 am']}])
  })
  it('get_logs: numbers and ids only, at most 28 days, and never a note', async () => {
    state.notes = {'2026-11-29': 'Felt awful after the party at Jamie’s'}
    setL('2026-11-29', 'risk', 1)
    state.done = {'2026-11-29': {wake: 'd', phone: 's', who: 'p1'}}
    const T = kit(), out = await T.get_logs({days: 400})
    expect(out.days).toBe(LOG_DAYS_MAX)
    expect(out.rows.length).toBe(21)
    expect(out.rows[0]).toEqual({
      d: '2026-11-29', sleep: {bed: '01:10', wake: '09:20', h: 8.2}, kg: 71,
      f: {mood: 4, energy: 3, train: 'rest', steps: 2, protein: 1, veg: 1, crea: 1, caf: 1, phone: 1, drinks: 0}, done: ['wake'], skipped: ['phone'],
    })
    expect(out.rows.find(r => r.lifts).lifts).toEqual({squat: [65, 8, 3], push: [45, 8, 3], pull: [0, 8, 3]})
    expect(JSON.stringify(out)).not.toMatch(/Jamie|party|risk|Back squat/)
    expect((await T.get_logs()).days).toBe(14)
    expect(out.fields.mood).toBe('Mood: 1 Low, 2 Flat, 3 OK, 4 Good, 5 Great')
  })
  it('get_playbook and get_kpis: the engine’s own ranking and tracker', async () => {
    const T = kit(), pb = await T.get_playbook(), k = await T.get_kpis()
    expect(pb.running).toBe(true)
    expect(pb.now[0]).toMatchObject({id: 'train-move', area: 'Training', evidence: 'Holds up', first: 'Within about a week'})
    expect(pb.inPlace.length).toBeGreaterThan(0)
    expect(k.tracked.map(r => r.id)).toEqual(['sleep-bed', 'fuel-protein', 'train-session'])
    expect(k.path).toBe('areas.direction.kpis')
    expect(Object.hasOwn(PATHS, k.path)).toBe(true)
  })
  it('list_options: what a path accepts, so only valid values are proposed', async () => {
    const T = kit()
    expect(await T.list_options({path: 'train.split'})).toEqual({
      path: 'train.split', label: 'Split', group: 'train', accepts: PATHS['train.split'].hint, now: 'Full body, 3 days', value: 'full3',
      options: [{id: 'full2', t: 'Full body, 2 days'}, {id: 'full3', t: 'Full body, 3 days'}, {id: 'ul4', t: 'Upper / lower, 4 days'}, {id: 'ulf5', t: 'Upper / lower plus a fifth day'}, {id: 'ppl6', t: 'Push / pull / legs, 6 days'}],
    })
    const bad = await T.list_options({path: 'sleep.bedtime'})
    expect(bad.error).toMatch(/Not something a proposal can change/)
    expect(bad.closest).toEqual(['sleep.wake', 'sleep.bed', 'sleep.trade'])
    const all = (await T.list_options()).groups.flatMap(g => g.paths)
    expect(all.sort()).toEqual(Object.keys(PATHS).sort())
  })
  it('lookup_guide: the guide the claims agent searches, with the protocol and the limit lines', async () => {
    const T = kit(), out = await T.lookup_guide({q: 'creatine strength'})
    expect(out.found[0]).toMatchObject({name: 'Creatine monohydrate', verdict: 'Holds up', topic: 'Supplements'})
    expect((await T.lookup_guide({q: 'alcohol drinks a week'})).found.some(x => x.topic === 'Limit' && x.name === 'Alcohol')).toBe(true)
    expect((await T.lookup_guide({q: 'zzzzqqq'})).found).toEqual([])
    expect((await T.lookup_guide({})).error).toBeTruthy()
    expect((await T.lookup_guide({query: 'creatine'})).found.length).toBeGreaterThan(0)       // the claims agent's own name for the input
  })
  it('get_area: its answers, values and limits; People gives first names and roles only', async () => {
    state.people = [{id: 'p1', n: 'Sam Lastname', r: 'friend', last: '2026-11-20'}]
    const T = kit(), money = await T.get_area({id: 'money'}), people = await T.get_area({id: 'people'}), health = await T.get_area({id: 'health'})
    expect(money.limits).toBe('Arithmetic on your own numbers only. No investment, tax, debt or product advice of any kind.')
    expect(health.limits).toMatch(/organises care and never gives it/)
    expect(money.values.map(v => v.path)).toContain('areas.money.selfInvest')
    expect(money.on).toBe(false)
    expect(people.circle).toEqual([{name: 'Sam', role: PROLE_T('friend'), daysSinceContact: 10}])
    expect(JSON.stringify(people)).not.toMatch(/Lastname/)
    expect((await T.get_area({id: 'nope'})).areas.length).toBe(18)
  })
})
// the People area's own label for a role
import { PROLE } from '../people.js'
const PROLE_T = r => PROLE[r].t

describe('simulate_change', () => {
  beforeEach(() => { startEngine() })
  it('gives the before and after, and files nothing', async () => {
    const before = JSON.stringify(state.engine)
    const out = await kit().simulate_change({ops: [{path: 'sleep.bed', to: '00:30'}, {path: 'food.kcal', to: 900}]})
    expect(out.ok).toBe(true)
    expect(out.moved).toEqual([{what: 'Readiness', from: '100', to: '92'}, {what: 'Free hours a week', from: '53 h 20', to: '60 h 20'}, {what: 'Sleep a night', from: '8 h 00', to: '7 h 00'}])
    expect(out.flagsThatAppear).toEqual(['The night is 7 h 00, and you said you need 8 h 00.'])
    expect(out.readiness).toEqual({before: 100, after: 92})
    expect(out.dropped).toEqual([{path: 'food.kcal', why: 'Under the floor of 1,720 kcal: the plan never goes below resting need.'}])
    expect(JSON.stringify(state.engine)).toBe(before)
  })
  it('refuses nonsense with a reason', async () => {
    const T = kit()
    expect((await T.simulate_change({})).error).toBe('Give at least one {path, to}.')
    const out = await T.simulate_change({ops: [{path: 'engine.status', to: 'default'}, {path: '__proto__', to: 1}]})
    expect(out.ok).toBe(false)
    expect(out.dropped.map(d => d.why)).toEqual(['Not something a proposal can change.', 'Not something a proposal can change.'])
  })
})

describe('propose_change', () => {
  beforeEach(() => { startEngine() })
  it('drops invalid ops with reasons and files the rest as the mentor’s, open, with its simulation', async () => {
    const seen = [], T = kit({onPropose: id => seen.push(id)}), live = JSON.stringify(config())
    const out = await T.propose_change({title: 'Bed at half past midnight <script>', why: 'You asked for a later evening.', ops: [{path: 'sleep.bed', to: '00:30'}, {path: 'food.kcal', to: 900}, {path: 'engine.status', to: 'x'}]})
    const c = state.engine.changes[0]
    expect(out).toMatchObject({
      id: c.id, status: 'open', accepted_ops: [{path: 'sleep.bed', to: '00:30', toTxt: '12:30 am'}],
      dropped: [{path: 'engine.status', why: 'Not something a proposal can change.'}, {path: 'food.kcal', why: 'Under the floor of 1,720 kcal: the plan never goes below resting need.'}],
    })
    expect(out.simulated.moved.map(m => m.what)).toEqual(['Readiness', 'Free hours a week', 'Sleep a night'])
    expect(c).toMatchObject({source: 'mentor', status: 'open', title: 'Bed at half past midnight script', why: 'You asked for a later evening.', ops: [{path: 'sleep.bed', to: '00:30'}]})
    expect(c.sim.after.moved.length).toBe(3)
    expect(seen).toEqual([c.id])
    // a proposal is only a proposal: the running plan is what it was until the person accepts
    expect(JSON.stringify(config())).toBe(live)
    expect(accept(c.id).ok).toBe(true)
    expect(config().sleep.bed).toBe('00:30')
  })
  it('files nothing when no op survives, or when the plan already has the values', async () => {
    const T = kit()
    expect(await T.propose_change({title: 't', why: 'w', ops: [{path: 'food.kcal', to: 900}]})).toMatchObject({id: null, accepted_ops: [], error: 'Nothing was filed: no value passed its check.'})
    expect(await T.propose_change({title: 't', why: 'w', ops: [{path: 'sleep.bed', to: '23:30'}]})).toMatchObject({id: null, error: 'Nothing was filed: the plan already has those values.'})
    expect((await T.propose_change({})).id).toBeNull()
    expect(state.engine.changes).toEqual([])
  })
  it('never files a change that is already waiting, whoever filed it', async () => {
    const seen = [], T = kit({onPropose: id => seen.push(id)})
    const a = await T.propose_change({title: 'Later bed', why: 'w', ops: [{path: 'sleep.bed', to: '00:30'}]})
    const b = await T.propose_change({title: 'The same, worded differently', why: 'w', ops: [{path: 'sleep.bed', to: '0:30'}]})
    expect(b).toMatchObject({id: a.id, duplicate: true})
    expect(changes()).toEqual([['mentor', 'open', 'sleep.bed']])
    expect(seen).toEqual([a.id])
  })
  it(`files at most ${PROPOSALS_PER_TURN} in one reply`, async () => {
    const T = kit()
    for (const bed of ['23:00', '23:15', '23:45']) expect((await T.propose_change({title: bed, why: 'w', ops: [{path: 'sleep.bed', to: bed}]})).id).toBeTruthy()
    const fourth = await T.propose_change({title: 'One more', why: 'w', ops: [{path: 'sleep.bed', to: '00:00'}]})
    expect(fourth).toMatchObject({id: null, error: '3 proposals in one reply is the limit: a few at a time. Tell the person what else you would look at next.'})
    expect(await T.save_goal_path({goal: 'g', milestones: [{t: 'm'}]})).toMatchObject({id: null})
    expect(changesModel().open.length).toBe(3)
    // the next reply gets a fresh allowance
    expect((await kit().propose_change({title: 'Next turn', why: 'w', ops: [{path: 'sleep.bed', to: '00:00'}]})).id).toBeTruthy()
  })
})

describe('propose_sleep_trade', () => {
  beforeEach(() => { startEngine() })
  it('files a priced trade with a named play and an end date', async () => {
    const out = await kit().propose_sleep_trade(TRADE), c = state.engine.changes[0]
    expect(c).toMatchObject({source: 'mentor', status: 'open', title: 'Sleep trade: 6 h 30 a night until 2026-12-14', ops: [{path: 'sleep.trade', to: {hours: 6.5, until: '2026-12-14', play: 'the thesis chapter', why: 'It is due on the 15th.'}}]})
    expect(c.why).toMatch(/^About 22\.5 hours over 15 nights for the thesis chapter\. What it may cost, in your guide’s words: Two weeks at 6 hours a night impaired thinking/)
    expect(c.why).toMatch(/It ends early if two of your own signals slip\./)
    expect(out).toMatchObject({id: c.id, usualHours: 8, hoursBought: 22.5, nights: 15, floor: {week: 6, night: 5}})
    expect(out.cost.length).toBeGreaterThanOrEqual(2)
    expect(out.endsEarly).toMatch(/2 recovery nights, when 2 of the person’s own signals .* last 3 logged days/)
    expect(config().sleep.trade).toBeNull()
  })
  it('refuses a trade below the floor, with no end, with no play, too long, or that is not shorter', async () => {
    const T = kit()
    const no = async (over, why) => expect(await T.propose_sleep_trade({...TRADE, ...over})).toMatchObject({id: null, error: expect.stringMatching(why), note: 'Nothing was filed.'})
    await no({hours: 5.5}, /^Under the floor of 6 hours a night\. The engine does not plan below it\.$/)
    await no({hours: 3}, /Under the floor/)
    await no({hours: 8}, /A trade plans less than your usual 8 hours/)
    await no({until: ''}, /needs the date it ends/)
    await no({until: 'next Friday'}, /needs the date it ends/)
    await no({until: '2026-11-01'}, /That end date has passed/)
    await no({until: '2027-03-01'}, /28 days at most/)
    await no({play: ''}, /Say what the bought time is for/)
    await no({hours: 'six'}, /not a number/)
    expect(state.engine.changes).toEqual([])
  })
  it('never for someone under 18', async () => {
    startEngine({body: {age: 17, sex: 'm', cm: 175, kg: 65}})
    expect((await kit().propose_sleep_trade(TRADE)).error).toMatch(/No sleep trades under 18/)
    expect(state.engine.changes).toEqual([])
  })
})

describe('propose_course', () => {
  beforeEach(() => { startEngine() })
  it('appends a course to weigh, with what to verify, never as taken or confirmed', async () => {
    const out = await kit().propose_course({...COURSE, status: 'accepted', confirmed: true, days: [1]}), c = state.engine.changes[0]
    expect(c).toMatchObject({source: 'mentor', status: 'open', title: 'Weigh a course: Data analysis certificate'})
    expect(c.why).toBe('To weigh, not yet to take. You would be buying: SQL and statistics for analyst roles. Before paying, confirm: Current price; Next start date; Whether employers near you recognise it. Compared with: A free SQL course.')
    expect(c.ops).toEqual([{path: 'areas.career.courses', to: [{
      name: 'Data analysis certificate', provider: 'A university', unlocks: 'SQL and statistics for analyst roles', cost: 300, hoursPerWeek: 5, weeks: 8, firstBenefit: 2,
      alternatives: [{name: 'A free SQL course', cost: 0, hoursPerWeek: 3, weeks: 6}], verify: ['Current price', 'Next start date', 'Whether employers near you recognise it'],
      confirmed: false, status: 'weighing', days: [],
    }]}])
    expect(out.arithmetic).toMatchObject({fitsTheWeek: true, fitsTheBudget: false, totalHours: 40, totalCost: 300})
    expect(out.arithmetic.notes.join(' ')).toMatch(/A free SQL course is free .* If it gets you the same thing, it is the one to take\./)
    expect(out.careerOn).toBe(false)
    // accepted by the person, it is in the plan as something being weighed
    accept(c.id)
    expect(getPath(config(), 'areas.career.courses')[0]).toMatchObject({name: 'Data analysis certificate', status: 'weighing', confirmed: false})
    // and a second one is added beside it, not over it
    const two = await kit().propose_course({...COURSE, name: 'Another course'})
    expect(state.engine.changes[1].ops[0].to.map(x => x.name)).toEqual(['Data analysis certificate', 'Another course'])
    expect(two.id).toBeTruthy()
    expect((await kit().propose_course(COURSE)).error).toBe('A course with that name is already in the plan.')
  })
  it('refuses a priced course without what to verify, or without an alternative', async () => {
    const T = kit()
    expect(await T.propose_course({...COURSE, verify: []})).toMatchObject({id: null, error: expect.stringMatching(/A course with a price lists what to verify before paying/)})
    expect(await T.propose_course({...COURSE, verify: undefined})).toMatchObject({id: null})
    expect(await T.propose_course({...COURSE, verify: ['', '  ']})).toMatchObject({id: null})
    expect(await T.propose_course({...COURSE, alternatives: []})).toMatchObject({id: null, error: expect.stringMatching(/Compare at least one other route/)})
    expect(await T.propose_course({...COURSE, name: ''})).toMatchObject({id: null, error: 'A course needs a name.'})
    expect(await T.propose_course({...COURSE, unlocks: ''})).toMatchObject({id: null, error: expect.stringMatching(/Say what it unlocks/)})
    expect(await T.propose_course({...COURSE, cost: -5})).toMatchObject({id: null})
    expect(await T.propose_course({...COURSE, cost: undefined})).toMatchObject({id: null})
    expect(await T.propose_course({...COURSE, hoursPerWeek: 400})).toMatchObject({id: null})
    expect(state.engine.changes).toEqual([])
    // a free one needs neither
    expect((await T.propose_course({...COURSE, cost: 0, verify: [], alternatives: []})).id).toBeTruthy()
  })
})

describe('save_goal_path', () => {
  beforeEach(() => { startEngine() })
  it('files the path for Direction, and the survivorship caveat goes with it', async () => {
    const out = await kit().save_goal_path({goal: 'Become a data analyst', milestones: [{t: 'Learn SQL well enough to answer real questions', by: '2027-03'}, {t: 'Ship one portfolio project', by: 'soon'}, 'Apply to twenty roles', {t: ''}], note: 'Often nine to eighteen months of part-time study.'})
    const c = state.engine.changes[0]
    expect(c).toMatchObject({source: 'mentor', status: 'open', title: 'A path to: Become a data analyst', why: SURVIVORSHIP})
    expect(c.ops).toEqual([{path: 'areas.direction.paths', to: [{goal: 'Become a data analyst', milestones: [{t: 'Learn SQL well enough to answer real questions', by: '2027-03-01'}, {t: 'Ship one portfolio project', by: ''}, {t: 'Apply to twenty roles', by: ''}], note: 'Often nine to eighteen months of part-time study.'}]}])
    expect(out).toMatchObject({id: c.id, caveat: SURVIVORSHIP, directionOn: false})
    // a goal is never touched by it
    expect(c.ops.some(o => o.path === 'areas.direction.goals' || o.path === 'areas.direction.mission')).toBe(false)
    // saved again for the same goal, it replaces that path rather than piling up
    accept(c.id)
    await kit().save_goal_path({goal: 'become a data analyst', milestones: [{t: 'A shorter route'}]})
    expect(state.engine.changes[1].ops[0].to.length).toBe(1)
  })
  it('needs a goal and a milestone', async () => {
    const T = kit()
    expect((await T.save_goal_path({milestones: [{t: 'x'}]})).error).toBe('Say which goal the path is for.')
    expect((await T.save_goal_path({goal: 'g', milestones: []})).error).toBe('A path needs at least one milestone.')
    expect(state.engine.changes).toEqual([])
  })
})

describe('toolsBrief', () => {
  it('lists every changeable path with its label and bounds, from the schema as it is now', () => {
    const brief = toolsBrief()
    for (const [path, p] of Object.entries(PATHS)) expect(brief).toContain(`${path} — ${p.label}`)
    expect(brief).toContain('sleep.trade — Sleep trade: null, or {hours: planned sleep while it runs, at or above the weekly floor')
    expect(brief).toContain('areas.career.courses — ')
    expect(brief.length).toBeLessThan(20000)
    // a path registered later shows up without anything here changing
    PATHS['areas.zz.test'] = {label: 'A test value', group: 'areas', hint: 'anything', fmt: String, check: v => ({ok: true, value: v})}
    try { expect(toolsBrief()).toContain('areas.zz.test — A test value: anything') } finally { delete PATHS['areas.zz.test'] }
  })
})
