// "Your twin" on Simulate: a profile Claude builds from his own words, and free-text simulations
// run through it. Everything shown is twinSectionModel() (peak/twin.js); the handlers are its actions.
import { useEffect, useRef } from 'react'
import { usePeak } from '../../peak/store.js'
import {
  twinSectionModel, actTwinBuild, actTwinSim, actTwinStop, actTwinQ, actTwinEx, actTwinText,
  actTwinFiles, actTwinRebuild, actTwinCancel, actTwinForget
} from '../../peak/twin.js'
import { useUI } from '../../store/useUI.js'
import { Button, TextArea } from '../ui.jsx'
import { Horizon, SecHead } from './simulate/QuickModel.jsx'
import TwinResult from './simulate/TwinResult.jsx'
import '../../styles/simulate.css'

// A request to Claude in flight: the line is announced, and Stop aborts the request.
function Busy({ on, children }) {
  return (
    <div className="sm-busy" role="status">
      {on && <><span className="sm-spin" aria-hidden="true" /><span className="small">{children}</span></>}
    </div>
  )
}

function Build({ b, busy, focus }) {
  const file = useRef(null)
  const building = busy === 'build'
  return (
    <div className="card sm-twb">
      <p className="small">Your posts or notes, so simulations run on how you actually live.</p>
      <label className="sm-vh" htmlFor="twtext">Your text or posts</label>
      <TextArea
        id="twtext" rows={4} maxLength={40000}
        placeholder="Paste posts, captions or a few journal entries"
        value={b.text} onChange={e => actTwinText(e.target.value)}
      />
      <div className="sm-files">
        <Button variant="tinted" size="sm" icon="plus" onClick={() => file.current && file.current.click()}>Add files</Button>
        <input
          ref={file} type="file" id="twfile" multiple hidden accept={b.accept}
          onChange={e => {
            const files = [...e.target.files]
            e.target.value = ''   // so the same file can be picked again after Cancel
            focus('twbuild')      // once the files are read, as the prototype did
            actTwinFiles(files)
          }}
        />
        <span className="pk-tiny" aria-live="polite">{b.filesTxt}</span>
      </div>
      <p className="pk-tiny">Only the profile is saved, never your posts.</p>
      <Busy on={building}>{b.busyTxt}</Busy>
      {building
        ? <div className="sm-acts"><Button variant="tinted" size="sm" onClick={actTwinStop}>Stop</Button></div>
        : (
          <div className="sm-acts">
            <Button variant="primary" size="sm" id="twbuild" disabled={!!busy} onClick={actTwinBuild}>Build my twin</Button>
            {b.canCancel && <Button variant="ghost" size="sm" onClick={actTwinCancel}>Cancel</Button>}
          </div>
        )}
      {b.err && <p className="small sm-err" role="alert">{b.err}</p>}
    </div>
  )
}

function Profile({ p, focus }) {
  const forget = () => useUI.getState().confirmSheet({
    title: 'Forget my twin?',
    message: 'This deletes the profile and every simulation run through it. Your logs and plan stay.',
    confirmText: 'Forget my twin',
    danger: true,
    onConfirm: actTwinForget
  })
  return (
    <div className="card sm-twp">
      <p className="sm-sum">{p.summary}</p>
      {(p.chrono || p.stats || p.social) && (
        <div className="mchips">
          {p.chrono && <span className="mchip sm-kv"><b>{p.chrono.label}</b><i className={'sm-cf ' + p.chrono.confidence}>{p.chrono.confidence}</i></span>}
          {p.stats && <span className="mchip">{p.stats.late}</span>}
          {p.stats && <span className="mchip">{p.stats.peak}</span>}
          {p.social && <span className="mchip">{p.social}</span>}
        </div>
      )}
      <div className="sm-grid">
        {p.groups.map(g => (
          <div className="sm-grp" key={g.t}>
            <span className="sm-dl">{g.t}</span>
            <ul>
              {g.items.map((x, i) => (
                <li key={i}>
                  <span className="sm-it">
                    <span>{x.txt}</span>
                    {x.evidence && <span className="pk-tiny">{x.evidence}</span>}
                  </span>
                  <i className={'sm-cf ' + x.confidence}>{x.confidence}</i>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="pk-tiny">Overall confidence: {p.confidence}.</p>
      <div className="sm-acts">
        <Button variant="tinted" size="sm" onClick={() => { actTwinRebuild(); focus('twtext') }}>Rebuild with more</Button>
        <Button variant="ghost" size="sm" className="sm-forget" onClick={forget}>Forget my twin</Button>
      </div>
    </div>
  )
}

function Ask({ a, busy, focus }) {
  const running = busy === 'sim'
  return (
    <div className="card sm-twq">
      <label className="sm-dl" htmlFor="twq">Simulate anything for you</label>
      <TextArea
        id="twq" rows={2} maxLength={500}
        placeholder="e.g. Train every day for 30 days and quit drinking"
        value={a.q} onChange={e => actTwinQ(e.target.value)}
      />
      <div className="sm-chips" role="group" aria-label="Examples">
        {a.examples.map(x => (
          <button key={x} type="button" className="chip nocap" onClick={() => { actTwinEx(x); focus('twq') }}>{x}</button>
        ))}
      </div>
      <Horizon horizons={a.horizons} />
      <Busy on={running}>{a.busyTxt}</Busy>
      {running
        ? <div className="sm-acts"><Button variant="tinted" size="sm" onClick={actTwinStop}>Stop</Button></div>
        : (
          <div className="sm-acts">
            <Button variant="primary" size="sm" disabled={!!busy} onClick={actTwinSim}>Simulate for me</Button>
            <span className="pk-tiny">{a.hint}</span>
          </div>
        )}
      {a.err && <p className="small sm-err" role="alert">{a.err}</p>}
    </div>
  )
}

export function TwinSection() {
  usePeak()
  const m = twinSectionModel()

  // After an action that changes what is on the page, focus moves to the control the prototype
  // moved it to (the text box after "Rebuild with more", the question after an example chip).
  const want = useRef(null)
  const focus = id => { want.current = id }
  useEffect(() => {
    if (!want.current) return
    const el = document.getElementById(want.current)
    if (el && !el.disabled) { el.focus(); want.current = null }
  })

  return (
    <section className="sect sm-sec sm-twin" id="twin">
      <SecHead title="Your twin" note={m.sub} />
      {m.mode === 'none' && (
        <div className="card">
          <p className="small muted">Needs Claude: sign in on a server with a Claude key. The quick model above works anywhere.</p>
        </div>
      )}
      {m.mode === 'build' && <Build b={m.build} busy={m.busy} focus={focus} />}
      {m.mode === 'profile' && <Profile p={m.profile} focus={focus} />}
      {m.ask && <Ask a={m.ask} busy={m.busy} focus={focus} />}
      {m.result && <TwinResult r={m.result} />}
    </section>
  )
}
