// Pure helpers: no state, no DOM. Dates are local calendar days keyed "YYYY-MM-DD".

export const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]))
export const pad = n => String(n).padStart(2, '0')

// local date, never UTC
export const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
export const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export const fromKey = k => {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const monday = d => addDays(d, -((d.getDay() + 6) % 7))
export const nice = (k, o) => fromKey(k).toLocaleDateString(undefined, o || {weekday: 'short', day: 'numeric', month: 'short'})

export const TIME = /^\d\d:\d\d$/
export const sum = a => a.reduce((x, y) => x + y, 0)
export const avg = a => a.length ? sum(a) / a.length : 0
export const sg = d => (d >= 0 ? '+' : '\u2212') + Math.abs(d).toFixed(2)
export const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's')

// the n day keys ending at e, newest first
export function days(e, n) {
  const a = []
  for (let i = 0; i < n; i++) a.push(key(addDays(fromKey(e), -i)))
  return a
}

/* ---------- clock times ---------- */
export function fmtTime(t) {
  const h = Math.floor(t / 60), m = t % 60
  return ((h + 11) % 12 + 1) + ':' + pad(m) + (h < 12 ? ' am' : ' pm')
}
// "HH:MM" moved back by `minus` minutes
export function clock(hhmm, minus) {
  const [h, m] = hhmm.split(':').map(Number)
  const t = ((h * 60 + m - minus) % 1440 + 1440) % 1440
  return {min: t, txt: fmtTime(t), hhmm: pad(Math.floor(t / 60)) + ':' + pad(t % 60)}
}
export function hm(h) {
  return Math.floor(h) + ' h ' + pad(Math.round((h % 1) * 60))
}
export function toMin(t) {
  return +t.slice(0, 2) * 60 + +t.slice(3)
}
// signed minutes from b to a on a 24 h circle, in -720..719
export function dMin(a, b) {
  return ((toMin(a) - toMin(b) + 720 + 1440) % 1440) - 720
}

/* ---------- lift rows ---------- */
// estimated strength: Epley-style kg x reps, or plain reps for bodyweight work
export function score(r) {
  return r.kg ? r.kg * (1 + r.reps / 30) : r.reps
}
export function liftTxt(r, short) {
  if (r.nokg) return `${r.sets || 3} \u00d7 ${r.reps}, no weight`
  return (r.kg ? r.kg + ' kg \u00d7 ' : '') + r.reps + (r.kg ? '' : ' reps') + (!short && r.sets ? ' \u00d7 ' + r.sets + ' sets' : '')
}
// three sessions of the latest exercise at one weight with no rep gain (deload sessions excepted)
// (n: how many sessions make a stall; 3 unless the engine's policy says otherwise)
export function liftStalled(h, n = 3) {
  const ex = h.length && h[h.length - 1].ex, s = h.filter(x => x.ex === ex), l = s.slice(-n)
  return l.length === n && !l.some(x => x.dl) && l.every(x => +x.kg === +l[0].kg) && +l[n - 1].reps <= +l[0].reps
}
