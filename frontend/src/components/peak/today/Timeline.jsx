// The day as a timeline (legacy vRun / stepRow / curStep): earlier steps folded, the current step
// opened up as the card you act on, the next three, the rest folded. Ticking a step is the log.
import Icon from '../../Icon.jsx'
import { Button } from '../../ui.jsx'
import TargetList from '../TargetList.jsx'
import { DrinkChain } from '../Links.jsx'
import { LiftQuick } from '../LogForms.jsx'
import { ui } from '../../../peak/core.js'
import { actTick, actMovetrain, actTrainadj, actLiftfix, actEnergy } from '../../../peak/run.js'
import { nav } from '../../../lib/nav.js'

const later = fn => requestAnimationFrame(fn)
const focusSel = sel => later(() => {
  const el = document.querySelector(sel)
  if (el) el.focus({preventScroll: true})
})

// Runs a step action object from the model ({act: 'tick' | 'movetrain' | 'trainadj', …}).
// hero = it came from the opened-up card, so that step does not come back as "now".
function runStep(a, hero) {
  if (a.act === 'tick') actTick(a.k, a.id, a.how, hero)
  else if (a.act === 'movetrain') actMovetrain(a.k)
  else if (a.act === 'trainadj') {
    actTrainadj(a.k)
    focusSel('.td-lfix input')
  }
}

/* Five one-tap answers in a row ("How do you feel?", "How was today?"). */
export function FeelTaps({ label, aria, options, onPick, card }) {
  return (
    <div className={'td-feel' + (card ? ' card' : '')} role="group" aria-label={aria}>
      <span className="small td-feell">{label}</span>
      <div className="td-feelc">
        {options.map(([v, t]) => <button key={v} type="button" className="chip nocap" onClick={() => onPick(v)}>{t}</button>)}
      </div>
    </div>
  )
}

/* One step of the day: time, dot, name, tick. */
function StepRow({ r }) {
  return (
    <>
      <div className={'td-srow ' + r.st + (r.adj ? ' adj' : '')}>
        <span className="td-t">{r.time}</span>
        <span className="td-dot" aria-hidden="true" />
        <span className="td-slab">
          <span className="td-sn">{r.label}</span>
          {r.adj && <span className="tag nocap td-atag">adjusted</span>}
          {r.rule && <span className="tag acc nocap" title={r.rule}>rule</span>}
        </span>
        <button
          type="button" className={'chk td-chk' + (r.st === 'd' ? ' on' : r.st === 's' ? ' skip' : '')}
          aria-pressed={r.pressed} aria-label={r.aria} data-step={r.id}
          onClick={() => actTick(r.k, r.id)}
        >
          <Icon name={r.st === 's' ? 'close' : 'check'} />
        </button>
      </div>
      {r.liftFix && (ui.liftFix
        ? <div className="td-lfix"><LiftQuick sel={r.k} /></div>
        : (
          <div className="td-lfix0">
            <button type="button" className="td-link" onClick={() => { actLiftfix(); focusSel('.td-lfix input') }}>Edit what you lifted</button>
          </div>
        ))}
    </>
  )
}

/* A folded run of steps ("Earlier · 2 of 3 done", "Later · 6 more"). dk is its key in ui.so. */
function Group({ g, dk }) {
  const so = ui.so || {}
  // an open lift editor must not hide inside a folded group
  const open = !!so[dk] || (ui.liftFix && g.rows.some(r => r.liftFix))
  return (
    <details className="td-grp" open={open} onToggle={e => { ui.so = {...(ui.so || {}), [dk]: e.currentTarget.open} }}>
      <summary>
        <span className="td-t">{g.time}</span>
        <span className="td-dot" aria-hidden="true" />
        <span>{g.label}</span>
        <Icon name="chevronDown" className="td-gchev" />
      </summary>
      {g.rows.map(r => <StepRow key={r.id} r={r} />)}
    </details>
  )
}

/* The current step, opened up. cur comes from curStepModel(). */
function CurStep({ cur, k }) {
  if (cur.kind === 'done') {
    return (
      <div className="td-cur done">
        <span className="td-eyebrow">{cur.eyebrow}</span>
        <h2>{cur.title}</h2>
        <p className="td-do">{cur.do}</p>
      </div>
    )
  }
  if (cur.kind === 'missed') {
    return (
      <div className="td-cur miss" role="group" aria-label={cur.aria}>
        <span className="td-eyebrow">{cur.eyebrow}</span>
        <h2>{cur.title}</h2>
        <p className="td-do">{cur.do}</p>
        <div className="td-nowa">
          <Button variant="primary" className="td-done" onClick={() => runStep(cur.done.act, true)}>{cur.done.label}</Button>
          <Button variant="plain" size="sm" className="td-skip" onClick={() => runStep(cur.move.act, true)}>{cur.move.label}</Button>
        </div>
        <details className="pk-why">
          <summary>Why</summary>
          <p className="small muted">{cur.why}</p>
        </details>
      </div>
    )
  }
  return (
    <div className="td-cur" role="group" aria-label={cur.aria}>
      <span className="td-eyebrow"><Icon name={cur.area} />{cur.eyebrow}</span>
      <h2>{cur.title}</h2>
      <p className="td-do">{cur.do}</p>
      {cur.adj && <p className="td-adjl"><span className="td-adjd" aria-hidden="true" />{cur.adj}</p>}
      {cur.drinkChain && <DrinkChain k={k} />}
      {cur.rule && (
        <p className="td-rulel">
          <span className="td-rmk" aria-hidden="true" />
          <span>{cur.rule.label}: {cur.rule.text}{cur.rule.kept && <span className="td-rk"> {cur.rule.kept}</span>}</span>
        </p>
      )}
      {cur.feel && (
        <FeelTaps label="How do you feel?" aria="How do you feel this morning?" options={cur.feel} onPick={v => { actEnergy(v); focusSel('.td-cur .td-done') }} />
      )}
      <div className="td-nowa">
        <Button variant="primary" className="td-done" onClick={() => runStep(cur.done.act, true)}>{cur.done.label}</Button>
        <Button variant="plain" size="sm" className="td-skip" onClick={() => runStep(cur.skip.act, true)}>{cur.skip.label}</Button>
      </div>
      {/* The session sits under Done ("Your session is below"): however long it is, Done stays
          above the tab bar on a phone. */}
      {cur.targets && (
        <div className="td-tgts">
          <TargetList k={k} fold />
          <Button variant="tinted" size="sm" icon="play" className="td-guided" onClick={() => nav('/gym/workout')}>Start guided workout</Button>
        </div>
      )}
      <div className="td-nowl">
        <details className="pk-why">
          <summary>Why</summary>
          <p className="small muted">{cur.why}</p>
        </details>
        {cur.trainadj && (
          <button type="button" className="td-link" onClick={() => runStep(cur.trainadj.act, true)}>{cur.trainadj.label}</button>
        )}
      </div>
    </div>
  )
}

/* tl = vRunModel().timeline, k = the day being lived. */
export default function Timeline({ tl, k }) {
  return (
    <section className="td-day" aria-labelledby="td-day-h">
      <h2 className="td-sr" id="td-day-h">Your day</h2>
      <div className="card td-tl">
        {tl.before && <Group g={tl.before} dk="missed" />}
        <CurStep cur={tl.cur} k={k} />
        {tl.next.map(r => <StepRow key={r.id} r={r} />)}
        {tl.later && <Group g={tl.later} dk="later" />}
      </div>
    </section>
  )
}
