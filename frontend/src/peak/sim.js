/* Simulator: "what if" for his digital twin.
   Each scenario moves metrics along a saturating curve, f(t) = 1 - e^(-t/tau), with a low and high
   estimate from the guide and research ranges. Baselines come from his last 14 days. Assumes ~80% follow-through. */
import {
  state, ui, touch, VERDICTS, VLABEL, key, addDays, fromKey, sum, avg,
  series, sleepStats, wStats, liftHist, hm, nums
} from './core.js'
import { runKey } from './run.js'
import { expActive } from './exp.js'
import { linkStats, linkTxt } from './links.js'
import { sysScores } from './system.js'

export const SIMS = [
  { id: 'train3', t: 'Train 3× a week', g: 'Strong evidence' },
  { id: 'train30', t: 'Train every day, 30 days', g: 'See note' },
  { id: 'creatine', t: 'Creatine 3–5 g a day', g: 'Holds up' },
  { id: 'sleep8', t: 'Sleep 8 hours', g: 'Strong evidence', exp: 'earlybed' },
  { id: 'protein', t: 'Hit protein daily', g: 'Holds up' },
  { id: 'nodrink', t: 'No alcohol', g: 'Strong evidence', exp: 'weekdaydry' },
  { id: 'cafnoon', t: 'Caffeine by noon', g: 'Holds up', exp: 'cafnoon' },
  { id: 'light', t: 'Morning daylight', g: 'Moderate evidence', exp: 'morninglight' },
  { id: 'steps', t: '8,000 steps a day', g: 'Moderate evidence' }
]
export const SIM = Object.fromEntries(SIMS.map(s => [s.id, s]))
export const sat = (t, tau) => 1 - Math.exp(-t / tau)

export function simBase() {
  const e = runKey(), sl = sleepStats(e, 14)
  const en = series(e, 14, 'energy'), mo = series(e, 14, 'mood'), dr = series(e, 14, 'drinks'), cf = series(e, 14, 'caf')
  const kg = wStats(e).avg || +state.profile.kg || 70
  const span = Math.max(7, Math.min(28, Math.round((fromKey(e) - fromKey(state.started)) / 864e5)))
  const sessions = Object.keys(state.lifts).filter(d => d > key(addDays(fromKey(e), -span))).length / (span / 7)
  // estimated max from the last logged set, or a body-weight guess when the lift was never logged
  const e1 = (id, ex, f) => {
    const h = liftHist(id).filter(r => !ex || r.ex === ex), r = h[h.length - 1]
    return r && r.kg ? { v: r.kg * (1 + r.reps / 30), est: 0 } : { v: kg * f * 1.25, est: 1 }
  }
  const lifts = {
    squat: e1('squat', 'Back squat', .5),
    bench: e1('push', 'Bench press', .4),
    dead: e1('hinge', 'Romanian deadlift', .5),
    ohp: e1('press', 'Overhead press', .25)
  }
  const novice = Object.keys(state.lifts).length < 24
  return {
    sleep: sl.n ? sl.avg : 7, sleepN: sl.n,
    energy: en.length ? avg(en) : 3, enN: en.length,
    mood: mo.length ? avg(mo) : 3.3, moN: mo.length,
    drinksWk: dr.length ? sum(dr) / dr.length * 7 : 0,
    lateCaf: cf.length ? cf.filter(v => v === 2).length / cf.length : .2,
    kg, sessions, lifts, novice,
    sys: sysScores(e).total
  }
}

/* The curves themselves, as a pure function: the projected change at day t for the scenarios in
   `sel` (a Set of SIMS ids), from baselines B (the shape simBase() returns).
     opts.personal(lever, outcome) → a link from the person's own days (links.js) or null
     opts.k(id) → a multiplier on that scenario's effect: 1 is the model's own 80% follow-through.
                  The engine's simulation (engine/simulate.js) passes expected follow-through ÷ 0.8.
   → {strength, kg, sleep, energy, mood}, each [lo, hi]. Reads no state. */
