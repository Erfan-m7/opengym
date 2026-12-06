// Money: Earning, spending, saving, and the safety margin.
// A stub: it is in the registry with its texts and nothing else, off by default. The Areas stage
// fills in the eight faces documented in areas/base.js (model, defaults, paths, blocks, steps,
// fields, simulate, review, plays); the definition is docs/research/life-areas.md section 4.
import { registerArea } from './base.js'

registerArea({
  id: 'money',
  built: false,
  defaults: () => ({on: false}),
  limits: 'Arithmetic on your own numbers only. No investment, tax, debt or product advice of any kind.',
})
