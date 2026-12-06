// Water for the live day (legacy waterStrip): one segment per glass of the target, filled as you
// drink, shaded up to where the day's pace expects you to be, with − / + Glass.
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'
import { usePeak } from '../../peak/core.js'
import { waterStripModel, actWater } from '../../peak/water.js'
import '../../styles/today.css'

export default function WaterStrip({ k }) {
  usePeak()
  const m = waterStripModel(k)
  return (
    <section className={'card td-water' + (m.behindCls ? ' behind' : '')} aria-label="Water">
      <Icon name="drop" className="td-drop" />
      <div className="td-wmid">
        <div className="td-wtop">
          <b>Water</b>
          <span className="td-wnum">{m.c}<small>/{m.t} glasses</small></span>
          <span className="pk-tiny td-wst">{m.status}</span>
        </div>
        <div className="td-wbar" role="img" aria-label={m.aria}>
          {m.segs.map((c, i) => <i key={i} className={c} />)}
        </div>
      </div>
      <div className="td-wbtns">
        <button type="button" className="iconbtn td-wminus" aria-label="One fewer glass" disabled={!m.canMinus} onClick={() => actWater(-1)}>
          <Icon name="minus" />
        </button>
        <Button variant="tinted" size="sm" icon="plus" className="td-wplus" aria-label="Add a glass of water" onClick={() => actWater(1)}>Glass</Button>
      </div>
    </section>
  )
}
