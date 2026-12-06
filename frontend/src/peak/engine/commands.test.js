import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state, exportState, replaceState, onSave, nums } from '../store.js'
import { seed, threeWeeks, startEngine, PERSON } from '../testing/fixture.js'
import {
  engineStatus, isLive, person, config, draftOf, setPerson, draft, draftFromApp, setDraftSim, goLiveBlock, goLive, stop,
  propose, setChangeSim, accept, decline, revert, edit, editAll, engineHomeModel, changesModel, definitionModel, SOURCE_T, STATUS_T,
} from './commands.js'
import { PATHS, CONFIG_GROUPS, buildConfig, getPath } from './config.js'
import { normProfile, engineDefaults, ENGINE_BOUNDS } from './person.js'
import * as facade from './index.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const snap = () => JSON.stringify(exportState())
// everything a change can touch: the definition and the fields projected from it
const picture = () => { const s = exportState(); return JSON.stringify([s.engine.config, s.profile, s.char, s.areas, s.season, s.targets, s.gym, s.layout]) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  seed(threeWeeks())
})
afterEach(() => { vi.useRealTimers() })

describe('before anything is set up', () => {
  it('the engine is in its default state and every command says so without changing anything', () => {
    const before = snap()
    expect(engineStatus()).toBe('default')
    expect(isLive()).toBe(false)
    expect(person()).toBeNull()
    expect(config()).toBeNull()
    expect(draftOf()).toBeNull()
    expect(draft()).toEqual({error: 'A few answers are missing before a plan can be built.', missing: [
      {id: 'body.age', t: 'Age'}, {id: 'body.sex', t: 'Sex'}, {id: 'body.cm', t: 'Height'}, {id: 'body.kg', t: 'Weight'},
      {id: 'objectives', t: 'At least one objective'}, {id: 'training.daysPerWeek', t: 'Training days a week'},
    ]})
    expect(goLive()).toEqual({error: 'There is no plan to start. Build one first.'})
    expect(propose({source: 'mentor', title: 'x', ops: [{path: 'food.kcal', to: 2000}]})).toBeNull()
    expect(edit('sleep.bed', '23:00')).toEqual({error: 'No plan is running yet. Start one from the Mentor first.'})
    expect(accept('nope')).toEqual({error: 'That change is not open.'})
    expect(decline('nope')).toEqual({error: 'That change is not open.'})
    expect(revert('nope')).toEqual({error: 'Only an accepted change can be reverted.'})
    expect(definitionModel()).toBeNull()
    expect(changesModel()).toEqual({open: [], history: []})
    expect(snap()).toBe(before)
  })
  it('survives a state with no engine at all', () => {
    delete state.engine
    expect(engineStatus()).toBe('default')
    expect(engineHomeModel().status).toBe('default')
    expect(state.engine.changes).toEqual([])
  })
})

