/* Gym recommendations: which exercises to do for a goal, with the equipment at hand.
 *
 * Inputs live in state.gym: goal, equip, level (the chips on Gym › For you) and picks (what the
 * person added to a session of the program). The output is a short list of movement groups, each with two or
 * three library exercises, a prescription and a one-line reason.
 *
 * Three personal signals change the list: muscles with no sets in the last 7 days get their own
 * group, a Recover day puts the lighter options first and drops a set, and a stalled lift swaps in
 * close variations for that movement.
 *
 * This module holds exercise ids only and never imports the exercise dataset, so it is safe in any
 * chunk. Where muscle data is needed the caller passes loadOf (lib/muscles.js). The ids are curated
 * by hand; gymrec.test.js checks every one against the library and the equipment it is listed for.
 *
 * The same tables feed the Mentor's program generator (peak/engine/program.js): GROUPS for the five
 * movements, ISOLATION for the smaller work around them, PLAIN for what to call each exercise.
 */
import { state, save, toast, days, SLOTS, liftHist, liftStalled, liftTxt, engineLive } from './core.js'
import { editAll } from './engine/commands.js'
import { capacity } from './cap.js'
import { exIdOf, nameOfEx } from './gymmap.js'
import { sessionIds, sessionOf } from './gym.js'
import { MUSCLE_NAME } from '../lib/muscle-map.js'

/* ---------- the three choices ---------- */

export const GOALS = [
  ['muscle', 'Build muscle'],
  ['strength', 'Get stronger'],
  ['lean', 'Lose fat, keep muscle'],
  ['fitness', 'General fitness'],
  ['mobility', 'Move better'],
]
export const EQUIPS = [
  ['gym', 'Full gym'],
  ['dumbbells', 'Dumbbells and a bench'],
  ['home', 'Bodyweight and bands'],
]
export const LEVELS = [
  ['new', 'New to lifting'],
  ['regular', 'Training regularly'],
]

// The library's `eq` values each choice allows. null = anything in the library.
export const EQUIP_OK = {
  gym: null,
  dumbbells: ['dumbbell', 'body weight'],
  home: ['body weight', 'band', 'resistance band'],
}

/** Does a library exercise fit the equipment choice? */
export function fitsEquip(ex, equip) {
  if (!ex || !Object.hasOwn(EQUIP_OK, equip)) return false
  return !EQUIP_OK[equip] || EQUIP_OK[equip].includes(ex.eq)
}

const has = (list, v) => list.some(x => x[0] === v)
const label = (list, v) => (list.find(x => x[0] === v) || [])[1] || ''

/* ---------- curated exercises ----------
   c(id, flags): e = easier or lighter (first for beginners and on Recover days),
                 h = cannot be loaded heavy, so it keeps moderate reps under the strength goal,
                 a = a small or single-joint move: fine as a recommendation, never a program's main lift,
                 t = timed hold, s = steady cardio, i = intervals, m = stretch. */
const c = (id, f = '') => ({
  id,
  easy: f.includes('e'),
  high: f.includes('h'),
  small: f.includes('a'),
  kind: f.includes('t') ? 'hold' : f.includes('s') ? 'steady' : f.includes('i') ? 'interval' : f.includes('m') ? 'stretch' : 'lift',
})

