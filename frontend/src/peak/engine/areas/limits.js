// Limits: claims no time; it constrains other areas. Wraps the Alcohol and vices entry of LIFE.
import { registerArea } from './base.js'
import { coreFaces } from './core8.js'

registerArea({
  id: 'limits',
  ...coreFaces('limits'),
  fields: ['drinks', 'vice'],
  model: () => [],
  defaults: () => ({}),
  blocks: () => [],
  limits: 'Dependence is one to talk to a doctor about. Gambling harm points to a help line where your country has one.',
})
