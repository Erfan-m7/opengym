import test from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { AI_LIMITS, loadAIConfig, createLimiter, validateRequest, buildParams, shapeResponse, mapUpstreamError, CALL_DEADLINE_MS, RESUME_MIN_MS } from '../ai.js';
import { startApp, stubAnthropic, message } from './helpers.js';

const user = text => ({ role: 'user', content: text });
const base = (over = {}) => ({ tier: 'complex', messages: [user('Return JSON')], ...over });
const rejects = (body, status, pattern, opts) => assert.throws(() => validateRequest(body, opts), e => {
  assert.equal(e.status, status, e.message);
  assert.equal(e.code, status === 413 ? 'prompt_too_large' : 'invalid_request');
  if (pattern) assert.match(e.message, pattern);
  return true;
});
const png = n => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(n) } });
const lookup = { name: 'lookup_guide', description: 'Search the guide.', input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } };

/* ---------- config ---------- */
test('config: models, effort and budgets come from the environment with safe defaults', () => {
  const off = loadAIConfig({});
  assert.equal(off.enabled, false);
  assert.deepEqual(off.tiers.fast, { model: 'claude-haiku-5-5', effort: 'low', maxTokens: 8000 });
  assert.deepEqual(off.tiers.complex, { model: 'claude-opus-5-5', effort: 'medium', maxTokens: 16000 });
  assert.equal(off.dailyLimit, 200);
  assert.equal(off.dailyLimitTotal, 1000);
  assert.equal(off.fallback, true);
  assert.equal(off.web, false, 'web search is off unless the owner switches it on');
  for (const v of ['1', 'true', ' ON ', 'yes']) assert.equal(loadAIConfig({ AI_WEB_SEARCH: v }).web, true, v);
  for (const v of ['0', 'false', '', 'web_search_20260318', '2']) assert.equal(loadAIConfig({ AI_WEB_SEARCH: v }).web, false, v);

  const on = loadAIConfig({ ANTHROPIC_API_KEY: ' sk-test ', AI_MODEL_FAST: 'claude-sonnet-5-5', AI_MODEL_COMPLEX: 'claude-fable-5-2', AI_EFFORT_COMPLEX: 'HIGH', AI_EFFORT_FAST: 'none', AI_DAILY_LIMIT: '20', AI_DAILY_LIMIT_TOTAL: '50', AI_REFUSAL_FALLBACK: '0' });
  assert.equal(on.enabled, true);
  assert.equal(on.apiKey, 'sk-test');
  assert.equal(on.tiers.fast.model, 'claude-sonnet-5-5');
  assert.equal(on.tiers.fast.effort, null);
  assert.equal(on.tiers.complex.model, 'claude-fable-5-2');
  assert.equal(on.tiers.complex.effort, 'high');
  assert.equal(on.dailyLimit, 20);
  assert.equal(on.dailyLimitTotal, 50);
  assert.equal(on.fallback, false);

  // Nonsense falls back to the defaults instead of disabling the limits.
  const odd = loadAIConfig({ AI_DAILY_LIMIT: '0', AI_DAILY_LIMIT_TOTAL: '-3', AI_MODEL_FAST: 'not a model id!', AI_EFFORT_COMPLEX: 'extreme' });
  assert.equal(odd.dailyLimit, 200);
  assert.equal(odd.dailyLimitTotal, 1000);
  assert.equal(odd.tiers.fast.model, 'claude-haiku-5-5');
  assert.equal(odd.tiers.complex.effort, 'medium');
});

/* ---------- rate limiter ---------- */
test('limiter: daily budget per user, instance cap, concurrency and the UTC day roll', () => {
  let t = Date.UTC(2026, 11, 5, 23, 0);
  const lim = createLimiter({ perUser: 3, total: 5, concurrency: 2, now: () => t });
  const call = uid => { const denied = lim.acquire(uid); if (!denied) lim.release(uid); return denied; };

  assert.equal(lim.acquire('a'), null);
  assert.equal(lim.acquire('a'), null);
  assert.equal(lim.acquire('a'), 'concurrency');
  assert.equal(lim.acquire('b'), null, 'the concurrency cap is per user');
  lim.release('a'); lim.release('a'); lim.release('b');
  assert.equal(lim.used('a'), 2);

  assert.equal(call('a'), null);
  assert.equal(call('a'), 'daily_limit');
  assert.equal(lim.used('a'), 3);
  assert.equal(call('b'), null);
  assert.equal(call('c'), 'instance_limit', 'five calls today across all users');
  assert.equal(lim.used('c'), 0);

  t += 2 * 3600000;
  assert.equal(lim.used('a'), 0);
  assert.equal(call('a'), null);
  assert.equal(call('c'), null);
});

test('limiter: a refunded call gives its budget back, a plain release does not', () => {
  const lim = createLimiter({ perUser: 2, total: 10, concurrency: 1, now: () => 0 });
  assert.equal(lim.acquire('a'), null);
  lim.release('a', true);
  assert.equal(lim.used('a'), 0);
  assert.equal(lim.acquire('a'), null);
  lim.release('a');
  assert.equal(lim.acquire('a'), null);
  lim.release('a');
  assert.equal(lim.acquire('a'), 'daily_limit');
  lim.release('zzz', true);
  assert.equal(lim.used('zzz'), 0);
});

/* ---------- request validation ---------- */
test('validate: accepts a plain prompt and returns only known fields', () => {
  assert.deepEqual(validateRequest(base({ system: 'Reply with JSON.' })), { tier: 'complex', system: 'Reply with JSON.', messages: [user('Return JSON')] });
  assert.equal(validateRequest(base({ tier: 'fast' })).tier, 'fast');
});

test('validate: the client cannot choose the model, the key or any API parameter', () => {
  for (const extra of [{ model: 'claude-fable-5-2' }, { max_tokens: 128000 }, { api_key: 'sk' }, { apiKey: 'sk' }, { thinking: { type: 'adaptive' } }, { betas: ['x'] }, { mcp_servers: [] }, { output_config: { effort: 'max' } }, { stream: true }, { metadata: {} }, { speed: 'fast' }, { container: 'c' }]) {
    rejects(base(extra), 400, /not accepted/);
  }
  for (const tier of [undefined, 'quick', 'default', 'claude-opus-5-5', 5]) rejects(base({ tier }), 400, /tier/);
});

