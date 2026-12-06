// "Your plan" on Week: the prefilled rows, the one priority (edited in place), the one-tap confirm,
// and the proposals to move a training day. All of it is vWeekModel().plan and .props.
import { useEffect, useRef } from 'react'
import Icon from '../../Icon.jsx'
import { Button, Row, Section, TextField } from '../../ui.jsx'
import { runAct } from '../Shared.jsx'
import { actWeekok, actPriedit, actPri } from '../../../peak/week.js'
import { actProp, actPropno } from '../../../peak/char.js'

// icon tile colours, the way Settings tints its rows
const TINT = {train: 'var(--orange)', sleep: 'var(--indigo)', limits: 'var(--purple)', focus: 'var(--blue)'}

export function WeekPlan({ plan }) {
  const box = useRef(null)
  const title = useRef(null)
  const moveFocus = useRef(false)   // only after a tap here, never when the page opens with the form up

  // opening the form puts the cursor in it; saving hands focus back to the row
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    const el = box.current && box.current.querySelector(plan.priEdit ? '#pri' : '.wk-pri-open')
    if (el) el.focus()
  }, [plan.priEdit])

  const openPri = () => {
    moveFocus.current = true
    actPriedit()
  }
  const savePri = e => {
    e.preventDefault()
    moveFocus.current = true
    actPri(new FormData(e.currentTarget).get('pri'))
  }
  const confirm = () => {
    actWeekok(plan.okAct.k)
    // the button is gone once the week is set: leave focus on the heading, which now says so
    if (title.current) title.current.focus()
  }

  return (
    <Section
      className="wk-rows"
      title={(
        <span className="wk-h" ref={title} tabIndex={-1}>
          Your plan{plan.ok && <span className="tag acc nocap">Set</span>}
        </span>
      )}
    >
      <div ref={box}>
        {plan.rows.map(r => (
          <Row key={r.t} icon={r.icon} iconTint={TINT[r.icon]} title={r.t} subtitle={r.v} accessory="chevron" onClick={() => runAct(r.act)} />
        ))}
        {plan.priEdit ? (
          <form className="lrow wk-pri" onSubmit={savePri}>
            <span className="lrow-i" style={{'--tint': TINT.focus}}><Icon name="focus" /></span>
            <label className="lrow-m" htmlFor="pri">
              <span className="lrow-t">One priority</span>
              <span className="lrow-s">Your focus blocks go to it</span>
            </label>
            <TextField id="pri" name="pri" maxLength={60} placeholder="e.g. finish the assignment" defaultValue={plan.pri} autoComplete="off" enterKeyHint="done" />
            <Button variant="primary" size="sm" type="submit">Save</Button>
          </form>
        ) : (
          <Row className="wk-pri-open" icon="focus" iconTint={TINT.focus} title="One priority" subtitle={plan.pri || 'Not set'} accessory="chevron" onClick={openPri} />
        )}
        {plan.okAct && (
          <div className="lrow wk-ok">
            <Button variant="primary" size="sm" onClick={confirm}>Looks right</Button>
          </div>
        )}
      </div>
    </Section>
  )
}

// Proposals from the adaptive plan ("Move Monday training to Tuesday?"): accept, or keep it as it is.
export function Proposals({ items }) {
  if (!items.length) return null
  return (
    <Section className="wk-props">
      {items.map(pp => (
        <div className="wk-prop" key={pp.id}>
          <b>{pp.t}</b>
          <span className="small muted">{pp.why}</span>
          <div className="wk-acts">
            <Button variant="primary" size="sm" onClick={() => actProp(pp.yes.act.from, pp.yes.act.to)}>{pp.yes.label}</Button>
            <Button variant="tinted" size="sm" onClick={() => actPropno(pp.no.act.id, pp.no.act.k)}>{pp.no.label}</Button>
          </div>
        </div>
      ))}
    </Section>
  )
}
