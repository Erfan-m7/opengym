// Sleep: the largest block of the week, paid first. Wraps the Sleep entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'
import { nightOf } from '../clock.js'

registerArea({
  id: 'sleep',
  ...coreFaces('sleep'),
  fields: ['phone', 'caf'],
  model: p => [
    {id: 'sleep.hours', t: 'Sleep need', kind: 'hours', value: p.sleep.hours},
    {id: 'sleep.chronotype', t: 'Early or late type', kind: 'choice', value: p.sleep.chronotype},
    {id: 'sleep.wake', t: 'Fixed wake time', kind: 'time', value: p.sleep.wake},
  ],
  defaults: () => ({}),
  // the night that ends this weekday's waking day: bed to wake, or the shorter night of a running trade
  blocks(def, dow, person, ctx) {
    const n = nightOf(def, ctx && ctx.day)
    return n ? [{id: 'sleep', kind: 'sleep', t: n.trade ? 'Sleep (trade running)' : 'Sleep', at: n.bed, minutes: n.minutes}] : []
  },
  plays: corePlays('sleep'),
  kpis: coreKpis('sleep'),
  limits: 'A floor the engine will not plan below. No driving tired. Trouble sleeping that goes on for weeks is one for a doctor.',
})