/* Each list is in order of preference for someone training regularly on a normal day. */
export const GROUPS = {
  squat: {
    t: 'Squat', sub: 'Quads and glutes', kind: 'lift', slot: 'squat',
    ex: {
      gym: [c('0043'), c('0739', 'e'), c('1760', 'e'), c('0743')],                // back squat, leg press, goblet squat, hack squat
      dumbbells: [c('1760', 'e'), c('0410'), c('0336'), c('2368', 'eh')],          // goblet squat, rear-foot split squat, lunge, split squat
      home: [c('2368', 'h'), c('1460', 'h'), c('1004', 'eh'), c('1685', 'eh')],    // split squat, walking lunge, band squat, squat to overhead reach
    },
  },
  hinge: {
    t: 'Hinge', sub: 'Hamstrings, glutes and lower back', kind: 'lift', slot: 'hinge',
    ex: {
      gym: [c('0085'), c('0032'), c('0586', 'eha'), c('1409', 'e'), c('0489', 'eha')],   // Romanian deadlift, deadlift, lying leg curl, barbell glute bridge, hyperextension
      dumbbells: [c('1459'), c('1757', 'h'), c('3013', 'eh'), c('3645', 'h')],          // dumbbell Romanian deadlift, single-leg deadlift, glute bridge, single-leg bridge
      home: [c('1009', 'h'), c('3645', 'h'), c('3013', 'eh'), c('0991', 'eh')],         // band stiff-leg deadlift, single-leg bridge, glute bridge, band pull-through
    },
  },
  push: {
    t: 'Push', sub: 'Chest, shoulders and triceps', kind: 'lift', slot: 'push',
    ex: {
      gym: [c('0025'), c('0289'), c('0577', 'e'), c('0047'), c('0251', 'h')],     // bench press, dumbbell bench press, machine chest press, incline bench press, chest dip
      dumbbells: [c('0289'), c('0314'), c('0662', 'h'), c('0493', 'eh')],          // dumbbell bench press, incline dumbbell press, push-up, incline push-up
      home: [c('0662', 'h'), c('0279', 'h'), c('0493', 'eh'), c('1254', 'eh')],    // push-up, decline push-up, incline push-up, band bench press
    },
  },
  pull: {
    t: 'Pull', sub: 'Back and biceps', kind: 'lift', slot: 'pull',
    ex: {
      gym: [c('0027'), c('0652', 'h'), c('0150', 'e'), c('0861', 'e')],            // barbell row, pull-up, lat pulldown, seated cable row
      dumbbells: [c('0292'), c('0293'), c('0327', 'e')],                           // one-arm dumbbell row, bent-over dumbbell row, incline dumbbell row
      home: [c('0499', 'h'), c('0974', 'eh'), c('3144', 'eh')],                    // inverted row, band pulldown, band seated row
    },
  },
  press: {
    t: 'Press', sub: 'Shoulders and triceps', kind: 'lift', slot: 'press',
    ex: {
      gym: [c('0091'), c('0405'), c('0603', 'e'), c('0334', 'eha')],               // seated barbell press, seated dumbbell press, machine shoulder press, lateral raise
      dumbbells: [c('0405'), c('0426'), c('2137'), c('0334', 'eha')],              // seated dumbbell press, standing dumbbell press, Arnold press, lateral raise
      home: [c('0997', 'h'), c('3122', 'eh'), c('0977', 'eha')],                   // band shoulder press, seated band press, band front raise
    },
  },
  core: {
    t: 'Core', sub: 'Abs and obliques', kind: 'core',
    ex: {
      gym: [c('0472', 'h'), c('0175', 'h'), c('2135', 'et'), c('0276', 'eh')],     // hanging leg raise, cable crunch, plank, dead bug
      dumbbells: [c('0872', 'h'), c('0687', 'h'), c('0276', 'eh'), c('3544', 'et')],   // reverse crunch, Russian twist, dead bug, side plank
      home: [c('0872', 'h'), c('0979', 'h'), c('0276', 'eh'), c('3544', 'et')],        // reverse crunch, band Pallof press, dead bug, side plank
    },
  },
  cond: {
    t: 'Conditioning', sub: 'Heart and lungs', kind: 'cond',
    ex: {
      gym: [c('2141', 's'), c('2612', 'i'), c('3666', 'es'), c('0798', 'es')],     // elliptical, jump rope, incline treadmill walk, stationary bike
      dumbbells: [c('0685', 's'), c('0630', 'i'), c('3672', 'es'), c('1160', 'i')],    // run, mountain climber, back and forth step, burpee
      home: [c('0685', 's'), c('0630', 'i'), c('3672', 'es'), c('3224', 'i')],         // run, mountain climber, back and forth step, jumping jack
    },
  },
  hips: {
    t: 'Hips and legs', sub: 'Hamstrings, glutes and hip flexors', kind: 'mob',
    ex: {
      gym: [c('1604', 'm'), c('2571', 'm'), c('1511', 'em'), c('1424', 'em')],     // world's greatest stretch, rocking frog, hamstring stretch, seated glute stretch
      dumbbells: [c('1604', 'm'), c('2571', 'm'), c('1511', 'em'), c('1424', 'em')],
      home: [c('1604', 'm'), c('2571', 'm'), c('1511', 'em'), c('1424', 'em')],
    },
  },
  upper: {
    t: 'Shoulders and upper back', sub: 'Chest, lats and upper back', kind: 'mob',
    ex: {
      gym: [c('1346', 'm'), c('1271', 'em'), c('1365', 'em')],                     // kneeling lat stretch, chest and shoulder stretch, upper back stretch
      dumbbells: [c('1346', 'm'), c('1271', 'em'), c('1365', 'em')],
      home: [c('1346', 'm'), c('1271', 'em'), c('1365', 'em')],
    },
  },
}

// Which groups a goal gets, in order.
export const GOAL_GROUPS = {
  muscle: ['squat', 'hinge', 'push', 'pull', 'press', 'core'],
  strength: ['squat', 'hinge', 'push', 'pull', 'press', 'core'],
  lean: ['squat', 'hinge', 'push', 'pull', 'press', 'core', 'cond'],
  fitness: ['squat', 'hinge', 'push', 'pull', 'core', 'cond', 'hips'],
  mobility: ['hips', 'upper', 'squat', 'hinge', 'core'],
}

// The muscles worth flagging when a week goes by without them, biggest first.
export const MAJOR = ['quadriceps', 'gluteal', 'hamstring', 'chest', 'upper-back', 'deltoids', 'abs', 'biceps', 'triceps', 'calves']

