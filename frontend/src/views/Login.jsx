import { useState, useRef, useEffect } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { state } from '../peak/store.js'
import { webauthnOK, passkeyLogin, passkeyRegister, BIO } from '../lib/api.js'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'

const toast = msg => useUI.getState().toast(msg)
// The passkey prompt was dismissed: not an error worth a message.
const cancelled = e => e.name === 'NotAllowedError' || e.name === 'AbortError'

export function RegisterSheet({ close }) {
  const { setUser, pushState, pullState } = useStore()
  const inviteOnly = useStore(s => !!s.config?.inviteOnly)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const ref = useRef(null)
  useEffect(() => { setTimeout(() => ref.current?.focus(), 250) }, [])
  const submit = async e => {
    e.preventDefault()
    const n = name.trim()
    if (!n) { toast('Enter a name'); return }
    if (inviteOnly && !code.trim()) { toast('An invite code is required'); return }
    try {
      const u = await passkeyRegister(n, code.trim())
      setUser(u); close()
      // Whatever was set up on this device as a guest becomes the new profile's data.
      if (state.setup) { await pushState(); toast('Profile created. Data from this device moved into it') }
      else { await pullState(); toast(`Welcome, ${u.name}`) }
    } catch (err) { if (!cancelled(err)) toast(err.message || 'Registration failed') }
  }
  return (
    <form onSubmit={submit}>
      <h3>Create your profile</h3>
      <div className="muted small" style={{ marginBottom: 14 }}>Pick a name, then confirm with {BIO}. The passkey is saved in your device, no password needed.</div>
      <input ref={ref} className="input" placeholder="Your name" aria-label="Your name" maxLength={40} autoComplete="username webauthn" value={name} onChange={e => setName(e.target.value)} />
      {inviteOnly && <>
        <div style={{ height: 10 }} />
        <input className="input" placeholder="Invite code" aria-label="Invite code" maxLength={40} autoComplete="off" value={code}
          onChange={e => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.14em', fontWeight: 600, textAlign: 'center' }} />
        <div className="dim small" style={{ marginTop: 6 }}>This server is invite-only. Enter the code you were given.</div>
      </>}
      <div style={{ height: 12 }} />
      <Button variant="primary" type="submit">Create passkey</Button>
    </form>
  )
}

export const registerSheet = () => useUI.getState().openSheet(close => <RegisterSheet close={close} />)

export async function signInWithPasskey() {
  const { setUser, pullState } = useStore.getState()
  try {
    const u = await passkeyLogin()
    setUser(u)
    await pullState()
    toast(`Welcome back, ${u.name}`)
  } catch (e) { if (!cancelled(e)) toast(e.message || 'Sign-in failed') }
}

export default function Login() {
  const setGuest = useStore(s => s.setGuest)
  const wrap = { display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '78vh', textAlign: 'center' }
  return (
    <div className="narrow" style={wrap}>
      <div style={{ fontSize: 54, display: 'flex', justifyContent: 'center', color: 'var(--acc-text)' }}><Icon name="network" /></div>
      <h1 style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-.028em', margin: '10px 0 4px' }}>Peak System</h1>
      <div className="muted" style={{ marginBottom: 34 }}>Sleep, training, food, focus and mood, run as one system.</div>
      {webauthnOK() ? <>
        <Button variant="primary" icon="person" onClick={signInWithPasskey}>Sign in with passkey</Button>
        <div style={{ height: 10 }} />
        <Button icon="sparkles" onClick={registerSheet}>Create new profile</Button>
        <div style={{ height: 10 }} />
      </> : <div className="card small muted" style={{ textAlign: 'left' }}>This browser doesn&apos;t support passkeys. You can still use Peak System on this device.</div>}
      <Button variant="ghost" className="dim" onClick={() => setGuest(true)}>Continue without an account</Button>
      <div className="dim small" style={{ marginTop: 26, lineHeight: 1.5 }}>
        Passkeys use {BIO}, no passwords.<br />
        Without an account everything stays on this device and the AI features are off.
      </div>
    </div>
  )
}