test('validate: message shape', () => {
  for (const body of [null, [], 'x']) rejects(body, 400);
  for (const messages of [undefined, [], 'hi', [null], [{ role: 'system', content: 'x' }], [user('')], [{ role: 'user', content: [] }], [{ role: 'user', content: 5 }]]) rejects(base({ messages }), 400);
  rejects(base({ messages: [{ role: 'assistant', content: 'hi' }, user('x')] }), 400, /start and end with a user/);
  rejects(base({ messages: [user('x'), { role: 'assistant', content: '{"prefill":' }] }), 400, /start and end with a user/);
  rejects(base({ messages: Array.from({ length: AI_LIMITS.maxMessages + 1 }, () => user('x')) }), 400, /at most/);
  rejects(base({ system: ['x'] }), 400, /system/);
  rejects(base({ system: 's'.repeat(AI_LIMITS.maxSystemBytes + 1) }), 413);
});

test('validate: only the block types each role may carry, rebuilt from an allowlist', () => {
  const body = base({
    tools: [lookup],
    messages: [
      { role: 'user', content: [png(8), { type: 'text', text: 'Look', cache_control: { type: 'ephemeral', ttl: '1h' } }] },
      { role: 'assistant', content: [
        { type: 'thinking', thinking: '', signature: 'sig==', extra: 1 },
        { type: 'redacted_thinking', data: 'opaque' },
        { type: 'fallback', from: { model: 'claude-opus-5-5', x: 1 }, to: { model: 'claude-opus-5' }, trigger: { type: 'refusal' } },
        { type: 'text', text: 'Checking.', citations: null },
        { type: 'tool_use', id: 'toolu_1', name: 'lookup_guide', input: { query: 'creatine' }, caller: { type: 'direct' } },
      ] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '[]', is_error: false, cache_control: {} }] },
    ],
  });
  assert.deepEqual(validateRequest(body).messages, [
    { role: 'user', content: [png(8), { type: 'text', text: 'Look' }] },
    { role: 'assistant', content: [
      { type: 'thinking', thinking: '', signature: 'sig==' },
      { type: 'redacted_thinking', data: 'opaque' },
      { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
      { type: 'text', text: 'Checking.' },
      { type: 'tool_use', id: 'toolu_1', name: 'lookup_guide', input: { query: 'creatine' } },
    ] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '[]' }] },
  ]);

  const inUser = block => base({ tools: [lookup], messages: [{ role: 'user', content: [block] }] });
  const inAssistant = block => base({ tools: [lookup], messages: [user('x'), { role: 'assistant', content: [block] }, user('y')] });
  for (const block of [
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AAAA' } },
    { type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } },
    { type: 'image', source: { type: 'file', file_id: 'file_1' } },
    { type: 'tool_use', id: 't', name: 'lookup_guide', input: {} },
    { type: 'thinking', thinking: 'x', signature: 's' },
    { type: 'server_tool_use', id: 's', name: 'web_search', input: {} },
    { type: 'text' }, { type: 'text', text: '' }, 'text', null,
  ]) rejects(inUser(block), 400);
  for (const block of [
    png(8), { type: 'tool_result', tool_use_id: 't', content: 'x' },
    { type: 'server_tool_use', id: 's', name: 'web_search', input: {} },
    { type: 'tool_use', id: 't', name: 'bad name', input: {} },
    { type: 'tool_use', id: 't', name: 'lookup_guide', input: 'x' },
    { type: 'thinking', thinking: 'x' },
    { type: 'fallback', from: { model: 'a' } },
  ]) rejects(inAssistant(block), 400);

  // Tool blocks are meaningless without tools, and fallback blocks without the fallback beta.
  rejects(base({ messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'x' }] }] }), 400, /need tools/);
  rejects(inAssistant({ type: 'fallback', from: { model: 'a' }, to: { model: 'b' } }), 400, /fallback/, { fallback: false });
});

test('validate: images are limited in type, size and number', () => {
  const withImages = blocks => base({ messages: [{ role: 'user', content: [...blocks, { type: 'text', text: 'Look' }] }] });
  const { maxCount, maxInputBytes } = AI_LIMITS.images;
  assert.equal(validateRequest(withImages(Array.from({ length: maxCount }, () => png(16)))).messages[0].content.length, maxCount + 1);
  rejects(withImages(Array.from({ length: maxCount + 1 }, () => png(16))), 400, /at most 6 images/);
  // The count is across the whole conversation, not per message.
  rejects(base({ messages: [{ role: 'user', content: Array.from({ length: 4 }, () => png(16)) }, { role: 'assistant', content: 'ok' }, { role: 'user', content: Array.from({ length: 3 }, () => png(16)) }] }), 400, /at most 6 images/);

  const fits = Math.floor(maxInputBytes / 3) * 4;
  assert.ok(validateRequest(withImages([png(fits)])));
  rejects(withImages([png(fits + 8)]), 413, /over/);
  for (const media_type of ['image/svg+xml', 'image/heic', 'application/pdf', 'text/html', undefined]) {
    rejects(withImages([{ type: 'image', source: { type: 'base64', media_type, data: 'AAAA' } }]), 400, /media_type/);
  }
  for (const data of ['', 'not base64!', 'AAAA\nAAAA', 'data:image/png;base64,AAAA', 5]) {
    rejects(withImages([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data } }]), 400);
  }
});

