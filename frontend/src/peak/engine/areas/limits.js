// Limits: claims no time; it constrains other areas. Wraps the Alcohol and vices entry of LIFE.
// The phone rule is shown here too (SHOWN_IN in base.js): its step and its check-in field keep
// their ids and stay where they are stored, under Sleep.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'

registerArea({
  id: 'limits',
  ...coreFaces('limits'),
  fields: ['drinks', 'vice'],
  model: () => [],
  defaults: () => ({}),
  blocks: () => [],
  plays: corePlays('limits'),
  kpis: coreKpis('limits'),
  limits: 'Dependence is one to talk to a doctor about. Gambling harm points to a help line where your country has one. The phone rule is a default you can move, not a diagnosis of anything.',
})