describe('setPerson', () => {
  it('normalises, saves and merges a patch into what is known', () => {
    let saves = 0
    const off = onSave(() => saves++)
    expect(setPerson({body: {age: 22, sex: 'm', kg: '70', x: 1}, objectives: ['lean', 'bogus']})).toMatchObject({ok: true, missing: ['body.cm', 'training.daysPerWeek']})
    expect(saves).toBe(1)
    expect(person().body).toEqual({age: 22, sex: 'm', cm: null, kg: 70, bf: null})
    expect(person().objectives).toEqual(['lean'])
    setPerson({body: {cm: 180}, training: {daysPerWeek: 3}})
    expect(person().body).toEqual({age: 22, sex: 'm', cm: 180, kg: 70, bf: null})       // a section is merged key by key
    setPerson({objectives: ['muscle', 'mind']})
    expect(person().objectives).toEqual(['muscle', 'mind'])                              // a list replaces the list
    expect(person()).toEqual(normProfile(person()))
    expect(engineStatus()).toBe('default')
    off()
  })
  it('marks a draft stale', () => {
    setPerson(PERSON)
    draft()
    expect(draftOf().stale).toBe(false)
    setPerson({pace: 'hard'})
    expect(draftOf().stale).toBe(true)
    expect(goLive()).toEqual({error: 'Your answers changed since this plan was built. Build it again first.'})
    draft()
    expect(goLive()).toEqual({ok: true})
  })
  it('while live: the body-derived numbers follow, what the person chose stays, and the projection is updated', () => {
    startEngine()
    edit('food.protein', 150)
    edit('sleep.bed', '23:00')
    const need = config().food.need
    expect(setPerson({body: {kg: 76}})).toMatchObject({ok: true})
    expect(config().food.need).toBeGreaterThan(need)
    expect(config().food.bmr).toBe(1780)                               // 10 × 76 + 6.25 × 180 − 5 × 22 + 5
    expect(config().food).toMatchObject({protein: 150, kcal: 2030})
    expect(config().sleep.bed).toBe('23:00')
    expect(state.profile.kg).toBe(76)
    expect(state.engine.changes).toHaveLength(2)                       // an answer about the person is not a change to the definition
  })
  it('while live: a value that no longer passes its check falls back to the planner’s', () => {
    startEngine()
    expect(config().food.kcal).toBe(2030)
    setPerson({body: {kg: 110}})                                       // resting need is now 2,120: 2,030 kcal is under the floor
    expect(config().food.kcal).toBe(buildConfig(person(), {now: NOW}).food.kcal)
    expect(config().food.kcal).toBeGreaterThanOrEqual(config().food.bmr)
    expect(state.targets.kcal).toBe(config().food.kcal)
  })
  it('while live: refuses a patch that would leave the engine without a required answer', () => {
    startEngine()
    const before = snap()
    expect(setPerson({objectives: []})).toEqual({error: 'A running plan needs that answer. Change it rather than clearing it.', missing: ['objectives']})
    expect(setPerson({body: {age: 400}})).toMatchObject({error: expect.any(String), missing: ['body.age']})
    expect(snap()).toBe(before)
  })
})

