// Food: the meals of the day. Wraps the Food entry of LIFE.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces } from './core8.js'
import { mealsOf } from '../clock.js'

registerArea({
  id: 'fuel',
  ...coreFaces('fuel'),
  fields: ['protein', 'veg', 'crea'],
  model: p => [
    {id: 'food.diet', t: 'How you eat', kind: 'choice', value: p.food.diet},
    {id: 'food.meals', t: 'Meals a day', kind: 'number', value: p.food.meals},
    {id: 'food.avoid', t: 'Foods you avoid', kind: 'text', value: p.food.avoid},
  ],
  defaults: () => ({}),
  // food.meals meals, at the times Today shows them
  blocks(def, dow, person, ctx) {
    return mealsOf(def, dow, ctx && ctx.day).map(m => ({id: m.id, kind: 'meal', t: m.t, at: m.at, minutes: m.minutes}))
  },
  plays: corePlays('fuel'),
  kpis: coreKpis('fuel'),
  limits: 'Never below the calorie floor or past the deficit caps. No deficit under 18 or at a low weight for height. Signs of disordered eating stop every suggestion to eat less.',
})
