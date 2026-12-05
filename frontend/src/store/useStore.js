// Session + sync. Who is signed in, what this server can do, and keeping the server's copy
// of the Peak state in step with the local one. The state itself lives in the engine
// (peak/store.js); this module only moves it.
import { create } from 'zustand'
import { api } from '../lib/api.js'
import { state, exportState, replaceState, resetState, onSave, setToast } from '../peak/store.js'
import { useUI } from './useUI.js'

const USER = 'peak_user'
const GUEST = 'peak_guest'
const DIRTY = 'peak_dirty'     // set when a push failed: local holds changes the server has not seen
const PUSH_DELAY = 1500

const readUser = () => { try { return JSON.parse(localStorage.getItem(USER)) || null } catch { return null } }
const isDirty = () => localStorage.getItem(DIRTY) === '1'

// The engine calls toast(msg, {undo}) without knowing about React.
setToast((msg, opts) => useUI.getState().toast(msg, opts))

export const useStore = create((set, get) => {
  let pushTm = null
  let pulling = false     // a pull is writing the server's copy in: that is not a local change

  onSave(() => {
    if (pulling || !get().user) return
    clearTimeout(pushTm)
    pushTm = setTimeout(() => { pushTm = null; get().pushState() }, PUSH_DELAY)
  })

  // A change made right before switching away or closing the tab must not be lost
  // mid-debounce: backgrounding is often the last thing that happens before the page dies.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden' || !pushTm) return
      clearTimeout(pushTm)
      pushTm = null
      get().pushState()
    })
  }

  // Everything a sign-out leaves behind on this device, whichever way it was triggered.
  const clearLocalSession = () => {
    clearTimeout(pushTm)
    pushTm = null
    get().setUser(null)
    localStorage.removeItem(GUEST)
    localStorage.removeItem(DIRTY)
    resetState()
  }

  return {
    user: readUser(),
    ready: false,
    // GET /api/config: { name, inviteOnly, ai }. null until boot() has asked (or when offline).
    config: null,

    isGuest: () => localStorage.getItem(GUEST) === '1',
    setGuest(v) {
      if (v) localStorage.setItem(GUEST, '1')
      else localStorage.removeItem(GUEST)
      set({})     // isGuest() reads localStorage; this makes subscribers look again
    },

    setUser(u) {
      if (u) { localStorage.setItem(USER, JSON.stringify(u)); localStorage.removeItem(GUEST) }
      else localStorage.removeItem(USER)
      set({ user: u || null })
    },

    // Never throws: offline or a server error leaves the dirty flag for the next pull.
    async pushState() {
      if (!get().user) return
      clearTimeout(pushTm)
      pushTm = null
      try {
        await api('/api/data', { method: 'PUT', body: JSON.stringify({ state: exportState() }) })
        localStorage.removeItem(DIRTY)
      } catch { localStorage.setItem(DIRTY, '1') }
    },

    // Newest wins, by the state's own `updated` stamp. Unsynced local changes are never
    // overwritten; a device that was never set up always takes what the server has.
    async pullState() {
      try {
        const { state: remote } = await api('/api/data')
        const dirty = isDirty()
        const has = remote && typeof remote === 'object'
        const newer = has && (remote.updated || 0) > (state.updated || 0)
        const same = has && (remote.updated || 0) === (state.updated || 0)
        if (has && !dirty && (newer || !state.setup)) {
          pulling = true
          try { replaceState(remote) } finally { pulling = false }
        } else if ((state.setup || dirty) && !(same && !dirty)) {
          await get().pushState()
        }
      } catch { /* offline: keep local */ }
    },

    async signOut() {
      try { await get().pushState(); await api('/api/logout', { method: 'POST', body: '{}' }) } catch { /* signed out locally either way */ }
      clearLocalSession()
    },

    // "Sign out everywhere": the server ends every session this profile has, this browser's
    // included. Unlike signOut the request is NOT swallowed: if it fails, the sessions
    // elsewhere are all still valid, and wiping this device's copy would sign the user out
    // of the one place the request did not reach. The caller reports the error.
    async signOutAll() {
      await get().pushState()
      await api('/api/logout/all', { method: 'POST', body: '{}' })
      clearLocalSession()
    },

    // Ask the server what it can do and who we are, then pull.
    async boot() {
      try { set({ config: await api('/api/config') }) } catch { /* offline: assume nothing extra */ }
      try {
        const me = await api('/api/me')
        get().setUser(me.user)
        await get().pullState()
      } catch (e) {
        if (e.status === 401) get().setUser(null)
      }
      set({ ready: true })
    },
  }
})
