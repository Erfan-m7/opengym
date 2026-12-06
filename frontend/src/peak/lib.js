/* The protocol: the ranked habits, what sits outside the ranking, what to stop buying, more areas. */
import { state, ui, save, touch, toast, HABITS, STOP, AREAS, AREA, LIFE, HAB_AREA, I, pad, nums, fill, engineLive } from './core.js'
import { edit } from './engine/commands.js'

/* Everything the Protocol page shows.
   → {open,                                       the open accordion id (ui.acc), or null
      habits: [{id, rank, t, target, why, pts, area: {id, t}, working, open}],
      outside: [insight],                         coach-insight objects for InsRow ({pri, tone, title, body, act, area})
      stop: [names], areas: [{id, t, lead, pts, open}]}
   pts entries are inline markup from the guide; working = the habit's life area is in his check-in */
export function vProtocolModel() {
  const n = nums()
  return {
    open: ui.acc,
    habits: HABITS.map(x => {
      const a = AREA[HAB_AREA[x.id]]
      return {
        id: x.id, rank: pad(x.rank), t: x.t,
        target: fill(x.target, n), why: x.why, pts: x.pts,
        area: { id: a.id, t: a.t },
        working: state.areas.includes(a.id),
        open: ui.acc === x.id
      }
    }),
    outside: [
      Object.assign(I(0, 'pattern', 'Keep up your friendships', 'People with stronger relationships lived longer across 148 studies. Make one standing plan a week.', ['Open People', { act: 'go', v: 'people' }]), { area: 'people' }),
      Object.assign(I(0, 'pattern', 'Write each habit as an if-then plan', 'Plans with a cue had the largest effect of the habit techniques compared. Track it, and expect two to five months.', null), { area: 'focus' })
    ],
    stop: STOP,
    areas: AREAS.map((a, i) => ({ id: 'a' + i, t: a.t, lead: a.lead, pts: a.pts, open: ui.acc === 'a' + i }))
  }
}

/* ---------- actions ---------- */

// an accordion header: opens it, or closes it when it is the open one
export function actAcc(id) {
  ui.acc = ui.acc === id ? null : id
  touch()
}

// a link that lands on the protocol with one habit open
export function actGoto(id) {
  ui.acc = id
  touch()
}

// "Work on <area>": adds a life area to the check-in, kept in LIFE order
// (with a live definition both are engine edits of areas.<id>.on, written back by the projection)
export function actAreaOn(id) {
  if (engineLive()) {
    const r = edit(`areas.${id}.on`, true)
    if (r.error) return void toast(r.error)
  } else {
    if (!state.areas.includes(id)) state.areas.push(id)
    state.areas.sort((x, y) => LIFE.indexOf(AREA[x]) - LIFE.indexOf(AREA[y]))
    save()
  }
  toast(state.areas.length > 3
    ? `Added ${AREA[id].t}. That is ${state.areas.length} areas; three at a time holds better`
    : `Added ${AREA[id].t} to your check-in`)
}

// "Stop working on <area>": drops it from the check-in; everything logged for it stays
export function actAreaOff(id) {
  if (engineLive()) {
    const r = edit(`areas.${id}.on`, false)
    if (r.error) return void toast(r.error)
  } else {
    state.areas = state.areas.filter(x => x !== id)
    save()
  }
  toast(`${AREA[id].t} removed from your check-in. Its data stays.`)
}
