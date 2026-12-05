// Getting a file out of the app: the browser side of "Share your plan" and "Back up everything".
// The bundle itself is built in peak/share.js (no DOM there); this is only the delivery.

/** Save `text` as a file the browser downloads. */
export function downloadText(name, text, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // not straight away: some browsers start the download a tick after the click
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/**
 * Hand a file to the system share sheet where the browser can share files (phones, mostly);
 * otherwise download it. → 'shared' | 'saved' | 'cancelled'
 */
export async function shareOrDownload(name, text, { title = '', type = 'application/json' } = {}) {
  try {
    if (typeof File === 'function' && navigator.canShare && navigator.share) {
      const file = new File([text], name, { type })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title })
        return 'shared'
      }
    }
  } catch (err) {
    // closing the share sheet is an answer, not a failure
    if (err && err.name === 'AbortError') return 'cancelled'
  }
  downloadText(name, text, type)
  return 'saved'
}

/** The exercise library's names by id, loaded on demand (the dataset is 888 KB). → id => name | undefined */
export async function loadExerciseNames() {
  const { EXIDX } = await import('./exercises.js')
  return id => (EXIDX[id] ? EXIDX[id].n : undefined)
}