describe('draft, rehearsal and goLive', () => {
  it('draft() builds the definition from the person and goes to rehearsal; nothing in the app moves yet', () => {
    setPerson(PERSON)
    const before = picture()
    const r = draft()
    expect(r.ok).toBe(true)
    expect(r.draft).toEqual({config: buildConfig(person(), {now: NOW}), sim: null, tuning: [], readiness: null, stale: false})
    expect(state.engine.draft).toEqual({config: buildConfig(person(), {now: NOW}), sim: null, tuning: [], readiness: null})
    expect(engineStatus()).toBe('rehearsal')
    expect(isLive()).toBe(false)
    expect(config()).toBeNull()
    expect(picture()).toBe(before)
  })
  it('goLive() commits the draft, projects it, records a run and counts as the setup', () => {
    const raw = threeWeeks()
    raw.setup = false
    seed(raw)
    setPerson(PERSON)
    draft()
    expect(goLive()).toEqual({ok: true})
    expect(engineStatus()).toBe('live')
    expect(isLive()).toBe(true)
    expect(state.engine.draft).toBeNull()
    expect(config()).toEqual(buildConfig(person(), {now: NOW}))
    expect(state.engine.runs).toEqual([{id: expect.any(String), at: NOW.getTime(), kind: 'rehearsal', weeks: 0, readiness: null, flags: 0}])
    expect(state.setup).toBe(true)
    expect(state.started).toBe('2026-11-30')
    expect(state.startedAt).toBe(720)
    // projected
    expect(state.profile).toMatchObject({wake: '07:30', bed: '23:30'})
    expect(state.targets).toEqual({kcal: 2030, protein: 140, fat: 56, carbs: 242, water: 8, steps: 9000, meals: 4})
    expect(state.gym.program.name).toBe('Full body, 3 days')
    expect(state.updated).toBe(NOW.getTime())
  })
  it('a draft that was never simulated may go live; one whose simulation blocks may not', () => {
    setPerson(PERSON)
    draft()
    expect(goLiveBlock()).toBe('')
    expect(setDraftSim({weeks: 12, flags: [{level: 'warn', path: 'train.at', text: 'Tight before bed.'}, {level: 'block', path: 'food.kcal', text: 'Calories are under the floor.'}]}, [{path: 'train.at', from: '18:00', to: '17:30', why: 'Clear of the commute.', junk: 1}], 61.6)).toEqual({ok: true})
    expect(draftOf()).toMatchObject({readiness: 62, tuning: [{path: 'train.at', from: '18:00', to: '17:30', why: 'Clear of the commute.'}]})
    expect(goLive()).toEqual({error: 'Rehearsal found something that has to be fixed first: Calories are under the floor.'})
    expect(engineStatus()).toBe('rehearsal')
    expect(setDraftSim({weeks: 12, flags: [{level: 'warn', path: 'train.at', text: 'Tight before bed.'}]}, [], 88)).toEqual({ok: true})
    expect(goLive()).toEqual({ok: true})
    expect(state.engine.runs.map(r => [r.kind, r.weeks, r.readiness, r.flags])).toEqual([['rehearsal', 12, 62, 2], ['rehearsal', 12, 88, 1], ['rehearsal', 12, 88, 1]])
  })
  it('setDraftSim can replace the draft’s definition with the tuned one, through the checks', () => {
    setPerson(PERSON)
    expect(setDraftSim({flags: []}, [], 90)).toEqual({error: 'There is no draft to rehearse.'})
    draft()
    const tuned = JSON.parse(JSON.stringify(draftOf().config))
    tuned.train.at = '18:30'
    tuned.food.kcal = 500                                               // not a value the schema allows: it falls back
    setDraftSim({weeks: 12, flags: []}, [{path: 'train.at', from: '18:00', to: '18:30', why: 'x'}], 90, {config: tuned})
    expect(draftOf().config.train.at).toBe('18:30')
    expect(draftOf().config.food.kcal).toBe(2030)
  })
  it('a new draft beside a live definition leaves it live, and starting it is a revertable change by the planner', () => {
    startEngine()
    edit('sleep.bed', '23:00')
    const before = picture()
    setPerson({training: {daysPerWeek: 4}})
    expect(draft().ok).toBe(true)
    expect(engineStatus()).toBe('live')
    expect(config().train.days).toEqual([1, 3, 5])                      // still the live one
    expect(goLive()).toEqual({ok: true})
    expect(config().train).toMatchObject({days: [1, 2, 4, 5], split: 'ul4'})
    expect(config().sleep.bed).toBe('23:30')                            // the planner's draft, not the old edit
    const c = state.engine.changes[state.engine.changes.length - 1]
    expect(c).toMatchObject({source: 'planner', title: 'A new plan from your answers', status: 'accepted'})
    expect(c.ops.map(o => o.path)).toEqual(expect.arrayContaining(['sleep.bed', 'train.days', 'train.split']))
    expect(state.char.trainDays).toEqual([1, 2, 4, 5])
    expect(revert(c.id)).toEqual({ok: true})
    expect(picture()).toBe(before)
  })
  it('stop() goes back to default, drops the plan targets and keeps the settings the plan wrote', () => {
    startEngine()
    const s = exportState()
    expect(s.targets).toBeTruthy()
    expect(stop()).toEqual({ok: true})
    expect(engineStatus()).toBe('default')
    expect(state.engine).toMatchObject({config: null, draft: null})
    expect(person()).toEqual(s.engine.person)
    expect(state.targets).toBeNull()
    expect(nums().kcal).toBeUndefined()
    expect([state.profile, state.char, state.areas, state.gym.program]).toEqual([s.profile, s.char, s.areas, s.gym.program])
    expect(edit('sleep.bed', '23:00').error).toMatch(/^No plan is running/)
  })
  it('draftFromApp never overwrites an answer the person already gave', () => {
    setPerson({body: {age: 24, sex: 'm', kg: 80}, training: {daysPerWeek: 4, minutes: 75}, objectives: ['lean']})
    expect(draftFromApp().ok).toBe(true)
    expect(person()).toMatchObject({body: {age: 24, sex: 'm', kg: 80, cm: 180}, training: {daysPerWeek: 4, minutes: 75}, objectives: ['lean']})
    expect(draftOf().config.train.split).toBe('ul4')
  })
  it('draftFromApp seeds the person from the state, keeping answers already given', () => {
    expect(draftFromApp().missing.map(m => m.id)).toEqual(['body.age', 'body.sex'])
    expect(person()).toMatchObject({body: {cm: 180}, training: {daysPerWeek: 3, days: [1, 3, 5], at: '17:30'}, objectives: ['strength', 'sleep'], sleep: {wake: '07:00', hours: 8}})
    setPerson({body: {age: 22, sex: 'm'}, pace: 'hard'})
    const r = draftFromApp()
    expect(r.ok).toBe(true)
    expect(person()).toMatchObject({body: {age: 22, sex: 'm'}, pace: 'hard'})
    expect(r.draft.config.sleep).toMatchObject({wake: '07:00', bed: '23:00'})
    expect(r.draft.config.train).toMatchObject({days: [1, 3, 5], at: '17:30', goal: 'strength'})
  })
})