// Two plain exercises per muscle and equipment choice, for the "not trained this week" group.
export const MUSCLE_EX = {
  quadriceps: { gym: [c('0739', 'e'), c('0585', 'eh')], dumbbells: [c('1760', 'e'), c('0410')], home: [c('2368', 'h'), c('1460', 'h')] },
  gluteal: { gym: [c('1409', 'e'), c('0196', 'eh')], dumbbells: [c('1459'), c('3013', 'eh')], home: [c('3013', 'eh'), c('0991', 'eh')] },
  hamstring: { gym: [c('0586', 'eh'), c('0085')], dumbbells: [c('1459'), c('1757', 'h')], home: [c('1009', 'h'), c('0696', 'h')] },
  chest: { gym: [c('0025'), c('0577', 'e')], dumbbells: [c('0289'), c('0308', 'eh')], home: [c('0662', 'h'), c('1254', 'eh')] },
  'upper-back': { gym: [c('0861', 'e'), c('0150', 'e')], dumbbells: [c('0292'), c('0327', 'e')], home: [c('3144', 'eh'), c('0974', 'eh')] },
  deltoids: { gym: [c('0405'), c('0334', 'eh')], dumbbells: [c('0405'), c('0334', 'eh')], home: [c('0997', 'h'), c('0977', 'eh')] },
  abs: { gym: [c('0175', 'h'), c('0276', 'eh')], dumbbells: [c('0872', 'h'), c('0276', 'eh')], home: [c('0872', 'h'), c('0276', 'eh')] },
  biceps: { gym: [c('0868', 'eh'), c('0294', 'eh')], dumbbells: [c('0294', 'eh'), c('0313', 'eh')], home: [c('0968', 'eh'), c('0976', 'eh')] },
  triceps: { gym: [c('0201', 'eh'), c('0351', 'eh')], dumbbells: [c('0351', 'eh'), c('0129', 'eh')], home: [c('0129', 'eh'), c('0998', 'eh')] },
  calves: { gym: [c('0605', 'eh'), c('0417', 'eh')], dumbbells: [c('0417', 'eh'), c('1373', 'eh')], home: [c('1373', 'eh'), c('0999', 'eh')] },
}

/* The smaller work a program puts around the five movements: one muscle, one joint, or a lighter
   single-leg version. Two or three per equipment choice, the first being the one to reach for. `muscle` is the
   major muscle each of them trains (gymrec.test.js holds them to it). */
export const ISOLATION = {
  quads: {
    t: 'Quads', muscle: 'quadriceps',
    ex: {
      gym: [c('0585', 'eh'), c('2368', 'eh')],            // leg extension, split squat
      dumbbells: [c('0410', 'h'), c('2368', 'eh')],       // rear-foot split squat, split squat
      home: [c('2368', 'eh'), c('1460', 'h'), c('1004', 'eh')],   // split squat, walking lunge, band squat
    },
  },
  hams: {
    t: 'Hamstrings', muscle: 'hamstring',
    ex: {
      gym: [c('0586', 'eh'), c('0599', 'eh')],            // lying leg curl, seated leg curl
      dumbbells: [c('0696', 'h'), c('1757', 'h')],        // floor leg curl, single-leg deadlift
      home: [c('0696', 'h'), c('3645', 'eh')],            // floor leg curl, single-leg bridge
    },
  },
  calves: { t: 'Calves', muscle: 'calves', ex: MUSCLE_EX.calves },   // calf raises
  chest: {
    t: 'Chest', muscle: 'chest',
    ex: {
      gym: [c('0596', 'eh'), c('0227', 'eh')],            // machine fly, cable fly
      dumbbells: [c('0308', 'eh'), c('0493', 'eh')],      // dumbbell fly, incline push-up
      home: [c('1254', 'eh'), c('0279', 'h')],            // band chest press, decline push-up
    },
  },
  side: {
    t: 'Shoulders', muscle: 'deltoids',
    ex: {
      gym: [c('0334', 'eh'), c('0178', 'eh')],            // lateral raise, cable lateral raise
      dumbbells: [c('0334', 'eh'), c('0396', 'eh')],      // lateral raise, seated lateral raise
      home: [c('0977', 'eh'), c('1017', 'eh')],           // band lateral raise, band Y-raise
    },
  },
  rear: {
    t: 'Rear shoulders', muscle: 'deltoids',
    ex: {
      gym: [c('0203', 'eh'), c('0602', 'eh')],            // cable rear-delt row, reverse fly machine
      dumbbells: [c('0380', 'eh'), c('0383', 'eh')],      // rear lateral raise, reverse fly
      home: [c('0993', 'eh'), c('1022', 'eh')],           // band reverse fly, band rear-delt row
    },
  },
  biceps: { t: 'Biceps', muscle: 'biceps', ex: MUSCLE_EX.biceps },    // curls
  triceps: { t: 'Triceps', muscle: 'triceps', ex: MUSCLE_EX.triceps },   // pushdowns and extensions
}

