import { Component } from 'react'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'

/**
 * Last line of defence: one bad render would otherwise blank the whole app, and since the
 * state that caused it is persisted, do it again on every reload.
 *
 * Sits inside #app so the tab bar stays usable; the shell keys this subtree on the route,
 * so switching tabs re-mounts it and clears the error by itself.
 */
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(err) { console.error('Peak System render error:', err) }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="narrow">
        <div className="empty" style={{ marginTop: '18vh' }} role="alert">
          <div className="ico"><Icon name="info" /></div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Something went wrong</div>
          This screen could not be drawn. Your data is safe on this device.
        </div>
        <Button variant="primary" icon="reset" onClick={() => location.reload()}>Reload Peak System</Button>
      </div>
    )
  }
}
