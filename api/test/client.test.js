/* The browser client (frontend/src/lib/ai.js) driven against the real relay with a stubbed
   Claude: the two halves of the contract are tested together, including the tool loop. */
import test from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { startApp, stubAnthropic, message } from './helpers.js';
import { getAI, resetAI, parseReply, AIError } from '../../frontend/src/lib/ai.js';

const AI_ON = { ANTHROPIC_API_KEY: 'sk-test-key' };
const realFetch = globalThis.fetch;

/** Points the client's same-origin fetch at a test server, signed in as `cookie` (or signed out). */
async function browser(t, { env = AI_ON, replies = [], signedIn = true } = {}) {
  const stub = stubAnthropic(replies);
  const s = await startApp({ env, anthropic: stub });
  const state = { cookie: signedIn ? s.signIn('u1') : null, requests: 0 };
  globalThis.fetch = (url, init = {}) => {
    state.requests++;
    return realFetch(s.url + url, { ...init, headers: { ...init.headers, ...(state.cookie ? { Cookie: state.cookie } : {}) } });
  };
  resetAI();
  t.after(async () => { globalThis.fetch = realFetch; resetAI(); await s.close(); });
  return { s, stub, state };
}
const code = c => e => { assert.ok(e instanceof AIError, String(e)); assert.equal(e.code, c, e.message); return true; };
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const thinking = { type: 'thinking', thinking: '', signature: 'sig-1' };

test('getAI: null when signed out or when the server has no key; cached until resetAI', async t => {
  const out = await browser(t, { signedIn: false });
  assert.equal(await getAI(), null);
  assert.equal(await getAI(), null);
  assert.equal(out.state.requests, 2, 'config, then limits; after that the answer is cached');

  // Signing in changes the answer only after resetAI().
  out.state.cookie = out.s.signIn('u1');
  assert.equal(await getAI(), null);
  resetAI();
  const ai = await getAI();
  assert.equal(typeof ai.json, 'function');
  assert.equal(await getAI(), ai);

  // Without a key the public config already says so, and the session-only route is never asked.
  const off = await browser(t, { env: {} });
  assert.equal(await getAI(), null);
  assert.equal(await getAI(), null);
  assert.equal(off.state.requests, 1);

  // A static host that answers every path with the app shell is "no AI", and stays cached.
  let hits = 0;
  globalThis.fetch = async () => { hits++; return new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }); };
  resetAI();
  assert.equal(await getAI(), null);
  assert.equal(await getAI(), null);
  assert.equal(hits, 1);
});

test('getAI: a network failure is not cached as "AI is off"', async t => {
  const b = await browser(t);
  const working = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  assert.equal(await getAI(), null);
  globalThis.fetch = working;
  assert.ok(await getAI());
  assert.equal(b.stub.calls.length, 0);
});

test('limits: the shape the prototype reads', async t => {
  await browser(t);
  const limits = await (await getAI()).limits();
  assert.equal(limits.tools, true);
  assert.deepEqual(limits.images, { mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxCount: 6, maxInputBytes: 2 * 1024 * 1024 });
  assert.equal(limits.maxPromptBytes, 262144);
});

test('json: one-shot prompt, tier mapping and tolerant parsing', async t => {
  const { stub } = await browser(t, { replies: [message('{"mood": 4}'), message('Here you go:\n```json\n{"a": [1, 2]}\n```'), message('Sure. {"b": {"c": "}"}} Hope that helps.'), message('[{"n": 1}]')] });
  const ai = await getAI();

  assert.deepEqual(await ai.json('Parse: slept 8h', { modelTier: 'quick', cache: false }), { mood: 4 });
  assert.equal(stub.calls[0].params.model, 'claude-haiku-5-5');
  assert.deepEqual(stub.calls[0].params.messages, [{ role: 'user', content: 'Parse: slept 8h' }]);
  assert.match(stub.calls[0].params.system, /exactly one JSON value/);
  assert.ok(!('tools' in stub.calls[0].params));

  assert.deepEqual(await ai.json('x', { modelTier: 'complex', cache: false }), { a: [1, 2] });
  assert.equal(stub.calls[1].params.model, 'claude-opus-5-5');
  assert.deepEqual(await ai.json('y', { cache: false }), { b: { c: '}' } });
  assert.equal(stub.calls[2].params.model, 'claude-opus-5-5', 'no modelTier means the complex tier');
  assert.deepEqual(await ai.json('z', { modelTier: 'fast', cache: false }), [{ n: 1 }]);
  assert.equal(stub.calls[3].params.model, 'claude-haiku-5-5');
});

