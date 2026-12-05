import { useUI } from '../store/useUI.js'

// Always mounted so the live region exists before its text changes; an undo toast adds
// one real button and stays up longer (the timing lives in useUI.toast).
export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const on = useUI(s => s.toastOn)
  const undo = useUI(s => s.toastUndo)
  const hide = useUI(s => s.hideToast)
  return (
    <div id="toast" role="status" aria-live="polite" className={(on ? 'show' : '') + (on && undo ? ' u' : '')}>
      <span>{msg}</span>
      {undo && <button type="button" className="tbtn" onClick={() => { hide(); undo() }}>Undo</button>}
    </div>
  )
}
