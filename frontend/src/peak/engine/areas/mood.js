// Mood: no time of its own; its habits (daylight, movement, contact) sit in other areas' blocks.
// Wraps the Mood entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'

registerArea({
  id: 'mood',
  ...coreFaces('mood'),
  fields: ['stress'],
  model: () => [],
  defaults: () => ({}),
  blocks: () => [],
  plays: corePlays('mood'),
  kpis: coreKpis('mood'),
  limits: 'Low mood for two weeks is one for a GP. The crisis message stays as it is, whatever the plan says.',
})