export const SIM_FOLLOW = .8
// what simBase() assumes for a baseline nobody has logged yet
export const SIM_ASSUMED = { sleep: 7, energy: 3, mood: 3.3, drinksWk: 0, lateCaf: .2, kg: 70 }
export function simAt(sel, B, t, { personal = () => null, k = () => 1 } = {}) {
  const r = { strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0] }
  const a = (id, m, lo, hi) => { const f = k(id); r[m][0] += lo * f; r[m][1] += hi * f }
  const training = sel.has('train3') || sel.has('train30'), already = B.sessions >= 2.5
  const tid = sel.has('train3') ? 'train3' : 'train30'
  if (training) {
    const G = B.novice ? (already ? [.25, .45] : [.35, .6]) : already ? [.03, .08] : [.2, .4]
    a(tid, 'strength', G[0] * sat(t, 120), G[1] * sat(t, 120))
    a(tid, 'kg', (B.novice ? .2 : .05) * t / 30, (B.novice ? .6 : .3) * t / 30)
    a(tid, 'mood', .15 * sat(t, 21), .5 * sat(t, 21))
    a(tid, 'energy', .1 * sat(t, 21), .4 * sat(t, 21))
  }
  if (sel.has('train30')) {
    a('train30', 'mood', .05 * sat(t, 14), .2 * sat(t, 14))
  }
  if (sel.has('creatine')) {
    a('creatine', 'kg', 1 * sat(t, 10), 2 * sat(t, 10))
    if (training) a('creatine', 'strength', .04 * sat(t, 60), .1 * sat(t, 60))
    else a('creatine', 'strength', 0, .02 * sat(t, 60))
  }
  if (sel.has('protein') && training) {
    a('protein', 'strength', .01 * sat(t, 90), .03 * sat(t, 90))
    a('protein', 'kg', .1 * t / 90, .4 * t / 90)
  }
  if (sel.has('sleep8')) {
    const gap = Math.max(0, 8 - B.sleep) * SIM_FOLLOW
    a('sleep8', 'sleep', gap * .5 * sat(t, 10), gap * sat(t, 10))
    const p = personal('sleep', 'energy')
    if (p) a('sleep8', 'energy', p.diff * .5 * sat(t, 10), p.diff * .9 * sat(t, 10))
    else if (B.sleep < 7.2) {
      a('sleep8', 'energy', .2 * sat(t, 10), .7 * sat(t, 10))
    }
    a('sleep8', 'mood', .1 * sat(t, 14), .4 * sat(t, 14))
    if (training) a('sleep8', 'strength', 0, .03 * sat(t, 60))
  }
  if (sel.has('nodrink') && B.drinksWk > 0) {
    const f = Math.min(1, B.drinksWk / 10)
    a('nodrink', 'sleep', .05 * f * sat(t, 7), .3 * f * sat(t, 7))
    const p = personal('dry', 'energy')
    a('nodrink', 'energy', (p ? p.diff * .3 : .1) * f * sat(t, 7), (p ? p.diff * .7 : .5) * f * sat(t, 7))
    a('nodrink', 'kg', -B.drinksWk * 100 * t / 7 / 7700 * .9, -B.drinksWk * 100 * t / 7 / 7700 * .4)
  }
  if (sel.has('cafnoon') && B.lateCaf > 0) {
    a('cafnoon', 'sleep', .1 * B.lateCaf * 4 * sat(t, 7) / 4, .75 * B.lateCaf * sat(t, 7))
  }
  if (sel.has('light')) {
    a('light', 'energy', 0, .3 * sat(t, 14))
    a('light', 'sleep', 0, .25 * sat(t, 21))
  }
  if (sel.has('steps')) {
    a('steps', 'mood', .05 * sat(t, 21), .3 * sat(t, 21))
    a('steps', 'energy', .05 * sat(t, 21), .3 * sat(t, 21))
    a('steps', 'kg', -.4 * t / 30, 0)
  }
  return r
}

