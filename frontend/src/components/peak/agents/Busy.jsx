// The line shown while an agent works: a spinner and what it is doing right now.
// The status region stays in the page so a screen reader announces the text when it appears.
export default function Busy({ on, children }) {
  return (
    <p className="ag-busy" role="status">
      {on && <><span className="ag-spin" aria-hidden="true" /><span>{children}</span></>}
    </p>
  )
}
