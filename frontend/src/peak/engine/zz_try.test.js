import { it, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
import { simulate } from './simulate.js'
import { buildConfig } from './config.js'
import { normProfile } from './person.js'
import { registerArea } from './areas/index.js'
import { PERSON } from '../testing/fixture.js'
it('prints', () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 30, 12))
  const p = normProfile(PERSON), c = buildConfig(p, {now: new Date(2026, 10, 30, 12)})
  const a = simulate(c, p, null, {from: '2026-11-30', plays: []})
  c.areas.money = {on: true}
  const b = simulate(c, p, null, {from: '2026-11-30', plays: []})
  writeFileSync('/tmp/claude-0/s/316821025117/scratchpad/sim/out2.txt', JSON.stringify({a: [a.readiness, a.readinessParts, a.flags], b: [b.readiness, b.readinessParts, b.flags]}, null, 1))
})
