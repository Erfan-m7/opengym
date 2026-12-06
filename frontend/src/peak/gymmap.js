// Peak's lift names ↔ exercise-library ids.
//
// Peak's program and lift log speak in plain names ("Back squat"); the library (lib/exercises.js,
// 1,324 entries with demos) speaks in ids. This table is the only place the two meet, so a program
// lift can open its tutorial and a finished or imported workout can be filed under the right slot.
// It holds ids only and never imports the dataset, so it is safe in the first chunk.
import { SLOTS } from './store.js'

/** Every lift a slot can hold (SLOTS options) → the library exercise that demonstrates it. */
export const LIFT_EX = {
  'Back squat': '0043',               // barbell full squat
  'Leg press': '0739',                // sled 45° leg press
  'Goblet squat': '1760',             // dumbbell goblet squat
  'Romanian deadlift': '0085',        // barbell romanian deadlift
  'Deadlift': '0032',                 // barbell deadlift
  'Hip thrust': '1409',               // barbell glute bridge (the library has no bench hip thrust)
  'Bench press': '0025',              // barbell bench press
  'Dumbbell press': '0289',           // dumbbell bench press
  'Push-up': '0662',                  // push-up
  'Barbell row': '0027',              // barbell bent over row
  'Pull-up': '0652',                  // pull-up
  'Lat pulldown': '0150',             // cable bar lateral pulldown
  'Overhead press': '0091',           // barbell seated overhead press (closest plain barbell press)
  'Dumbbell shoulder press': '0405'   // dumbbell seated shoulder press
}

/** The default program's accessories, by name → one or more library exercises, in order.
    (A generated program names its accessories' exercises itself: acc.exIds.) */
export const ACC_EX = {
  'Lateral raise': ['0334'],                    // dumbbell lateral raise
  'Plank': ['2135'],                            // weighted front plank: same hold, without the plate
  'Split squat': ['2368'],                      // split squats
  'Curl, then triceps pushdown': ['0294', '0201']   // dumbbell biceps curl, cable pushdown
}

const NAME_OF = Object.fromEntries(Object.entries(LIFT_EX).map(([name, id]) => [id, name]))
const SLOT_OF_NAME = Object.fromEntries(SLOTS.flatMap(([slot, , names]) => names.map(n => [n, slot])))

/** Library id for a Peak lift name, or null when the name isn't one of Peak's lifts. */
export const exIdOf = name => LIFT_EX[name] || null

/** Library ids for a program accessory name ([] when unknown). */
export const accIds = name => ACC_EX[name] || []

/** Peak lift name for a library id, or null when that exercise isn't one Peak tracks by slot. */
export const nameOfEx = id => NAME_OF[id] || null

/** The slot ('squat' | 'hinge' | 'push' | 'pull' | 'press') a Peak lift name belongs to, or null. */
export const slotOfName = name => SLOT_OF_NAME[name] || null

/** The slot a library exercise fills in Peak's lift log, or null. */
export const slotOfEx = id => slotOfName(nameOfEx(id))
