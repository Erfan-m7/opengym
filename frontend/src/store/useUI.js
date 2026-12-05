import { createElement } from 'react'
import { create } from 'zustand'
import { uid } from '../lib/format.js'
import ConfirmDialog from '../components/Confirm.jsx'

let toastTm = null
const TOAST_MS = 2400
const UNDO_MS = 8000

export const useUI = create((set, get) => ({
  sheets: [],          // { id, render:(close)=>JSX, kind:'sheet'|'center', locked }
  toastMsg: '',
  toastOn: false,
  toastUndo: null,     // () => void while an undo toast is up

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
}))

export const confirmSheet = opts => useUI.getState().confirmSheet(opts)
