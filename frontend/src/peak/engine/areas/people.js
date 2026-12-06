// People: the daily contact step. Wraps the People entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces, on } from './core8.js'
import { nightOf, hhmm } from '../clock.js'
import { toMin } from '../../util.js'

registerArea({
  id: 'people',
  ...coreFaces('people'),
  fields: ['social'],
  model: () => [],
  defaults: () => ({}),
  // ten hours after waking, where Today puts "reach out"; only while the area is worked on
  blocks(def, dow, person, ctx) {
    const n = on(def, 'people') ? nightOf(def, ctx && ctx.day) : null
    return n ? [{id: 'social', kind: 'step', t: 'Reach out', at: hhmm(toMin(n.wake) + 600), minutes: 15}] : []
  },
  plays: corePlays('people'),
  kpis: coreKpis('people'),
  limits: 'First names and roles only. The engine suggests contact, never what to say beyond an opener you asked for.',
})
