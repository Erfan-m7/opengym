// Today's targets: energy, protein and steps (or carbs) as three figures, fat and carbs beneath,
// and the day's protein answer once the check-in has it. Read-only. Shown once a plan has set
// calorie targets; every figure and word comes from targetsCardModel().
import { Facts } from '../Vis.jsx'
import { targetsCardModel } from '../../../peak/mentor/todaycard.js'

/* n = nums(), k = the day being lived. */
export default function TargetsCard({ n, k }) {
  const m = targetsCardModel(n, k)
  if (!m) return null
  return (
    <section className="sect td-tg" aria-labelledby="td-tg-h">
      <h2 className="sect-t" id="td-tg-h">{m.title}</h2>
      <Facts trio items={m.facts} />
      {(m.note || m.answer) && (
        <p className="pk-tiny td-tgn">
          {m.note && <span>{m.note}</span>}
          {m.answer && <span className={'pk-pill ' + m.answer.c}>{m.answer.t}</span>}
        </p>
      )}
    </section>
  )
}
