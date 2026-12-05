import { createElement } from 'react'
import { create } from 'zustand'
import { uid } from '../lib/format.js'
import { beep, vibrate } from '../lib/sound.js'
import { state } from '../peak/store.js'
import ConfirmDialog from '../components/Confirm.jsx'

// Timer beeps follow the profile's sound preference; on unless switched off.
const soundOn = () => (state.prefs || {}).sound !== false

let toastTm = null
let timerInt = null
let timerTick = null
let workInt = null
let workTick = null
let workDone = null
const TOAST_MS = 2400
const UNDO_MS = 8000

export const useUI = create((set, get) => ({
  sheets: [],          // { id, render:(close)=>JSX, kind:'sheet'|'center', locked }
  toastMsg: '',
  toastOn: false,
  toastUndo: null,     // () => void while an undo toast is up
  timer: null,         // rest countdown between sets — { left, total, endsAt }
  work: null,          // work countdown DURING a timed set — { left, total, endsAt, label }

  openSheet(render, { kind = 'sheet', locked = false } = {}) {
    const id = uid()
    set(s => ({ sheets: [...s.sheets, { id, render, kind, locked }] }))
    const close = () => get().closeSheet(id)
    return { id, close, lock: v => set(s => ({ sheets: s.sheets.map(x => x.id === id ? { ...x, locked: v } : x) })) }
  },
  closeSheet(id) { set(s => ({ sheets: s.sheets.filter(x => x.id !== id) })) },
  closeAll() { set({ sheets: [] }) },

  // Themed replacement for window.confirm, callback-based (no blocking).
  // opts: { title, message, confirmText, cancelText, danger, onConfirm }
  confirmSheet(opts) {
    return get().openSheet(close => createElement(ConfirmDialog, { ...opts, close }), { kind: 'center' })
  },

  // toast(msg) shows for 2.4 s. toast(msg, { undo }) adds an Undo button and stays 8 s;
  // while the pointer or keyboard focus is on it the countdown waits, so the button
  // cannot vanish from under someone reaching for it.
  toast(msg, opts) {
    const undo = opts && typeof opts.undo === 'function' ? opts.undo : null
    set({ toastMsg: String(msg ?? ''), toastOn: true, toastUndo: undo })
    clearTimeout(toastTm)
    const tick = () => {
      const el = typeof document !== 'undefined' && document.getElementById('toast')
      if (el && get().toastUndo && (el.matches(':hover') || el.contains(document.activeElement))) {
        toastTm = setTimeout(tick, 1000)
        return
      }
      get().hideToast()
    }
    toastTm = setTimeout(tick, undo ? UNDO_MS : TOAST_MS)
  },
  // The text stays in place while the pill fades out; only the undo action is dropped.
  hideToast() {
    clearTimeout(toastTm)
    set({ toastOn: false, toastUndo: null })
  },

  startRest(sec) {
    get().stopRest()
    const endsAt = Date.now() + sec * 1000
    set({ timer: { left: sec, total: sec, endsAt } })
    timerTick = () => {
      const tm = get().timer
      if (!tm) return
      const left = Math.max(0, Math.round((tm.endsAt - Date.now()) / 1000))
      if (left === tm.left) return
      const snd = soundOn()
      if (left <= 0) {
        beep(snd, 880, 0.15); beep(snd, 880, 0.15, 0.25); beep(snd, 1320, 0.4, 0.5)
        vibrate([200, 100, 200]); get().toast('Rest over — next set!'); get().stopRest(); return
      }
      if (left <= 3) beep(snd, 660, 0.1)
      set({ timer: { ...tm, left } })
    }
    timerInt = setInterval(timerTick, 1000)
    document.addEventListener('visibilitychange', timerTick)
  },
  addRest(sec) {
    const tm = get().timer
    if (!tm) return
    const left = tm.left + sec
    // taking off more than is left means "I'm ready now" — same as skipping, and it keeps a
    // negative duration out of the progress bar
    if (left <= 0) { get().stopRest(); return }
    set({ timer: { ...tm, left, total: tm.total + sec, endsAt: tm.endsAt + sec * 1000 } })
  },
  stopRest() {
    if (timerInt) clearInterval(timerInt); timerInt = null
    if (timerTick) document.removeEventListener('visibilitychange', timerTick); timerTick = null
    set({ timer: null })
  },

  /* ---- work timer ----
     Times the set itself, not the recovery after it. Kept separate from the rest timer on
     purpose: the two mean opposite things and must never run together.
     `onDone(elapsedSec)` is called both when the countdown reaches zero and on an early
     finish; the elapsed time is what actually gets logged, so stopping at 0:38 of a 0:45
     hold records 0:38 rather than crediting the full target. */
  startWork(sec, label, onDone) {
    get().stopWork()
    get().stopRest()
    const total = Math.max(1, Math.round(sec) || 1)
    const endsAt = Date.now() + total * 1000
    workDone = onDone
    set({ work: { left: total, total, endsAt, label } })
    workTick = () => {
      const wk = get().work
      if (!wk) return
      const left = Math.max(0, Math.round((wk.endsAt - Date.now()) / 1000))
      if (left === wk.left) return
      const snd = soundOn()
      if (left <= 0) {
        beep(snd, 880, 0.15); beep(snd, 880, 0.15, 0.25); beep(snd, 1320, 0.4, 0.5)
        vibrate([200, 100, 200])
        const done = workDone
        get().stopWork()
        if (done) done(wk.total)
        return
      }
      if (left <= 3) beep(snd, 660, 0.1)
      set({ work: { ...wk, left } })
    }
    workInt = setInterval(workTick, 1000)
    document.addEventListener('visibilitychange', workTick)
  },
  // Ended the hold early — log what was actually held.
  finishWorkEarly() {
    const wk = get().work
    if (!wk) return
    const elapsed = Math.max(1, wk.total - wk.left)
    const done = workDone
    vibrate(30)
    get().stopWork()
    if (done) done(elapsed)
  },
  // Abandon without logging anything.
  stopWork() {
    if (workInt) clearInterval(workInt); workInt = null
    if (workTick) document.removeEventListener('visibilitychange', workTick); workTick = null
    workDone = null
    set({ work: null })
  },
}))

export const confirmSheet = opts => useUI.getState().confirmSheet(opts)
