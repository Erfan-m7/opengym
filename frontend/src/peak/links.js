/* How you work: links between habits and outcomes, from his own days.
   Each link compares an outcome on "good lever" days with "other" days, inside weekdays and inside
   weekends separately (so weekend effects do not masquerade as links). A link needs >= 5 days on each
   side and a t-like score >= 2 to show ("early sign"), >= 3 to count as "clear". Links never claim cause. */
import { state, L, key, addDays, fromKey, TIME, slept, hm, avg, days } from './core.js'
import { dMin } from './char.js'
import { waterTarget } from './water.js'

export const LEVERS = {
  sleep: { t: '7+ hours of sleep', area: 'sleep', node: 'Sleep' },
  bed: { t: 'In bed on time', area: 'sleep', node: 'Sleep' },
  dry: { t: 'No drinks the night before', area: 'limits', node: 'Alcohol' },
  caf: { t: 'No late caffeine', area: 'focus', node: 'Caffeine' },
  phone: { t: 'Phone down on time', area: 'sleep', node: 'Phone' },
  train: { t: 'Training', area: 'train', node: 'Training' },
  out: { t: 'Daylight', area: 'focus', node: 'Daylight' },
  people: { t: 'Time with people', area: 'people', node: 'People' },
  calm: { t: 'Low stress the day before', area: 'mood', node: 'Stress' },
  protein: { t: 'Protein target hit', area: 'fuel', node: 'Food' },
  water: { t: 'Water target hit', area: 'fuel', node: 'Water' }
}

export const OUTCOMES = {
  energy: { t: 'energy', node: 'Energy', fmt: v => v.toFixed(1) + ' of 5' },
  mood: { t: 'mood', node: 'Mood', fmt: v => v.toFixed(1) + ' of 5' },
  sleepH: { t: 'sleep', node: 'Sleep', fmt: v => hm(v) }
}

export const pk1 = d => key(addDays(fromKey(d), -1))
export const nk1 = d => key(addDays(fromKey(d), 1))

// lever value for day d: true (good), false (other), null (unknown)
export const LV = {
  sleep: d => slept(d) ? slept(d) >= 7 : null,
  bed: d => {
    const s = state.sleep[d]
    return s && TIME.test(s.b || '') ? Math.abs(dMin(s.b, state.profile.bed)) <= 30 : null
  },
  dry: d => {
    const v = L(pk1(d)).drinks
    return v === undefined ? null : v === 0 ? true : v >= 3 ? false : null
  },
  caf: d => {
    const v = L(pk1(d)).caf
    return v === undefined ? null : v !== 2
  },
  phone: d => {
    const v = L(pk1(d)).phone
    return v === undefined ? null : v === 1
  },
  train: d => {
    const v = L(d).train
    return v === undefined ? (state.lifts[d] ? true : null) : v !== 'rest'
  },
  out: d => {
    const v = L(d).out
    return v === undefined ? null : v >= 1
  },
  people: d => {
    const v = L(d).social
    return v === undefined ? null : v >= 1
  },
  calm: d => {
    const v = L(pk1(d)).stress
    return v === undefined ? null : v === 1 ? true : v === 3 ? false : null
  },
  protein: d => {
    const v = L(d).protein
    return v === undefined ? null : v === 2 ? true : v === 0 ? false : null
  },
  water: d => {
    const v = L(d).water
    if (v === undefined) return null
    const t = waterTarget(d)
    return v >= t * .8 ? true : v <= t * .5 ? false : null
  }
}

export const OV = {
  energy: d => L(d).energy ?? null,
  mood: d => L(d).mood ?? null,
  sleepH: d => slept(d) || null
}

// which outcome each lever may plausibly touch (same day, or that night's sleep for evening levers)
export const PAIRS = [
  ['sleep', 'energy'], ['sleep', 'mood'], ['bed', 'energy'], ['dry', 'energy'], ['dry', 'sleepH'], ['dry', 'mood'],
  ['caf', 'sleepH'], ['phone', 'sleepH'], ['train', 'mood'], ['train', 'energy'], ['out', 'energy'], ['out', 'mood'],
  ['people', 'mood'], ['calm', 'sleepH'], ['protein', 'energy'], ['water', 'energy'], ['water', 'mood']
]

