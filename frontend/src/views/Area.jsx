// One life area (legacy vArea): its goal and status, the coach, the if-then plan, the chart,
// what is particular to the area, and the evidence behind it.
import { Link, Navigate, useParams } from 'react-router-dom'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Button, TextArea } from '../components/ui.jsx'
import Rich from '../components/peak/Rich.jsx'
import { Ring, Facts, IfThen, StrengthChart } from '../components/peak/Vis.jsx'
import { InsRow, AreaChart, useArrive } from '../components/peak/Shared.jsx'
import { SleepForm, WeightForm } from '../components/peak/LogForms.jsx'
import { PplSection } from '../components/peak/People.jsx'
import { SkinSection } from '../components/peak/Skin.jsx'
import { Sec } from '../components/peak/system/Parts.jsx'
import { AreaGeneric, AreaSwitch, Mission } from '../components/peak/system/AreaParts.jsx'
import { usePeak, ui, toast, AREA, fill } from '../peak/core.js'
import { actAreaOn, actAreaOff } from '../peak/lib.js'
import { actWaist } from '../peak/log.js'
import { actGedit, actSetGoal, actPedit, actPlan, actWaistOpen } from '../peak/system.js'
import { areaPageModel } from '../peak/engine/areas/page.js'
import { ROUTES } from '../lib/nav.js'
import '../styles/system.css'
import '../styles/areas.css'

/* ---------- goal and status ---------- */

