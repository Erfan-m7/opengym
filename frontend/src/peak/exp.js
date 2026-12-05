/* experiments: one 7-day change at a time, judged against your own previous two weeks */
import {
  state, save, toast, L,
  TIME, key, addDays, fromKey, avg,
  series, dMin,
} from './core.js'
import { runKey, nextK } from './run.js'
import { OV, LEVERS, OUTCOMES, linkStats } from './links.js'

/* metric: the outcome it is judged on (a key of OV); target: the smallest mean change that counts;
   rule: the line "Keep it as a rule" adds; step / bed / dry / add: how it changes the day plan. */
export const EXPS = [
  {id: 'cafnoon', t: 'Last coffee by noon', hyp: 'Earlier caffeine means more sleep', metric: 'sleepH', target: 1 / 3, lever: 'caf', rule: {t: 'No caffeine after noon.', m: 'caf', kind: 'wont'}, step: {id: 'caf', m: 300, do: 'Last coffee or energy drink now. Experiment: nothing after noon.'}},
  {id: 'phoneout', t: 'Phone charges outside the bedroom', hyp: 'No phone in bed means more sleep', metric: 'sleepH', target: 1 / 3, lever: 'phone', rule: {t: 'No phone in the bedroom.', m: 'phone', kind: 'wont'}, step: {id: 'phone', do: 'Experiment: phone goes on the charger outside the bedroom.'}},
  {id: 'earlybed', t: 'In bed 30 minutes earlier', hyp: 'More sleep lifts next-day energy', metric: 'energy', target: .5, lever: 'sleep', rule: {t: 'In bed 30 minutes earlier.', m: 'bed', kind: 'rules'}, bed: -30},
  {id: 'morninglight', t: '15 minutes outside before 9', hyp: 'Morning daylight lifts energy', metric: 'energy', target: .5, lever: 'out', rule: {t: 'Daylight before 9 every day.', m: 'out', kind: 'rules'}, step: {id: 'out', do: 'Experiment: 15 minutes outside before 9.'}},
  {id: 'weekdaydry', t: 'No alcohol Monday to Thursday', hyp: 'Dry weeknights lift next-day energy', metric: 'energy', target: .5, lever: 'dry', rule: {t: 'No drinks Monday to Thursday.', m: 'dry', kind: 'wont'}, dry: [1, 2, 3, 4]},
  {id: 'inperson', t: 'See someone in person 3 times', hyp: 'Time with people lifts mood', metric: 'mood', target: .5, lever: 'people', rule: {t: 'See a friend in person three times a week.', m: 'social', kind: 'rules'}, add: {id: 'social', label: 'See someone in person', area: 'people', off: 600, do: 'Experiment: plan a meal, a session or a walk with someone.', why: "Part of this week's experiment."}},
]
export const EXP = Object.fromEntries(EXPS.map(x => [x.id, x]))

// the first day after the 7 days
export function expEnd(x) { return key(addDays(fromKey(x.start), 7)) }
export function expOn(k) {
  return (state.exps || []).find(x => !x.stopped && k >= x.start && k < expEnd(x)) || null
}
export function expActive() { return expOn(runKey()) }

const expDay = (x, k) => Math.round((fromKey(k) - fromKey(x.start)) / 864e5) + 1

// how a running experiment changes the plan for day k (called from adapt; past days keep their own range)
export function applyExp(A, k, n) {
  const x = expOn(k)
  if (!x) return
  const e = EXP[x.id]
  if (!e) return
  const tag = `Experiment, day ${expDay(x, k)} of 7: ${e.t.toLowerCase()}.`
  if (e.bed) {
    A.bed = (A.bed || 0) + e.bed
    ;(A.bedWhy = A.bedWhy || []).push("this week's experiment, 30 minutes earlier")
  }
  if (e.step) A.items[e.step.id] = Object.assign({}, A.items[e.step.id], {do: e.step.do, adj: tag})
  if (e.step && e.step.id === 'caf') A.cafNoon = true
  if (e.dry && e.dry.includes(fromKey(k).getDay())) A.add.push({id: 'drinks', label: 'No drinks tonight', area: 'limits', off: 660, do: 'Experiment: alcohol-free tonight.', why: "Part of this week's experiment.", adj: tag})
  if (e.add) A.add.push(Object.assign({}, e.add, {adj: tag}))
  A.notes.unshift({
    area: e.lever === 'people' ? 'people' : e.lever === 'dry' ? 'limits' : 'sleep',
    t: `Experiment: ${e.t}`,
    why: `${e.hyp}? Day ${expDay(x, k)} of 7. The result compares with your previous two weeks.`,
  })
}