test('validate: tools are custom function schemas only', () => {
  const v = validateRequest(base({ tools: [lookup, { name: 'get_my_data', description: 'His numbers.', input_schema: { type: 'object', properties: {} } }], tool_choice: { type: 'none', disable_parallel_tool_use: true } }));
  assert.deepEqual(v.tools[0], lookup);
  assert.deepEqual(v.tool_choice, { type: 'none' });

  const tool = over => base({ tools: [{ ...lookup, ...over }] });
  // Anthropic-hosted tools carry a `type`; they would run (and bill) on the owner's account.
  rejects(base({ tools: [{ type: 'web_search_20260318', name: 'web_search' }] }), 400, /type is not accepted/);
  rejects(base({ tools: [{ type: 'code_execution_20260120', name: 'code_execution' }] }), 400);
  rejects(base({ tools: [{ type: 'bash_20250124', name: 'bash' }] }), 400);
  rejects(tool({ type: 'custom' }), 400, /type is not accepted/);
  rejects(tool({ strict: true }), 400);
  rejects(tool({ cache_control: { type: 'ephemeral' } }), 400);
  rejects(tool({ name: 'has space' }), 400);
  rejects(tool({ name: 'n'.repeat(65) }), 400);
  rejects(tool({ description: '' }), 400);
  rejects(tool({ description: 'd'.repeat(AI_LIMITS.maxToolDescriptionBytes + 1) }), 400);
  rejects(tool({ input_schema: undefined }), 400);
  rejects(tool({ input_schema: { type: 'string' } }), 400);
  rejects(tool({ input_schema: { type: 'object', properties: { q: { description: 'x'.repeat(AI_LIMITS.maxToolSchemaBytes) } } } }), 400, /over/);
  rejects(base({ tools: [lookup, lookup] }), 400, /twice/);
  rejects(base({ tools: [] }), 400);
  rejects(base({ tools: Array.from({ length: AI_LIMITS.maxTools + 1 }, (_, i) => ({ ...lookup, name: 'tool_' + i })) }), 400, /at most 16 tools/);

  for (const tool_choice of [{ type: 'any' }, { type: 'tool', name: 'lookup_guide' }, 'none', null]) rejects(base({ tools: [lookup], tool_choice }), 400, /tool_choice/);
  rejects(base({ tool_choice: { type: 'none' } }), 400, /needs tools/);
});

test('validate: total text is capped; image bytes do not count toward it', () => {
  const chunk = 'x'.repeat(200 * 1024);
  assert.ok(validateRequest(base({ messages: [user(chunk), { role: 'assistant', content: 'ok' }, user(chunk)] })));
  rejects(base({ messages: [user(chunk), { role: 'assistant', content: 'ok' }, user(chunk), { role: 'assistant', content: 'ok' }, user(chunk), { role: 'assistant', content: 'ok' }, user(chunk)] }), 413, /request text/);
  assert.ok(validateRequest(base({ messages: [{ role: 'user', content: [png(1024 * 1024), png(1024 * 1024), { type: 'text', text: chunk }] }] })));
  rejects(base({ tools: [lookup], messages: [user('x'), { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'lookup_guide', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'r'.repeat(AI_LIMITS.maxToolResultBytes + 1) }] }] }), 413);
});

test('validate: output_schema', () => {
  const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false };
  assert.deepEqual(validateRequest(base({ output_schema: schema })).output_schema, schema);
  rejects(base({ output_schema: 'json' }), 400);
  rejects(base({ output_schema: { description: 'x'.repeat(AI_LIMITS.maxOutputSchemaBytes) } }), 400);
});

/* ---------- relay shaping ---------- */
test('buildParams: the server picks model, max_tokens and effort from the tier', () => {
  const config = loadAIConfig({ ANTHROPIC_API_KEY: 'k' });
  assert.deepEqual(buildParams(validateRequest(base({ system: 'S' })), config), {
    model: 'claude-opus-5-5', max_tokens: 16000, system: 'S', messages: [user('Return JSON')],
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
  });
  assert.deepEqual(buildParams(validateRequest(base({ tier: 'fast' })), loadAIConfig({ ANTHROPIC_API_KEY: 'k', AI_REFUSAL_FALLBACK: 'off', AI_MODEL_FAST: 'claude-haiku-4-5', AI_EFFORT_FAST: 'none' })), {
    model: 'claude-haiku-4-5', max_tokens: 8000, messages: [user('Return JSON')],
  });

  const schema = { type: 'object', properties: {}, additionalProperties: false };
  const withTools = buildParams(validateRequest(base({ tools: [lookup], tool_choice: { type: 'none' }, output_schema: schema })), config);
  assert.deepEqual(withTools.tools, [lookup]);
  assert.deepEqual(withTools.tool_choice, { type: 'none' });
  assert.deepEqual(withTools.cache_control, { type: 'ephemeral' });
  assert.deepEqual(withTools.output_config, { effort: 'medium', format: { type: 'json_schema', schema } });
  for (const k of ['thinking', 'temperature', 'top_p', 'top_k', 'stream']) assert.ok(!(k in withTools), k);
});

test('shapeResponse: returns content, stop_reason and token counts only', () => {
  const shaped = shapeResponse({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', container: null, stop_details: null,
    stop_reason: 'tool_use',
    usage: { input_tokens: 120, output_tokens: 45, cache_read_input_tokens: 900, server_tool_use: null, iterations: [] },
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' }, trigger: { type: 'refusal', category: 'bio' } },
      { type: 'text', text: 'Let me check.', citations: null },
      { type: 'tool_use', id: 'toolu_1', name: 'lookup_guide', input: { query: 'spf' }, caller: { type: 'direct' } },
      { type: 'server_tool_use', id: 'x', name: 'web_search', input: {} },
    ],
  });
  assert.deepEqual(shaped, {
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-5' } },
      { type: 'text', text: 'Let me check.' },
      { type: 'tool_use', id: 'toolu_1', name: 'lookup_guide', input: { query: 'spf' } },
    ],
    stop_reason: 'tool_use',
    usage: { input_tokens: 120, output_tokens: 45 },
  });
  // What comes out is accepted back in as the next round's assistant turn.
  const next = base({ tools: [lookup], messages: [user('x'), { role: 'assistant', content: shaped.content }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '[]' }] }] });
  assert.deepEqual(validateRequest(next).messages[1].content, shaped.content);
});

