// Presentation (id `looks`): the skin routine, a grooming cadence and a short wardrobe list.
// Wraps the Skin and looks entry of LIFE and adds the definition values the wider area needs
// (life-areas.md section 4, high-performer.md section 4.1). No brand, shop or product is ever named.
import { registerArea } from './base.js'
import { corePlays, coreKpis } from './plays8.js'
import { coreFaces, on } from './core8.js'
import { nightOf, hhmm } from '../clock.js'
import { toMin } from '../../util.js'

/** What a wardrobe item can be: something that fits, something to replace, something to add. */
export const WARDROBE_STATES = [
  {id: 'have', t: 'Fits and works'},
  {id: 'replace', t: 'To replace'},
  {id: 'add', t: 'To add'},
]
export const SHAVE_OPTS = [
  {id: 'none', t: 'Not tracked'},
  {id: 'daily', t: 'Every day'},
  {id: 'alternate', t: 'Every second day'},
  {id: 'twice', t: 'Twice a week'},
  {id: 'weekly', t: 'Once a week'},
]
export const LOOKS_BOUNDS = {wardrobe: 20, item: 60, haircut: {lo: 2, hi: 12}}

const yes = value => ({ok: true, value})
const no = why => ({ok: false, why})
const clean = x => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '')

// [{t, state, done?}]: up to twenty plain lines, each in one of the three states
function wardrobeCheck(v) {
  if (!Array.isArray(v)) return no('That is not a list.')
  if (v.length > LOOKS_BOUNDS.wardrobe) return no(`Too many items: ${LOOKS_BOUNDS.wardrobe} at most.`)
  const out = []
  for (const r of v) {
    if (!r || typeof r !== 'object') return no('Each item needs a name.')
    const t = clean(r.t)
    if (!t) return no('Each item needs a name.')
    if (/[<>]/.test(t)) return no('Plain text only.')
    if (t.length > LOOKS_BOUNDS.item) return no(`Too long: ${LOOKS_BOUNDS.item} characters at most.`)
    if (!WARDROBE_STATES.some(s => s.id === r.state)) return no('An item fits, is to replace, or is to add.')
    out.push(r.done && r.state !== 'have' ? {t, state: r.state, done: true} : {t, state: r.state})
  }
  return yes(out)
}
function wardrobeFmt(v) {
  const list = Array.isArray(v) ? v : []
  if (!list.length) return 'Empty'
  const open = s => list.filter(x => x.state === s && !x.done).length
  const parts = [`${list.length} ${list.length === 1 ? 'item' : 'items'}`]
  if (open('replace')) parts.push(`${open('replace')} to replace`)
  if (open('add')) parts.push(`${open('add')} to add`)
  return parts.join(', ')
}
function haircutCheck(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return no('That is not a number.')
  const n = Math.round(v), B = LOOKS_BOUNDS.haircut
  return n === 0 || (n >= B.lo && n <= B.hi) ? yes(n) : no(`Between ${B.lo} and ${B.hi} weeks, or 0 for not tracked.`)
}

registerArea({
  id: 'looks',
  ...coreFaces('looks'),
  fields: ['sun', 'skin'],
  model: () => [],
  defaults: () => ({wardrobe: [], haircut: 0, shave: 'none'}),
  paths: {
    haircut: {
      label: 'Haircut every', hint: 'weeks between haircuts, 2 to 12; 0 = not tracked',
      fmt: v => (v ? `${v} weeks` : 'Not tracked'), check: haircutCheck,
      why: 'Not tracked to start. Set how many weeks you leave between haircuts.',
    },
    shave: {
      label: 'Shave or trim', hint: SHAVE_OPTS.map(o => o.id).join(' | '),
      fmt: v => (SHAVE_OPTS.find(o => o.id === v) || SHAVE_OPTS[0]).t,
      check: v => (SHAVE_OPTS.some(o => o.id === v) ? yes(v) : no('Not a known rhythm.')),
      options: () => SHAVE_OPTS.map(o => ({id: o.id, t: o.t})),
      why: 'Not tracked to start. Pick the rhythm you want to keep.',
    },
    wardrobe: {
      label: 'Wardrobe list', hint: `[{t: 'what it is', state: 'have' | 'replace' | 'add', done?: true}], up to ${LOOKS_BOUNDS.wardrobe}; no brands or shops`,
      fmt: wardrobeFmt, check: wardrobeCheck,
      why: 'Empty to start. List what fits, what to replace and what to add: twenty items at most.',
    },
  },
  // the morning routine, twenty minutes after waking; only while the area is worked on
  blocks(def, dow, person, ctx) {
    const n = on(def, 'looks') ? nightOf(def, ctx && ctx.day) : null
    return n ? [{id: 'skin', kind: 'routine', t: 'Cleanse, moisturise, SPF', at: hhmm(toMin(n.wake) + 20), minutes: 5}] : []
  },
  plays: corePlays('looks'),
  kpis: coreKpis('looks'),
  limits: 'Prescription options are for a doctor. Photos are never stored. No brands, shops or products are recommended.',
})