describe('propose, accept, decline, revert', () => {
  beforeEach(() => { startEngine() })

  it('the round trip: propose → accept → revert restores the state exactly', () => {
    const before = picture()
    const id = propose({source: 'mentor', title: 'Earlier nights', why: 'You asked for more sleep.', ops: [{path: 'sleep.bed', to: '22:30'}, {path: 'food.kcal', to: 2104}]})
    expect(typeof id).toBe('string')
    expect(picture()).toBe(before)                                      // a proposal changes nothing
    expect(state.engine.changes).toEqual([{id, at: NOW.getTime(), source: 'mentor', title: 'Earlier nights', why: 'You asked for more sleep.', ops: [{path: 'sleep.bed', to: '22:30'}, {path: 'food.kcal', to: 2100}], sim: null, status: 'open'}])

    expect(accept(id)).toEqual({ok: true, dropped: []})
    expect(config().sleep).toMatchObject({bed: '22:30', hours: 9, caffeine: '13:30'})
    expect(config().day.read).toEqual({at: '21:40', minutes: 20})       // moved with the bedtime
    expect(config().food).toMatchObject({kcal: 2100, carbs: 259})
    expect(state.profile.bed).toBe('22:30')
    expect(state.targets).toMatchObject({kcal: 2100, carbs: 259})
    const c = state.engine.changes[0]
    expect(c.status).toBe('accepted')
    // before lists every path that moved, the side effect included
    expect(c.before).toEqual([
      {path: 'food.kcal', from: 2030, why: expect.stringMatching(/^About 18% under/)},
      {path: 'sleep.bed', from: '23:30', why: expect.stringMatching(/^8 hours before your wake time/)},
      {path: 'day.read', from: {at: '22:10', minutes: 20}},
    ])
    // the reason beside each value it set is now the change's
    expect(config().why['sleep.bed']).toBe('You asked for more sleep.')
    expect(config().why['food.kcal']).toBe('You asked for more sleep.')
    expect(config().why['day.read']).toMatch(/^Ends as your wind-down starts/)

    expect(revert(id)).toEqual({ok: true})
    expect(state.engine.changes[0].status).toBe('reverted')
    expect(picture()).toBe(before)
    expect(revert(id)).toEqual({error: 'Only an accepted change can be reverted.'})
    expect(accept(id)).toEqual({error: 'That change is not open.'})
  })
  it('every op goes through the check: what fails is dropped, and nothing surviving files nothing', () => {
    const id = propose({source: 'review', ops: [{path: 'food.kcal', to: 900}, {path: 'train.steps', to: 10200}, {path: 'person.body.kg', to: 60}, {path: 'engine.status', to: 'default'}]})
    expect(state.engine.changes[0]).toMatchObject({id, source: 'review', title: 'Steps: 10,000 steps', ops: [{path: 'train.steps', to: 10000}]})
    expect(propose({source: 'mentor', ops: [{path: 'food.kcal', to: 900}]})).toBeNull()
    expect(propose({source: 'mentor', ops: [{path: 'sleep.bed', to: '23:30'}]})).toBeNull()          // already so
    expect(propose({source: 'mentor', ops: []})).toBeNull()
    expect(propose({source: 'mentor'})).toBeNull()
    expect(propose()).toBeNull()
    expect(state.engine.changes).toHaveLength(1)
  })
  it('a dependent pair is checked together, in the order it has to be applied', () => {
    const id = propose({source: 'mentor', title: 'Four days', ops: [{path: 'train.days', to: [1, 2, 4, 5]}, {path: 'train.split', to: 'ul4'}]})
    expect(state.engine.changes[0].ops).toEqual([{path: 'train.split', to: 'ul4'}, {path: 'train.days', to: [1, 2, 4, 5]}])
    accept(id)
    expect(config().train).toMatchObject({days: [1, 2, 4, 5], split: 'ul4'})
    expect(state.char.trainDays).toEqual([1, 2, 4, 5])
    expect(state.gym.program.split).toBe('ul4')
  })
  it('bounds the source, the title and the reason', () => {
    const id = propose({source: 'claude', title: ' x '.repeat(200), why: 'w'.repeat(900), ops: [{path: 'train.steps', to: 10000}]})
    const c = state.engine.changes.find(x => x.id === id)
    expect(c.source).toBe('mentor')
    expect(c.title.length).toBeLessThanOrEqual(ENGINE_BOUNDS.title)
    expect(c.why).toHaveLength(ENGINE_BOUNDS.why)
    expect(Object.keys(SOURCE_T)).toEqual(['planner', 'mentor', 'review', 'you'])
  })
  it('accept checks again against the definition as it is now', () => {
    const a = propose({source: 'mentor', title: 'Train late', ops: [{path: 'train.at', to: '20:30'}]})        // ends 21:30, bed is 23:30
    const b = propose({source: 'mentor', ops: [{path: 'train.at', to: '20:15'}, {path: 'train.steps', to: 10000}]})
    edit('sleep.bed', '22:30')
    expect(accept(a)).toEqual({error: 'That ends within 2 hours of bed, or during sleep.'})
    expect(state.engine.changes.find(c => c.id === a).status).toBe('open')
    expect(config().train.at).toBe('18:00')
    expect(accept(b)).toEqual({ok: true, dropped: [{path: 'train.at', why: 'That ends within 2 hours of bed, or during sleep.'}]})
    expect(state.engine.changes.find(c => c.id === b).ops).toEqual([{path: 'train.steps', to: 10000}])
  })
  it('decline keeps the change in the history and changes nothing else', () => {
    const before = picture()
    const id = propose({source: 'review', title: 'Fewer steps', ops: [{path: 'train.steps', to: 8000}]})
    expect(decline(id)).toEqual({ok: true})
    expect(state.engine.changes[0].status).toBe('declined')
    expect(picture()).toBe(before)
    expect(decline(id)).toEqual({error: 'That change is not open.'})
    expect(accept(id)).toEqual({error: 'That change is not open.'})
    expect(revert(id)).toEqual({error: 'Only an accepted change can be reverted.'})
  })
  it('revert refuses when a later change moved the same value, until that one is reverted', () => {
    const before = picture()
    const a = edit('sleep.bed', '23:00').id, b = edit('sleep.bed', '22:30').id
    expect(revert(a)).toEqual({error: expect.stringMatching(/^A later change \(Bed: 10:30 pm\) also moved bed\. Revert that one first\.$/)})
    expect(config().sleep.bed).toBe('22:30')
    expect(revert(b)).toEqual({ok: true})
    expect(revert(a)).toEqual({ok: true})
    expect(picture()).toBe(before)
  })
  it('revert refuses a value that no longer fits the rest of the definition', () => {
    const a = edit('train.at', '20:30').id                              // fine with bed at 23:30
    expect(a).toBeTruthy()
    edit('train.at', '18:00')
    // (the later change to the same path is reverted first, as the rule above asks)
    revert(state.engine.changes[1].id)
    expect(config().train.at).toBe('20:30')
    const c = edit('train.minutes', 45).id
    edit('sleep.bed', '23:15')                                          // 45 minutes from 20:30 still ends 2 hours before 23:15
    expect(revert(c)).toEqual({error: 'Session length cannot go back to what it was: That ends within 2 hours of bed, or during sleep.'})
    expect(config().train.minutes).toBe(45)
  })
  it('setChangeSim attaches a before and after to an open change', () => {
    const id = propose({source: 'mentor', ops: [{path: 'train.steps', to: 10000}]})
    expect(setChangeSim(id, {before: {kg: 70}, after: {kg: 69.4}, junk: 1})).toEqual({ok: true})
    expect(state.engine.changes[0].sim).toEqual({before: {kg: 70}, after: {kg: 69.4}})
    accept(id)
    expect(setChangeSim(id, {before: 1, after: 2})).toEqual({error: 'That change is not open.'})
  })
  it('the history is bounded to the newest 60 changes', () => {
    for (let i = 0; i < 70; i++) edit('train.steps', i % 2 ? 9000 : 9500)
    expect(state.engine.changes).toHaveLength(ENGINE_BOUNDS.changes)
    expect(new Set(state.engine.changes.map(c => c.id)).size).toBe(60)
    expect(state.engine.changes.every(c => c.source === 'you' && c.status === 'accepted')).toBe(true)
    expect(state.engine.runs.length).toBeLessThanOrEqual(ENGINE_BOUNDS.runs)
  })
  it('the history survives a save and a reload, and a reloaded change can still be reverted', () => {
    const before = picture()
    const id = edit('sleep.bed', '22:30').id
    replaceState(JSON.parse(JSON.stringify(exportState())), {persist: false})
    expect(isLive()).toBe(true)
    expect(config().sleep.bed).toBe('22:30')
    expect(revert(id)).toEqual({ok: true})
    expect(picture()).toBe(before)
  })
})

