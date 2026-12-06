// Training: sessions on their days, and cardio where the definition has it. Wraps the Training entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'

const fin = v => typeof v === 'number' && Number.isFinite(v)

registerArea({
  id: 'train',
  ...coreFaces('train'),
  fields: ['train', 'steps'],
  model: p => [
    {id: 'training.daysPerWeek', t: 'Training days a week', kind: 'number', value: p.training.daysPerWeek},
    {id: 'training.minutes', t: 'Session length', kind: 'minutes', value: p.training.minutes},
    {id: 'training.equip', t: 'Equipment', kind: 'choice', value: p.training.equip},
    {id: 'training.level', t: 'Experience', kind: 'choice', value: p.training.level},
    {id: 'training.at', t: 'Preferred time', kind: 'choice', value: p.training.at},
    {id: 'training.avoid', t: 'Movements to leave out', kind: 'list', value: p.training.avoid},
  ],
  defaults: () => ({}),
  // the session at its time on a training day; cardio as time to find on the first days without one
  blocks(def, dow) {
    const t = (def && def.train) || {}, days = Array.isArray(t.days) ? t.days : [], out = []
    if (days.includes(dow) && typeof t.at === 'string' && fin(t.minutes)) out.push({id: 'train', kind: 'train', t: 'Train', at: t.at, minutes: t.minutes})
    const c = t.cardio
    if (c && fin(c.perWeek) && fin(c.minutes)) {
      const rest = [1, 2, 3, 4, 5, 6, 0].filter(d => !days.includes(d)).slice(0, c.perWeek)
      if (rest.includes(dow)) out.push({id: 'cardio', kind: 'train', t: 'Cardio', at: null, minutes: c.minutes})
    }
    return out
  },
  plays: corePlays('train'),
  kpis: coreKpis('train'),
  limits: 'Pain and injury are for a doctor or physio. No training through injury or illness to hit a number.',
})