/* What to call a curated exercise in a program. The library's own names are long and lower-case
   ("lever lying leg curl"); Peak's five slots have their names in gymmap.js (LIFT_EX), and these are
   the rest. gymrec.test.js checks that every curated id has one or the other. */
export const PLAIN = {
  // squat
  '0743': 'Hack squat', '0410': 'Rear-foot split squat', '0336': 'Dumbbell lunge', '2368': 'Split squat',
  '1460': 'Walking lunge', '1004': 'Band squat', '1685': 'Squat to overhead reach', '0585': 'Leg extension',
  // hinge
  '0586': 'Lying leg curl', '0599': 'Seated leg curl', '0489': 'Back extension', '1459': 'Dumbbell Romanian deadlift',
  '1757': 'Single-leg deadlift', '3013': 'Glute bridge', '3645': 'Single-leg glute bridge',
  '1009': 'Band stiff-leg deadlift', '0991': 'Band pull-through', '0196': 'Cable pull-through', '0696': 'Floor leg curl',
  // push
  '0577': 'Machine chest press', '0047': 'Incline bench press', '0251': 'Chest dip', '0314': 'Incline dumbbell press',
  '0493': 'Incline push-up', '0279': 'Decline push-up', '1254': 'Band chest press',
  '0308': 'Dumbbell fly', '0596': 'Machine fly', '0227': 'Cable fly',
  // pull
  '0861': 'Seated cable row', '0292': 'One-arm dumbbell row', '0293': 'Dumbbell bent-over row',
  '0327': 'Incline dumbbell row', '0499': 'Inverted row', '0974': 'Band pulldown', '3144': 'Band seated row',
  // press and shoulders
  '0603': 'Machine shoulder press', '0426': 'Standing dumbbell press', '2137': 'Arnold press',
  '0997': 'Band shoulder press', '3122': 'Seated band press',
  '0334': 'Lateral raise', '0178': 'Cable lateral raise', '0396': 'Seated lateral raise',
  '0977': 'Band lateral raise', '1017': 'Band Y-raise',
  '0203': 'Cable rear-delt row', '0602': 'Reverse fly machine', '0380': 'Rear lateral raise',
  '0383': 'Dumbbell reverse fly', '0993': 'Band reverse fly', '1022': 'Band rear-delt row',
  // arms and calves
  '0868': 'Cable curl', '0294': 'Dumbbell curl', '0313': 'Hammer curl', '0968': 'Band curl', '0976': 'Band concentration curl',
  '0201': 'Triceps pushdown', '0351': 'Lying triceps extension', '0129': 'Bench dip', '0998': 'Band triceps extension',
  '0605': 'Standing calf raise', '0417': 'Dumbbell calf raise', '1373': 'Calf raise', '0999': 'Single-leg band calf raise',
  // core
  '0472': 'Hanging leg raise', '0175': 'Cable crunch', '2135': 'Plank', '0276': 'Dead bug', '0872': 'Reverse crunch',
  '0687': 'Russian twist', '3544': 'Side plank', '0979': 'Band Pallof press',
  // conditioning
  '2141': 'Elliptical', '2612': 'Jump rope', '3666': 'Incline treadmill walk', '0798': 'Stationary bike',
  '0685': 'Run', '0630': 'Mountain climbers', '3672': 'Back and forth step', '1160': 'Burpees', '3224': 'Jumping jacks',
  // stretches
  '1604': 'World’s greatest stretch', '2571': 'Rocking frog stretch', '1511': 'Hamstring stretch',
  '1424': 'Seated glute stretch', '1346': 'Kneeling lat stretch', '1271': 'Chest and shoulder stretch', '1365': 'Upper back stretch',
}

/** The plain name of a curated exercise: Peak's lift name when it is one of the slots' lifts, else PLAIN. '' when unknown. */
export function plainName(id) { return nameOfEx(id) || PLAIN[id] || '' }

/* ---------- prescriptions ---------- */

// Sets, rep range and rest for a lift, by goal and level.
// The guide's own layout is 2 to 4 sets of 6 to 12, resting more than 60 seconds with no gain past 90.
const LIFT_RX = {
  muscle: { new: [2, 8, 12, '90 s'], regular: [3, 8, 12, '90 s'] },
  strength: { new: [3, 6, 8, '2 min'], regular: [4, 4, 6, '2–3 min'] },
  lean: { new: [2, 8, 12, '90 s'], regular: [3, 8, 12, '90 s'] },
  fitness: { new: [2, 10, 15, '90 s'], regular: [3, 10, 15, '90 s'] },
  mobility: { new: [2, 10, 15, '90 s'], regular: [2, 10, 15, '90 s'] },
}
// Moves that cannot be loaded heavy keep these under the strength goal.
const HIGH_RX = { new: [2, 8, 12, '90 s'], regular: [3, 8, 12, '90 s'] }
const HOLD_RX = { new: [2, 20, 30, '60 s'], regular: [3, 30, 45, '60 s'] }
const STEADY_RX = { new: [1, 10, 15], regular: [1, 20, 30] }
const INTERVAL_RX = { new: [4, 30, 30, '90 s easy'], regular: [6, 30, 30, '60 s easy'] }
const STRETCH_RX = [2, 30, 30]

