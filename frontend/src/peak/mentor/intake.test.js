import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { state, fresh } from '../store.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import '../engine/index.js'
import { person, config, draftOf, engineStatus, changesModel, goLive } from '../engine/commands.js'
import {
  intakeModel, INTAKE_SECTIONS, INTAKE_FIELD_IDS, actAnswer, actObjectives, actObjectiveToggle, actObjectiveMove, actIdentityToggle, actWho,
  actMission, actGoal, actBuild, actReplan, actSeed, hasHistory,
} from './intake.js'
import { profileDefaults, normProfile } from '../engine/person.js'
import { STRETCH_HINT } from '../engine/areas/direction.js'

const NOW = new Date(2026, 10, 30, 12)        // Monday 30 November 2026
const row = id => intakeModel().sections.flatMap(s => s.rows).find(r => r.id === id)
const fill = () => {
  actAnswer('body.age', 22); actAnswer('body.sex', 'm'); actAnswer('body.cm', 180); actAnswer('body.kg', 70)
  actObjectives(['lean']); actAnswer('training.daysPerWeek', 3)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  seed(fresh())
})
afterEach(() => { vi.useRealTimers() })

describe('intakeModel', () => {
  it('asks for every answer of the person model, once', () => {
    const asked = INTAKE_FIELD_IDS.slice().sort()
    const p = profileDefaults(), held = []
    for (const [sec, v] of Object.entries(p)) {
      if (['v', 'objectives', 'identities', 'who'].includes(sec)) continue        // asked under "What you want"
      if (sec === 'pace') held.push('pace')
      else for (const k of Object.keys(v)) held.push(`${sec}.${k}`)
    }
    expect(asked).toEqual(held.sort())
    const m = intakeModel()
    expect(m.sections.map(s => s.id)).toEqual(INTAKE_SECTIONS.map(s => s.id))
    expect(m.sections.flatMap(s => s.rows).map(r => r.id)).toEqual(INTAKE_FIELD_IDS)
  })
  it('starts blank for a new person: what is missing, and a Build button that waits', () => {
    const m = intakeModel()
    expect(m).toMatchObject({status: 'default', live: false, known: false, seed: null})
    expect(m.missing.map(x => x.id)).toEqual(['body.age', 'body.sex', 'body.cm', 'body.kg', 'objectives', 'training.daysPerWeek'])
    expect(m.footer).toEqual({kind: 'build', label: 'Build my plan', can: false, line: 'Still needed: age, sex, height, weight, at least one objective, training days a week.'})
    expect(row('body.age')).toEqual({id: 'body.age', t: 'Age', kind: 'number', value: null, required: true, optional: false, missing: true, min: 13, max: 90, unit: 'years', whole: true})
    expect(row('training.daysPerWeek').options.map(o => o.id)).toEqual([2, 3, 4, 5, 6])
    expect(row('sleep.hours').options.map(o => o.t)).toEqual(['7 h', '7 h 30', '8 h', '8 h 30', '9 h', '9 h 30'])
    expect(row('work.days').options.map(o => o.t)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(row('training.injuries').hint).toMatch(/for a doctor or physio/)
    expect(row('pace').hint).toBe('Pace sets how fast targets move and how much starts at once. Leaning out, the planned loss is about 0.5%, 0.75% or 1% of body weight a week; 1, 2 or 3 new habits may start in one week. You can change it later.')
    expect(m.want.objectives).toMatchObject({picked: [], max: 3, missing: true})
    expect(m.want.objectives.options).toHaveLength(9)
    expect(m.want.identities.options).toHaveLength(7)
    expect(m.goals.rows.map(g => [g.n, g.t, g.by, g.stretch])).toEqual([[1, '', '', false], [2, '', '', false], [3, '', '', false]])
    expect(m.goals.stretchHint).toBe(STRETCH_HINT)
    expect(m.mission).toMatchObject({text: '', set: false, where: 'answers', maxLen: 200})
  })
  it('lists the ten newer areas with their own questions, a description and their limits', () => {
    const m = intakeModel()
    expect(m.areas.map(a => a.id)).toEqual(['health', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'community', 'direction', 'leisure'])
    for (const a of m.areas) {
      expect(a.rows.length, a.id).toBeGreaterThan(0)
      expect(a.sub).toBeTruthy()
      for (const r of a.rows) expect(['number', 'money', 'text', 'choice', 'time', 'bool', 'list']).toContain(r.kind)
    }
    expect(m.areas.find(a => a.id === 'money')).toMatchObject({line: '9 questions', answered: 0, limits: 'Arithmetic on your own numbers only. No investment, tax, debt or product advice of any kind.'})
    expect(m.areas.find(a => a.id === 'health').limits).toMatch(/organises care and never gives it/)
    expect(m.areas.find(a => a.id === 'home').limits).toBe('')
    // Direction's mission and goals are asked in their own sections, not twice
    expect(m.areas.find(a => a.id === 'direction').rows.map(r => r.id)).toEqual(['values'])
    expect(m.areasNote).toMatch(/does not switch it on/)
  })
  it('offers to start from what the app knows when there is history and no profile', () => {
    expect(hasHistory()).toBe(false)
    seed(threeWeeks())
    expect(hasHistory()).toBe(true)
    expect(intakeModel().seed.show).toBe(true)
    expect(actSeed()).toEqual({ok: true, built: false, missing: [{id: 'body.age', t: 'Age'}, {id: 'body.sex', t: 'Sex'}], text: 'Filled in from the app. Still needed: age, sex.'})
    expect(person().body).toMatchObject({cm: 180})
    expect(person().training).toMatchObject({daysPerWeek: 3, days: [1, 3, 5]})
    expect(person().objectives).toEqual(['strength', 'sleep'])
    expect(intakeModel().seed).toBeNull()
    expect(engineStatus()).toBe('default')
  })
})

describe('saving answers', () => {
  it('goes through setPerson and refuses a value outside the engine’s bounds, with the bounds as the message', () => {
    expect(actAnswer('body.age', 9)).toEqual({error: 'Between 13 and 90 years.'})
    expect(person()).toBeNull()
    expect(actAnswer('body.age', 22)).toEqual({ok: true})
    expect(actAnswer('body.kg', '70,5')).toEqual({ok: true})
    expect(actAnswer('body.kg', 500)).toEqual({error: 'Between 40 and 200 kg.'})
    expect(actAnswer('body.cm', null)).toEqual({error: 'Height is needed for a plan.'})
    expect(actAnswer('body.bf', 15)).toEqual({ok: true})
    expect(actAnswer('body.bf', null)).toEqual({ok: true})
    expect(person().body).toEqual({age: 22, sex: '', cm: null, kg: 70.5, bf: null})
    expect(actAnswer('body.sex', 'x')).toEqual({error: 'Pick one of the options shown.'})
    expect(actAnswer('training.daysPerWeek', 7)).toEqual({error: 'Pick one of the values shown.'})
    expect(actAnswer('work.days', [5, 1, 1, 3])).toEqual({ok: true})
    expect(person().work.days).toEqual([1, 3, 5])
    expect(actAnswer('work.end', '09:00')).toEqual({error: 'Work ends after it starts, within 16 hours.'})
    expect(actAnswer('work.end', '18:30')).toEqual({ok: true})
    expect(actAnswer('sleep.wake', '25:00')).toEqual({error: 'That is not a clock time.'})
    expect(actAnswer('sleep.wake', '06:30')).toEqual({ok: true})
    expect(actAnswer('sleep.wake', '')).toEqual({ok: true})
    expect(person().sleep.wake).toBe('')
    expect(actAnswer('training.at', '06:15')).toEqual({ok: true})
    expect(row('training.at')).toMatchObject({value: '06:15', custom: true, customTxt: '6:15 am'})
    expect(actAnswer('training.at', 'noon')).toEqual({error: 'A part of the day, or a clock time.'})
    expect(actAnswer('training.avoid', ['press', 'squat'])).toEqual({ok: true})
    expect(person().training.avoid).toEqual(['squat', 'press'])
    expect(actAnswer('training.injuries', 'x'.repeat(301))).toEqual({error: 'Too long: 300 characters at most.'})
    expect(actAnswer('mind.read', null)).toEqual({ok: true})                       // a setting goes back to its default
    expect(person().mind.read).toBe(20)
    expect(actAnswer('pace', 'hard')).toEqual({ok: true})
    expect(actAnswer('nope', 1)).toEqual({error: 'That is not one of the questions.'})
    expect(person()).toEqual(normProfile(person()))
  })
  it('says when the picked training days do not match the days a week', () => {
    actAnswer('training.daysPerWeek', 3)
    actAnswer('training.days', [1, 3])
    expect(row('training.days').note).toBe('You picked 2 and train 3 a week, so the engine picks the days. Pick 3, or none.')
    actAnswer('training.days', [1, 3, 5])
    expect(row('training.days').note).toBeUndefined()
  })
  it('ranks up to three objectives by the order they are picked, and reorders them', () => {
    actObjectiveToggle('lean'); actObjectiveToggle('mind'); actObjectiveToggle('sleep')
    expect(person().objectives).toEqual(['lean', 'mind', 'sleep'])
    expect(actObjectiveToggle('mood')).toEqual({error: '3 at most. Take one off before adding another.'})
    expect(intakeModel().want.objectives.options.filter(o => o.rank).map(o => [o.id, o.rank])).toEqual([['lean', 1], ['mind', 2], ['sleep', 3]])
    actObjectiveMove('sleep', -1)
    expect(person().objectives).toEqual(['lean', 'sleep', 'mind'])
    actObjectiveMove('lean', 1)
    expect(person().objectives).toEqual(['sleep', 'lean', 'mind'])
    actObjectiveMove('sleep', -1)                                                   // already first
    expect(person().objectives).toEqual(['sleep', 'lean', 'mind'])
    actObjectiveToggle('lean')
    expect(person().objectives).toEqual(['sleep', 'mind'])
    actIdentityToggle('builder'); actIdentityToggle('calm'); actIdentityToggle('strong')
    expect(actIdentityToggle('social')).toEqual({error: '3 at most. Take one off before adding another.'})
    expect(person().identities).toEqual(['builder', 'calm', 'strong'])
    expect(actWho('Someone who finishes things')).toEqual({ok: true})
    expect(person().who).toBe('Someone who finishes things')
  })
})

describe('the mission and the goals', () => {
  it('are kept with the answers before a plan runs, and reach the draft through Direction’s defaults', () => {
    fill()
    expect(actMission('Build tools <b>')).toEqual({error: 'Plain text only.'})
    expect(actMission('  Build tools people rely on ')).toEqual({ok: true})
    expect(actGoal(1, {stretch: true})).toEqual({error: 'Write the goal first.'})
    expect(actGoal(0, {t: 'Win an Olympic medal', by: '2030-06', stretch: true})).toEqual({ok: true})
    expect(actGoal(1, {t: 'Run a 10 k'})).toEqual({ok: true})
    expect(actGoal(1, {by: 'soon'})).toEqual({error: 'A date, or leave it empty.'})
    expect(actGoal(5, {t: 'x'})).toEqual({error: 'No such goal.'})
    expect(person().areas.direction).toEqual({mission: 'Build tools people rely on', goal1: 'Win an Olympic medal', goal1By: '2030-06-01', goal2: 'Run a 10 k', stretch: ['1']})
    expect(intakeModel().goals.rows.map(g => [g.t, g.by, g.stretch])).toEqual([['Win an Olympic medal', '2030-06-01', true], ['Run a 10 k', '', false], ['', '', false]])
    expect(intakeModel().mission).toMatchObject({text: 'Build tools people rely on', set: true, where: 'answers'})
    expect(intakeModel().footer).toMatchObject({kind: 'build', can: true, label: 'Build my plan'})
    expect(actBuild()).toMatchObject({ok: true, canStart: true})
    expect(engineStatus()).toBe('rehearsal')
    const d = draftOf()
    expect(d.sim).not.toBeNull()
    expect(d.config.areas.direction.mission).toBe('Build tools people rely on')
    // a stretch goal is carried as it is: nothing judges its size, nothing lowers it
    expect(d.config.areas.direction.goals).toEqual([{t: 'Win an Olympic medal', by: '2030-06-01', stretch: true}, {t: 'Run a 10 k', by: '', stretch: false}])
    expect(intakeModel().footer).toMatchObject({label: 'Build it again', can: true})
    // an answer changed after the build: the draft is stale until it is built again
    actAnswer('body.kg', 72)
    expect(draftOf().stale).toBe(true)
    expect(actBuild()).toMatchObject({ok: true})
    expect(draftOf().stale).toBe(false)
  })
  it('clearing a goal removes it and its date and stretch mark', () => {
    actGoal(0, {t: 'A', by: '2027-01-01', stretch: true})
    actGoal(0, {t: ''})
    expect(person().areas).toBeUndefined()
  })
  it('with a plan running they are the plan’s own, changed through edit() and kept in the history', () => {
    startEngine({areas: {direction: {mission: 'First', goal1: 'Run a 10 k'}}})
    expect(intakeModel().mission).toMatchObject({text: 'First', where: 'plan'})
    expect(actMission('Second')).toEqual({ok: true})
    expect(config().areas.direction.mission).toBe('Second')
    expect(person().areas.direction.mission).toBe('Second')
    expect(actGoal(1, {t: 'Ship the portfolio', stretch: true})).toEqual({ok: true})
    expect(actGoal(0, {by: '2027-04-01'})).toEqual({ok: true})
    expect(config().areas.direction.goals).toEqual([{t: 'Run a 10 k', by: '2027-04-01', stretch: false}, {t: 'Ship the portfolio', by: '', stretch: true}])
    expect(person().areas.direction).toMatchObject({goal1: 'Run a 10 k', goal1By: '2027-04-01', goal2: 'Ship the portfolio', stretch: ['2']})
    expect(intakeModel().goals).toMatchObject({where: 'plan', max: 3})
    expect(changesModel().history.map(c => [c.source, c.ops[0].path])).toEqual([
      ['you', 'areas.direction.goals'], ['you', 'areas.direction.goals'], ['you', 'areas.direction.mission'],
    ])
    expect(actGoal(0, {t: ''})).toEqual({ok: true})
    expect(config().areas.direction.goals).toEqual([{t: 'Ship the portfolio', by: '', stretch: true}])
    expect(person().areas.direction).toMatchObject({goal1: 'Ship the portfolio', stretch: ['1']})
    expect(person().areas.direction.goal2).toBeUndefined()
  })
})

describe('the footer', () => {
  it('Build my plan says what is missing instead of building', () => {
    actAnswer('body.age', 22)
    expect(actBuild()).toMatchObject({error: 'A few answers are missing before a plan can be built.'})
    expect(actBuild().missing.map(m => m.id)).toEqual(['body.sex', 'body.cm', 'body.kg', 'objectives', 'training.daysPerWeek'])
    expect(engineStatus()).toBe('default')
  })
  it('with a plan running it is Re-plan: proposals by section, and a sentence that says what was filed', async () => {
    fill()
    actBuild()
    expect(goLive()).toEqual({ok: true})
    expect(intakeModel()).toMatchObject({live: true, footer: {kind: 'replan', label: 'Re-plan', can: true}})
    expect(actReplan()).toMatchObject({ok: true, same: true, text: 'Nothing to change: your plan already matches these answers.'})
    expect(actAnswer('training.daysPerWeek', 5)).toEqual({ok: true})
    const r = actReplan()
    expect(r).toMatchObject({ok: true, same: false, text: '3 proposals filed: food, training, identity.'})
    expect(changesModel().open.map(c => c.source)).toEqual(['planner', 'planner', 'planner'])
    expect(config().train.days).toHaveLength(3)
    // a required answer cannot be cleared under a running plan
    expect(actAnswer('body.kg', null)).toEqual({error: 'Weight is needed for a plan.'})
    expect(state.engine.person.body.kg).toBe(70)
  })
})
