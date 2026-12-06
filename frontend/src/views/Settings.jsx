import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePeak, save, exportState, replaceState, resetState } from '../peak/store.js'
import { actProfile } from '../peak/char.js'
import { engineHomeModel, stop } from '../peak/engine/commands.js'
import { useStore } from '../store/useStore.js'
import { useUI, confirmSheet } from '../store/useUI.js'
import { ACCENTS, todayISO } from '../lib/format.js'
import { downloadText } from '../lib/plan-share.js'
import { ROUTES } from '../lib/nav.js'
import { webauthnOK } from '../lib/api.js'
import { registerSheet, signInWithPasskey } from './Login.jsx'
import Header from '../components/Header.jsx'
import { Section, Row, Switch, Segmented, NumberField } from '../components/ui.jsx'
import '../styles/data.css'

// The import and share sheets and the printable plan load when they are asked for: the importer
// carries the exercise dataset (888 KB), and none of the three belongs in the first chunk.
const loadImport = () => import('../components/peak/data/ImportSheet.jsx')
const loadShare = () => import('../components/peak/data/ShareSheet.jsx')
const PlanPrint = lazy(() => import('./PlanPrint.jsx'))

const toast = msg => useUI.getState().toast(msg)
const TIME = /^\d\d:\d\d$/

// A number that is only written to the profile once it is a plausible value: the field
// keeps its own draft while typing ("7" on the way to "72" is not a weight) and commits
// when focus leaves it, as the setup form does on submit.
function ProfileNumber({ label, unit, value, min, max, decimal, onCommit }) {
  const [v, setV] = useState(value)
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setV(value) }     // changed elsewhere (sync, import)
  const commit = () => {
    if (v === value) return
    if (v >= min && v <= max) onCommit(v)
    else { setV(value); toast(`${label} must be between ${min} and ${max} ${unit}`) }
  }
  return (
    <span className="row" style={{ gap: 6 }} onBlur={commit}>
      <NumberField className="timef" style={{ width: 76, textAlign: 'right' }} aria-label={`${label}, ${unit}`}
        value={v} decimal={decimal} onChange={setV} />
      <span className="muted">{unit}</span>
    </span>
  )
}