/* ---------- web search: one switch, one tool, written by the server ---------- */
const SEARCH = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'course price' }, caller: { type: 'direct' } };
const RESULT = { type: 'web_search_result', url: 'https://example.org/course', title: 'The course', encrypted_content: 'ENC1', page_age: '3 May 2026' };
const RESULTS = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [RESULT], caller: { type: 'direct' } };
const CITE = { type: 'web_search_result_location', url: 'https://example.org/course', title: 'The course', encrypted_index: 'IDX1', cited_text: 'It costs 300.' };
const CITED = { type: 'text', text: '{"reply":"It costs 300."}', citations: [CITE] };
const WEB_TOOL = { type: 'web_search_20260318', name: 'web_search', max_uses: 3, allowed_callers: ['direct'] };

test('web: while the switch is off the key is refused, and so is every way around it', () => {
  rejects(base({ web: true }), 400, /web lookup is switched off/);
  rejects(base({ web: false }), 400, /switched off/);
  rejects(base({ web: true }), 400, /switched off/, { web: false });
  // With the switch on it is a boolean and nothing else.
  assert.equal(validateRequest(base({ web: true }), { web: true }).web, true);
  assert.ok(!('web' in validateRequest(base({ web: false }), { web: true })));
  assert.ok(!('web' in validateRequest(base(), { web: true })));
  for (const web of [1, 'true', {}, { max_uses: 50 }, WEB_TOOL, [WEB_TOOL], null]) rejects(base({ web }), 400, /true or false/, { web: true });
  // A client-supplied server tool is refused whether the switch is on or off, with or without `web`.
  for (const opts of [undefined, { web: true }]) {
    for (const extra of [{}, opts ? { web: true } : {}]) {
      rejects(base({ ...extra, tools: [WEB_TOOL] }), 400, /is not accepted/, opts);
      rejects(base({ ...extra, tools: [{ type: 'web_search_20260318', name: 'web_search' }] }), 400, /type is not accepted/, opts);
      rejects(base({ ...extra, tools: [{ type: 'web_fetch_20260318', name: 'web_fetch' }] }), 400, /type is not accepted/, opts);
      rejects(base({ ...extra, tools: [{ ...lookup, max_uses: 9 }] }), 400, /max_uses is not accepted/, opts);
    }
  }
  // The name belongs to the server's tool while web is on, and a fixed output format cannot hold citations.
  rejects(base({ web: true, tools: [{ ...lookup, name: 'web_search' }] }), 400, /cannot be named web_search/, { web: true });
  assert.ok(validateRequest(base({ tools: [{ ...lookup, name: 'web_search' }] }), { web: true }));
  rejects(base({ web: true, output_schema: { type: 'object' } }), 400, /cannot be combined with web/, { web: true });
});

test('web: the server adds the tool itself, with its own limits', () => {
  const on = loadAIConfig({ ANTHROPIC_API_KEY: 'k', AI_WEB_SEARCH: '1' }), off = loadAIConfig({ ANTHROPIC_API_KEY: 'k' });
  const alone = buildParams(validateRequest(base({ web: true }), { web: true }), on);
  assert.deepEqual(alone.tools, [WEB_TOOL]);
  const both = buildParams(validateRequest(base({ web: true, tools: [lookup] }), { web: true }), on);
  assert.deepEqual(both.tools, [lookup, WEB_TOOL]);
  assert.equal(AI_LIMITS.web.maxUses, 3);
  // Not asked for, or asked for on a server where it is off: no server tool reaches Anthropic.
  assert.deepEqual(buildParams(validateRequest(base({ tools: [lookup] }), { web: true }), on).tools, [lookup]);
  assert.ok(!('tools' in buildParams(validateRequest(base(), { web: true }), on)));
  assert.ok(!('tools' in buildParams({ tier: 'complex', messages: [user('x')], web: true }, off)));
  // Each request gets its own copy: nothing a caller does to one can change the next.
  alone.tools[0].allowed_callers.push('code_execution_20260120');
  alone.tools[0].max_uses = 99;
  assert.deepEqual(buildParams(validateRequest(base({ web: true }), { web: true }), on).tools, [WEB_TOOL]);
});

test('web: search blocks and citations come back bounded, with a plain list of sources', () => {
  const upstream = {
    stop_reason: 'tool_use', usage: { input_tokens: 9, output_tokens: 4, server_tool_use: { web_search_requests: 1 } },
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { ...SEARCH, extra: 'dropped' },
      { ...RESULTS, content: [
        { ...RESULT, extra: 'dropped' },
        { type: 'web_search_result', url: 'http://insecure.example/x', title: 'Plain http', encrypted_content: 'ENC2', page_age: null },
        { type: 'web_search_result', url: 'javascript:alert(1)', title: 'Not a page', encrypted_content: 'ENC3', page_age: null },
        { type: 'web_search_result', url: 'https://user:pw@example.org/secret', title: 'With credentials', encrypted_content: 'ENC4', page_age: null },
        { type: 'web_search_result', url: 'https://example.org/b', title: ' Second\n<b>page</b> ' + 't'.repeat(400), encrypted_content: 'ENC5', page_age: null },
      ] },
      { ...CITED, citations: [CITE, { type: 'char_location', cited_text: 'x', document_index: 0, start_char_index: 0, end_char_index: 1 }] },
      { type: 'server_tool_use', id: 'srvtoolu_2', name: 'code_execution', input: {} },
      { type: 'code_execution_tool_result', tool_use_id: 'srvtoolu_2', content: {} },
      { type: 'tool_use', id: 'toolu_1', name: 'lookup_guide', input: { query: 'x' } },
    ],
  };
  // Without `web` the reply is what it always was: no search blocks, no citations, no sources.
  assert.deepEqual(shapeResponse(upstream).content.map(b => b.type), ['thinking', 'text', 'tool_use']);
  assert.ok(!('citations' in shapeResponse(upstream).content[1]) && !('sources' in shapeResponse(upstream)));

  const shaped = shapeResponse(upstream, { web: true });
  assert.deepEqual(shaped.content.map(b => b.type), ['thinking', 'server_tool_use', 'web_search_tool_result', 'text', 'tool_use']);
  assert.deepEqual(shaped.content[1], SEARCH);
  assert.deepEqual(shaped.content[2].content[0], RESULT);
  assert.equal(shaped.content[2].content.length, 5, 'the results go back to Claude whole: only it can read them');
  assert.deepEqual(shaped.content[3], CITED);
  // What a person is shown: https pages only, once each, cited ones first, short titles.
  assert.deepEqual(shaped.sources.map(x => x.url), ['https://example.org/course', 'https://example.org/b']);
  assert.deepEqual(shaped.sources[0], { url: 'https://example.org/course', title: 'The course', age: '3 May 2026' });
  assert.equal(shaped.sources[1].title.length, 200);
  assert.ok(!/[\n\r]/.test(shaped.sources[1].title));

  // What comes out is accepted back in, unchanged, as the next round's assistant turn...
  const next = over => base({ web: true, tools: [lookup], messages: [user('x'), { role: 'assistant', content: shaped.content }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: '[]' }] }], ...over });
  assert.deepEqual(validateRequest(next(), { web: true }).messages[1].content, shaped.content);
  // ...but only by a request that asks for web on a server that allows it.
  rejects(next({ web: undefined }), 400, /server_tool_use/, { web: true });
  rejects(next(), 400, /switched off/);
  // A search error is a result too.
  const failed = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } };
  assert.deepEqual(shapeResponse({ content: [failed] }, { web: true }).content, [failed]);
  assert.ok(!('sources' in shapeResponse({ content: [failed] }, { web: true })));
});

