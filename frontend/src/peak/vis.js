// Logic behind the visual layer: evidence stats, the lifting-goal reader and the numbers each small
// chart draws. The components that render them are in components/peak/Vis.jsx.
import { TIME, key, addDays, fromKey, days, clock, dMin, score } from './util.js'
import { state, SLOTS, liftHist } from './store.js'

// [figure, unit, what it means] per area. {p} is the protein target.
export const STATS = {
  sleep: [['6 h', '', 'for two weeks blunted thinking like two nights awake'], ['−30%', '', 'mortality in the most regular sleepers (older adults)'], ['+385', 'kcal', 'eaten the day after short sleep'], ['−18%', '', 'muscle building after one night without sleep']],
  train: [['10+', 'sets', 'per muscle a week drives growth'], ['1–2', 'reps', 'short of failure is hard enough'], ['6–12', 'reps', 'a practical range; any range grows if sets are hard'], ['7,000', 'steps', 'a day gets most of the benefit']],
  fuel: [['{p}', 'g', 'protein a day, 1.6 g per kg'], ['0.25–0.5%', '', 'of body weight gained a week'], ['57%', '', 'of men your age miss calcium'], ['+508', 'kcal', 'a day eaten on ultra-processed food']],
  focus: [['9 h', '', 'between last coffee and bed'], ['45', 'min', 'of sleep lost to caffeine on average'], ['<10', 'min', 'breaks raised vigour and cut fatigue'], ['+1 h', '', 'outdoors went with easier waking']],
  mood: [['148', 'studies', 'link strong relationships to a longer life'], ['≈', 'therapy', 'exercise for depression in pooled trials'], ['120', 'min', 'a week in nature, better reported health'], ['2', 'weeks', 'of low mood: time to see a GP']],
  limits: [['10', 'a week', 'standard drinks at most, 4 in a day'], ['−24–37%', '', 'muscle building after 12 drinks post-training'], ['70%', '', 'of regular online bettors reported harm'], ['≈0', '', 'lowest-risk alcohol for under-40s']],
  looks: [['−24%', '', 'skin ageing with daily sunscreen'], ['SPF 50', '', 'whenever UV is 3 or above'], ['7', 'tsp', 'of sunscreen covers the whole body'], ['6', 'weeks', 'of extra fruit and veg visibly improved skin']]
}

// "Reason. Reason. Do this." -> [reasons, the last sentence]
export function splitBody(b) {
  const s = b.split(/(?<=[.!?])\s+(?=[A-Z0-9“])/)
  return s.length < 2 ? ['', b] : [s.slice(0, -1).join(' '), s[s.length - 1]]
}

/* ---------- the lifting goal, read from free text ---------- */
export const LIFT_ALIAS = [
  ['Back squat', ['back squat', 'squat']], ['Leg press', ['leg press']], ['Goblet squat', ['goblet']],
  ['Romanian deadlift', ['romanian', 'rdl']], ['Deadlift', ['deadlift']], ['Hip thrust', ['hip thrust']],
  ['Bench press', ['bench']], ['Dumbbell press', ['dumbbell press', 'db press']], ['Push-up', ['push-up', 'pushup', 'push up']],
  ['Barbell row', ['barbell row', 'row']], ['Pull-up', ['pull-up', 'pullup', 'pull up', 'chin']],
  ['Lat pulldown', ['pulldown']], ['Overhead press', ['overhead', 'ohp']], ['Dumbbell shoulder press', ['shoulder press']]
]
// null with no goal; {miss} when the text cannot be tracked yet; else {p, best, ex}
export function liftGoal() {
  const g = (state.goal || '').toLowerCase()
  const m = g.match(/(\d+(?:\.\d+)?)\s*kg\D{0,12}?(\d{1,2})/), mr = g.match(/(\d{1,3})\s*(reps|rep|x\b)/)
  if (!g) return null
  let ex = null, best = 0
  for (const [name, al] of LIFT_ALIAS) {
    for (const a of al) {
      if (g.includes(a) && a.length > best
        && !(a === 'squat' && /goblet/.test(g))
        && !(a === 'deadlift' && /romanian|rdl/.test(g))
        && !(a === 'row' && /barbell row/.test(g) && name !== 'Barbell row')) {
        ex = name
        best = a.length
      }
    }
  }
  if (!ex) return {miss: 'Name the lift in your goal (bench, squat, deadlift, row, pull-up, overhead press) to track it.'}
  const bw = /Pull-up|Push-up/.test(ex)
  if (bw && !m) {
    if (!mr) return {miss: `Add reps to track it, e.g. “${ex} 12 reps”.`}
    const hit = SLOTS.map(s => liftHist(s[0])).flat().filter(r => r.ex === ex && !r.kg)
    if (!hit.length) return {miss: `Log ${ex.toLowerCase()} reps to start tracking this goal.`}
    const top = Math.max(...hit.map(r => r.reps))
    return {p: Math.min(1, top / +mr[1]), best: hit.sort((a, b) => a.k < b.k ? -1 : 1)[hit.length - 1], ex}
  }
  if (!m) return {miss: `Add a weight and reps to track it, e.g. “${ex} 60 kg for 8”.`}
  const hit = SLOTS.map(s => liftHist(s[0])).flat().filter(r => r.ex === ex && (!bw || r.kg > 0)).sort((a, b) => a.k < b.k ? -1 : 1)
  if (!hit.length) return {miss: `Log ${/^[aeiou]/i.test(ex) ? 'an' : 'a'} ${ex.toLowerCase()} session to start tracking this goal.`}
  const target = +m[1] * (1 + +m[2] / 30), top = Math.max(...hit.map(score))
  return {p: Math.min(1, top / target), best: hit[hit.length - 1], ex}
}