// keyed by end day + state.updated, so every save() invalidates it
export const LINK_CACHE = {}

const variance = (a, m) => a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)

export function linkStats(e, nd = 56) {
  const ck = e + '|' + state.updated
  if (LINK_CACHE[ck]) return LINK_CACHE[ck]
  const ds = days(e, nd).filter(d => d >= state.started)
  const out = []
  for (const [lv, oc] of PAIRS) {
    const strata = { wd: [[], []], we: [[], []] }
    for (const d of ds) {
      const x = LV[lv](d), y = OV[oc](d)
      if (x === null || y === null) continue
      const w = [0, 6].includes(fromKey(d).getDay()) ? 'we' : 'wd'
      strata[w][x ? 0 : 1].push(y)
    }
    let num = 0, wsum = 0, varsum = 0, nA = 0, nB = 0, mA = 0, mB = 0
    for (const [a, b] of Object.values(strata)) {
      if (a.length < 3 || b.length < 3) continue
      const ma = avg(a), mb = avg(b)
      const va = variance(a, ma), vb = variance(b, mb)
      const w = a.length * b.length / (a.length + b.length)
      num += w * (ma - mb)
      wsum += w
      varsum += w * w * (va / a.length + vb / b.length)
      nA += a.length
      nB += b.length
      mA += ma * a.length
      mB += mb * b.length
    }
    if (nA < 5 || nB < 5 || !wsum) {
      // evening levers that mostly happen on weekends may pool the strata, capped below "clear"
      if (!['dry', 'caf', 'phone', 'calm'].includes(lv)) continue
      const A2 = [].concat(strata.wd[0], strata.we[0]), B2 = [].concat(strata.wd[1], strata.we[1])
      if (A2.length < 5 || B2.length < 5) continue
      const ma = avg(A2), mb = avg(B2)
      const va = variance(A2, ma), vb = variance(B2, mb)
      const se2 = Math.sqrt(va / A2.length + vb / B2.length)
      const t2 = se2 > 0 ? (ma - mb) / se2 : (ma > mb ? 9 : 0)
      out.push({ lv, oc, diff: ma - mb, t: Math.min(t2, 2.9), nA: A2.length, nB: B2.length, a: ma, b: mb, pooled: 1 })
      continue
    }
    const diff = num / wsum, se = Math.sqrt(varsum) / wsum
    const t = se > 0 ? diff / se : (diff > 0 ? 9 : 0)
    out.push({ lv, oc, diff, t, nA, nB, a: mA / nA, b: mB / nB })
  }
  const shown = out.filter(x => x.diff > 0 && x.t >= 2).sort((p, q) => q.t - p.t)
  const by = {}
  for (const x of shown) {
    by[x.lv] = by[x.lv] || { lv: x.lv, score: 0, links: [] }
    by[x.lv].score += Math.min(x.t, 5)
    by[x.lv].links.push(x)
  }
  const ranked = Object.values(by).sort((p, q) => q.score - p.score)
  let key1 = ranked.find(r => r.links.some(x => x.t >= 3 && !x.pooled)) || null
  // hysteresis: last time's keystone stays unless the challenger is clearly ahead
  const prev = state.ksPrev && by[state.ksPrev]
  if (prev && prev.links.some(x => x.t >= 2.5 && !x.pooled) && key1 && key1.lv !== prev.lv && key1.score < prev.score * 1.5) key1 = prev
  if (key1) state.ksPrev = key1.lv
  const daysIn = ds.filter(d => L(d).energy !== undefined || L(d).mood !== undefined).length
  return (LINK_CACHE[ck] = { all: out, shown, ranked, keystone: key1, daysIn })
}

export const linkTxt = x => {
  const o = OUTCOMES[x.oc]
  return x.oc === 'sleepH' ? `${hm(x.a)} of sleep vs ${hm(x.b)}` : `${o.t} ${x.a.toFixed(1)} vs ${x.b.toFixed(1)} of 5`
}

export const linkStrength = x => x.pooled ? 'early sign, may overlap with weekends' : x.t >= 3 ? 'clear' : 'early sign'