/**
 * The prescription for one curated item.
 *   {sets, lo, hi, unit: 'reps' | 's' | 'min', each, rest, txt}
 * A Recover day drops a set (never below two) and keeps cardio to the shorter, steady dose.
 */
export function rxFor(item, goal, level, recover) {
  const lv = level === 'new' ? 'new' : 'regular'
  const drop = n => (recover ? Math.max(Math.min(n, 2), n - 1) : n)
  let sets, lo, hi, unit = 'reps', rest = '', each = false
  if (item.kind === 'hold') {
    [sets, lo, hi, rest] = HOLD_RX[lv]
    unit = 's'
    sets = drop(sets)
  } else if (item.kind === 'steady') {
    [sets, lo, hi] = STEADY_RX[recover ? 'new' : lv]
    unit = 'min'
  } else if (item.kind === 'interval') {
    [sets, lo, hi, rest] = INTERVAL_RX[lv]
    unit = 's'
    sets = drop(sets)
  } else if (item.kind === 'stretch') {
    [sets, lo, hi] = STRETCH_RX
    unit = 's'
    each = true
  } else {
    const row = goal === 'strength' && item.high ? HIGH_RX[lv] : (LIFT_RX[goal] || LIFT_RX.muscle)[lv]
    ;[sets, lo, hi, rest] = row
    sets = drop(sets)
  }
  const span = lo === hi ? String(lo) : `${lo}–${hi}`
  const txt = unit === 'min' ? `${span} min, steady`
    : unit === 's' ? `${sets} × ${span} s${each ? ' each side' : item.kind === 'interval' ? ' hard' : ''}`
      : `${sets} × ${span}`
  return { sets, lo, hi, unit, each, rest, txt }
}

/**
 * What "Add to session" stores in state.gym.picks: {id, sets, reps, sec?, rx}.
 * reps is text the workout builder reads back as "sets × reps": "8–12" for a rep range, "30–45 s" for a
 * hold, "30 s each side" for a stretch, and seconds for steady cardio ("1200 s"). sec is the seconds per
 * set for timed work, and rx is the prescription as shown on the card.
 */
export function pickOf(id, rx) {
  const span = rx.lo === rx.hi ? String(rx.lo) : `${rx.lo}–${rx.hi}`
  const p = { id, sets: rx.sets, reps: span, rx: rx.txt }
  if (rx.unit === 's') {
    p.reps = `${span} s${rx.each ? ' each side' : ''}`
    p.sec = rx.lo
  } else if (rx.unit === 'min') {
    p.reps = `${rx.lo * 60} s`
    p.sec = rx.lo * 60
  }
  return p
}

/** How a library exercise outside the curated lists is prescribed: by what kind of movement it is. */
export function kindOfEx(ex) {
  if (!ex) return 'lift'
  if (ex.bp === 'cardio') return /run|walk|bike|elliptical|cycle|stepmill/.test(ex.n) ? 'steady' : 'interval'
  if (/stretch|pose\b/.test(ex.n)) return 'stretch'
  if (/plank|\bhold\b/.test(ex.n)) return 'hold'
  return 'lift'
}

/** The prescription for any library exercise under the current goal and level. */
export function rxForEx(ex) {
  const p = gymPrefs()
  const heavy = ['barbell', 'olympic barbell', 'trap bar', 'smith machine', 'sled machine', 'leverage machine', 'dumbbell', 'kettlebell', 'cable', 'ez barbell', 'weighted']
  return rxFor({ kind: kindOfEx(ex), high: !ex || !heavy.includes(ex.eq) }, p.goal, p.level, false)
}

/* ---------- reasons ---------- */

const WHY = {
  muscle: {
    lift: 'Any rep range grows muscle when the sets are hard. Stop 1 to 2 reps short of failure.',
    core: 'Direct trunk work, on top of the bracing the main lifts already ask for.',
  },
  strength: {
    lift: 'Heavier loads build more strength, so fewer reps and longer rests. Keep 1 to 2 reps in hand.',
    core: 'Bracing practice for the heavy lifts. Controlled reps, nothing to failure.',
  },
  lean: {
    lift: 'Train as you would to build: hard sets, 1 to 2 reps short of failure. The lifting is there to hold on to muscle; the fat loss comes from food.',
    core: 'Direct trunk work, on top of the bracing the main lifts already ask for.',
    cond: 'Cardio did not reduce muscle growth or maximal strength across 43 studies, so it is safe to add.',
  },
  fitness: {
    lift: 'A couple of hard sets per movement covers the whole body. One hard set, two or three times a week, still raised strength in trained men.',
    core: 'Direct trunk work. Slow, controlled reps.',
    cond: 'Both intervals and steady cardio raise fitness, with higher intensities doing somewhat more. Pick the one you will repeat.',
    mob: 'Stretching raises range of motion about as much as foam rolling does. Ease into mild tension, never pain.',
  },
  mobility: {
    lift: 'Light, slow, full-range reps: practise the positions you are stretching toward.',
    core: 'Slow, controlled trunk work. Stop well before your form goes.',
    mob: 'Stretching raises range of motion about as much as foam rolling does. Ease into mild tension, never pain.',
  },
}
const NEW_NOTE = 'New to lifting: start lighter than you think and build load gradually. Beginners get hurt more often in the first six months.'

