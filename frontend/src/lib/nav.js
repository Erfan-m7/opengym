// Navigation for code that is not a component (engine actions, sheet flows).
// App registers the router's navigate once; everything else goes through nav() / go().
import { ui } from '../peak/store.js'

let _nav = () => {}
export const setNav = fn => { _nav = fn }
export const nav = to => _nav(to)

// Legacy Peak view id → route. Any id not listed here is an area id (`/area/<id>`).
export const ROUTES = {
  today: '/today', week: '/week', gym: '/gym',
  system: '/system', you: '/system',
  simulate: '/system/simulate', character: '/system/character', areas: '/system/areas',
  protocol: '/know', know: '/know/claims', verdicts: '/know/claims',
  settings: '/settings',
}

const ROUTE_ID = {
  '/today': 'today', '/week': 'week', '/gym': 'gym', '/gym/workout': 'gym', '/system': 'system',
  '/system/simulate': 'simulate', '/system/character': 'character', '/system/areas': 'areas',
  '/know': 'protocol', '/know/claims': 'verdicts', '/settings': 'settings',
}

/** Pathname → the legacy view id the engine reads from `ui.route` (an area id for `/area/:id`). */
export function routeId(pathname) {
  const p = String(pathname || '').replace(/\/+$/, '') || '/today'
  if (ROUTE_ID[p]) return ROUTE_ID[p]
  const m = /^\/area\/([^/]+)$/.exec(p)
  return m ? decodeURIComponent(m[1]) : 'today'
}

// The program and lift log used to live on the Training area page; they are on /gym now,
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
    : '/area/' + encodeURIComponent(view)
  nav(path)
}

/** The element id the last go() asked for, or null. Reading it clears it. */
export function takeArrive() {
  const to = pending
  pending = null
  return to
}