/* The map: nodes on a ring, edges for links that show; thicker = stronger.
   → {W, H, viewBox, label, edges: [{lv, oc, from, to, d, cls: 'clr'|'erl', width}],
      nodes: [{name, x, y, r, on, key, ty}]}  (ty = y of the node's text label) */
export function linkMapModel(L0) {
  const nodes = ['Sleep', 'Energy', 'Mood', 'Training', 'Food', 'Daylight', 'People', 'Caffeine', 'Alcohol', 'Phone', 'Stress', 'Water']
  const W = 300, H = 270, cx = W / 2, cy = H / 2 + 2, R = 100, pos = {}
  nodes.forEach((nm, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / nodes.length
    pos[nm] = [cx + R * Math.cos(a) * 1.15, cy + R * Math.sin(a)]
  })
  const used = new Set()
  for (const x of L0.shown) {
    used.add(LEVERS[x.lv].node)
    used.add(OUTCOMES[x.oc].node)
  }
  const kn = L0.keystone ? LEVERS[L0.keystone.lv].node : null
  const edges = L0.shown.map(x => {
    const from = LEVERS[x.lv].node, to = OUTCOMES[x.oc].node
    const [x1, y1] = pos[from], [x2, y2] = pos[to]
    if (x1 === x2 && y1 === y2) return null
    const mx = (x1 + x2) / 2 + (cy - (y1 + y2) / 2) * .25
    const my = (y1 + y2) / 2 + ((x1 + x2) / 2 - cx) * .25 * -1
    return {
      lv: x.lv, oc: x.oc, from, to,
      d: `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      cls: x.t >= 3 ? 'clr' : 'erl',
      width: +(1 + Math.min(x.t, 5) * .7).toFixed(1)
    }
  }).filter(Boolean)
  const nd = nodes.map(nm => {
    const [x, y] = pos[nm], on = used.has(nm)
    return {
      name: nm, x: +x.toFixed(1), y: +y.toFixed(1),
      r: nm === kn ? 9 : on ? 6 : 4,
      on, key: nm === kn,
      ty: +(y + (y < cy ? -14 : 22)).toFixed(1)
    }
  })
  const label = L0.shown.length
    ? `Links found in your data: ${L0.shown.map(x => LEVERS[x.lv].t + ' with ' + OUTCOMES[x.oc].t).join('; ')}`
    : 'No links found yet'
  return { W, H, viewBox: `0 0 ${W} ${H}`, label, edges, nodes: nd }
}

// rows with identical numbers come from the same days: show them once
export function linkRows(shown) {
  const m = new Map()
  for (const x of shown) {
    const k = `${x.oc}|${x.a.toFixed(2)}|${x.b.toFixed(2)}|${x.nA}|${x.nB}`
    if (m.has(k)) m.get(k).lbl += ' / ' + LEVERS[x.lv].t.toLowerCase()
    else m.set(k, Object.assign({}, x, { lbl: LEVERS[x.lv].t }))
  }
  return [...m.values()]
}

/* The "Links in your data" list as display rows (at most n).
   → [{lv, oc, lbl, outcome, txt, nA, nB, days: 'nA+nB days', strength}] */
export function linkRowsModel(shown, n = 5) {
  return linkRows(shown).slice(0, n).map(x => ({
    lv: x.lv, oc: x.oc,
    lbl: x.lbl || LEVERS[x.lv].t,
    outcome: OUTCOMES[x.oc].t,
    txt: linkTxt(x),
    nA: x.nA, nB: x.nB,
    days: `${x.nA}+${x.nB} days`,
    strength: linkStrength(x)
  }))
}

/* Tonight -> tomorrow, for the drink-limit step. → null, or {x, txt} where x is the link used. */
export function drinkChainModel(k) {
  const L0 = linkStats(k)
  const x = L0.all.filter(y => y.lv === 'dry' && y.diff > 0 && y.t >= 2).sort((p, q) => q.t - p.t)[0]
  if (!x) return null
  const what = x.oc === 'sleepH'
    ? `${hm(x.a)} of sleep vs ${hm(x.b)} after 3+ drinks`
    : `${OUTCOMES[x.oc].t} ${x.a.toFixed(1)} vs ${x.b.toFixed(1)} of 5 after 3+ drinks`
  return { x, txt: `In your days: after a dry night, ${what}.` }
}