// days the change was actually followed: c of the n days that have an answer
export function expAdh(x) {
  let c = 0, n = 0
  for (let i = 0; i < 7; i++) {
    const d = key(addDays(fromKey(x.start), i))
    if (d > runKey()) break
    const l = L(d)
    let f = null
    if (x.id === 'cafnoon') f = l.caf === undefined ? null : l.caf !== 2
    else if (x.id === 'phoneout') f = l.phone === undefined ? null : l.phone === 1
    else if (x.id === 'earlybed') {
      const s = state.sleep[nextK(d)]
      f = s && TIME.test(s.b || '') ? dMin(s.b, state.profile.bed) <= -15 : null
    } else if (x.id === 'morninglight') f = l.out === undefined ? null : l.out >= 1
    else if (x.id === 'weekdaydry') f = [1, 2, 3, 4].includes(fromKey(d).getDay()) && l.drinks !== undefined ? l.drinks === 0 : null
    else if (x.id === 'inperson') f = l.social === undefined ? null : l.social >= 2 ? true : null
    if (f !== null) {
      n++
      if (f) c++
    }
  }
  return {c, n}
}

// result: mean outcome in the 7 days vs the 14 days before; needs >= 4 and >= 5 readings
export function expResult(x) {
  const e = EXP[x.id], f = OV[e.metric], during = [], base = []
  for (let i = 0; i < 7; i++) {
    const d = key(addDays(fromKey(x.start), i))
    if (d > runKey()) break
    const v = f(d)
    if (v !== null) during.push(v)
  }
  for (let i = 1; i <= 14; i++) {
    const v = f(key(addDays(fromKey(x.start), -i)))
    if (v !== null) base.push(v)
  }
  const done = runKey() >= expEnd(x) || x.stopped
  if (during.length < 4 || base.length < 5) return {status: done ? 'unclear' : 'running', during, base, diff: null}
  const diff = avg(during) - avg(base), adh = expAdh(x)
  const followed = x.id === 'inperson' ? adh.c >= 2 : !(adh.n >= 3 && adh.c / adh.n < .6)
  const status = !done ? 'running' : !followed ? 'notdone' : diff >= e.target ? 'worked' : diff <= -e.target ? 'worse' : 'nochange'
  return {status, during, base, diff, adh}
}

export const EXP_STATUS = {running: 'Running', worked: 'Worked for you', nochange: 'No clear change', worse: 'Worse', unclear: 'Not enough data', notdone: 'Not followed'}