/* ---------- chart models ---------- */
// Bedtimes over the last 14 nights as minutes from the planned bedtime (negative = earlier).
// {need} until three nights are logged. y(v) is the height in percent on a +-150 minute scale.
export function bedChartModel(e, n) {
  const ks = days(e, 14).reverse()
  const pts = ks.map(k => state.sleep[k] && TIME.test(state.sleep[k].b || '') ? dMin(state.sleep[k].b, n.bed) : null)
  const got = pts.filter(v => v !== null).length
  if (got < 3) return {got, need: 3 - got}
  const lo = -150, hi = 150, y = v => (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * 100
  const on = pts.filter(v => v !== null && Math.abs(v) <= 30).length
  return {
    ks, pts, got, on, y,
    winBottom: y(-30), winHeight: y(30) - y(-30),
    axis: [clock(n.bed, 150).txt.replace(':00', ''), n.bedTxt.replace(':00', ''), clock(n.bed, -150).txt.replace(':00', '')],
    bedTxt: n.bedTxt
  }
}

// Estimated strength per lift slot over the 84 days to e. null when no slot has two sessions.
// d is the percent change from the first to the last session.
export function strengthChartModel(e) {
  const W = 84, start = key(addDays(fromKey(e), -W))
  const rows = SLOTS.map(([id, label]) => {
    const h = liftHist(id).filter(r => r.k >= start && score(r) > 0)
    return {id, label, h}
  }).filter(r => r.h.length >= 2)
  if (!rows.length) return null
  const k0 = rows.map(r => r.h[0].k).sort()[0]
  return {
    k0,
    rows: rows.map(r => {
      const v = r.h.map(score)
      return {...r, v, name: r.h[r.h.length - 1].ex || r.label, from: r.h[0].k, d: Math.round((v[v.length - 1] / v[0] - 1) * 100)}
    })
  }
}

// "If X, then Y" -> {when, then}; null when the plan is not in that form
export function ifThenModel(plan) {
  const m = String(plan || '').match(/^\s*if\s+(?:it is\s+)?(.+?),\s*then\s+(?:I\s+|my\s+)?(.+?)\.?\s*$/i)
  return m ? {when: m[1], then: m[2].charAt(0).toUpperCase() + m[2].slice(1)} : null
}

// A value and its likely band on a padded scale, all in percent. null when a number is missing.
export function rangeBarModel(now, lo, hi) {
  const v = [now, lo, hi].map(x => parseFloat(String(x).replace(/[^\d.-]/g, '')))
  if (v.some(isNaN)) return null
  const mn = Math.min(...v), mx = Math.max(...v), pad = (mx - mn) * .25 || Math.abs(mx) * .1 || 1, a = mn - pad, b = mx + pad
  const X = x => +((x - a) / (b - a) * 100).toFixed(1)
  const left = X(Math.min(v[1], v[2]))
  return {left, width: Math.max(2, X(Math.max(v[1], v[2])) - left), now: X(v[0])}
}

// A small directed graph: up to 8 nodes on an ellipse, one curved arrow per effect.
// edges: [{from, to}]. null with fewer than two nodes.
export function flowMapModel(edges) {
  const names = [...new Set(edges.flatMap(e => [e.from, e.to]))].slice(0, 8)
  if (names.length < 2) return null
  const W = 320, H = 220, cx = W / 2, cy = H / 2, R = 78, pos = {}
  names.forEach((nm, i) => {
    const t = -Math.PI / 2 + i * 2 * Math.PI / names.length
    pos[nm] = [cx + R * 1.45 * Math.cos(t), cy + R * Math.sin(t)]
  })
  const paths = edges.filter(e => pos[e.from] && pos[e.to] && e.from !== e.to).map(e => {
    const [x1, y1] = pos[e.from], [x2, y2] = pos[e.to], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, k = 30 / len
    return `M${(x1 + dx * k).toFixed(1)} ${(y1 + dy * k).toFixed(1)} Q${((x1 + x2) / 2 - dy * .18).toFixed(1)} ${((y1 + y2) / 2 + dx * .18).toFixed(1)} ${(x2 - dx * k).toFixed(1)} ${(y2 - dy * k).toFixed(1)}`
  })
  return {
    W, H, paths,
    nodes: names.map(nm => ({name: nm, label: nm.slice(0, 13), x: pos[nm][0], y: pos[nm][1]})),
    label: edges.map(e => e.from + ' affects ' + e.to).join('; ')
  }
}
