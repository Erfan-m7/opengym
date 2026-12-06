import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ui } from '../peak/store.js'
import { ROUTES, go, nav, routeId, setNav, takeArrive } from './nav.js'

const navigate = vi.fn()
beforeEach(() => { navigate.mockClear(); setNav(navigate); takeArrive(); delete ui.liftEdit })

describe('routeId', () => {
  it('maps every route to its legacy view id', () => {
    expect(routeId('/today')).toBe('today')
    expect(routeId('/gym')).toBe('gym')
    expect(routeId('/gym/workout')).toBe('gym')
    expect(routeId('/system/simulate')).toBe('simulate')
    expect(routeId('/system/character')).toBe('character')
    expect(routeId('/system/areas')).toBe('areas')
    expect(routeId('/know')).toBe('protocol')
    expect(routeId('/know/claims')).toBe('verdicts')
    expect(routeId('/settings')).toBe('settings')
  })
  it('gives the area id for an area page', () => {
    expect(routeId('/area/sleep')).toBe('sleep')
    expect(routeId('/area/limits/')).toBe('limits')
  })
  it('falls back to today', () => {
    expect(routeId('/')).toBe('today')
    expect(routeId('/nope')).toBe('today')
  })
  it('round-trips every route the table knows', () => {
    for (const path of Object.values(ROUTES)) expect(ROUTES[routeId(path)]).toBe(path)
  })
})

describe('go', () => {
  it('opens a legacy view by id', () => {
    go('verdicts')
    expect(navigate).toHaveBeenCalledWith('/know/claims')
    go('you')
    expect(navigate).toHaveBeenLastCalledWith('/system')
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
    expect(navigate).toHaveBeenLastCalledWith('/gym')
    expect(ui.liftEdit).toBe(true)
    expect(takeArrive()).toBe('k-squat')
    go('train', 'lifts')
    expect(navigate).toHaveBeenLastCalledWith('/gym')
    go('train', 'program')
    expect(navigate).toHaveBeenLastCalledWith('/gym')
    go('train', 'steps')
    expect(navigate).toHaveBeenLastCalledWith('/area/train')
  })
  it('nav() passes a path straight through', () => {
    nav('/settings')
    expect(navigate).toHaveBeenCalledWith('/settings')
  })
})