export function expDiffTxt(e, d) {
  return d === null
    ? 'not enough data yet'
    : e.metric === 'sleepH'
      ? `${d >= 0 ? '+' : '−'}${Math.round(Math.abs(d) * 60)} min sleep`
      : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} ${e.metric}`
}

// the suggestion: aimed at the keystone if there is one, else at the weakest outcome
export function expSuggest() {
  const done = new Set((state.exps || []).map(x => x.id)), L0 = linkStats(runKey())
  const byLever = {sleep: 'earlybed', bed: 'earlybed', caf: 'cafnoon', phone: 'phoneout', out: 'morninglight', dry: 'weekdaydry', people: 'inperson'}
  const pick = L0.keystone && byLever[L0.keystone.lv]
  if (pick && !done.has(pick)) {
    return {e: EXP[pick], why: `Your data links ${LEVERS[L0.keystone.lv].t.toLowerCase()} with ${L0.keystone.links.map(x => OUTCOMES[x.oc].t).join(' and ')}. Test it on purpose.`}
  }
  const sl = series(runKey(), 14, 'energy')
  const order = avg(sl) && avg(sl) < 3.2
    ? ['earlybed', 'morninglight', 'cafnoon', 'weekdaydry', 'phoneout', 'inperson']
    : ['cafnoon', 'phoneout', 'morninglight', 'inperson', 'earlybed', 'weekdaydry']
  const id = order.find(i => !done.has(i))
  return id ? {e: EXP[id], why: EXP[id].hyp + '? A week shows if it holds for you.'} : null
}

/* The experiment card on Week. kind: "running", "result" (finished or stopped, not closed yet),
   "suggest", or null when there is nothing to show. */
export function expCardModel(k) {
  const x = (state.exps || []).slice().reverse().find(y => !y.closed), s = !x && expSuggest()
  if (x) {
    const e = EXP[x.id], r = expResult(x), day = Math.min(7, Math.round((fromKey(runKey()) - fromKey(x.start)) / 864e5) + 1)
    if (r.status === 'running') {
      return {
        kind: 'running', x, e, r, day,
        eyebrow: `Experiment · day ${day} of 7`,
        title: e.t,
        text: `${e.hyp}. Measured by your ${e.metric === 'sleepH' ? 'sleep' : e.metric}.`,
        pct: Math.round(day / 7 * 100),
        actions: [{label: 'Stop early', act: {act: 'expstop'}, ghost: true}],
      }
    }
    return {
      kind: 'result', x, e, r, status: r.status,
      eyebrow: 'Experiment result',
      title: `${e.t}: ${EXP_STATUS[r.status]}`,
      text: r.status === 'notdone'
        ? `You followed it on ${r.adh.c} of ${r.adh.n} days, so this can't tell whether it works. Try it again when the week suits.`
        : r.diff === null
          ? 'Too few readings to tell. Log energy, mood and sleep for a fair test.'
          : `${expDiffTxt(e, r.diff)} vs your previous two weeks (${r.during.length} days vs ${r.base.length}). One week is a hint, not proof.`,
      actions: (r.status === 'worked' ? [{label: 'Keep it as a rule', act: {act: 'expkeep'}}] : [])
        .concat({label: r.status === 'worked' ? 'Not now' : 'Close', act: {act: 'expclose'}, ghost: true}),
    }
  }
  if (!s) return null
  return {
    kind: 'suggest', e: s.e,
    eyebrow: 'Try for 7 days',
    title: s.e.t,
    text: s.why,
    actions: [
      {label: 'Start tomorrow', act: {act: 'expstart', id: s.e.id}},
      {label: 'Start today', act: {act: 'expstart', id: s.e.id, now: 1}, ghost: true},
    ],
  }
}

/* ---------- actions ---------- */

// start experiment `id` tomorrow, or today when `now` is set; one at a time
// An experiment that is running, or queued to start tomorrow. expActive() alone misses the queued
// one, which let a second tap on "Try it for 7 days" queue a second experiment.
export function expOpen() {
  const k = runKey()
  return (state.exps || []).find(x => !x.stopped && !x.closed && k < expEnd(x)) || null
}

export function actExpStart(id, now) {
  if (expOpen()) {
    toast('Finish the running experiment first')
    return {error: 'Finish the running experiment first'}
  }
  state.exps = state.exps || []
  state.exps.push({id, start: now ? runKey() : key(addDays(fromKey(runKey()), 1))})
  save()
  toast(now ? "Experiment started. Today's plan changed." : 'Experiment starts tomorrow')
  return {ok: true}
}

export function actExpStop() {
  const x = (state.exps || []).find(y => !y.closed && !y.stopped)
  if (x) x.stopped = runKey()
  save()
  toast('Experiment stopped')
}

export function actExpClose() {
  const x = (state.exps || []).slice().reverse().find(y => !y.closed)
  if (x) x.closed = true
  save()
}

// close the result and add its line to his rules (or to what he won't do)
export function actExpKeep() {
  const x = (state.exps || []).slice().reverse().find(y => !y.closed)
  if (x) {
    const r = EXP[x.id].rule, list = state.char[r.kind]
    if (!list.some(y => y.t === r.t)) list.unshift({t: r.t, m: r.m, own: 1})
    x.closed = true
    x.kept = true
  }
  save()
  toast('Added to his rules')
}
