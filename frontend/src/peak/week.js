/* Week: the scorecard, next week's plan (prefilled), the review */
import {
  state, ui, save, touch, toast, L,
  key, addDays, fromKey, monday, nice,
  AREA, clock, nums, weekNo, reviewDue, reviewCardModel, toMin, liveAreas,
} from './core.js'
import { dayPlan } from './char.js'
import { runKey, stepState, dayScore, tclock } from './run.js'

export const AREA_STEPS = {sleep: ['wake', 'phone', 'bed'], train: ['train'], fuel: ['breakfast', 'snack2', 'lunch', 'snack', 'dinner'], focus: ['focus', 'focus2', 'read', 'out', 'caf'], mood: ['out'], people: ['social'], limits: ['drinks'], looks: ['skin']}

// how an area went on one day: null (nothing asked or in the future), else 0..1
export function areaDay(id, dk, n) {
  if (dk > runKey() || dk < state.started) return null
  const l = L(dk)
  if (id === 'mood') return l.mood === undefined ? null : l.mood >= 4 ? 1 : l.mood === 3 ? .5 : 0
  if (id === 'limits') return l.drinks === undefined ? null : l.drinks <= 4 && !(l.vice > 0) ? 1 : 0
  if (id === 'fuel' && l.protein !== undefined) return l.protein === 2 ? 1 : l.protein === 1 ? .5 : 0
  if (id === 'people' && l.social !== undefined) return l.social >= 2 ? 1 : l.social === 1 ? .5 : 0
  // the core eight by the table above; any other area by the steps the day plan holds for it
  const items = dayPlan(n, dk).items
  const ids = AREA_STEPS[id] ? AREA_STEPS[id].filter(s => items.some(x => x.id === s)) : items.filter(x => x.area === id).map(x => x.id)
  if (!ids.length) return null
  const st = ids.map(s => stepState(dk, s)), d = st.filter(x => x === 'd').length, any = st.some(x => x)
  return !any && dk < runKey() ? 0 : !any ? null : d / ids.length
}

const SHORT = {sleep: 'Sleep', train: 'Training', fuel: 'Food', looks: 'Skin', focus: 'Focus', mood: 'Mood', limits: 'Drinks', people: 'People'}

/* Everything the Week page shows, in page order: head, grid (scorecard), plan, props,
   then expCardModel(k), the review card, and "More for your week" (calRowModel(), money).
   When state.setup is false the page shows setup instead (`setup: false`, nothing else). */