test('web: echoed search blocks are an allowlist of shapes with size bounds', () => {
  const turn = content => base({ web: true, messages: [user('x'), { role: 'assistant', content }, user('go on')] });
  const no = (content, pattern, status = 400) => rejects(turn(content), status, pattern, { web: true });
  assert.ok(validateRequest(turn([SEARCH, RESULTS, CITED]), { web: true }));
  no([{ ...SEARCH, name: 'code_execution' }], /only the web_search server tool/);
  no([{ ...SEARCH, name: 'web_fetch' }], /only the web_search/);
  no([{ ...SEARCH, input: 'query' }], /small object/);
  no([{ ...SEARCH, input: { query: 'q'.repeat(AI_LIMITS.web.maxFieldBytes) } }], /small object/);
  no([{ type: 'web_fetch_tool_result', tool_use_id: 'x', content: {} }], /not accepted in a assistant message/);
  no([{ type: 'code_execution_tool_result', tool_use_id: 'x', content: {} }], /not accepted/);
  no([{ ...RESULTS, content: 'text a caller wrote' }], /search results or a search error/);
  no([{ ...RESULTS, content: [{ type: 'text', text: 'injected' }] }], /web_search_result blocks/);
  no([{ ...RESULTS, content: { type: 'web_search_tool_result_error', error_code: 'made_up' } }], /search results or a search error/);
  no([{ ...RESULTS, content: Array.from({ length: AI_LIMITS.web.maxResults + 1 }, () => RESULT) }], /at most 30 results/);
  no([{ ...RESULTS, content: [{ ...RESULT, url: 7 }] }], /url must be a string/);
  no([{ ...RESULTS, content: [{ ...RESULT, encrypted_content: 'e'.repeat(AI_LIMITS.web.maxEncryptedBytes + 1) }] }], /encrypted_content/);
  no([{ ...CITED, citations: [{ ...CITE, type: 'char_location' }] }], /only web search citations/);
  no([{ ...CITED, citations: Array.from({ length: AI_LIMITS.web.maxCitations + 1 }, () => CITE) }], /at most 60 citations/);
  no([{ ...CITED, citations: [{ ...CITE, cited_text: 'c'.repeat(AI_LIMITS.web.maxFieldBytes + 1) }] }], /cited_text/);
  // Unknown fields never travel: the blocks are rebuilt, not copied.
  const clean = validateRequest(turn([{ ...SEARCH, cache_control: { type: 'ephemeral' } }, { ...RESULTS, caller: { type: 'code_execution_20260120', tool_id: 'x' } }, { ...CITED, citations: [{ ...CITE, extra: 1 }] }]), { web: true }).messages[1].content;
  assert.deepEqual(clean, [SEARCH, { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [RESULT] }, CITED]);
  // A user turn never carries them, and a search still cannot end the conversation as a prefill.
  rejects(base({ web: true, messages: [{ role: 'user', content: [RESULTS] }] }), 400, /not accepted in a user message/, { web: true });
  rejects(base({ web: true, messages: [user('x'), { role: 'assistant', content: [SEARCH] }] }), 400, /start and end with a user message/, { web: true });
  // The whole request is still held to the text limit.
  const big = { ...RESULT, encrypted_content: 'e'.repeat(AI_LIMITS.web.maxEncryptedBytes) };
  no([{ ...RESULTS, content: [big, big, big] }], /request text/, 413);
});

const apiError = (status, type) => Anthropic.APIError.generate(status, { type: 'error', error: { type, message: 'upstream said no' } }, 'upstream said no', new Headers());

test('mapUpstreamError: upstream failures become the client codes', () => {
  const code = err => { const m = mapUpstreamError(err); return m && [m.status, m.code]; };
  assert.deepEqual(code(apiError(413, 'request_too_large')), [413, 'prompt_too_large']);
  assert.deepEqual(code(apiError(429, 'rate_limit_error')), [429, 'rate_limited']);
  assert.deepEqual(code(apiError(529, 'overloaded_error')), [429, 'rate_limited']);
  assert.deepEqual(code(apiError(400, 'invalid_request_error')), [502, 'unavailable']);
  assert.deepEqual(code(apiError(401, 'authentication_error')), [502, 'unavailable']);
  assert.deepEqual(code(apiError(404, 'not_found_error')), [502, 'unavailable']);
  assert.deepEqual(code(apiError(500, 'api_error')), [502, 'unavailable']);
  assert.deepEqual(code(new Anthropic.APIConnectionError({ message: 'down' })), [502, 'unavailable']);
  assert.deepEqual(code(new Anthropic.APIConnectionTimeoutError()), [504, 'unavailable']);
  assert.equal(code(new Anthropic.APIUserAbortError()), null);
  assert.throws(() => mapUpstreamError(new TypeError('a bug')), TypeError);
});

