// Navigation for code that is not a component (engine actions, sheet flows).
// App registers the router's navigate once; everything else goes through nav() / go().
import { ui } from '../peak/store.js'

let _nav = () => {}
export const setNav = fn => { _nav = fn }
export const nav = to => _nav(to)

// View id → route: the one table of paths. Three tabs: Today, Mentor (plan, week, profile) and
// System (overview, gym, areas, playbook, simulate, him, know). Any id not listed here is an area id
// (`/area/<id>`); use areaPath(id) for a link to one.
export const ROUTES = {
  today: '/today',
  mentor: '/mentor', profile: '/mentor/profile', week: '/mentor/week',
  system: '/system', you: '/system',
  gym: '/system/gym', workout: '/system/gym/workout',
  areas: '/system/areas', playbook: '/system/playbook', simulate: '/system/simulate', character: '/system/character',
  protocol: '/system/know', know: '/system/know/claims', verdicts: '/system/know/claims',
  settings: '/settings',
}

/** The route of a life area's page. */
export const areaPath = id => '/area/' + encodeURIComponent(id)

// Paths from before the three tabs. The shell redirects each one (old links, the installed app's
// start URL, bookmarks) to where the page lives now.
export const REDIRECTS = {
  '/week': ROUTES.week,
  '/gym': ROUTES.gym,
  '/gym/workout': ROUTES.workout,
  '/know': ROUTES.protocol,
  '/know/claims': ROUTES.verdicts,
}

// Route → the view id the engine reads from ui.route. The guided workout counts as the gym and
// the Mentor's profile page as the mentor.
const ROUTE_ID = {
  [ROUTES.today]: 'today',
  [ROUTES.mentor]: 'mentor', [ROUTES.profile]: 'mentor', [ROUTES.week]: 'week',
  [ROUTES.system]: 'system', [ROUTES.gym]: 'gym', [ROUTES.workout]: 'gym',
  [ROUTES.areas]: 'areas', [ROUTES.playbook]: 'playbook', [ROUTES.simulate]: 'simulate', [ROUTES.character]: 'character',
  [ROUTES.protocol]: 'protocol', [ROUTES.verdicts]: 'verdicts',
  [ROUTES.settings]: 'settings',
}

const clean = pathname => String(pathname || '').replace(/\/+$/, '') || ROUTES.today

/** Pathname → the legacy view id the engine reads from `ui.route` (an area id for `/area/:id`).
    A path from before the three tabs gives the id of the page it redirects to. */
export function routeId(pathname) {
  let p = clean(pathname)
  if (Object.hasOwn(REDIRECTS, p)) p = REDIRECTS[p]
  if (Object.hasOwn(ROUTE_ID, p)) return ROUTE_ID[p]
  const m = /^\/area\/([^/]+)$/.exec(p)
  return m ? decodeURIComponent(m[1]) : 'today'
}

/** Which tab a path belongs to: 'today' | 'mentor' | 'system', or null (Settings, unknown paths).
    Area pages, the gym and Know sit under System; the Week page under Mentor. */
export function tabOf(pathname) {
  let p = clean(pathname)
  if (Object.hasOwn(REDIRECTS, p)) p = REDIRECTS[p]
  const under = base => p === base || p.startsWith(base + '/')
  if (p === ROUTES.today) return 'today'
  if (under(ROUTES.mentor)) return 'mentor'
  if (under(ROUTES.system) || p.startsWith('/area/')) return 'system'
  return null
}

/** True on the guided-workout page itself. */
export const onWorkout = pathname => clean(pathname) === ROUTES.workout

// The program and lift log used to live on the Training area page; they are on the Gym page now,
// so a legacy go('train', 'k-squat' | 'lifts' | 'program') has to land there instead.
const GYM_TARGET = /^(k-|lifts$|program$)/

let pending = null

/**
 * Legacy go(view, to): open a view and, optionally, ask it to scroll to / focus the element
 * with id `to` once it has rendered (the view picks that up with takeArrive()).
 */
export function go(view, to) {
  pending = to || null
  if (to && /^k-/.test(to)) ui.liftEdit = true   // as the prototype: a lift target opens the lift editor
  const path = to && GYM_TARGET.test(to) ? ROUTES.gym
    : Object.hasOwn(ROUTES, view) ? ROUTES[view]
    : areaPath(view)
  nav(path)
}

/** The element id the last go() asked for, or null. Reading it clears it. */
export function takeArrive() {
  const to = pending
  pending = null
  return to
}
