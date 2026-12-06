// Communication: Writing, speaking, presenting, persuading, listening.
// A stub: it is in the registry with its texts and nothing else, off by default. The Areas stage
// fills in the eight faces documented in areas/base.js (model, defaults, paths, blocks, steps,
// fields, simulate, review, plays); the definition is docs/research/life-areas.md section 4.
import { registerArea } from './base.js'

registerArea({
  id: 'comms',
  built: false,
  defaults: () => ({on: false}),
  limits: 'The engine gives structure and feedback on clarity. It does not write your messages to other people for you unless you ask.',
})