// projected change at day t: {metric: [lo, hi]} plus the plain-language lines
export function simRun(sel, T) {
  const B = simBase(), d = { strength: [0, 0], kg: [0, 0], sleep: [0, 0], energy: [0, 0], mood: [0, 0] }, lines = []
  const L0 = linkStats(runKey()), personal = (lv, oc) => L0.shown.find(x => x.lv === lv && x.oc === oc)
  const at = t => simAt(sel, B, t, { personal })
  const end = at(T)
  for (const m of Object.keys(end)) d[m] = end[m]
  // what each choice does, in words
  const tr = sel.has('train3') || sel.has('train30')
  if (sel.has('train3')) {
    lines.push(['train3', B.sessions >= 2.5
      ? (B.novice
          ? 'You already train about 3 times a week. This is what keeping it up looks like: early-stage gains stay fast for the first few months, then slow.'
          : 'You already train about 3 times a week, so the gain is steady progress on the same plan: a few percent a month.')
      : `Strength on the main lifts typically rises fastest in the first 3 months, about ${B.novice ? '8 to 13%' : '5 to 10%'} in the first month. Mood and energy lift within 2 to 3 weeks.`])
  }
  if (sel.has('train30')) {
    lines.push(['train30', (T > 30 ? `After the first 30 days the model assumes 4 lifting days a week. ` : '') +
      'Lifting hard every day does not build strength faster than 3 to 4 days a week, and raises injury and burnout risk. The model counts 4 lifting days plus walking or easy cardio on the rest: you get the mood boost of daily movement without the cost.'])
  }
  if (sel.has('creatine')) {
    lines.push(['creatine', `${VERDICTS.find(v => v[0] === 'Creatine monohydrate')[3]} Expect 1 to 2 kg on the scale in 2 to 4 weeks: water in muscle, not fat.${tr ? '' : ' Without training it does very little.'}`])
  }
  if (sel.has('sleep8')) {
    const p = personal('sleep', 'energy')
    lines.push(['sleep8', B.sleep >= 7.5
      ? `You already average ${hm(B.sleep)}, so more sleep changes little. Keep the times regular.`
      : p
        ? `In your own days, 7+ hours goes with ${linkTxt(p)}. The projection uses that.`
        : 'Going from under 7 to about 8 hours usually lifts energy, mood and training recovery within 2 weeks. Even one short night cut muscle building by 18% in a study.'])
  }
  if (sel.has('protein')) {
    lines.push(['protein', tr
      ? `About ${nums().protein} g a day adds a little more muscle and strength on top of training. On its own it changes little.`
      : 'Without training, extra protein changes little. Pair it with Train 3× a week.'])
  }
  if (sel.has('nodrink')) {
    lines.push(['nodrink', B.drinksWk
      ? `You average about ${Math.round(B.drinksWk)} drinks a week. Dropping them saves about ${Math.round(B.drinksWk * 100)} kcal a week and improves sleep quality, especially after heavier nights.`
      : 'You log almost no drinks, so the model shows little change.'])
  }
  if (sel.has('cafnoon')) {
    lines.push(['cafnoon', B.lateCaf
      ? `Late caffeine on ${Math.round(B.lateCaf * 100)}% of your logged days. Caffeine costs about 45 minutes of sleep on average.`
      : 'You rarely have late caffeine, so little changes.'])
  }
  if (sel.has('light')) lines.push(['light', 'Morning light shifts a late body clock earlier; in one trial night owls moved about 2 hours. Effects on energy are smaller and less certain.'])
  if (sel.has('steps')) lines.push(['steps', 'About 7,000 to 8,000 steps a day gets most of the health benefit. Weight change is small unless food stays the same.'])
  return { B, d, at, lines }
}