export function vWeekModel() {
  if (!state.setup) return {setup: false}
  const n = nums(), k = runKey(), mon = monday(fromKey(k)), mk = key(mon)
  const ks = Array.from({length: 7}, (_, i) => key(addDays(fromKey(k), i - 6)))
  const W = (state.week = state.week || {})[mk] || {}
  let c = 0, t = 0
  for (const dk of ks) {
    if (dk > k || dk < state.started) continue
    const s = dayScore(dk, n)
    c += s.c
    t += s.n
  }
  const DN = ks.map(dk => nice(dk, {weekday: 'short'}).slice(0, 2)), pr = t ? c / t : 0

  // scorecard: one row per area, one column per day
  // (the core areas being worked on, then the newer areas the live definition has on)
  const rows = state.areas.map(id => AREA[id]).filter(Boolean).concat(liveAreas()).map(a => ({
    id: a.id,
    label: SHORT[a.id] || a.t,
    cells: ks.map(dk => {
      const v = areaDay(a.id, dk, n)
      return {
        dk, v,
        cls: v === null ? 'na' : v >= 1 ? 'full' : v > 0 ? 'half' : 'none',
        aria: `${nice(dk, {weekday: 'long'})}: ${v === null ? 'nothing yet' : v >= 1 ? 'done' : v > 0 ? 'partly' : 'missed'}`,
      }
    }),
  }))
  const dayRow = ks.map(dk => {
    const s = dk > k || dk < state.started ? null : dayScore(dk, n)
    return {
      dk, s,
      disabled: !s,
      pct: s && s.n ? Math.round(s.c / s.n * 100) : 0,
      aria: `${nice(dk, {weekday: 'long'})}${s ? `: ${s.c} of ${s.n} steps. Open this day` : ''}`,
      act: {act: 'day', k: dk},
    }
  })

  // the plan for the coming days, prefilled from the template and your patterns
  const fri = key(addDays(mon, 4)), pf = dayPlan(n, fri)
  const td = state.char.trainDays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const DNL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const drink = pf.items.find(x => x.id === 'drinks')
  const today = dayPlan(n, k), tb = today.bedM
  const planRows = [
    {icon: 'train', t: 'Training', v: `${td.map(d => DNL[d]).join(', ')} at ${clock(state.char.trainAt, 0).txt}`, act: {act: 'go', v: 'character'}},
    {icon: 'sleep', t: 'In bed', v: tb !== toMin(n.bed) ? `${tclock(tb)} tonight, stepping toward ${n.bedTxt}` : `${n.bedTxt} every night`, act: {act: 'go', v: 'character'}},
    {icon: 'limits', t: 'Drinks', v: drink && drink.adj ? drink.do.replace(' tonight', ' on Friday').replace(/, water between each\./, '') : 'Under 10 a week, 4 a day at most', act: {act: 'go', v: 'limits'}},
  ]

  return {
    setup: true,
    n, k, mk, ks,
    head: {
      title: 'This week',
      sub: `Week ${weekNo()} · last 7 days`,
      c, t,
      ring: {p: pr, c: c ? 'p' : 's'},
      aria: `${c} of ${t} steps done in the last 7 days`,
    },
    grid: {
      // label is the two-letter column head, name the full weekday for screen readers
      days: ks.map((dk, i) => ({dk, label: DN[i], name: nice(dk, {weekday: 'long'}), today: dk === k})),
      rows,
      dayRow,
      legend: [['full', 'Done'], ['half', 'Partly'], ['none', 'Missed'], ['na', 'Nothing asked']],
    },
    plan: {
      ok: !!W.ok,
      rows: planRows,
      pri: W.pri || '',
      priEdit: !!ui.priEdit,
      okAct: W.ok ? null : {act: 'weekok', k: mk},
    },
    props: today.adapt.props.map(pp => ({
      id: pp.id, t: pp.t, why: pp.why,
      yes: {label: 'Move it', act: {act: 'prop', id: pp.id, from: pp.from, to: pp.to}},
      no: {label: 'Keep it', act: {act: 'propno', id: pp.id, k}},
    })),
    // the review card while review.show; otherwise the reviewNext line
    review: reviewCardModel(n),
    reviewNext: 'Review opens Sunday.',
    money: {
      on: !!state.money,
      text: state.money ? 'Sunday evening, 10 minutes' : 'Off. 10 minutes on Sunday: what came in, what went out',
      label: state.money ? 'Turn off' : 'Add',
    },
  }
}

/* ---------- actions ---------- */

// "Looks right": mk is the Monday key of the week
export function actWeekok(mk) {
  state.week = state.week || {}
  state.week[mk] = Object.assign(state.week[mk] || {}, {ok: 1})
  save()
  toast('Week set')
}

// open the "One priority" input (vWeekModel().plan.priEdit)
export function actPriedit() {
  ui.priEdit = true
  touch()
}

// this week's one priority; the day plan's focus block names it. Empty clears it.
export function actPri(text) {
  const mk = key(monday(fromKey(runKey()))), v = String(text || '').trim()
  state.week = state.week || {}
  state.week[mk] = Object.assign(state.week[mk] || {}, {pri: v.slice(0, 60)})
  ui.priEdit = false
  save()
  toast(v ? 'Priority set. Focus blocks go to it.' : 'Priority cleared')
  return {ok: true}
}

// the Sunday money check step, on or off
export function actMoney() {
  state.money = !state.money
  save()
  toast(state.money ? 'Money check added to Sundays' : 'Money check off')
}

// open the weekly review card
export function actRvopen() {
  ui.rvOpen = true
  touch()
}

/* Close this week's review. "Keep my plans" shows the toast; the review's other buttons
   (rewrite a plan, add an area) close it quietly before doing their own thing. */
export function actReviewed(quiet) {
  state.reviewed = reviewDue().due
  save()
  if (!quiet) toast('Plans kept. Next review on Sunday evening')
}
