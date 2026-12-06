import { Link } from 'react-router-dom'
import Icon from './Icon.jsx'
import { ROUTES } from '../lib/nav.js'

/**
 * Page header shared by every view: large title, optional subtitle, optional back link
 * above the title, and the gear that opens Settings.
 *
 *   <Header title="Sleep" subtitle="7 h 40 average" back={ROUTES.areas} backLabel="Areas" />
 *
 * `back` is a route path; `onBack` (a function) renders the same control as a button instead,
 * for pages that return to wherever the person came from. `gear={false}` hides the Settings
 * link (Settings itself does).
 * `children` render on the right, before the gear (an extra action button, a status tag).
 */
export default function Header({ title, subtitle, back, onBack, backLabel = 'Back', gear = true, children }) {
  return (
    <header className="hdr">
      <div className="hdr-m">
        {onBack
          ? <button type="button" className="hdr-back" onClick={onBack}><Icon name="chevronLeft" />{backLabel}</button>
          : back && <Link className="hdr-back" to={back}><Icon name="chevronLeft" />{backLabel}</Link>}
        <h1>{title}</h1>
        {subtitle && <div className="sub">{subtitle}</div>}
      </div>
      {(children || gear) && (
        <div className="hdr-a">
          {children}
          {gear && <Link className="iconbtn" to={ROUTES.settings} aria-label="Settings"><Icon name="gear" /></Link>}
        </div>
      )}
    </header>
  )
}