function GoalCard({ a, m }) {
  const open = ui.gedit === a.id
  return (
    <section className="card sy-goal" aria-label="Goal">
      <div className="sy-gc">
        <Ring p={m.ring.p} c={m.ring.c} size={84}><b className="num">{m.ring.txt}</b></Ring>
        <div className="sy-gt">
          <span className="sy-gname">{m.goalTxt}</span>
          <span className="small">
            <b>{m.now}</b>
            {m.tag && <> <span className={'pk-ts ' + m.tag.c}>{m.tag.t}</span></>}
          </span>
        </div>
      </div>
      <div className="sy-acts">
        <Button variant="tinted" size="sm" type="button" aria-expanded={open} aria-label="Change goal" onClick={() => actGedit(a.id)}>
          Change
        </Button>
        {!m.on && <Button variant="primary" size="sm" type="button" onClick={() => actAreaOn(a.id)}>Work on this</Button>}
      </div>
      {open && (
        <div className="sy-gopts" role="group" aria-label="Choose a goal">
          {a.goals.map(g => {
            const on = g[0] === m.g[0]
            return (
              <button key={g[0]} type="button" className="lrow tap" aria-pressed={on} autoFocus={on}
                onClick={() => actSetGoal(a.id, g[0])}>
                <span className="lrow-m"><span className="lrow-t">{fill(g[1], m.n)}</span></span>
                {on && <Icon name="check" className="lrow-k" />}
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}

/* ---------- coach ---------- */

function Coach({ a, m }) {
  const ins = m.ins
  const row = (x, i) => <InsRow key={i} x={x} showArea={x.area !== a.id} noPlan />
  return (
    <Sec title="Coach" note={m.fixes ? <span className="sy-fx">{m.fixes} to fix</span> : null}>
      <div className="sect-b">
        {ins.length ? (
          <>
            {row(ins[0], 0)}
            {ins.length > 1 && (
              <details className="sy-moreins">
                <summary>See {ins.length - 1} more</summary>
                {ins.slice(1).map(row)}
              </details>
            )}
          </>
        ) : (
          <div className="empty">Nothing to change right now.</div>
        )}
      </div>
    </Sec>
  )
}

/* ---------- if-then plan ---------- */

function Plan({ a, m }) {
  const editing = ui.pedit === a.id
  const submit = e => {
    e.preventDefault()
    actPlan(a.id, new FormData(e.currentTarget).get('plan'))
  }
  if (!editing) {
    return (
      <Sec title="Your plan" note={<button type="button" className="sy-link" onClick={() => actPedit(a.id)}>Edit</button>}>
        <div className="card"><IfThen plan={m.plan} /></div>
      </Sec>
    )
  }
  return (
    <Sec title="Your plan">
      <form className="card sy-form" onSubmit={submit}>
        <label className="pk-tiny" htmlFor={'plan-' + a.id}>If [time or cue], then [action]</label>
        <TextArea className="sy-ta" id={'plan-' + a.id} name="plan" maxLength={160} rows={2} defaultValue={m.plan} autoFocus />
        <div className="sy-acts">
          <Button variant="primary" size="sm" type="submit">Save plan</Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => actPedit(a.id)}>Cancel</Button>
        </div>
      </form>
    </Sec>
  )
}

/* ---------- what is particular to each area ---------- */

function Tonight({ x, m }) {
  return (
    <>
      <Sec title="Tonight" note={<Link className="sy-link" to={ROUTES.character}>Change times</Link>}>
        <Facts trio items={x.facts} n={m.n} />
        {x.note && <p className="pk-tiny sy-under">{x.note}</p>}
      </Sec>
      <Sec title="Last night">
        <SleepForm sel={m.e} n={m.n} />
      </Sec>
    </>
  )
}

function Train({ m }) {
  return (
    <>
      <StrengthChart e={m.e} />
      <Sec title="Program and lift log">
        <div className="sect-b">
          <Link className="lrow tap" to={ROUTES.gym}>
            <span className="lrow-i"><Icon name="gym" /></span>
            <span className="lrow-m">
              <span className="lrow-t">Open Gym</span>
              <span className="lrow-s">Your sessions, what to beat next and how to do each lift</span>
            </span>
            <Icon name="chevronRight" className="lrow-c" />
          </Link>
        </div>
      </Sec>
    </>
  )
}

function Waist({ w }) {
  const submit = e => {
    e.preventDefault()
    if (!actWaist(new FormData(e.currentTarget).get('waist')).ok) toast('Enter your waist in cm, between 50 and 160')
  }
  return (
    <Sec title="Waist" note="Once a week, under 94 cm">
      {ui.waist ? (
        <form className="card sy-form" onSubmit={submit}>
          <div className="sy-wrow">
            <label className="sy-vh" htmlFor="waist">Waist, cm</label>
            <input className="timef" id="waist" name="waist" type="number" inputMode="decimal" min="50" max="160" step="0.5"
              placeholder={w.last || 'cm'} autoFocus />
            <Button variant="primary" size="sm" type="submit">Save waist</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => actWaistOpen(false)}>Cancel</Button>
          </div>
          {w.open && <span className="small muted">{w.open}</span>}
        </form>
      ) : (
        <div className="card sy-wrow">
          <span className="small grow">{w.closed}</span>
          <Button variant="tinted" size="sm" type="button" aria-expanded="false" onClick={() => actWaistOpen()}>Log waist</Button>
        </div>
      )}
    </Sec>
  )
}

function Fuel({ x, m }) {
  return (
    <>
      <Sec title="Your targets">
        <Facts trio items={x.facts} n={m.n} />
      </Sec>
      <Sec title="Weigh in">
        <WeightForm sel={m.e} />
      </Sec>
      <Waist w={x.waist} />
      <details className="card sy-more-d">
        <summary>What men your age miss</summary>
        <div className="sy-nuts">
          {x.nutrients.map(r => (
            <div className="sy-nut" key={r.name}>
              <b>{r.name}</b>
              <span className="num small">{r.amount}</span>
              <span className="small muted">{r.txt}</span>
            </div>
          ))}
        </div>
      </details>
    </>
  )
}

function Looks({ x, m }) {
  return (
    <>
      <SkinSection />
      <Sec title="The routine">
        <Facts trio items={x.facts} n={m.n} />
        <details className="card sy-more-d">
          <summary>Acne</summary>
          <p className="small muted">
            Benzoyl peroxide with a topical retinoid, given 2 to 3 months. See a GP if it scars or affects your mood.
          </p>
        </details>
      </Sec>
      <p className="pk-tiny sy-under sy-gapb">
        Body checks feeling compulsive? Butterfly <a className="sy-tel" href="tel:1800334673">1800 33 4673</a>
      </p>
    </>
  )
}

function Extra({ a, m }) {
  const x = a.extraModel ? a.extraModel(m.e, m.n) : null
  if (!x) return null
  if (x.kind === 'tonight') return <Tonight x={x} m={m} />
  if (x.kind === 'train') return <Train m={m} />
  if (x.kind === 'fuel') return <Fuel x={x} m={m} />
  if (x.kind === 'looks') return <Looks x={x} m={m} />
  return null
}

/* ---------- the page ---------- */

// One page for all eighteen areas (the model is engine/areas/page.js areaPageModel). A core area
// keeps what it has always shown: its goal, the coach, the if-then plan, its chart, what is
// particular to it and the evidence (`pm.legacy` is its vAreaModel). Below that, and as the whole
// page of every other area, come the sections every area has: today's steps, signals, what the
// engine knows, what has been decided, the time it claims, its plays and its limits.
function CorePage({ a, pm }) {
  const m = pm.legacy
  return (
    <div className="cols sy-cols">
      <div>
        <GoalCard a={a} m={m} />
        {/* "Who to see" leads the People page; it carries the "Plan with Claude" block (PplAISection) itself */}
        {a.id === 'people' && <PplSection />}
        {m.on && <Coach a={a} m={m} />}
        {(m.on || ui.pedit === a.id) && <Plan a={a} m={m} />}
      </div>

      <div>
        <AreaChart a={a} e={m.e} n={m.n} />
        <Extra a={a} m={m} />

        <details className="card sy-more-d">
          <summary>The evidence</summary>
          <Facts items={m.facts} n={m.n} />
          <ul className="sy-pts">
            {a.learn().map((p, i) => <li key={i}><Rich html={p} /></li>)}
          </ul>
          <Link className="sy-link" to={ROUTES.verdicts}>Check a claim</Link>
        </details>
        {m.on && (
          <button type="button" className="sy-link" onClick={() => actAreaOff(a.id)}>
            Stop working on {pm.t.toLowerCase()}
          </button>
        )}
      </div>
    </div>
  )
}

export default function Area() {
  const { id } = useParams()
  usePeak()
  useArrive()
  const pm = areaPageModel(id)
  if (!pm) return <Navigate to={ROUTES.areas} replace />
  const a = pm.core && Object.hasOwn(AREA, id) ? AREA[id] : null
  return <>
    <Header title={pm.t} subtitle={pm.sub} back={ROUTES.areas} backLabel="All areas" />
    <Mission m={pm} />
    {a && pm.legacy ? <CorePage a={a} pm={pm} /> : <AreaSwitch m={pm} />}
    <AreaGeneric m={pm} />
  </>
}
