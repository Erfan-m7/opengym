// Focus: the planned focus blocks. Wraps the Focus entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'
import { focusOf } from '../clock.js'

registerArea({
  id: 'focus',
  ...coreFaces('focus'),
  fields: ['caf', 'out', 'blocks'],
  model: p => [
    {id: 'work.kind', t: 'Work pattern', kind: 'choice', value: p.work.kind},
    {id: 'sleep.chronotype', t: 'When your energy is high', kind: 'choice', value: p.sleep.chronotype},
  ],
  defaults: () => ({}),
  blocks(def, dow) {
    return focusOf(def, dow).map((b, i) => ({id: b.id, kind: 'focus', t: i ? 'Second focus block' : 'Focus block', at: b.at, minutes: b.minutes}))
  },
  plays: corePlays('focus'),
  kpis: coreKpis('focus'),
  limits: 'Trouble paying attention that persists is one for a doctor.',
})
