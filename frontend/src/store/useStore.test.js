import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// No browser here: an in-memory localStorage, and the network replaced by a scripted api().
const mem = new Map()
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)) },
  removeItem: k => { mem.delete(k) },
}
const api = vi.fn()
vi.mock('../lib/api.js', () => ({ api: (...a) => api(...a) }))

const peak = await import('../peak/store.js')
const { useStore } = await import('./useStore.js')
const { useUI } = await import('./useUI.js')

const puts = () => api.mock.calls.filter(c => c[0] === '/api/data' && c[1]?.method === 'PUT')
const sentState = () => JSON.parse(puts().at(-1)[1].body).state
const serve = remote => api.mockImplementation(async (path, opts) => (path === '/api/data' && !opts ? { state: remote } : { ok: true }))
const local = over => peak.replaceState({ ...peak.fresh(), ...over })

beforeEach(() => {
  mem.clear()
  api.mockReset()
  peak.resetState()
  useStore.getState().setUser({ name: 'Sam' })
})
afterEach(() => { vi.useRealTimers() })

describe('pullState', () => {
  it('takes the server copy when it is newer', async () => {
    local({ setup: true, updated: 100, goal: 'local' })
    serve({ ...peak.fresh(), setup: true, updated: 200, goal: 'server' })
    await useStore.getState().pullState()
    expect(peak.state.goal).toBe('server')
    expect(peak.state.updated).toBe(200)
    expect(puts()).toHaveLength(0)
  })

  it('pushes when the local copy is newer', async () => {
    local({ setup: true, updated: 300, goal: 'local' })
    serve({ ...peak.fresh(), setup: true, updated: 200, goal: 'server' })
    await useStore.getState().pullState()
    expect(peak.state.goal).toBe('local')
    expect(sentState().goal).toBe('local')
  })

  it('never overwrites unsynced local changes', async () => {
    local({ setup: true, updated: 100, goal: 'local' })
    mem.set('peak_dirty', '1')
    serve({ ...peak.fresh(), setup: true, updated: 200, goal: 'server' })
    await useStore.getState().pullState()
    expect(peak.state.goal).toBe('local')
    expect(sentState().goal).toBe('local')
    expect(mem.has('peak_dirty')).toBe(false)
  })

  it('a device that was never set up takes the server copy, whatever the stamps say', async () => {
    local({ updated: 900 })
    serve({ ...peak.fresh(), setup: true, updated: 200, goal: 'server' })
    await useStore.getState().pullState()
    expect(peak.state.goal).toBe('server')
    expect(puts()).toHaveLength(0)
  })

  it('does nothing when both copies carry the same stamp', async () => {
    local({ setup: true, updated: 200, goal: 'same' })
    serve({ ...peak.fresh(), setup: true, updated: 200, goal: 'same' })
    await useStore.getState().pullState()
    expect(puts()).toHaveLength(0)
  })

  it('seeds an empty profile from a set-up device', async () => {
    local({ setup: true, updated: 50, goal: 'local' })
    serve(null)
    await useStore.getState().pullState()
    expect(sentState().goal).toBe('local')
  })

  it('keeps local when the server cannot be reached', async () => {
    local({ setup: true, updated: 50, goal: 'local' })
    api.mockRejectedValue(new Error('offline'))
    await useStore.getState().pullState()
    expect(peak.state.goal).toBe('local')
  })
})

describe('push on save', () => {
  it('debounces saves into one PUT', async () => {
    vi.useFakeTimers()
    serve(null)
    peak.state.goal = 'a'; peak.save()
    peak.state.goal = 'b'; peak.save()
    expect(puts()).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1500)
    expect(puts()).toHaveLength(1)
    expect(sentState().goal).toBe('b')
  })

  it('does not push for a guest', async () => {
    vi.useFakeTimers()
    useStore.getState().setUser(null)
    serve(null)
    peak.save()
    await vi.advanceTimersByTimeAsync(5000)
    expect(api).not.toHaveBeenCalled()
  })

  it('marks the state dirty when the push fails', async () => {
    api.mockRejectedValue(new Error('offline'))
    await useStore.getState().pushState()
    expect(mem.get('peak_dirty')).toBe('1')
  })
})

describe('session', () => {
  it('signing out wipes the local copy and the session keys', async () => {
    local({ setup: true, updated: 50, goal: 'mine' })
    serve(null)
    await useStore.getState().signOut()
    expect(useStore.getState().user).toBe(null)
    expect(peak.state.setup).toBe(false)
    expect(peak.state.goal).toBe('')
    expect(mem.has('peak_user')).toBe(false)
    expect(api).toHaveBeenCalledWith('/api/logout', expect.anything())
  })

  it('sign out everywhere keeps everything when the server refuses', async () => {
    local({ setup: true, updated: 50, goal: 'mine' })
    api.mockImplementation(async path => { if (path === '/api/logout/all') throw new Error('offline'); return { ok: true } })
    await expect(useStore.getState().signOutAll()).rejects.toThrow('offline')
    expect(useStore.getState().user).toEqual({ name: 'Sam' })
    expect(peak.state.goal).toBe('mine')
  })

  it('guest mode is a flag that signing in clears', () => {
    useStore.getState().setUser(null)
    useStore.getState().setGuest(true)
    expect(useStore.getState().isGuest()).toBe(true)
    useStore.getState().setUser({ name: 'Sam' })
    expect(useStore.getState().isGuest()).toBe(false)
  })

  it('routes the engine toast, undo included, to the UI store', () => {
    const undo = vi.fn()
    peak.toast('Moved', { undo })
    expect(useUI.getState().toastMsg).toBe('Moved')
    expect(useUI.getState().toastUndo).toBe(undo)
    useUI.getState().hideToast()
    expect(useUI.getState().toastOn).toBe(false)
  })
})
