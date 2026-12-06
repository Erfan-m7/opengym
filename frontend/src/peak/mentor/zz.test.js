import { it, vi } from 'vitest'
import { state } from '../store.js'
import { seed, threeWeeks, startEngine } from '../testing/fixture.js'
import '../engine/index.js'
import { propose, config, edit, changesModel, engineStatus } from '../engine/commands.js'
import { intakeModel, actAnswer, actGoal, actMission, actBuild, actSeed, actObjectiveToggle } from './intake.js'
import { mentorHomeModel, actAccept } from './home.js'
it('explore', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 30, 12))
  seed(threeWeeks())
  let m = intakeModel()
  console.log(JSON.stringify({seed: m.seed, footer: m.footer, missing: m.missing, goals: m.goals, mission: m.mission}, null, 1))
  console.log(m.sections.map(s => s.id + ': ' + s.rows.map(r => `${r.id}[${r.kind}]=${JSON.stringify(r.value)}`).join(' ')).join('\n'))
  console.log(m.areas.map(a => `${a.id} ${a.line} | ${a.rows.map(r => r.id + ':' + r.kind).join(',')} | ${a.limits}`).join('\n'))
  console.log(actSeed())
  console.log(actAnswer('body.age', 9), actAnswer('body.age', 22), actAnswer('body.sex', 'm'), actObjectiveToggle('lean'))
  console.log(actMission('Build tools people rely on'), actGoal(0, {t: 'Win an Olympic medal', stretch: true, by: '2030-06'}), actGoal(1, {stretch: true}))
  console.log(JSON.stringify(state.engine.person.areas), JSON.stringify(intakeModel().goals.rows))
  console.log(actBuild(), engineStatus())
  let h = mentorHomeModel()
  console.log(JSON.stringify({mission: h.mission, state: h.state, learned: h.learned, first: h.first, links: h.links.length}, null, 1))
  console.log(h.plan.sections.map(s => s.id + (s.groups ? ' groups ' + s.groups.map(g => g.id + ':' + g.line).join('|') : ' ' + s.rows.map(r => `${r.path}[${r.kind}${r.can ? '*' : ''}]`).join(' '))).join('\n'))
  startEngine({areas: {direction: {mission: 'M', goal1: 'G1'}}})
  const t = propose({source: 'mentor', title: 'Trade an hour of sleep for the portfolio', why: 'Two weeks to the deadline.', ops: [{path: 'sleep.trade', to: {hours: 6.5, until: '2026-12-10', play: 'the portfolio', why: 'deadline'}}]})
  const c = propose({source: 'mentor', title: 'A course: Statistics', why: 'It is what the analyst role asks for.', ops: [{path: 'areas.career.courses', to: [{name: 'Statistics', provider: 'Open University', unlocks: 'the analyst role', cost: 400, hoursPerWeek: 4, weeks: 12, firstBenefit: 3, alternatives: [{name: 'Free textbook', cost: 0, hoursPerWeek: 4, weeks: 16}], verify: ['Current price', 'Start date', 'Recognised by employers'], status: 'weighing'}]}]})
  const r = propose({source: 'review', title: 'Eat a bit more', why: 'w', ops: [{path: 'food.kcal', to: 2100}, {path: 'identity.rules', to: config().identity.rules.concat({t: 'No caffeine after {coffee}.', m: 'none'})}]})
  console.log(t, c, r)
  await Promise.resolve()
  h = mentorHomeModel()
  console.log(JSON.stringify(h.open, null, 1))
  console.log(actAccept(c), actAccept(c, {confirmed: true}), JSON.stringify(config().areas.career.courses))
  edit('food.water', 11)
  h = mentorHomeModel()
  console.log(JSON.stringify(h.history, null, 1).slice(0, 1500))
  console.log(h.plan.sections.map(s => s.id + (s.groups ? ' groups ' + s.groups.map(g => g.id + ':' + g.line + ' ' + g.rows.map(r => `${r.path.split('.').pop()}[${r.kind}${r.can ? '*' : ''}]`).join(' ')).join('\n   ') : ' ' + s.rows.map(r => `${r.path}[${r.kind}${r.can ? '*' : ''}]=${r.valueTxt}`).join(' ; '))).join('\n'))
})
