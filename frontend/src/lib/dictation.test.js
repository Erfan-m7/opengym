import { describe, it, expect, afterEach } from 'vitest'
import { getDictation } from './dictation.js'

// A recogniser the test drives by hand: start()/stop() only record the call.
let last
class FakeSR {
  constructor() { last = this; this.calls = [] }
  start() { this.calls.push('start') }
  stop() { this.calls.push('stop') }
}
const result = (text, isFinal) => Object.assign([{ transcript: text }], { isFinal })

afterEach(() => { delete globalThis.window })

describe('getDictation', () => {
  it('is null without speech recognition', async () => {
    globalThis.window = {}
    expect(await getDictation()).toBe(null)
  })

  it('reports states, partials and finals', async () => {
    globalThis.window = { webkitSpeechRecognition: FakeSR }
    const d = await getDictation()
    const seen = []
    d.onState(s => seen.push(s.state))
    d.onPartial(({ text }) => seen.push('p:' + text))
    d.onFinal(({ text }) => seen.push('f:' + text))

    const started = d.start()
    last.onstart()
    await started
    last.onresult({ resultIndex: 0, results: [result('slept at ', false)] })
    last.onresult({ resultIndex: 0, results: [result(' slept at eleven ', true), result('felt', false)] })
    const stopped = d.stop()
    expect(last.calls).toEqual(['start', 'stop'])
    last.onend()
    await stopped
    expect(seen).toEqual(['starting', 'listening', 'p:slept at', 'f:slept at eleven', 'p:felt', 'idle'])
  })

  it('rejects start and names the reason when the microphone is refused', async () => {
    globalThis.window = { SpeechRecognition: FakeSR }
    const d = await getDictation()
    const states = []
    d.onState(s => states.push(s))
    const started = d.start()
    last.onerror({ error: 'not-allowed' })
    last.onend()
    await expect(started).rejects.toMatchObject({ code: 'not_granted' })
    expect(states[states.length - 1]).toEqual({ state: 'idle', reason: 'not_granted' })
  })

  it('stops delivering to a removed listener', async () => {
    globalThis.window = { SpeechRecognition: FakeSR }
    const d = await getDictation()
    const seen = []
    const off = d.onFinal(({ text }) => seen.push(text))
    d.start().catch(() => {})
    last.onstart()
    last.onresult({ resultIndex: 0, results: [result('one', true)] })
    off()
    last.onresult({ resultIndex: 1, results: [result('one', true), result('two', true)] })
    expect(seen).toEqual(['one'])
  })
})
