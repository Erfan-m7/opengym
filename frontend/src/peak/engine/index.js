// The engine's facade: what views and the Mentor import.
//
//   commands   the only door: setPerson, draft, goLive, propose, accept, decline, revert, edit, …
//   schedule   one definition laid out in time: scheduleFor, weekSchedule, weekBudget
//   config     the schema: PATHS, checkChanges, getPath, setPath, buildConfig, normConfig, registerPaths
//   areas      the eighteen areas and their interface: AREAS, GROUPS, area, registerArea
//   plan       person → the planner's part of a definition: buildPlan and its pieces
//   review     the weekly review from rules: weeklyRules
//   program    training choices → the gym program: buildProgram
//   layout     which cards and pages show, as data
//   project    the live definition written onto the fields the rest of the app reads
//   person     the person model
//
// Capabilities that already live in peak/ and read the definition where they used constants are
// part of the engine too: adapt.js (the day adjusting to recent behaviour), cap.js (daily
// capacity), exp.js (experiments), links.js (habit and outcome links), sim.js and twin.js (what-if).
export * from './commands.js'
export * from './schedule.js'
export {
  PATHS, CONFIG_GROUPS, getPath, setPath, settle, restorePaths, diffPaths, checkChanges, buildConfig, normConfig, registerPaths,
} from './config.js'
export { AREAS, GROUPS, AREA_IDS as ENGINE_AREA_IDS, CORE_IDS, area, areasIn, registerArea } from './areas/index.js'
export { PLAN_BOUNDS, buildPlan, energy, kcalFloor } from './plan.js'
export { weeklyRules, reviewRules } from './review.js'
export { buildProgram, sessionDays, splitFor } from './program.js'
export { layoutFor, normLayout, todayModules, systemModules, systemPages } from './layout.js'
export { project, projection } from './project.js'
export {
  normPerson, personComplete, personMissing, personFromState, personDefaults, PERSON_BOUNDS, PERSON_REQUIRED,
  POLICY_BOUNDS, policyDefaults, ENGINE_BOUNDS,
} from './person.js'
export { nightOf, tradeOn, mealsOf } from './clock.js'
export { adapt } from '../adapt.js'
export { capacity } from '../cap.js'
export { linkStats } from '../links.js'