/* ---------- routes ---------- */
const AI_ON = { ANTHROPIC_API_KEY: 'sk-test-key' };

test('routes: 401 without a session, 503 without a key', async t => {
  const off = await startApp({ anthropic: stubAnthropic() });
  t.after(off.close);
  assert.equal((await off.request('GET', '/api/config')).body.ai, false);
  assert.equal((await off.request('GET', '/api/ai/limits')).status, 401);
  const cookie = off.signIn();
  for (const r of [await off.request('GET', '/api/ai/limits', { cookie }), await off.request('POST', '/api/ai/messages', { cookie, body: base() })]) {
    assert.equal(r.status, 503);
    assert.equal(r.body.code, 'unavailable');
  }

  const stub = stubAnthropic();
  const on = await startApp({ env: AI_ON, anthropic: stub });
  t.after(on.close);
  assert.equal((await on.request('GET', '/api/config')).body.ai, true);
  for (const r of [await on.request('GET', '/api/ai/limits'), await on.request('POST', '/api/ai/messages', { body: base() }), await on.request('POST', '/api/ai/messages', { cookie: 'peaksid=forged.sig', body: base() })]) {
    assert.equal(r.status, 401);
    assert.equal(r.body.code, 'not_granted');
  }
  assert.equal(stub.calls.length, 0);
});

test('routes: limits', async t => {
  const s = await startApp({ env: { ...AI_ON, AI_DAILY_LIMIT: '7' }, anthropic: stubAnthropic([message('{}')]) });
  t.after(s.close);
  const cookie = s.signIn();
  const want = used => ({ tools: true, maxTools: 16, web: false, maxPromptBytes: 262144, images: { mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxInputBytes: 2097152, maxCount: 6 }, tiers: ['fast', 'complex'], daily: { limit: 7, used } });
  assert.deepEqual((await s.request('GET', '/api/ai/limits', { cookie })).body, want(0));
  await s.request('POST', '/api/ai/messages', { cookie, body: base() });
  assert.deepEqual((await s.request('GET', '/api/ai/limits', { cookie })).body, want(1));
});

