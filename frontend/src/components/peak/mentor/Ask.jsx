// The ask box on the Mentor page: the conversation with the Mentor, which answers by calling the
// engine. Everything it shows comes from askModel() and every control is an action in
// peak/mentor/chat.js. The Mentor's words are text Claude wrote, after cleanReply(): they are
// rendered as text nodes, never as markup. Without Claude this is one line and nothing else.
import { useEffect, useRef } from 'react'
import { Button, TextArea, Section } from '../../ui.jsx'
import { usePeak } from '../../../peak/store.js'
import { confirmSheet } from '../../../store/useUI.js'
import { askModel, actAsk, actAskQ, actAskPreset, actAskStop, actAskClear, actAskAll } from '../../../peak/mentor/chat.js'
import '../../../styles/ask.css'

// a reply as paragraphs and simple lists
function Blocks({ blocks }) {
  return blocks.map((b, i) => (b.k === 'ul'
    ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
    : <p key={i}>{b.t}</p>))
}

function Turn({ t }) {
  const toWaiting = () => {
    const el = document.getElementById(t.waiting.to)
    if (!el) return
    el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    const target = el.querySelector('button,a,[tabindex]') || el
    if (target.focus) target.focus({ preventScroll: true })
  }
  return (
    <li className={'ak-turn ' + t.role}>
      <span className="ak-who">{t.who}</span>
      <div className="ak-txt"><Blocks blocks={t.blocks} /></div>
      {t.cites.length > 0 && (
        <p className="ak-src">
          <span>Looked up at</span>
          {t.cites.map(c => <a key={c.url} href={c.url} target="_blank" rel="noopener noreferrer">{c.title}</a>)}
        </p>
      )}
      {t.waiting && <button type="button" className="ak-wait" onClick={toWaiting}>{t.waiting.txt}</button>}
      {t.decided && <p className="pk-tiny">{t.decided}</p>}
    </li>
  )
}

export default function Ask() {
  usePeak()
  const m = askModel()
  const box = useRef(null), log = useRef(null), seen = useRef(0)

  // a new turn scrolls into view inside the log; the page itself does not jump
  const count = m.can ? m.turns.length : 0
  useEffect(() => {
    if (count > seen.current && log.current) log.current.scrollTop = log.current.scrollHeight
    seen.current = count
  }, [count])

  if (!m.can) return <p className="ak-none small muted" id="ask">{m.notice}</p>

  const preset = async id => {
    const r = await actAskPreset(id)
    // one that needs a detail has put its opening words in the box: the caret goes after them
    if (r && r.fill && box.current) {
      box.current.focus()
      box.current.setSelectionRange(box.current.value.length, box.current.value.length)
    }
  }
  const clear = () => confirmSheet({
    title: 'Clear this conversation?',
    message: 'The turns shown here are forgotten. Proposals your Mentor filed stay where they are, for you to accept or decline.',
    confirmText: 'Clear conversation', danger: true, onConfirm: actAskClear,
  })
  const onKey = e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && m.canSend) { e.preventDefault(); actAsk() }
  }

  return (
    <Section title="Ask your Mentor" className="ak">
      <div className="ak-in" id="ask">
        {m.note && <p className="small muted ak-note">{m.note}</p>}

        {m.turns.length > 0 && (
          <>
            {m.canShowEarlier && (
              <button type="button" className="ak-more" onClick={() => actAskAll()}>
                {m.showingAll ? 'Show only the last turns' : `Show ${m.earlier} earlier ${m.earlier === 1 ? 'turn' : 'turns'}`}
              </button>
            )}
            <ol className="ak-log" ref={log} aria-label="Conversation" aria-live="polite" tabIndex={0}>
              {m.turns.map((t, i) => <Turn key={m.earlier + i} t={t} />)}
            </ol>
          </>
        )}

        <div className="ak-presets" role="group" aria-label="Prepared conversations">
          {m.presets.map(p => (
            <button key={p.id} type="button" className="chip nocap" disabled={m.busy} onClick={() => preset(p.id)}>{p.t}</button>
          ))}
        </div>

        <label className="ak-label" htmlFor="ak-q">Write to your Mentor</label>
        <TextArea
          id="ak-q" ref={box} rows={3} maxLength={m.max}
          placeholder="e.g. I keep missing the evening reading. What would you change?"
          value={m.q} onChange={e => actAskQ(e.target.value)} onKeyDown={onKey}
          aria-describedby="ak-hint"
        />
        <p className="pk-tiny" id="ak-hint">{m.hint || 'Your Mentor reads your plan and logs, and can only propose: nothing changes until you accept it.'}</p>

        <p className="ak-busy" role="status">
          {m.busy && <><span className="ak-spin" aria-hidden="true" /><span>{m.busyTxt}</span></>}
        </p>

        <div className="ak-acts">
          {m.busy
            ? <Button variant="tinted" size="sm" onClick={actAskStop}>Stop</Button>
            : <Button variant="primary" size="sm" disabled={!m.canSend} onClick={() => actAsk()}>Send</Button>}
          {m.canClear && <Button variant="ghost" size="sm" className="ak-clear" onClick={clear}>Clear conversation</Button>}
        </div>

        {m.err && <p className="small ak-err" role="alert">{m.err}</p>}
      </div>
    </Section>
  )
}
