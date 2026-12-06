// AI leverage: Using AI well on real work, checking it, and building with it.
// A stub: it is in the registry with its texts and nothing else, off by default. The Areas stage
// fills in the eight faces documented in areas/base.js (model, defaults, paths, blocks, steps,
// fields, simulate, review, plays); the definition is docs/research/life-areas.md section 4.
import { registerArea } from './base.js'

registerArea({
  id: 'ai',
  built: false,
  defaults: () => ({on: false}),
  limits: 'What you use from an AI is your responsibility. Confidential or other people’s personal data stays out of tools not approved for it.',
})