describe('edit: a change by you, proposed and accepted in one step', () => {
  beforeEach(() => { startEngine() })

  it('records one accepted change with source "you" and projects it', () => {
    const r = edit('sleep.bed', '23:00', {why: 'Earlier start on Mondays.'})
    expect(r).toEqual({ok: true, id: expect.any(String)})
    expect(state.engine.changes).toEqual([{
      id: r.id, at: NOW.getTime(), source: 'you', title: 'Bed: 11:00 pm', why: 'Earlier start on Mondays.',
      ops: [{path: 'sleep.bed', to: '23:00'}], sim: null, status: 'accepted', before: [{path: 'sleep.bed', from: '23:30', why: expect.stringMatching(/^8 hours before your wake time/)}],
    }])
    expect(config().why['sleep.bed']).toBe('Earlier start on Mondays.')
    edit('train.steps', 10000)
    expect(config().why['train.steps']).toBe('You set this.')
    expect(state.profile.bed).toBe('23:00')
  })
  it('a value that is already so is not a change', () => {
    expect(edit('sleep.bed', '23:30')).toEqual({ok: true, same: true})
    expect(edit('food.kcal', 2031)).toEqual({ok: true, same: true})     // rounds to what it is
    expect(state.engine.changes).toEqual([])
  })
  it('a refused value changes nothing and says why', () => {
    const before = snap()
    expect(edit('sleep.bed', '03:00')).toEqual({error: 'That leaves under 6 hours in bed.', dropped: [{path: 'sleep.bed', why: 'That leaves under 6 hours in bed.'}]})
    expect(edit('food.bmr', 1)).toEqual({error: 'Not something a proposal can change.', dropped: [{path: 'food.bmr', why: 'Not something a proposal can change.'}]})
    expect(edit('areas.sleep', {on: false}).error).toBe('Not something a proposal can change.')
    expect(snap()).toBe(before)
  })
  it('editAll is all or nothing', () => {
    const before = snap()
    expect(editAll([{path: 'train.steps', to: 10000}, {path: 'food.kcal', to: 900}]).error).toMatch(/^Under the floor/)
    expect(snap()).toBe(before)
    expect(editAll([{path: 'train.steps', to: 10000}, {path: 'food.kcal', to: 2100}], {title: 'More of both'})).toEqual({ok: true, id: expect.any(String)})
    expect(state.engine.changes[0]).toMatchObject({title: 'More of both', source: 'you', status: 'accepted'})
    expect(config().food.kcal).toBe(2100)
    expect(editAll([])).toEqual({error: 'Nothing to change.', dropped: []})
  })
  it('edits the new paths: an area switch, the policy, a sleep trade', () => {
    expect(edit('areas.money.on', true).ok).toBe(true)
    expect(edit('areas.focus.on', true).ok).toBe(true)
    expect(state.areas).toEqual(['sleep', 'train', 'fuel', 'focus'])
    expect(edit('policy.deloadPct', 15).ok).toBe(true)
    expect(edit('sleep.trade', {hours: 6.5, until: '2026-12-10', play: 'Ship the site'}).ok).toBe(true)
    expect(config()).toMatchObject({areas: {money: {on: true}, focus: {on: true}}, policy: {deloadPct: 15}, sleep: {bed: '23:30', trade: {hours: 6.5, until: '2026-12-10', play: 'Ship the site', why: ''}}})
    expect(state.engine.changes.map(c => c.title)).toEqual(['Money: On', 'Focus: On', 'Deload size: 15%', 'Sleep trade: 6 h 30 a night until 2026-12-10, for Ship the site'])
    expect(edit('sleep.trade', {hours: 5, until: '2026-12-10', play: 'x'}).error).toMatch(/^Under the floor of 6 hours/)
  })
})

