/* capacity: how much today can take (Recover / Steady / Push) */
import { state, L, slept, hm } from './core.js'
import { prevK } from './adapt.js'

// results per day, valid until the next save()
export const CAP_CACHE = {}
export const MODES = {
  recover: {t: 'Recover day', c: 'l'},
  steady: {t: 'Steady day', c: 's'},
  push: {t: 'Push day', c: 'w'},
}

/* The points a night's sleep gives the day, and where the modes start. One table, read by
   capacity() below and by the engine's simulation (engine/simulate.js), which asks what the
   planned nights would make of the training days. */
export const sleepPoints = sl => (sl >= 7.5 ? 2 : sl >= 7 ? 1 : sl >= 6.5 ? 0 : sl >= 5.5 ? -2 : -3)
export const CAP_RULES = {recoverAt: -2, pushAt: 3, backToBack: -1}

/* Scores last night's sleep, today's energy and mood, last night's drinks, yesterday's stress and
   back-to-back training. mode is null until sleep or energy is logged for day k. */
export function capacity(k) {
  const ck = k + '|' + state.updated
  if (CAP_CACHE[ck]) return CAP_CACHE[ck]
  const l = L(k), lp = L(prevK(k)), why = []
  let s = 0, inputs = 0
  const sl = slept(k)
  if (sl) {
    inputs++
    const p = sleepPoints(sl)
    s += p
    if (p !== 0 && p !== 1) why.push(`${hm(sl)} of sleep`)
  }
  if (l.energy !== undefined) {
    inputs++
    const p = [0, -2, -1, 0, 1, 2][l.energy] || 0
    s += p
    if (p) why.push(`energy ${['', 'drained', 'low', 'OK', 'good', 'sharp'][l.energy]}`)
  }
  if ((lp.drinks || 0) >= 5) {
    s -= 2
    why.push(`${lp.drinks} drinks last night`)
  } else if ((lp.drinks || 0) >= 3) {
    s -= 1
    why.push(`${lp.drinks} drinks last night`)
  }
  if (lp.stress === 3) {
    s -= 1
    why.push('high stress yesterday')
  }
  if (l.mood !== undefined && l.mood <= 2) {
    s -= 1
    why.push('mood low')
  }
  const trained = d => {
    const x = L(d).train
    return !!state.lifts[d] || (x !== undefined && x !== 'rest')
  }
  if (trained(prevK(k)) && trained(prevK(prevK(k)))) {
    s += CAP_RULES.backToBack
    why.push('two training days in a row')
  }
  const mode = !inputs ? null : s <= CAP_RULES.recoverAt ? 'recover' : s >= CAP_RULES.pushAt ? 'push' : 'steady'
  return (CAP_CACHE[ck] = {mode, score: s, why, inputs})
}

// how the mode changes the plan; called at the end of adapt()
export function applyCapacity(A, k, n) {
  const c = capacity(k)
  A.cap = c
  if (!c.mode || c.mode === 'steady') return
  const because = c.why.length ? c.why.slice(0, 2).join(', ') : ''
  if (c.mode === 'recover') {
    A.bed = (A.bed || 0) - 30
    A.cafNoon = true
    ;(A.bedWhy = A.bedWhy || []).push('recover day, 30 minutes earlier')
    A.items.caf = {do: 'Last coffee by noon today.', adj: `Recover day (${because}). Caffeine now would cost tonight too.`}
    A.items.dip = {do: 'A 20-minute nap before 3 pm, or a walk outside.', adj: `Recover day (${because}). A short nap repays some of it.`}
    A.items.train = {do: 'Easy session: same weights, 2 sets each, nothing to failure. Or a 30-minute walk.', adj: `Recover day (${because}). Training still helps; grinding does not.`}
    A.items.focus = {do: '45 minutes on the one thing that matters most.', adj: `Recover day (${because}). One shorter block beats two half-done ones.`}
    A.notes.unshift({area: 'sleep', t: 'Recover day: easier training, bed 30 minutes earlier', why: `Because of ${because}. Coffee stops at noon, a nap slot goes in, training and focus get lighter.`})
  } else {
    A.items.train = Object.assign({}, A.items.train, {do: 'Push day: aim for one more rep than the target on your first lift.', adj: `Push day (${because || 'well rested'}). Use it on the lift that matters most.`})
    A.items.focus = A.items.focus || {do: 'Two blocks: 90 minutes now, 60 after lunch.', adj: `Push day (${because || 'well rested'}). Spend the good energy on deep work.`}
    A.notes.unshift({area: 'focus', t: 'Push day: a little more where it counts', why: `Because of ${because || 'a good night and good energy'}. Training aims one rep higher and focus gets a second block.`})
  }
}
