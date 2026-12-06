// What the eight original areas already have, reached through the area interface: each wrapper
// delegates here to its LIFE entry in peak/core.js (goals, check-in fields, coaching rules) and to
// the day plan in peak/char.js (the steps Today asks for). Nothing is rewritten.
//
// coreFaces() is a function declaration on purpose: the wrappers call it at their top level, and a
// declaration can be called before this module's own imports have finished loading (the
// import-cycle rule in docs/ARCHITECTURE.md). Everything it returns reads core.js lazily.
import { AREA, nums, clock, pad } from '../../core.js'
import { dayPlan } from '../../char.js'

export function coreFaces(id) {
  return {
    /** The LIFE entry: goals, fields, plan template, rules, chart models. */
    life: () => AREA[id] || null,
    /** Its goals: [[id, label, measure(e) → {p, now, ring?} | null]]. */
    goals: () => (AREA[id] ? AREA[id].goals : []),
    /** Its coaching for the day e: the insights its rules find in the person's own logs. */
    coach: (e, n = nums()) => (AREA[id] ? AREA[id].rules(e, n) : []),
    /** What Today asks for in this area on a date: the day plan's steps that belong to it.
        Reads the state through dayPlan (which follows the live definition), so `def` is not used. */
    steps: (def, day) => dayPlan(nums(), day).items.filter(x => x.area === id).map(x => ({
      id: x.id, at: clock(pad(Math.floor(x.m / 60)) + ':' + pad(x.m % 60), 0).hhmm, label: x.label, do: x.do, why: x.why,
    })),
  }
}

export const on = (def, id) => !!(def && def.areas && def.areas[id] && def.areas[id].on)