describe('the models', () => {
  it('engineHomeModel: default, rehearsal, live', () => {
    expect(engineHomeModel()).toEqual({
      status: 'default', statusTxt: 'Not started', person: {known: false, complete: false, missing: expect.any(Array)},
      canDraft: false, canGoLive: false, blocked: '', draft: null, live: null, open: 0, changes: 0, learned: {n: 0, at: ''}, lastRun: null,
    })
    expect(engineHomeModel().person.missing).toHaveLength(6)
    setPerson(PERSON)
    expect(engineHomeModel()).toMatchObject({status: 'default', person: {known: true, complete: true, missing: []}, canDraft: true, canGoLive: false})
    draft()
    expect(engineHomeModel()).toMatchObject({status: 'rehearsal', statusTxt: 'Rehearsing', canGoLive: true, blocked: '', draft: {built: '2026-11-30', readiness: null, stale: false, simulated: false, flags: 0, blocks: 0, tuning: 0}, live: null})
    setDraftSim({weeks: 12, flags: [{level: 'block', path: 'x', text: 'No room for a meal after training.'}]}, [], 40)
    expect(engineHomeModel()).toMatchObject({canGoLive: false, blocked: 'Rehearsal found something that has to be fixed first: No room for a meal after training.', draft: {readiness: 40, simulated: true, flags: 1, blocks: 1}})
    setDraftSim(null, [], null)
    goLive()
    propose({source: 'review', title: 'Fewer steps', ops: [{path: 'train.steps', to: 8000}]})
    vi.setSystemTime(new Date(2026, 11, 3, 9))
    expect(engineHomeModel()).toMatchObject({status: 'live', statusTxt: 'Running', draft: null, live: {built: '2026-11-30', days: 3}, open: 1, changes: 1, lastRun: {kind: 'rehearsal'}})
    expect(Object.keys(STATUS_T)).toEqual(['default', 'rehearsal', 'live'])
  })
  it('changesModel: open changes against what is live, decided ones against what they replaced, newest first', () => {
    startEngine()
    const a = edit('sleep.bed', '23:00').id
    const b = propose({source: 'review', title: 'Fewer steps', why: 'Under half done.', ops: [{path: 'train.steps', to: 8000}]})
    const m = changesModel()
    expect(m.open).toEqual([{
      id: b, at: NOW.getTime(), source: 'review', sourceTxt: 'Weekly review', title: 'Fewer steps', why: 'Under half done.', status: 'open',
      ops: [{path: 'train.steps', label: 'Steps', to: 8000, toTxt: '8,000 steps', from: 9000, fromTxt: '9,000 steps'}],
      sim: null, canAccept: true, canDecline: true, canRevert: false,
    }])
    expect(m.history).toEqual([expect.objectContaining({
      id: a, source: 'you', sourceTxt: 'You', status: 'accepted', canAccept: false, canRevert: true,
      ops: [{path: 'sleep.bed', label: 'Bed', to: '23:00', toTxt: '11:00 pm', from: '23:30', fromTxt: '11:30 pm'}],
    })])
    decline(b)
    expect(changesModel().history.map(r => [r.id, r.status, r.canRevert])).toEqual([[b, 'declined', false], [a, 'accepted', true]])
  })
  it('definitionModel: the live definition, or the draft, as sections of rows', () => {
    setPerson(PERSON)
    draft()
    expect(definitionModel()).toBeNull()
    const d = definitionModel('draft')
    expect(d).toMatchObject({which: 'draft', built: '2026-11-30'})
    expect(d.sections.map(s => [s.id, s.t])).toEqual(CONFIG_GROUPS.map(g => [g.id, g.t]))
    const rows = d.sections.flatMap(s => s.rows)
    expect(rows.map(r => r.path)).toEqual(expect.arrayContaining(Object.keys(PATHS)))
    expect(rows).toHaveLength(Object.keys(PATHS).length)
    for (const r of rows) {
      expect(Object.keys(r)).toEqual(expect.arrayContaining(['path', 'label', 'group', 'hint', 'value', 'valueTxt', 'why']))
      expect(r.value).toEqual(getPath(draftOf().config, r.path) ?? null)
      expect(typeof r.valueTxt).toBe('string')
      expect(r.why.length).toBeGreaterThan(10)
    }
    expect(rows.find(r => r.path === 'food.kcal')).toMatchObject({label: 'Calories', group: 'food', value: 2030, valueTxt: '2,030 kcal'})
    expect(rows.find(r => r.path === 'areas.money.on')).toMatchObject({label: 'Money', group: 'areas', area: 'money', areaT: 'Money', value: false, valueTxt: 'Off'})
    expect(rows.find(r => r.path === 'train.goal').options.map(o => o.id)).toContain('lean')
    goLive()
    expect(definitionModel()).toMatchObject({which: 'live'})
    expect(definitionModel('draft')).toBeNull()
  })
})