/* ---------- defaults from what Peak already knows ---------- */

/** The goal to preselect: the lifting-goal text first, then the Training area's goal, then the areas in use. */
export function guessGoal() {
  const g = String(state.goal || '').toLowerCase()
  if (/\b(fat|lean|cut|shred|lose)/.test(g)) return 'lean'
  if (/\b(muscle|size|bigger|mass|bulk|gain)/.test(g)) return 'muscle'
  if (/\b(mobil|flexib|stiff|move better|posture)/.test(g)) return 'mobility'
  if (/\b(fit|cardio|run|endur|stamina)/.test(g)) return 'fitness'
  // a number to hit on a named lift ("bench 60 kg for 8") is a strength goal
  if (/\d\s*(kg|reps?\b|x\b)/.test(g) || /\b(strong|strength|bench|squat|deadlift|press|pull-?up|chin|row)/.test(g)) return 'strength'
  const tg = (state.goals || {}).train
  if (tg === 'steps' || tg === 'cardio') return 'fitness'
  if (tg === 'lift3' || Object.keys(state.lifts || {}).length || (state.areas || []).includes('fuel')) return 'muscle'
  if (!(state.areas || []).includes('train')) return 'fitness'
  return 'muscle'
}

const HOME_LIFTS = ['Goblet squat', 'Dumbbell press', 'Push-up', 'Pull-up', 'Dumbbell shoulder press']

/** Dumbbells when every logged lift is a dumbbell or bodyweight one; otherwise a full gym, which the program assumes. */
export function guessEquip() {
  const names = Object.values(state.lifts || {}).flatMap(d => Object.values(d || {}).map(r => r && r.ex)).filter(Boolean)
  return names.length && names.every(n => HOME_LIFTS.includes(n)) ? 'dumbbells' : 'gym'
}

/** Lifting days on record, from the lift log and from finished or imported workouts. */
export function liftDays() {
  const ks = new Set(Object.keys(state.lifts || {}))
  for (const w of (state.gym && state.gym.workouts) || []) if (w && w.d) ks.add(w.d)
  return ks.size
}

/** Training regularly once eight lifting days are on record. */
export function guessLevel() { return liftDays() >= 8 ? 'regular' : 'new' }

/** The three choices: what is stored, or the guess while nothing is. `set` is false until all three are chosen. */
export function gymPrefs() {
  const g = state.gym || {}
  const goal = has(GOALS, g.goal), equip = has(EQUIPS, g.equip), level = has(LEVELS, g.level)
  const p = {
    set: goal && equip && level,
    goal: goal ? g.goal : guessGoal(),
    equip: equip ? g.equip : guessEquip(),
    level: level ? g.level : guessLevel(),
  }
  p.goalT = label(GOALS, p.goal)
  p.equipT = label(EQUIPS, p.equip)
  p.levelT = label(LEVELS, p.level)
  return p
}

/** Store one or more of {goal, equip, level}. Unknown values are ignored. */
export function actGymPrefs(patch = {}) {
  if (engineLive()) {
    // goal, equipment and level belong to the live definition: engine edits, and the program follows
    const ops = []
    if (has(GOALS, patch.goal)) ops.push({path: 'train.goal', to: patch.goal})
    if (has(EQUIPS, patch.equip)) ops.push({path: 'train.equip', to: patch.equip})
    if (has(LEVELS, patch.level)) ops.push({path: 'train.level', to: patch.level})
    if (!ops.length) return { ok: true }
    const r = editAll(ops)
    if (r.error) toast(r.error)
    return r.error ? { error: r.error } : { ok: true }
  }
  const g = state.gym || (state.gym = {})
  if (has(GOALS, patch.goal)) g.goal = patch.goal
  if (has(EQUIPS, patch.equip)) g.equip = patch.equip
  if (has(LEVELS, patch.level)) g.level = patch.level
  save()
  return { ok: true }
}

/* ---------- the last 7 days ---------- */

const done = e => (Array.isArray(e.sets) ? e.sets.filter(s => s && s.done !== false).length : +e.sets || 0)

/**
 * What was trained in the 7 days to k, as [{id, sets}] for loadOf.
 * A day with a finished or imported workout counts from that workout (it has the accessories too);
 * any other day counts from the lift log, through the lift names' library ids.
 */
