// Direction: What you are aiming at and who you are becoming: values, goals, identity.
// A stub: it is in the registry with its texts and nothing else, off by default. The Areas stage
// fills in the eight faces documented in areas/base.js (model, defaults, paths, blocks, steps,
// fields, simulate, review, plays); the definition is docs/research/life-areas.md section 4.
import { registerArea } from './base.js'

registerArea({
  id: 'direction',
  built: false,
  defaults: () => ({on: false}),
  limits: 'The engine holds your direction and reflects it back. It does not supply one.',
})