describe('the stored definition is checked once, when it is first read', () => {
  it('values edited by hand or synced from elsewhere fall back; the rest is kept', () => {
    startEngine()
    edit('train.steps', 10000)
    const raw = JSON.parse(JSON.stringify(exportState()))
    raw.engine.config.food.kcal = 600
    raw.engine.config.policy.deloadPct = 90
    raw.engine.config.sleep.trade = {hours: 2, until: '2099-01-01', play: 'x'}
    replaceState(raw, {persist: false})
    expect(config()).toMatchObject({food: {kcal: 2030}, policy: {deloadPct: 10}, sleep: {trade: null}, train: {steps: 10000}})
    expect(config()).toBe(config())
  })
  it('the facade exports the commands, the schedule, the schema, the areas, review, program and layout', () => {
    for (const name of ['setPerson', 'person', 'draft', 'setDraftSim', 'goLive', 'propose', 'accept', 'decline', 'revert', 'edit', 'editAll', 'engineHomeModel', 'changesModel', 'definitionModel',
      'scheduleFor', 'weekBudget', 'PATHS', 'checkChanges', 'getPath', 'setPath', 'buildConfig', 'normConfig', 'registerPaths', 'AREAS', 'GROUPS', 'area', 'registerArea',
      'weeklyRules', 'buildProgram', 'layoutFor', 'todayModules', 'project', 'buildPlan', 'normPerson']) expect(facade[name], name).toBeDefined()
    expect(engineDefaults().status).toBe('default')
  })
})
