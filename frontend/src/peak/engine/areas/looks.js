// Presentation (id `looks`): today's skin routine; grooming and outfits come with the next stage.
// Wraps the Skin and looks entry of LIFE.
import { registerArea } from './base.js'
import { coreFaces, on } from './core8.js'
import { nightOf, hhmm } from '../clock.js'
import { toMin } from '../../util.js'

registerArea({
  id: 'looks',
  ...coreFaces('looks'),
  fields: ['sun', 'skin'],
  model: () => [],
  defaults: () => ({}),
  // the morning routine, twenty minutes after waking; only while the area is worked on
  blocks(def, dow, person, ctx) {
    const n = on(def, 'looks') ? nightOf(def, ctx && ctx.day) : null
    return n ? [{id: 'skin', kind: 'routine', t: 'Cleanse, moisturise, SPF', at: hhmm(toMin(n.wake) + 20), minutes: 5}] : []
  },
  limits: 'Prescription options are for a doctor. Photos are never stored. No brands, shops or products are recommended.',
})
