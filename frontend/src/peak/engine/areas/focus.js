// Focus: the planned focus blocks. Wraps the Focus entry of LIFE.
import { registerArea } from './base.js'
import { coreFaces } from './core8.js'

/** The focus blocks a definition plans for a weekday: [{id: 'focus' | 'focus2', at, minutes}].
    With work days in the definition they belong to the work days; without, to every day. */
export function focusBlocks(def, dow) {
  const d = (def && def.day) || {}, w = d.work
  if (w && Array.isArray(w.days) && w.days.length && !w.days.includes(dow)) return []
  return (Array.isArray(d.focus) ? d.focus : []).slice(0, 2).map((b, i) => ({id: i ? 'focus2' : 'focus', at: b.at, minutes: b.minutes}))
}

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
    return focusBlocks(def, dow).map((b, i) => ({id: b.id, kind: 'focus', t: i ? 'Second focus block' : 'Focus block', at: b.at, minutes: b.minutes}))
  },
  limits: 'Trouble paying attention that persists is one for a doctor.',
})
