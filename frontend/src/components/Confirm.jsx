import { Button } from './ui.jsx'

// Themed replacement for window.confirm; opened through confirmSheet() in store/useUI.js.
export default function ConfirmDialog({ title, message, confirmText, cancelText, danger, onConfirm, close }) {
  return (
    <div role="alertdialog" aria-label={title || undefined} style={{ textAlign: 'center', padding: '4px 0' }}>
      {title && <h3 style={{ marginBottom: 8 }}>{title}</h3>}
      <div className="muted" style={{ marginBottom: 18, lineHeight: 1.5 }}>{message}</div>
      <Button variant={danger ? 'danger' : 'primary'} onClick={() => { close(); onConfirm && onConfirm() }}>{confirmText || 'Confirm'}</Button>
      <div style={{ height: 8 }} />
      <Button variant="ghost" className="dim" onClick={close}>{cancelText || 'Cancel'}</Button>
    </div>
  )
}
