import { it } from 'vitest'
import { buildPlan, PLAN_PATHS, getPath } from './planner.js'
import { normProfile } from './profile.js'
const base = (o = {}) => normProfile({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}, ...o})
it('dump', () => {
  const P = {
    a: base(),
    b: normProfile({body: {age: 30, sex: 'f', cm: 165, kg: 60}, objectives: ['muscle'], training: {daysPerWeek: 3}}),
    c: base({body: {age: 17, sex: 'm', cm: 178, kg: 68}}),
    d: base({body: {age: 25, sex: 'f', cm: 175, kg: 54}}),
    e: base({work: {kind: 'shift', days: [1, 2, 3, 4], start: '22:00', end: '06:00', commute: 20}, objectives: ['fitness']}),
    f: base({work: {kind: 'none'}, objectives: ['mind', 'strength'], identities: ['intellectual', 'strong'], who: 'Builds things that last', mind: {read: 30, readAt: 'bed'}}),
    g: base({training: {daysPerWeek: 6, at: 'morning', minutes: 75}, pace: 'hard'}),
    h: base({training: {daysPerWeek: 2}, pace: 'gentle', objectives: ['muscle']}),
  }
  for (const [k, p] of Object.entries(P)) {
    const plan = buildPlan(p, {now: new Date(2026, 10, 30, 12)})
    const {why, layout, ...rest} = plan
    console.log(k, JSON.stringify(rest))
    for (const path of Object.keys(PLAN_PATHS)) {
      const r = PLAN_PATHS[path].check(getPath(plan, path), plan, p)
      if (!r.ok || JSON.stringify(r.value) !== JSON.stringify(getPath(plan, path))) console.log('  CHECK FAIL', path, JSON.stringify(r), JSON.stringify(getPath(plan, path)))
      if (!why[path]) console.log('  NO WHY', path)
    }
    if (k === 'a' || k === 'c' || k === 'f') console.log(JSON.stringify(why, null, 1), Object.keys(PLAN_PATHS).map(x => x + ': ' + PLAN_PATHS[x].fmt(getPath(plan, x))).join('\n'))
  }
})