export default function Settings() {
  const state = usePeak()
  const navigate = useNavigate()
  const { user, config, signOut, signOutAll } = useStore()
  const fileRef = useRef(null)
  const loading = useRef(false)
  const [printing, setPrinting] = useState(false)
  const closePrint = useCallback(() => setPrinting(false), [])
  const p = state.profile
  const prefs = state.prefs || {}

  // weight, height and the two times: with a live definition these are engine commands (peak/char.js)
  const setProfile = (k, v) => { actProfile({ [k]: v }) }
  const setPref = (k, v) => { state.prefs = { ...state.prefs, [k]: v }; save() }
  const setTime = k => e => { if (TIME.test(e.target.value)) setProfile(k, e.target.value) }

  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(ROUTES.today))

  const doExport = () => downloadText(`peak-system-backup-${todayISO()}.json`, JSON.stringify(exportState(), null, 2))

  // open a lazily loaded sheet; a second tap while it loads does nothing
  const openLazy = (load, run) => {
    if (loading.current) return
    loading.current = true
    load().then(run)
      .catch(() => toast('Could not load that. Check your connection and try again'))
      .finally(() => { loading.current = false })
  }
  const openImport = () => openLazy(loadImport, m => m.openImportSheet())
  const openShare = () => openLazy(loadShare, m => m.openShareSheet({ onPrint: () => setPrinting(true) }))

  const doImport = async e => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''     // so picking the same file again fires a change
    if (!file) return
    let parsed = null
    try { parsed = JSON.parse(await file.text()) } catch { /* reported below */ }
    if (parsed && parsed.kind === 'peak-plan') { toast('That is a shared plan. Open Share your plan, then Import a plan'); return }
    const ok = parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
      (typeof parsed.profile === 'object' || typeof parsed.log === 'object' || Array.isArray(parsed.areas) || Array.isArray(parsed.focus))
    if (!ok) { toast('That file is not a Peak System backup'); return }
    confirmSheet({
      title: 'Restore this backup?',
      message: 'It replaces everything Peak System holds on this device' + (user ? ' and in your profile' : '') + '. This cannot be undone.',
      confirmText: 'Restore backup',
      danger: true,
      // save() stamps the restored state as the newest, so it also wins the next sync
      onConfirm: () => { replaceState(parsed); save(); toast('Backup restored') },
    })
  }

  const doReset = () => confirmSheet({
    title: 'Reset everything?',
    message: 'Deletes your setup, logs, lifts and plans on this device' + (user ? ' and in your profile' : '') + '. This cannot be undone.',
    confirmText: 'Reset everything',
    danger: true,
    onConfirm: () => { resetState(); save(); toast('Everything was reset'); navigate(ROUTES.today) },
  })

  // the engine: its state in one line, and the way to stop following a plan
  const eng = engineHomeModel()
  const doStop = () => confirmSheet({
    title: eng.status === 'live' ? 'Stop the engine?' : 'Drop the plan being rehearsed?',
    message: eng.status === 'live'
      ? 'Today goes back to its fixed day and the plan’s calorie, protein and step targets are dropped. Your bedtime, training days, rules, areas and program stay as the plan last set them, and you edit them directly again. Nothing you logged is lost; your answers and the history of changes stay, and you can build a plan again from the Mentor.'
      : 'The plan that was built is dropped. Nothing in the app was following it yet, nothing you logged is lost, and your answers stay.',
    confirmText: eng.status === 'live' ? 'Stop the engine' : 'Drop the plan',
    danger: true,
    onConfirm: () => { stop(); toast('The engine is stopped. Your settings are yours to edit directly again') },
  })

  const doSignOut = () => confirmSheet({
    title: 'Sign out?',
    message: 'Your data stays in your profile. The copy on this device is removed.',
    confirmText: 'Sign out',
    onConfirm: () => { signOut() },
  })
  const doSignOutAll = () => confirmSheet({
    title: 'Sign out everywhere?',
    message: 'Ends every session of this profile, on every device. Your passkeys keep working.',
    confirmText: 'Sign out everywhere',
    danger: true,
    onConfirm: async () => {
      try { await signOutAll() } catch (err) { toast(err.message || 'Could not reach the server. Nothing was changed') }
    },
  })

  const ai = !config
    ? { title: 'Server not reachable', subtitle: 'AI features use the built-in fallbacks' }
    : !config.ai
      ? { title: 'No Claude key on this server', subtitle: 'AI features use the built-in fallbacks' }
      : user
        ? { title: 'Claude is connected' }
        : { title: 'Claude is connected', subtitle: 'Sign in to use it. Without an account AI features use the built-in fallbacks' }

  return <>
    <Header title="Settings" onBack={back} gear={false} />

    <Section title="Profile" footer="Targets and clock times across the app are worked out from these.">
      <Row icon="scale" iconTint="var(--blue)" title="Weight">
        <ProfileNumber label="Weight" unit="kg" value={+p.kg || 70} min={40} max={200} decimal onCommit={v => setProfile('kg', v)} />
      </Row>
      <Row icon="arrowUp" iconTint="var(--teal)" title="Height">
        <ProfileNumber label="Height" unit="cm" value={+p.cm || 180} min={140} max={220} decimal={false} onCommit={v => setProfile('cm', v)} />
      </Row>
      <Row icon="moon" iconTint="var(--indigo)" title="Usual bedtime">
        <input type="time" className="timef" aria-label="Usual bedtime" value={p.bed || '23:00'} onChange={setTime('bed')} />
      </Row>
      <Row icon="sun" iconTint="var(--orange)" title="Usual wake time">
        <input type="time" className="timef" aria-label="Usual wake time" value={p.wake || '07:00'} onChange={setTime('wake')} />
      </Row>
    </Section>

    <Section title="Appearance" footer={user ? 'Synced with your profile.' : undefined}>
      <Row icon="moon" iconTint="var(--indigo)" title="Theme">
        <Segmented className="seg-inline"
          options={[{ value: 'dark', icon: 'moon', label: 'Dark' }, { value: 'light', icon: 'sun', label: 'Light' }]}
          value={prefs.theme === 'light' ? 'light' : 'dark'} onChange={v => setPref('theme', v)} />
      </Row>
      <Row icon="figureStrength" iconTint="var(--teal)" title="Body diagram">
        <Segmented className="seg-inline"
          options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]}
          value={prefs.body === 'female' ? 'female' : 'male'} onChange={v => setPref('body', v)} />
      </Row>
      <div className="lrow" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12, paddingTop: 13, paddingBottom: 14 }}>
        <span className="lrow-t" id="accent-l">Accent colour</span>
        <div className="swatches" role="group" aria-labelledby="accent-l">
          {Object.entries(ACCENTS).map(([k, c]) => (
            <button key={k} className={'swatch' + ((ACCENTS[prefs.accent] ? prefs.accent : 'lime') === k ? ' on' : '')}
              style={{ background: c }} aria-label={k} aria-pressed={prefs.accent === k} onClick={() => setPref('accent', k)} />
          ))}
        </div>
      </div>
      <Row icon="bell" iconTint="var(--orange)" title="Timer sounds" subtitle="Beeps when a rest or a timed set ends">
        <Switch checked={prefs.sound !== false} onChange={v => setPref('sound', v)} />
      </Row>
    </Section>

    <Section title="Account" footer={user ? undefined : 'Without an account everything stays on this device and the AI features are off. A profile syncs your data to this server.'}>
      {user ? <>
        <Row icon="personCircle" iconTint="var(--acc)" title={user.name} subtitle="Signed in with a passkey" />
        <Row icon="signOut" iconTint="var(--grey)" title="Sign out" accessory="chevron" onClick={doSignOut} />
        <Row icon="lock" iconTint="var(--red)" title="Sign out everywhere" danger onClick={doSignOutAll} />
      </> : webauthnOK() ? <>
        <Row icon="sparkles" iconTint="var(--acc)" title="Create a profile" subtitle="Keeps what is on this device" accessory="chevron" onClick={registerSheet} />
        <Row icon="person" iconTint="var(--blue)" title="Sign in with passkey" accessory="chevron" onClick={signInWithPasskey} />
      </> : (
        <Row icon="info" iconTint="var(--grey)" title="No passkeys in this browser" subtitle="Profiles need a browser that supports them" />
      )}
    </Section>

    <Section title="Engine" footer={eng.status === 'live' ? 'While a plan runs, changes to the profile above are recorded in your Mentor’s history.' : 'With no plan running the app behaves as it always has.'}>
      <Row icon="chartLine" iconTint={eng.status === 'live' ? 'var(--acc)' : 'var(--grey)'} title="Status"
        subtitle={eng.status === 'live' ? `Following your plan for ${eng.live.days} ${eng.live.days === 1 ? 'day' : 'days'}` : eng.status === 'rehearsal' ? 'A plan is being rehearsed. Nothing follows it yet' : 'No plan. The app runs on its defaults'}
        value={eng.statusTxt} />
      <Row icon="sparkles" iconTint="var(--purple)" title="Open your Mentor" subtitle="Your answers, your plan and every change to it" accessory="chevron" onClick={() => navigate(ROUTES.mentor)} />
      {eng.status !== 'default' && (
        <Row icon="xmark" iconTint="var(--red)" title="Stop the engine" subtitle={eng.status === 'live' ? 'Back to the defaults. Nothing logged is lost' : 'Drop the plan being rehearsed'} danger onClick={doStop} />
      )}
    </Section>

    <Section title="Assistant">
      <Row icon="sparkles" iconTint={config?.ai ? 'var(--purple)' : 'var(--grey)'} title={ai.title} subtitle={ai.subtitle} />
    </Section>

    <Section title="Data" footer="A backup holds everything, for you. A shared plan holds what you intend to do and nothing you logged or measured, for someone else.">
      <Row icon="download" iconTint="var(--blue)" title="Back up everything" subtitle="The full JSON file, for yourself" accessory="chevron" onClick={doExport} />
      <Row icon="upload" iconTint="var(--blue)" title="Restore a backup" subtitle="Replaces what is here" accessory="chevron" onClick={() => fileRef.current.click()} />
      <Row icon="link" iconTint="var(--acc)" title="Share your plan" subtitle="A file or a printed page. No personal data" accessory="chevron" onClick={openShare} />
      <Row icon="shuffle" iconTint="var(--teal)" title="Import training history" subtitle="FitNotes, Strong, Hevy, Apple Health" accessory="chevron" onClick={openImport} />
      <Row icon="trash" iconTint="var(--red)" title="Reset everything" danger onClick={doReset} />
    </Section>
    <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={doImport} aria-label="Backup file" />

    <p className="da-about">
      Peak System is free software (AGPL-3.0), built
      on <a href="https://github.com/DuarteSantos8/openGym" target="_blank" rel="noopener noreferrer">openGym</a>
      {' · '}<a href="https://github.com/Erfan-m7/peak-system" target="_blank" rel="noopener noreferrer">Source</a><br />
      exercise data: hasaneyldrm/exercises-dataset
    </p>

    {printing && <Suspense fallback={null}><PlanPrint onClose={closePrint} /></Suspense>}
  </>
}
