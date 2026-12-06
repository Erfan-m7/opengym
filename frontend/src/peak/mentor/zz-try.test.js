import { it } from 'vitest'
import { buildProgram, SPLITS } from '/home/user/opengym/frontend/src/peak/mentor/program.js'
import { EXIDX } from '/home/user/opengym/frontend/src/lib/exercises.js'
import { loadOf } from '/home/user/opengym/frontend/src/lib/muscles.js'
import { MAJOR } from '/home/user/opengym/frontend/src/peak/gymrec.js'
const show = (P) => { for (const s of P.sessions) { console.log(`  [${s.id}] ${s.t} · ${s.sub} · ${s.min} min`); for (const m of s.main) console.log(`     ${m.slot || '(' + m.id + ')'}  ${m.ex} [${EXIDX[m.exId]?.n}] ${m.sets}×${m.lo}–${m.hi} inc ${m.inc} bw ${m.bw}${m.min !== undefined ? ' min ' + m.min : ''}`); for (const a of s.acc) console.log(`     ·  ${a.name} ${a.sets}×${a.lo}–${a.hi}${a.sec ? ' s' : ''}${a.each ? ' ' + a.each : ''}`) } }
const week = P => { const items = []; for (const s of P.sessions) { for (const m of s.main) items.push({ id: m.exId, sets: m.sets }); for (const a of s.acc) for (const id of a.exIds) if (!a.sec) items.push({ id, sets: a.sets }) } const l = loadOf(items); return MAJOR.map(m => `${m} ${(l[m] || 0).toFixed(1)}`).join(' · ') }
it('prints', () => {
  const args = (process.env.ARGS || 'muscle,gym,regular,60').split(',')
  for (const split of Object.keys(SPLITS)) {
    const P = buildProgram({ days: [], split, goal: args[0], equip: args[1], level: args[2], minutes: +args[3], avoid: (args[4] || '').split('+').filter(Boolean), cardio: null })
    console.log(`\n== ${split} ${P.name} (${args.join(' ')})`); show(P); console.log('  week: ' + week(P))
  }
})