export function weekItems(k) {
  const ks = days(k, 7), items = []
  const byDay = {}
  for (const w of (state.gym && state.gym.workouts) || []) {
    if (w && ks.includes(w.d)) (byDay[w.d] = byDay[w.d] || []).push(w)
  }
  for (const d of ks) {
    if (byDay[d]) {
      for (const w of byDay[d]) {
        for (const e of w.entries || []) {
          const slot = e.slot && SLOTS.find(s => s[0] === e.slot)
          const id = e.id || (slot ? exIdOf(slot[2][0]) : null), sets = done(e)
          if (id && sets) items.push({ id, sets })
        }
      }
    } else if (state.lifts[d]) {
      for (const [slot, , opts] of SLOTS) {
        const r = state.lifts[d][slot]
        if (!r) continue
        const id = exIdOf(r.ex) || exIdOf(opts[0]), sets = +r.sets || 0
        if (id && sets) items.push({ id, sets })
      }
    }
  }
  return items
}

const orList = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1])
const andList = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1])
const mname = m => (MUSCLE_NAME[m] || m).toLowerCase()

/**
 * The week on the body map: {load, trained, days, missed, missedTxt}.
 * load is effective sets per muscle (from loadOf); missed lists the major muscles with none, and is
 * empty when nothing at all was trained, because then there is no gap to point at.
 */
export function weekLoad(k, loadOf) {
  const items = weekItems(k)
  const known = typeof loadOf === 'function'
  const load = known ? loadOf(items) : {}
  const trained = items.length > 0
  const ks = days(k, 7)
  const sessions = ks.filter(d => state.lifts[d] || ((state.gym && state.gym.workouts) || []).some(w => w && w.d === d)).length
  const missed = trained && known ? MAJOR.filter(m => !(load[m] > 0)) : []
  const worked = MAJOR.filter(m => load[m] > 0).sort((a, b) => load[b] - load[a])
  return {
    load, trained, days: sessions, missed, worked,
    missedTxt: !trained ? 'Nothing logged in the last 7 days.'
      : missed.length ? `No sets for ${andList(missed.map(mname))} in the last 7 days.`
        : known ? 'Every major muscle got some work in the last 7 days.' : '',
  }
}

/* ---------- recommendations ---------- */

// Lifts that have stalled, by slot: {slot, ex, at, loaded}. loaded is false for bodyweight work.
export function stalledLifts() {
  const out = []
  for (const [id, lab] of SLOTS) {
    const h = liftHist(id)
    if (liftStalled(h)) {
      const b = h[h.length - 1]
      out.push({ slot: id, ex: b.ex || lab, at: liftTxt(b, 1), loaded: +b.kg > 0 })
    }
  }
  return out
}

function choose(list, { easyFirst, skip, n = 3 }) {
  let l = list.filter(x => x.id !== skip)
  if (easyFirst) l = l.filter(x => x.easy).concat(l.filter(x => !x.easy))
  return l.slice(0, n)
}

/**
 * The recommendations for day k.
 *   opts.loadOf  lib/muscles.js loadOf, for the muscles-missed signal (left out: no such signal)
 *
 * Returns {set, goal, equip, level, goalT, equipT, levelT, mode, notes, week, groups}, where each group is
 *   {id, title, sub, kind, why, rest, signal: null | {kind: 'missed' | 'stalled', text},
 *    items: [{id, easy, rx, pick}]}
 * rx is the prescription (rxFor) and pick is what "Add to session" stores (pickOf).
 */
export function recommend(k, opts = {}) {
  const p = gymPrefs()
  const cap = capacity(k), recover = cap.mode === 'recover'
  const easyFirst = recover || p.level === 'new'
  const week = weekLoad(k, opts.loadOf)
  const stalled = stalledLifts()

  const item = x => {
    const rx = rxFor(x, p.goal, p.level, recover)
    return { id: x.id, easy: x.easy, kind: x.kind, rx, pick: pickOf(x.id, rx) }
  }
  const restOf = items => {
    const r = items.map(x => x.rx.rest).find(Boolean)
    return r ? `Rest ${r}` : ''
  }
  const group = (id, signal) => {
    const G = GROUPS[id], st = signal && signal.stalled
    const items = choose(G.ex[p.equip], { easyFirst, skip: st ? exIdOf(st.ex) : null }).map(item)
    const why = (WHY[p.goal] || WHY.muscle)[G.kind] || WHY.muscle[G.kind] || WHY.fitness[G.kind] || ''
    return {
      id, title: G.t, sub: G.sub, kind: G.kind, why, rest: restOf(items), items,
      signal: st ? {
        kind: 'stalled',
        // the program only takes 10% off a lift that has weight on it (exTarget)
        text: st.loaded
          ? `${st.ex} has stalled at ${st.at}. Your program takes 10% off and builds back; meanwhile a close variation trains the same movement.`
          : `${st.ex} has stalled at ${st.at}. A close variation trains the same movement while the reps come back.`,
      } : null,
    }
  }

  const groups = []
  if (week.missed.length) {
    const ms = week.missed.slice(0, 3)
    const per = ms.length === 1 ? 2 : 1
    // one exercise per muscle (both when only one muscle is missed), never the same exercise twice
    const chosen = []
    for (const m of ms) {
      const fresh = MUSCLE_EX[m][p.equip].filter(x => !chosen.some(y => y.id === x.id))
      chosen.push(...fresh.slice(0, per))
    }
    const items = chosen.slice(0, 3).map(item)
    const names = ms.map(mname), more = week.missed.length - ms.length
    groups.push({
      id: 'missed', kind: 'lift',
      title: `You haven’t trained ${orList(names)} this week`,
      sub: more > 0 ? `And ${more} more: ${andList(week.missed.slice(3).map(mname))}` : '',
      why: 'About 10 hard sets per muscle a week is the working target, so a few sets here start to close the gap.',
      rest: restOf(items), items,
      signal: { kind: 'missed', text: week.missedTxt },
    })
  }
  const ids = GOAL_GROUPS[p.goal] || GOAL_GROUPS.muscle
  const stalledIds = []
  for (const st of stalled) {
    const id = Object.keys(GROUPS).find(g => GROUPS[g].slot === st.slot)
    if (id) {
      groups.push(group(id, { stalled: st }))
      stalledIds.push(id)
    }
  }
  for (const id of ids) if (!stalledIds.includes(id)) groups.push(group(id))

  const notes = []
  if (recover) {
    const because = cap.why.length ? ` (${cap.why.slice(0, 2).join(', ')})` : ''
    notes.push({ kind: 'recover', text: `Recover day${because}: the lighter options are first and each drops a set. Nothing to failure.` })
  }
  if (p.level === 'new') notes.push({ kind: 'level', text: NEW_NOTE })

  return { ...p, mode: cap.mode, notes, week, groups }
}

