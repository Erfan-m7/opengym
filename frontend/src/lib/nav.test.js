import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ui } from '../peak/store.js'
import { ROUTES, REDIRECTS, areaPath, go, nav, onWorkout, routeId, setNav, tabOf, takeArrive } from './nav.js'

const navigate = vi.fn()
beforeEach(() => { navigate.mockClear(); setNav(navigate); takeArrive(); delete ui.liftEdit })

describe('ROUTES', () => {
  it('puts every page under one of the three tabs', () => {
    expect(ROUTES).toEqual({
      today: '/today',
      mentor: '/mentor', profile: '/mentor/profile', week: '/mentor/week',
      system: '/system', you: '/system',
      gym: '/system/gym', workout: '/system/gym/workout',
      areas: '/system/areas', playbook: '/system/playbook', simulate: '/system/simulate', character: '/system/character',
      protocol: '/system/know', know: '/system/know/claims', verdicts: '/system/know/claims',
      settings: '/settings',
    })
  })
  it('redirects every path from before the three tabs', () => {
    expect(REDIRECTS).toEqual({
      '/week': '/mentor/week', '/gym': '/system/gym', '/gym/workout': '/system/gym/workout',
      '/know': '/system/know', '/know/claims': '/system/know/claims',
    })
    const live = Object.values(ROUTES)
    for (const [from, to] of Object.entries(REDIRECTS)) {
      expect(live).toContain(to)
      expect(live).not.toContain(from)
    }
  })
  it('builds an area path', () => {
    expect(areaPath('sleep')).toBe('/area/sleep')
    expect(areaPath('a b')).toBe('/area/a%20b')
  })
})

describe('routeId', () => {
  it('maps every route to the view id the engine expects', () => {
    expect(routeId('/today')).toBe('today')
    expect(routeId('/mentor')).toBe('mentor')
    expect(routeId('/mentor/profile')).toBe('mentor')
    expect(routeId('/mentor/week')).toBe('week')
    expect(routeId('/system')).toBe('system')
    expect(routeId('/system/gym')).toBe('gym')
    expect(routeId('/system/gym/workout')).toBe('gym')
    expect(routeId('/system/simulate')).toBe('simulate')
    expect(routeId('/system/character')).toBe('character')
    expect(routeId('/system/areas')).toBe('areas')
    expect(routeId('/system/know')).toBe('protocol')
    expect(routeId('/system/know/claims')).toBe('verdicts')
    expect(routeId('/settings')).toBe('settings')
  })
  it('gives an old path the id of the page it redirects to', () => {
    expect(routeId('/week')).toBe('week')
    expect(routeId('/gym')).toBe('gym')
    expect(routeId('/gym/workout')).toBe('gym')
    expect(routeId('/know')).toBe('protocol')
    expect(routeId('/know/claims')).toBe('verdicts')
  })
  it('gives the area id for an area page', () => {
    expect(routeId('/area/sleep')).toBe('sleep')
    expect(routeId('/area/limits/')).toBe('limits')
  })
  it('falls back to today', () => {
    expect(routeId('/')).toBe('today')
    expect(routeId('/nope')).toBe('today')
    expect(routeId('/system/nope')).toBe('today')
    expect(routeId(undefined)).toBe('today')
  })
  it('round-trips every route the table knows', () => {
    // the workout and the profile page share the id of the page above them
    const shared = [ROUTES.workout, ROUTES.profile]
    for (const path of Object.values(ROUTES)) {
      if (!shared.includes(path)) expect(ROUTES[routeId(path)]).toBe(path)
    }
  })
})

describe('tabOf', () => {
  it('knows the tab of every route', () => {
    expect(tabOf('/today')).toBe('today')
    for (const p of ['/mentor', '/mentor/profile', '/mentor/week', '/mentor/']) expect(tabOf(p)).toBe('mentor')
    for (const p of ['/system', '/system/gym', '/system/gym/workout', '/system/areas', '/system/simulate', '/system/character', '/system/know', '/system/know/claims', '/area/sleep']) {
      expect(tabOf(p)).toBe('system')
    }
  })
  it('gives Settings and unknown paths no tab', () => {
    expect(tabOf('/settings')).toBe(null)
    expect(tabOf('/mentors')).toBe(null)
    expect(tabOf('/systematic')).toBe(null)
    expect(tabOf('/nope')).toBe(null)
  })
  it('puts an old path on the tab it redirects to', () => {
    expect(tabOf('/week')).toBe('mentor')
    expect(tabOf('/gym')).toBe('system')
    expect(tabOf('/gym/workout')).toBe('system')
    expect(tabOf('/know/claims')).toBe('system')
  })
  it('an empty path is Today', () => {
    expect(tabOf('')).toBe('today')
    expect(tabOf('/')).toBe('today')
  })
})

describe('onWorkout', () => {
  it('is true on the guided workout only', () => {
    expect(onWorkout('/system/gym/workout')).toBe(true)
    expect(onWorkout('/system/gym/workout/')).toBe(true)
    expect(onWorkout('/system/gym')).toBe(false)
    expect(onWorkout('/today')).toBe(false)
  })
})

describe('go', () => {
  it('opens a legacy view by id', () => {
    go('verdicts')
    expect(navigate).toHaveBeenCalledWith('/system/know/claims')
    go('you')
    expect(navigate).toHaveBeenLastCalledWith('/system')
    go('week')
    expect(navigate).toHaveBeenLastCalledWith('/mentor/week')
    go('gym')
    expect(navigate).toHaveBeenLastCalledWith('/system/gym')
    go('protocol')
    expect(navigate).toHaveBeenLastCalledWith('/system/know')
    go('know')
    expect(navigate).toHaveBeenLastCalledWith('/system/know/claims')
  })
  it('opens the new pages by id', () => {
    go('mentor')
    expect(navigate).toHaveBeenLastCalledWith('/mentor')
    go('profile')
    expect(navigate).toHaveBeenLastCalledWith('/mentor/profile')
    go('workout')
    expect(navigate).toHaveBeenLastCalledWith('/system/gym/workout')
  })
  it('treats any other id as an area', () => {
    go('sleep')
    expect(navigate).toHaveBeenCalledWith('/area/sleep')
  })
  it('remembers the arrival target once', () => {
    go('today', 'say')
    expect(takeArrive()).toBe('say')
    expect(takeArrive()).toBe(null)
  })
  it('sends lift, lift-log and program targets to the gym', () => {
    go('train', 'k-squat')
    expect(navigate).toHaveBeenLastCalledWith('/system/gym')
    expect(ui.liftEdit).toBe(true)
    expect(takeArrive()).toBe('k-squat')
    go('train', 'lifts')
    expect(navigate).toHaveBeenLastCalledWith('/system/gym')
    go('train', 'program')
    expect(navigate).toHaveBeenLastCalledWith('/system/gym')
    go('train', 'steps')
    expect(navigate).toHaveBeenLastCalledWith('/area/train')
  })
  it('nav() passes a path straight through', () => {
    nav('/settings')
    expect(navigate).toHaveBeenCalledWith('/settings')
  })
})