test('parseReply', () => {
  assert.deepEqual(parseReply(' {"a":1} '), { a: 1 });
  assert.deepEqual(parseReply('```\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseReply('The result is {"a":{"b":[1,{"c":2}]}}.'), { a: { b: [1, { c: 2 }] } });
  for (const text of ['', 'I cannot help with that.', '{"a": 1', '42', '"just a string"', 'null', '{"a":1} and {"b":2}']) {
    assert.throws(() => parseReply(text), e => e.code === 'invalid_json' && e.text === text.trim(), text);
  }
});

test('json: a non-JSON, truncated or refused answer is a clear error, never a crash', async t => {
  await browser(t, { replies: [message('I would rather chat.'), message('{"partial": ', { stop_reason: 'max_tokens' }), message([], { stop_reason: 'refusal' }), message([thinking])] });
  const ai = await getAI();
  await assert.rejects(ai.json('a', { cache: false }), e => e.code === 'invalid_json' && e.text === 'I would rather chat.');
  await assert.rejects(ai.json('b', { cache: false }), e => e.code === 'invalid_json' && /cut short/.test(e.message));
  await assert.rejects(ai.json('c', { cache: false }), code('refused'));
  await assert.rejects(ai.json('d', { cache: false }), code('invalid_json'));
});

test('json: the tool loop runs in the browser and echoes each turn back unchanged', async t => {
  const { stub } = await browser(t, { replies: [
    message([thinking, { type: 'text', text: 'Checking.' }, toolUse('t1', 'lookup_guide', { query: 'creatine' }), toolUse('t2', 'get_my_data', {})], { stop_reason: 'tool_use' }),
    message([toolUse('t3', 'lookup_guide', { query: 'boom' }), toolUse('t4', 'missing_tool', {})], { stop_reason: 'tool_use' }),
    message('{"verdict": "Holds up"}'),
  ] });
  const ai = await getAI();
  const seen = [];
  const tools = [
    { name: 'lookup_guide', description: 'Search the guide.', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      execute: async (input, ctx) => { seen.push([input, ctx.signal instanceof AbortSignal]); if (input.query === 'boom') throw new Error('guide offline'); return [{ name: 'Creatine', verdict: 'Holds up' }]; } },
    { name: 'get_my_data', description: 'His numbers.', execute: () => 'weight 80 kg' },
  ];
  assert.deepEqual(await ai.json('Is creatine worth it?', { modelTier: 'complex', cache: false, tools }), { verdict: 'Holds up' });

  assert.deepEqual(seen, [[{ query: 'creatine' }, true], [{ query: 'boom' }, true]]);
  assert.equal(stub.calls.length, 3);
  const [first, second, third] = stub.calls.map(c => c.params);
  // inputSchema becomes input_schema; a tool without one gets an empty object schema; execute never leaves the page.
  assert.deepEqual(first.tools, [
    { name: 'lookup_guide', description: 'Search the guide.', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
    { name: 'get_my_data', description: 'His numbers.', input_schema: { type: 'object', properties: {} } },
  ]);
  assert.match(first.system, /Call the provided tools first/);
  assert.deepEqual(first.cache_control, { type: 'ephemeral' });
  assert.deepEqual(second.messages, [
    { role: 'user', content: 'Is creatine worth it?' },
    { role: 'assistant', content: [thinking, { type: 'text', text: 'Checking.' }, toolUse('t1', 'lookup_guide', { query: 'creatine' }), toolUse('t2', 'get_my_data', {})] },
    { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 't1', content: '[{"name":"Creatine","verdict":"Holds up"}]' },
      { type: 'tool_result', tool_use_id: 't2', content: 'weight 80 kg' },
    ] },
  ]);
  // A throwing or unknown tool is reported to Claude instead of failing the call.
  assert.deepEqual(third.messages[4].content, [
    { type: 'tool_result', tool_use_id: 't3', content: 'Error: guide offline', is_error: true },
    { type: 'tool_result', tool_use_id: 't4', content: 'Error: there is no tool named missing_tool', is_error: true },
  ]);
  // The prefix Claude reasoned over is byte-identical from round to round.
  assert.deepEqual(third.messages.slice(0, 3), second.messages);
  assert.deepEqual([second.system, second.tools], [first.system, first.tools]);
});

test('json: tool rounds are capped, then Claude must answer without tools', async t => {
  const looping = Array.from({ length: 6 }, (_, i) => message([toolUse('t' + i, 'again', {})], { stop_reason: 'tool_use' }));
  const { stub } = await browser(t, { replies: [...looping, message('{"done": true}')] });
  let runs = 0;
  const out = await (await getAI()).json('loop', { cache: false, tools: [{ name: 'again', description: 'Call me again.', execute: () => { runs++; return 'more'; } }] });
  assert.deepEqual(out, { done: true });
  assert.equal(runs, 6);
  assert.equal(stub.calls.length, 7);
  assert.ok(stub.calls.slice(0, 6).every(c => !('tool_choice' in c.params)));
  assert.deepEqual(stub.calls[6].params.tool_choice, { type: 'none' });
});

test('json: images are sent as base64 blocks ahead of the prompt and re-checked against the limits', async t => {
  const { stub } = await browser(t, { replies: [message('{"scores": {}}')] });
  const ai = await getAI();
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 251);
  const photo = new Blob([bytes], { type: 'image/jpeg' });
  assert.deepEqual(await ai.json('Look at the photos', { modelTier: 'complex', cache: false, images: [photo, new Blob([bytes.subarray(0, 10)], { type: 'image/png' })] }), { scores: {} });
  const content = stub.calls[0].params.messages[0].content;
  assert.deepEqual(content.map(b => b.type), ['image', 'image', 'text']);
  assert.deepEqual(content[0].source, { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(bytes).toString('base64') });
  assert.equal(content[1].source.media_type, 'image/png');
  assert.equal(content[2].text, 'Look at the photos');

  const small = new Blob([bytes], { type: 'image/png' });
  await assert.rejects(ai.json('x', { images: [new Blob([bytes], { type: 'image/heic' })] }), code('images_unavailable'));
  await assert.rejects(ai.json('x', { images: [new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/png' })] }), code('images_unavailable'));
  await assert.rejects(ai.json('x', { images: Array.from({ length: 7 }, () => small) }), code('images_unavailable'));
  await assert.rejects(ai.json('x', { images: ['not a blob'] }), code('images_unavailable'));
  assert.equal(stub.calls.length, 1, 'refused images never leave the page');
});

test('json: signal cancels the request and running tools', async t => {
  const { stub } = await browser(t, { replies: [
    (params, options) => new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()))),
    message([toolUse('t1', 'slow', {})], { stop_reason: 'tool_use' }),
  ] });
  const ai = await getAI();

  const already = new AbortController();
  already.abort();
  await assert.rejects(ai.json('x', { signal: already.signal, cache: false }), e => e.code === 'cancelled' && e.name === 'AbortError');
  assert.equal(stub.calls.length, 0, 'nothing is sent for an already-aborted signal');

  const ctl = new AbortController();
  const pending = ai.json('x', { signal: ctl.signal, cache: false });
  while (!stub.calls.length) await new Promise(r => setTimeout(r, 5));
  ctl.abort();
  await assert.rejects(pending, e => e.code === 'cancelled' && e.name === 'AbortError');

  // Stop while a tool runs: the tool sees it, and no further round is made.
  const ctl2 = new AbortController();
  let toolSignal;
  const slow = { name: 'slow', description: 'Takes a while.', execute: (input, ctx) => new Promise(resolve => { toolSignal = ctx.signal; ctx.signal.addEventListener('abort', () => resolve('late')); ctl2.abort(); }) };
  await assert.rejects(ai.json('y', { signal: ctl2.signal, cache: false, tools: [slow] }), code('cancelled'));
  assert.equal(toolSignal.aborted, true);
  assert.equal(stub.calls.length, 2);
});

test('json: server answers map to error codes', async t => {
  const apiError = (status, type) => Anthropic.APIError.generate(status, { type: 'error', error: { type, message: 'no' } }, 'no', new Headers());
  const { s, stub, state } = await browser(t, { env: { ...AI_ON, AI_DAILY_LIMIT: '4' }, replies: [apiError(529, 'overloaded_error'), apiError(413, 'request_too_large'), apiError(500, 'api_error'), message('{}'), message('{}'), message('{}'), message('{}')] });
  const ai = await getAI();
  const ask = (prompt = 'x', opts) => ai.json(prompt, { cache: false, ...opts });

  await assert.rejects(ask(), code('rate_limited'));
  await assert.rejects(ask(), code('prompt_too_large'));
  await assert.rejects(ask(), code('unavailable'));
  // Checked in the page before anything is sent.
  await assert.rejects(ask('x'.repeat(262145)), code('prompt_too_large'));
  await assert.rejects(ask(''), code('invalid_request'));
  await assert.rejects(ask('x', { modelTier: 'huge' }), code('invalid_request'));
  await assert.rejects(ask('x', { tools: [{ name: 'broken' }] }), code('invalid_request'));
  assert.equal(stub.calls.length, 3);

  for (let i = 0; i < 4; i++) await ask();
  await assert.rejects(ask(), code('rate_limited'));

  // A session that ended mid-visit: not_granted, and the next getAI() asks the server again.
  state.cookie = null;
  await assert.rejects(ask(), code('not_granted'));
  assert.equal(await getAI(), null);
  assert.equal(s.app.ai.limiter.used('u1'), 4);

  const working = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(ask(), code('unavailable'));
  globalThis.fetch = working;
});

test('json: an identical text-only question is replayed for five minutes unless cache is false', async t => {
  const { stub } = await browser(t, { replies: [message('{"n": 1}'), message('{"n": 2}'), message('{"n": 3}')] });
  const ai = await getAI();
  const first = await ai.json('same question', { modelTier: 'quick' });
  first.n = 99; // a caller mutating its answer must not poison the replay
  assert.deepEqual(await ai.json('same question', { modelTier: 'quick' }), { n: 1 });
  assert.equal(stub.calls.length, 1);
  assert.deepEqual(await ai.json('same question', { modelTier: 'complex' }), { n: 2 });
  assert.deepEqual(await ai.json('same question', { modelTier: 'quick', cache: false }), { n: 3 });
  assert.equal(stub.calls.length, 3);
});

test('json: opts.schema asks Claude for structured output', async t => {
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
  const { stub } = await browser(t, { replies: [message('{"ok": true}')] });
  assert.deepEqual(await (await getAI()).json('x', { cache: false, schema }), { ok: true });
  assert.deepEqual(stub.calls[0].params.output_config, { effort: 'medium', format: { type: 'json_schema', schema } });
});

test('json: opts.web asks for the search tool only where the server allows it, and reports the sources', async t => {
  const search = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'course price' } };
  const results = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', url: 'https://example.org/course', title: 'The course', encrypted_content: 'ENC', page_age: null }] };
  const cited = { type: 'text', text: 'Checking the guide too.', citations: [{ type: 'web_search_result_location', url: 'https://example.org/course', title: 'The course', encrypted_index: 'IDX', cited_text: 'It costs 300.' }] };
  const tools = [{ name: 'lookup_guide', description: 'Search the guide.', execute: () => [] }];
  const replies = () => [message([search, results, cited, toolUse('t1', 'lookup_guide', {})], { stop_reason: 'tool_use' }), message('{"reply": "It costs 300."}')];

  const on = await browser(t, { env: { ...AI_ON, AI_WEB_SEARCH: '1' }, replies: replies() });
  let ai = await getAI();
  assert.equal((await ai.limits()).web, true);
  const seen = [];
  assert.deepEqual(await ai.json('Is it worth it?', { cache: false, tools, web: true, onSources: s => seen.push(...s) }), { reply: 'It costs 300.' });
  // The browser sent a switch; the tool definition is the server's.
  const [first, second] = on.stub.calls.map(c => c.params);
  assert.deepEqual(first.tools.map(x => x.name), ['lookup_guide', 'web_search']);
  assert.deepEqual(first.tools[1], { type: 'web_search_20260318', name: 'web_search', max_uses: 3, allowed_callers: ['direct'] });
  // The searched turn goes back whole, so Claude can carry on from its own results.
  assert.deepEqual(second.messages[1].content.map(b => b.type), ['server_tool_use', 'web_search_tool_result', 'text', 'tool_use']);
  assert.equal(second.messages[1].content[2].citations[0].cited_text, 'It costs 300.');
  assert.deepEqual(seen, [{ url: 'https://example.org/course', title: 'The course' }]);
  // Not asked for: an ordinary call, even on a server that allows it.
  on.stub.replies.push(message('{}'));
  await ai.json('plain', { cache: false, tools });
  assert.deepEqual(on.stub.calls[2].params.tools.map(x => x.name), ['lookup_guide']);

  // A server with the switch off: opts.web is dropped in the browser, so the call still works.
  const off = await browser(t, { replies: [message('{"reply": "Confirm the price yourself."}')] });
  ai = await getAI();
  assert.equal((await ai.limits()).web, false);
  const none = [];
  assert.deepEqual(await ai.json('Is it worth it?', { cache: false, tools, web: true, onSources: s => none.push(...s) }), { reply: 'Confirm the price yourself.' });
  assert.deepEqual(off.stub.calls[0].params.tools.map(x => x.name), ['lookup_guide']);
  assert.deepEqual(none, []);
});