/* ---------- picks: exercises added to a session of the program ---------- */

/** The picks for a session (by its id in the program), always an array. */
export function picksOf(session) {
  const p = state.gym && state.gym.picks
  return p && Array.isArray(p[session]) ? p[session] : []
}

/** Which sessions hold this exercise, in the program's order: [] | ['A'] | ['B'] | ['A', 'B']. */
export function pickedIn(id) { return sessionIds().filter(s => picksOf(s).some(x => x.id === id)) }

// "Session A" → "A"; any other title as it is
const shortT = t => (/^Session \S+$/.test(t) ? t.slice(8) : t)

/**
 * The sessions an exercise can be added to, for the add-to-session buttons:
 *   {sessions: [{id, title, short, on}], n: how many hold it, menu, many}
 * `short` is what a small button shows ("A"). `menu`: more sessions than fit as small buttons beside
 * an exercise's name, so one button opens the list instead. `many`: more than fit in one row of
 * full-size buttons, so they wrap.
 */
export function pickSessions(id) {
  const sessions = sessionIds().map(s => {
    const t = sessionOf(s).t
    return { id: s, title: t, short: shortT(t), on: picksOf(s).some(x => x.id === id) }
  })
  return { sessions, n: sessions.filter(x => x.on).length, menu: sessions.length > 2, many: sessions.length > 3 }
}

/** The sessions that hold this exercise, as a label: '' | 'Session A' | 'Session A and B' | 'Upper A, Legs B'. */
export function pickedTxt(id) {
  const t = pickedIn(id).map(s => sessionOf(s).t)
  if (t.length > 1 && t.every(x => /^Session \S+$/.test(x))) return 'Session ' + t.map(shortT).join(' and ')
  return t.join(', ')
}

/** One line on what the add-to-session buttons do, for the list they sit in. */
export function pickHow() {
  const m = pickSessions('')
  return m.menu ? 'The plus button adds it to a session of your program.'
    : `${andList(m.sessions.map(x => x.short))} add it to that session of your program.`
}

function setPicks(session, list) {
  const g = state.gym || (state.gym = {})
  if (!g.picks || typeof g.picks !== 'object' || Array.isArray(g.picks)) g.picks = {}
  for (const s of sessionIds()) if (!Array.isArray(g.picks[s])) g.picks[s] = []
  g.picks[session] = list
}

/** Add an exercise to a session ({id, sets, reps, …} from pickOf). Adding it again updates the prescription. */
export function actPick(session, pick) {
  if (!sessionIds().includes(session) || !pick || !pick.id) return { error: 'Pick a session.' }
  const before = picksOf(session).slice()
  const next = before.filter(x => x.id !== pick.id).concat([{ ...pick }])
  setPicks(session, next)
  save()
  toast(`Added to ${sessionOf(session).t}`, { undo: () => { setPicks(session, before); save() } })
  return { ok: true }
}

/** Take an exercise out of a session. */
export function actUnpick(session, id) {
  if (!sessionIds().includes(session)) return { error: 'Pick a session.' }
  const before = picksOf(session).slice()
  if (!before.some(x => x.id === id)) return { ok: true }
  setPicks(session, before.filter(x => x.id !== id))
  save()
  toast(`Removed from ${sessionOf(session).t}`, { undo: () => { setPicks(session, before); save() } })
  return { ok: true }
}
