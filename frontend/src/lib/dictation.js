// Dictation on the browser's Web Speech API, behind the interface the prototype used:
//
//   const d = await getDictation()          // null when the browser has no speech recognition
//   d.onPartial(({ text }) => …)            // the phrase being spoken, replaced as it firms up
//   d.onFinal(({ text }) => …)              // a finished phrase: append it to what you have
//   d.onState(({ state, reason }) => …)     // 'idle' | 'starting' | 'listening'
//   await d.start()   await d.stop()
//
// `reason` on an idle state is 'not_granted' (microphone permission refused) or
// 'unavailable' (no microphone, no speech service); start() rejects with the same value
// in `err.code`. Callers hide the microphone for good on either.
// Each on…() returns a function that removes the listener.

const REASON = {
  'not-allowed': 'not_granted',
  'service-not-allowed': 'not_granted',
  'audio-capture': 'unavailable',
  'language-not-supported': 'unavailable',
  network: 'unavailable',
}

const fail = code => Object.assign(new Error('dictation: ' + code), { code })

export async function getDictation() {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
  if (!SR) return null

  const subs = { partial: new Set(), final: new Set(), state: new Set() }
  const emit = (kind, payload) => subs[kind].forEach(fn => { try { fn(payload) } catch (e) { console.error(e) } })
  const on = kind => fn => { subs[kind].add(fn); return () => subs[kind].delete(fn) }

  let rec = null          // the live recognition session, null when idle
  let starting = null     // { resolve, reject } of a start() still waiting for audio
  let stopping = []       // resolvers of stop() calls waiting for the session to end

  function open() {
    const r = new SR()
    const lang = (typeof navigator !== 'undefined' && navigator.language) || ''
    r.lang = /^en\b/i.test(lang) ? lang : 'en-US'     // the app, and what is said to it, is English
    r.continuous = true
    r.interimResults = true
    let reason

    r.onstart = () => {
      emit('state', { state: 'listening' })
      if (starting) { starting.resolve(); starting = null }
    }
    r.onresult = e => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i], text = res[0] ? res[0].transcript : ''
        if (res.isFinal) { const t = text.trim(); if (t) emit('final', { text: t }) }
        else interim += text
      }
      if (interim.trim()) emit('partial', { text: interim.trim() })
    }
    // 'no-speech' and 'aborted' are ordinary ways for a session to end, not failures
    r.onerror = e => { if (REASON[e.error]) reason = REASON[e.error] }
    r.onend = () => {
      if (rec === r) rec = null
      emit('state', reason ? { state: 'idle', reason } : { state: 'idle' })
      if (starting) { starting.reject(fail(reason || 'aborted')); starting = null }
      stopping.forEach(fn => fn())
      stopping = []
    }
    return r
  }

  return {
    onPartial: on('partial'),
    onFinal: on('final'),
    onState: on('state'),

    start() {
      if (rec) return Promise.resolve()
      return new Promise((resolve, reject) => {
        try {
          rec = open()
          starting = { resolve, reject }
          emit('state', { state: 'starting' })
          rec.start()
        } catch {
          rec = null
          starting = null
          emit('state', { state: 'idle', reason: 'unavailable' })
          reject(fail('unavailable'))
        }
      })
    },

    stop() {
      if (!rec) return Promise.resolve()
      return new Promise(resolve => {
        stopping.push(resolve)
        try { rec.stop() } catch { rec = null; stopping = []; emit('state', { state: 'idle' }); resolve() }
      })
    },
  }
}
