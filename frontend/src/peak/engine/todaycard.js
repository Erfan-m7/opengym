// The "targets" card on Today: the day's food and step targets, read-only. The numbers come from
// nums() (which reads state.targets once a plan has been applied); the card exists only then.
import { FIELDS, L } from '../store.js'

const num = v => Math.round(+v).toLocaleString('en')
const has = v => Number.isFinite(+v) && +v > 0
// the check-in's protein answer (0 missed, 1 close, 2 hit) as a status letter
const ANS_C = {0: 'a', 1: 'l', 2: 'w'}

/** n = nums(), k = the day being lived. → null until there is a calorie target, else
    {title, facts: [[figure, unit, label]] (three), note, answer: {t, c} | null} */
export function targetsCardModel(n, k) {
  if (!n || !has(n.kcal)) return null
  const a = L(k).protein, opt = FIELDS.protein.o.find(o => o[0] === a)
  const answer = opt ? {t: 'Protein: ' + opt[1].toLowerCase(), c: ANS_C[a]} : null
  const facts = [[num(n.kcal), 'kcal', 'Energy']]
  if (has(n.protein)) facts.push([num(n.protein), 'g', 'Protein'])
  const rest = []
  if (has(n.steps)) facts.push([num(n.steps), '', 'Steps'])
  else if (has(n.carbs)) facts.push([num(n.carbs), 'g', 'Carbs'])
  if (has(n.fat)) rest.push(`Fat ${num(n.fat)} g`)
  if (has(n.carbs) && has(n.steps)) rest.push(`${rest.length ? 'carbs' : 'Carbs'} ${num(n.carbs)} g`)
  return {title: 'Today’s targets', facts, note: rest.join(' · '), answer}
}