/* The projection chart for one metric of a simRun() result R over T days.
   → {W, H, P, n, T, metric, base, pts (days), lo, hi, mid (values), y0, y1,
      band, line (svg point strings), baseY, x1, x2, endY, value, valueY, label, baseTxt,
      rows: [{t, lo, hi, mid, x, yLo, yHi, yMid, day, loTxt, hiTxt, midTxt}],
      table: every fourth row (7 of them), for the text alternative}
   value = the text at the end of the line, e.g. "Strength +12%"; x / y… are svg coordinates;
   day is "Now" or "Day 15"; …Txt are the values as the chart writes them ("+12%", "71.4 kg", "7 h 40", "3.6") */
export function simChartModel(R, metric, T) {
  const W = 320, H = 150, P = 28, n = 24, B = R.B
  const base = { strength: 100, kg: B.kg, sleep: B.sleep, energy: B.energy, mood: B.mood }[metric]
  const val = (t, i) => {
    const x = R.at(t)[metric][i]
    return metric === 'strength' ? base * (1 + x) : base + x
  }
  const pts = Array.from({ length: n + 1 }, (_, i) => i * T / n)
  const lo = pts.map(t => val(t, 0)), hi = pts.map(t => val(t, 1)), mid = pts.map((_, i) => (lo[i] + hi[i]) / 2)
  const all = lo.concat(hi, [base]), mn = Math.min(...all), mx = Math.max(...all)
  const pad = (mx - mn) * .15 || (metric === 'kg' ? 1 : .5), y0 = mn - pad, y1 = mx + pad
  const X = i => P + i * (W - P - 8) / n, Y = v => H - 22 - (v - y0) / (y1 - y0) * (H - 34)
  const xy = (v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`
  const fmt = v => metric === 'strength' ? Math.round(v - 100) + '%' : metric === 'kg' ? v.toFixed(1) : metric === 'sleep' ? hm(v) : v.toFixed(1)
  const name = { strength: 'Strength ', kg: '', sleep: 'Sleep ', energy: 'Energy ', mood: 'Mood ' }[metric]
  const txt = v => `${metric === 'strength' ? '+' : ''}${fmt(v)}${metric === 'kg' ? ' kg' : ''}`
  const rows = pts.map((t, i) => ({
    t, lo: lo[i], hi: hi[i], mid: mid[i],
    x: +X(i).toFixed(1), yLo: +Y(lo[i]).toFixed(1), yHi: +Y(hi[i]).toFixed(1), yMid: +Y(mid[i]).toFixed(1),
    day: i ? `Day ${Math.round(t)}` : 'Now',
    loTxt: txt(lo[i]), hiTxt: txt(hi[i]), midTxt: txt(mid[i])
  }))
  return {
    W, H, P, n, T, metric, base, pts, lo, hi, mid, y0, y1,
    band: hi.map(xy).concat(lo.map(xy).reverse()).join(' '),
    line: mid.map(xy).join(' '),
    baseY: +Y(base).toFixed(1),
    x1: P, x2: W - 8,
    endY: +Y(mid[n]).toFixed(1),
    value: `${name}${txt(mid[n])}`,
    valueY: +(Y(mid[n]) - 8).toFixed(1),
    label: `Projected ${metric} over ${T} days`,
    baseTxt: txt(base),
    rows,
    table: rows.filter((_, i) => i % 4 === 0)
  }
}

const SUP_NOTE = v => v[1] === 'w'
  ? (v[0] === 'Creatine monohydrate' ? 'Add it to the simulation above to see the effect.' : 'A real but modest effect. Not modelled in the chart.')
  : v[1] === 'l'
    ? 'Maybe a small effect for some people. Not modelled.'
    : v[1] === 's'
      ? 'No effect expected. Save the money.'
      : 'Not recommended: the risk outweighs any benefit.'

/* Everything the quick model shows. → null before setup (the view shows Setup), else
   {sel: [ids], T, metric, R, B, d, empty,
    sims: [{id, t, g, on}], horizons: [{v, on}],
    sup: {options: [names], cur, verdict: null | {name, v, label, detail, note}},
    tiles: [{m, t, v, s, range: [lo, hi], on}],       empty list when nothing is chosen
    chart: simChartModel | null,
    lines: [{id, t, g, txt, exp}]}                    exp = experiment id to offer ("Try it for 7 days"), or null */
export function vSimModel() {
  if (!state.setup) return null
  const sel = new Set(ui.sim || ['train3', 'creatine']), T = ui.simT || 90, metric = ui.simM || 'strength'
  const R = simRun(sel, T), B = R.B, d = R.d
  const mid = a => (a[0] + a[1]) / 2, rng = (a, f) => `${f(a[0])} to ${f(a[1])}`
  const sgn = v => v >= 0 ? '+' : '−'
  const pct = v => sgn(v) + Math.abs(Math.round(v * 100)) + '%'
  const kgf = v => sgn(v) + Math.abs(v).toFixed(1) + ' kg'
  const hmf = v => sgn(v) + Math.abs(Math.round(v * 60)) + ' min'
  const sc = v => sgn(v) + Math.abs(v).toFixed(1)
  const sq = B.lifts.squat, bn = B.lifts.bench
  const tiles = [
    ['strength', 'Strength', `${pct(d.strength[0])} to ${pct(d.strength[1])}`, `Squat ${Math.round(sq.v)}→${Math.round(sq.v * (1 + mid(d.strength)))} · Bench ${Math.round(bn.v)}→${Math.round(bn.v * (1 + mid(d.strength)))} kg`],
    ['kg', 'Body weight', rng(d.kg, kgf), `${B.kg.toFixed(1)} kg now`],
    ['sleep', 'Sleep', rng(d.sleep, hmf), `${hm(B.sleep)} now${B.sleepN ? '' : ' (assumed)'}`],
    ['energy', 'Energy', rng(d.energy, sc), `${B.energy.toFixed(1)} of 5 now${B.enN ? '' : ' (assumed)'}`],
    ['mood', 'Mood', rng(d.mood, sc), `${B.mood.toFixed(1)} of 5 now${B.moN ? '' : ' (assumed)'}`]
  ]
  const sv = ui.simSup ? VERDICTS.find(x => x[0] === ui.simSup) : null
  const canTry = !expActive()
  return {
    sel: [...sel], T, metric, R, B, d,
    empty: !sel.size,
    sims: SIMS.map(s => ({ id: s.id, t: s.t, g: s.g, on: sel.has(s.id) })),
    horizons: [30, 90, 180].map(v => ({ v, on: T === v })),
    sup: {
      options: VERDICTS.filter(v => v[2] === 0).map(v => v[0]),
      cur: ui.simSup || '',
      verdict: sv ? { name: sv[0], v: sv[1], label: VLABEL[sv[1]], detail: sv[3], note: SUP_NOTE(sv) } : null
    },
    tiles: sel.size ? tiles.map(([m, t, v, s]) => ({ m, t, v, s, range: d[m], on: metric === m })) : [],
    chart: sel.size ? simChartModel(R, metric, T) : null,
    lines: sel.size ? R.lines.map(([id, txt]) => ({ id, t: SIM[id].t, g: SIM[id].g, txt, exp: SIM[id].exp && canTry ? SIM[id].exp : null })) : []
  }
}

/* ---------- actions ---------- */

// a scenario chip: toggles it; "train 3×" and "train every day" exclude each other
export function actSimTog(id) {
  const s = new Set(ui.sim || ['train3', 'creatine'])
  if (s.has(id)) s.delete(id)
  else s.add(id)
  if (id === 'train30' && s.has('train30')) s.delete('train3')
  if (id === 'train3' && s.has('train3')) s.delete('train30')
  ui.sim = [...s]
  touch()
}

// horizon in days: 30, 90 or 180 (also the horizon of twin simulations)
export function actSimH(v) {
  ui.simT = +v
  touch()
}

// which metric the chart shows: strength | kg | sleep | energy | mood
export function actSimM(v) {
  ui.simM = v
  touch()
}

// "Check a supplement…": a VERDICTS name, or '' to clear
export function actSimSup(name) {
  ui.simSup = name
  touch()
}