test('routes: a valid request is relayed with server-chosen settings and a trimmed response', async t => {
  const stub = stubAnthropic([message([{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"ok":true}', citations: null }], { id: 'msg_1', stop_details: null })]);
  const lines = [];
  const s = await startApp({ env: AI_ON, anthropic: stub, log: { log: l => lines.push(l), error: l => lines.push(l) } });
  t.after(s.close);
  const cookie = s.signIn('u1');
  const secret = 'my private diary entry';
  const r = await s.request('POST', '/api/ai/messages', { cookie, body: base({ system: 'JSON only', messages: [user(secret)] }) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } });

  assert.equal(stub.calls.length, 1);
  const { endpoint, params, options } = stub.calls[0];
  assert.equal(endpoint, 'beta.messages');
  assert.deepEqual(params, { model: 'claude-opus-5-5', max_tokens: 16000, system: 'JSON only', messages: [user(secret)], output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  assert.ok(options.signal instanceof AbortSignal);

  // One log line per call, with no prompt or reply text and no key in it.
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^ai uid=u1 tier=complex model=claude-test stop=end_turn in=10 out=5 ms=\d+$/);
  assert.ok(!lines.join('\n').includes(secret) && !lines.join('\n').includes('sk-test-key'));
});

test('routes: web search is reported in the limits and relayed only when the switch is on', async t => {
  const searched = message([{ ...SEARCH }, { ...RESULTS }, { ...CITED }], { usage: { input_tokens: 30, output_tokens: 12, server_tool_use: { web_search_requests: 1 } } });
  const stub = stubAnthropic([searched]);
  const lines = [];
  const on = await startApp({ env: { ...AI_ON, AI_WEB_SEARCH: '1', AI_DAILY_LIMIT: '2' }, anthropic: stub, log: { log: l => lines.push(l), error: l => lines.push(l) } });
  t.after(on.close);
  const cookie = on.signIn('u1');
  assert.equal((await on.request('GET', '/api/ai/limits', { cookie })).body.web, true);

  const r = await on.request('POST', '/api/ai/messages', { cookie, body: base({ web: true, tools: [lookup] }) });
  assert.equal(r.status, 200);
  assert.deepEqual(stub.calls[0].params.tools, [lookup, WEB_TOOL]);
  assert.deepEqual(r.body.content, [SEARCH, RESULTS, CITED]);
  assert.deepEqual(r.body.sources, [{ url: 'https://example.org/course', title: 'The course', age: '3 May 2026' }]);
  assert.match(lines[0], /^ai uid=u1 tier=complex model=claude-test stop=end_turn in=30 out=12 ms=\d+ web=1$/);
  assert.ok(!lines.join('\n').includes('course price') && !lines.join('\n').includes('example.org'));

  // A client-supplied server tool is refused before anything is spent, switch on or not.
  for (const body of [base({ web: true, tools: [WEB_TOOL] }), base({ tools: [WEB_TOOL] }), base({ web: { type: 'web_search_20260318', max_uses: 50 } })]) {
    const bad = await on.request('POST', '/api/ai/messages', { cookie, body });
    assert.deepEqual([bad.status, bad.body.code], [400, 'invalid_request']);
  }
  assert.equal(stub.calls.length, 1);
  // A web call counts against the same budget as any other.
  assert.equal(on.app.ai.limiter.used('u1'), 1);
  stub.replies.push(message('{}'));
  assert.equal((await on.request('POST', '/api/ai/messages', { cookie, body: base({ web: true }) })).status, 200);
  const over = await on.request('POST', '/api/ai/messages', { cookie, body: base({ web: true }) });
  assert.deepEqual([over.status, over.body.reason], [429, 'daily_limit']);

  // Switch off (the default): the limits say so and the key is a 400 that reaches neither Claude nor the budget.
  const offStub = stubAnthropic();
  const off = await startApp({ env: AI_ON, anthropic: offStub });
  t.after(off.close);
  const c2 = off.signIn('u2');
  assert.equal((await off.request('GET', '/api/ai/limits', { cookie: c2 })).body.web, false);
  const refused = await off.request('POST', '/api/ai/messages', { cookie: c2, body: base({ web: true }) });
  assert.deepEqual([refused.status, refused.body.code], [400, 'invalid_request']);
  assert.match(refused.body.error, /switched off/);
  assert.equal(offStub.calls.length, 0);
  assert.equal(off.app.ai.limiter.used('u2'), 0);
});

test('routes: a search the API paused is continued, a bounded number of times', async t => {
  const paused = n => message([{ type: 'text', text: 'Looking. ' }, { ...SEARCH, id: 'srvtoolu_' + n }], { stop_reason: 'pause_turn', container: { id: 'container_' + n }, usage: { input_tokens: 5, output_tokens: 2, server_tool_use: { web_search_requests: 1 } } });
  const stub = stubAnthropic([paused(1), message([{ ...RESULTS }, { ...CITED }], { usage: { input_tokens: 7, output_tokens: 3 } })]);
  const s = await startApp({ env: { ...AI_ON, AI_WEB_SEARCH: '1' }, anthropic: stub });
  t.after(s.close);
  const cookie = s.signIn();
  const post = body => s.request('POST', '/api/ai/messages', { cookie, body });

  const r = await post(base({ web: true }));
  assert.equal(r.status, 200);
  // The paused reply went back unchanged as an assistant turn, with nothing added after it.
  assert.equal(stub.calls.length, 2);
  assert.deepEqual(stub.calls[1].params.messages, [user('Return JSON'), { role: 'assistant', content: [{ type: 'text', text: 'Looking. ' }, { ...SEARCH, id: 'srvtoolu_1' }] }]);
  assert.equal(stub.calls[1].params.container, 'container_1');
  assert.deepEqual(stub.calls[1].params.tools, [WEB_TOOL]);
  // The browser gets one turn: both parts, and the tokens of both.
  assert.deepEqual(r.body.content.map(b => b.type), ['text', 'server_tool_use', 'web_search_tool_result', 'text']);
  assert.deepEqual([r.body.stop_reason, r.body.usage], ['end_turn', { input_tokens: 12, output_tokens: 5 }]);
  assert.equal(s.app.ai.limiter.used('user1'), 1, 'one relay call, however many resumes');

  // Still paused after two resumes: an error, not a half answer.
  stub.replies.push(paused(1), paused(2), paused(3));
  const stuck = await post(base({ web: true }));
  assert.deepEqual([stuck.status, stuck.body.code], [504, 'unavailable']);
  assert.equal(stub.calls.length, 5);

  // Without `web` a pause is not resumed: nothing in such a call can pause.
  stub.replies.push(message('{}', { stop_reason: 'pause_turn' }));
  assert.equal((await post(base())).status, 504);
  assert.equal(stub.calls.length, 6);
});

test('routes: resumed searches stay inside one deadline under the proxy timeout', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const paused = message([{ type: 'text', text: 'Looking. ' }, { ...SEARCH, id: 'srvtoolu_1' }], { stop_reason: 'pause_turn' });
  // the first attempt takes 300 s: the resume may use only what is left of the call's budget, once
  const slow = (ms, reply) => () => { t.mock.timers.tick(ms); return reply; };
  const stub = stubAnthropic([slow(300_000, paused), message([{ ...RESULTS }, { ...CITED }])]);
  const s = await startApp({ env: { ...AI_ON, AI_WEB_SEARCH: '1' }, anthropic: stub });
  t.after(s.close);
  const cookie = s.signIn();
  const r = await s.request('POST', '/api/ai/messages', { cookie, body: base({ web: true }) });
  assert.equal(r.status, 200);
  assert.equal(stub.calls.length, 2);
  assert.deepEqual([stub.calls[1].options.timeout, stub.calls[1].options.maxRetries], [CALL_DEADLINE_MS - 300_000, 0]);

  // with less than a minute of the budget left, a paused search is not continued
  stub.replies.push(slow(CALL_DEADLINE_MS - RESUME_MIN_MS + 1, paused));
  const late = await s.request('POST', '/api/ai/messages', { cookie, body: base({ web: true }) });
  assert.deepEqual([late.status, late.body.code], [504, 'unavailable']);
  assert.equal(stub.calls.length, 3);
});

test('routes: without the fallback beta the plain Messages endpoint is used', async t => {
  const stub = stubAnthropic([message('{}')]);
  const s = await startApp({ env: { ...AI_ON, AI_REFUSAL_FALLBACK: '0', AI_MODEL_FAST: 'claude-sonnet-5-5' }, anthropic: stub });
  t.after(s.close);
  assert.equal((await s.request('POST', '/api/ai/messages', { cookie: s.signIn(), body: base({ tier: 'fast' }) })).status, 200);
  assert.equal(stub.calls[0].endpoint, 'messages');
  assert.deepEqual(stub.calls[0].params, { model: 'claude-sonnet-5-5', max_tokens: 8000, messages: [user('Return JSON')], output_config: { effort: 'low' } });
});

test('routes: invalid and oversized requests never reach Claude or the budget', async t => {
  const stub = stubAnthropic();
  const s = await startApp({ env: AI_ON, anthropic: stub });
  t.after(s.close);
  const cookie = s.signIn();
  const post = (body, raw) => s.request('POST', '/api/ai/messages', { cookie, body, raw });

  let r = await post(base({ model: 'claude-fable-5-2' }));
  assert.deepEqual([r.status, r.body.code], [400, 'invalid_request']);
  r = await post(undefined, '{broken');
  assert.deepEqual([r.status, r.body.code], [400, 'invalid_request']);
  r = await post(base({ messages: [user('x'.repeat(700 * 1024))] }));
  assert.deepEqual([r.status, r.body.code], [413, 'prompt_too_large']);
  r = await post(base({ messages: [user('x'.repeat(AI_LIMITS.maxBodyBytes))] }));
  assert.deepEqual([r.status, r.body.code], [413, 'prompt_too_large']);

  assert.equal(stub.calls.length, 0);
  assert.equal(s.app.ai.limiter.used('user1'), 0);
});

test('routes: daily budget and concurrency answer 429 rate_limited', async t => {
  const gates = [];
  const slow = () => new Promise(resolve => gates.push(() => resolve(message('{}'))));
  const stub = stubAnthropic([slow, slow, message('{}'), message('{}')]);
  const s = await startApp({ env: { ...AI_ON, AI_DAILY_LIMIT: '4', AI_DAILY_LIMIT_TOTAL: '5' }, anthropic: stub });
  t.after(s.close);
  const a = s.signIn('a'), b = s.signIn('b');
  const post = cookie => s.request('POST', '/api/ai/messages', { cookie, body: base() });

  const first = post(a), second = post(a);
  while (gates.length < 2) await new Promise(r => setTimeout(r, 5));
  let r = await post(a);
  assert.deepEqual([r.status, r.body.code, r.body.reason], [429, 'rate_limited', 'concurrency']);
  gates.forEach(open => open());
  assert.deepEqual([(await first).status, (await second).status], [200, 200]);

  assert.equal((await post(a)).status, 200);
  assert.equal((await post(a)).status, 200);
  r = await post(a);
  assert.deepEqual([r.status, r.body.code, r.body.reason], [429, 'rate_limited', 'daily_limit']);

  stub.replies.push(message('{}'));
  assert.equal((await post(b)).status, 200);
  r = await post(b);
  assert.deepEqual([r.status, r.body.code, r.body.reason], [429, 'rate_limited', 'instance_limit']);
  assert.equal(stub.calls.length, 5);
});

test('routes: upstream errors are mapped, logged without content, and refunded', async t => {
  const stub = stubAnthropic([apiError(429, 'rate_limit_error'), apiError(529, 'overloaded_error'), apiError(413, 'request_too_large'), apiError(401, 'authentication_error'), new Anthropic.APIConnectionError({ message: 'down' }), new TypeError('a bug')]);
  const lines = [];
  const s = await startApp({ env: AI_ON, anthropic: stub, log: { log() {}, error: (...a) => lines.push(a.map(String).join(' ')) } });
  t.after(s.close);
  const cookie = s.signIn();
  const post = () => s.request('POST', '/api/ai/messages', { cookie, body: base({ messages: [user('secret prompt text')] }) });
  const got = [];
  for (let i = 0; i < 6; i++) { const r = await post(); got.push([r.status, r.body.code]); }
  assert.deepEqual(got, [[429, 'rate_limited'], [429, 'rate_limited'], [413, 'prompt_too_large'], [502, 'unavailable'], [502, 'unavailable'], [500, undefined]]);
  // Failed upstream calls cost nothing; the crash is not refunded.
  assert.equal(s.app.ai.limiter.used('user1'), 1);
  assert.match(lines[3], /AuthenticationError status=401 type=authentication_error/);
  assert.ok(!lines.join('\n').includes('secret prompt text'));
});

test('routes: a caller that goes away aborts the upstream request', async t => {
  let seen;
  const stub = stubAnthropic([(params, options) => new Promise((resolve, reject) => {
    seen = options.signal;
    options.signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()));
  })]);
  const s = await startApp({ env: AI_ON, anthropic: stub });
  t.after(s.close);
  const ctl = new AbortController();
  const pending = fetch(s.url + '/api/ai/messages', { method: 'POST', headers: { Cookie: s.signIn(), 'Content-Type': 'application/json' }, body: JSON.stringify(base()), signal: ctl.signal });
  while (!seen) await new Promise(r => setTimeout(r, 5));
  ctl.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  while (!seen.aborted) await new Promise(r => setTimeout(r, 5));
  assert.equal(seen.aborted, true);
});

/* ---------- the real SDK, with only its HTTP transport replaced ---------- */
test('routes: what the Anthropic SDK actually sends and how its HTTP errors come back', async t => {
  const sent = [];
  const replies = [
    [200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ok":true}' }], usage: { input_tokens: 3, output_tokens: 4 } }],
    [429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }],
    [529, { type: 'error', error: { type: 'overloaded_error', message: 'busy' } }],
    [413, { type: 'error', error: { type: 'request_too_large', message: 'too big' } }],
    [404, { type: 'error', error: { type: 'not_found_error', message: 'model: nope' } }],
  ];
  const fakeFetch = async (url, init) => {
    sent.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const [status, body] = replies.shift();
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } });
  };
  const lines = [];
  const s = await startApp({ env: AI_ON, anthropic: new Anthropic({ apiKey: 'sk-test-key', fetch: fakeFetch, maxRetries: 0 }), log: { log() {}, error: l => lines.push(l) } });
  t.after(s.close);
  const cookie = s.signIn();
  const post = () => s.request('POST', '/api/ai/messages', { cookie, body: base({ tools: [lookup] }) });

  const ok = await post();
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { content: [{ type: 'text', text: '{"ok":true}' }], stop_reason: 'end_turn', usage: { input_tokens: 3, output_tokens: 4 } });
  const { url, headers, body } = sent[0];
  assert.equal(new URL(url).origin + new URL(url).pathname, 'https://api.anthropic.com/v1/messages');
  assert.equal(headers.get('anthropic-beta'), 'server-side-fallback-2026-07-01');
  assert.ok(headers.get('anthropic-version'));
  // `betas` travels as the header; everything else is the request body.
  assert.deepEqual(body, {
    model: 'claude-opus-5-5', max_tokens: 16000, messages: [user('Return JSON')],
    output_config: { effort: 'medium' }, tools: [lookup], cache_control: { type: 'ephemeral' }, fallbacks: 'default',
  });

  const codes = [];
  for (let i = 0; i < 4; i++) { const r = await post(); codes.push([r.status, r.body.code]); }
  assert.deepEqual(codes, [[429, 'rate_limited'], [429, 'rate_limited'], [413, 'prompt_too_large'], [502, 'unavailable']]);
  assert.match(lines[3], /NotFoundError status=404 type=not_found_error request=req_test message="/);
});
