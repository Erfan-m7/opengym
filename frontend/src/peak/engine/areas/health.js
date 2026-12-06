// Health: Looking after the body beyond training: check-ups, teeth, eyes, injuries, medication routines.
// A stub: it is in the registry with its texts and nothing else, off by default. The Areas stage
// fills in the eight faces documented in areas/base.js (model, defaults, paths, blocks, steps,
// fields, simulate, review, plays); the definition is docs/research/life-areas.md section 4.
import { registerArea } from './base.js'

registerArea({
  id: 'health',
  built: false,
  defaults: () => ({on: false}),
  limits: 'This area organises care and never gives it: no diagnosis, no doses, no reading of symptoms or results.',
})
