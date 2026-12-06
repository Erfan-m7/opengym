/* Claude relay for the signed-in app: GET /api/ai/limits and POST /api/ai/messages.

   This endpoint spends the instance owner's API key, so it is a constrained relay rather than
   a proxy. The browser sends a tier, an optional system prompt, messages and custom tool
   schemas; everything else (model, max_tokens, effort, betas) is decided here. Requests are
   rebuilt field by field from an allowlist, so nothing the client adds (a model, a server
   tool, an API parameter) can reach Anthropic. Tools are never executed here: the browser runs
   them and sends the results back as the next request. Prompt content is never logged.

   One Anthropic-hosted tool can be switched on by the owner: web search (AI_WEB_SEARCH=1). The
   client may then send `web: true`, and nothing more; the tool definition is written here. */
import Anthropic from '@anthropic-ai/sdk';
import { json, readBody, HttpError, isPlainObject } from './http.js';

const KB = 1024, MB = 1024 * KB;

export const AI_LIMITS = Object.freeze({
  tiers: ['fast', 'complex'],
  maxPromptBytes: 256 * KB,       // text of one prompt; the browser client enforces it up front
  maxPayloadBytes: 640 * KB,      // everything except image data: prompt + tool rounds + thinking
  maxBodyBytes: 18 * MB,          // whole request body, images included
  maxMessages: 24,
  maxSystemBytes: 8 * KB,
  maxTools: 16,
  maxToolSchemaBytes: 4 * KB,
  maxToolDescriptionBytes: 1 * KB,
  maxToolResultBytes: 48 * KB,
  maxOutputSchemaBytes: 8 * KB,
  images: Object.freeze({
    mediaTypes: Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
    maxInputBytes: 2 * MB,        // decoded bytes per image as sent over the wire
    maxCount: 6,
  }),
  // Web search, when the owner has switched it on. Searches are billed per use on top of tokens.
  web: Object.freeze({
    maxUses: 3,                   // searches Claude may run in one relay call
    maxResumes: 2,                // times a turn the API paused mid-search is continued
    maxSources: 20,               // entries in the `sources` list sent to the browser
    maxResults: 30,               // results accepted back per search-result block
    maxCitations: 60,             // citations accepted back per text block
    maxFieldBytes: 16 * KB,       // a url, title, quoted passage or index
    maxEncryptedBytes: 256 * KB,  // one result's encrypted page content
  }),
});

// Model defaults: Claude Opus 5.5 for the reasoning-heavy features, Claude Haiku 5.5 for
// short routine parsing. Both run adaptive thinking by default, so `thinking` is left unset
// and depth is controlled with effort.
const DEFAULT_MODELS = { fast: 'claude-haiku-5-5', complex: 'claude-opus-5-5' };
const DEFAULT_EFFORT = { fast: 'low', complex: 'medium' };
// Thinking counts toward max_tokens, so even the fast tier needs headroom above its answer.
const MAX_TOKENS = { fast: 8000, complex: 16000 };
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
// The web search tool as this server defines it. `allowed_callers: ['direct']` keeps the search
// a plain tool call, so the only blocks it adds to a reply are the two accepted below (no code
// execution blocks, no container to carry between requests).
const WEB_SEARCH_TOOL = Object.freeze({ type: 'web_search_20260318', name: 'web_search', max_uses: AI_LIMITS.web.maxUses, allowed_callers: Object.freeze(['direct']) });
const WEB_ERRORS = ['invalid_tool_input', 'unavailable', 'max_uses_exceeded', 'too_many_requests', 'query_too_long', 'request_too_large'];
// One upstream attempt may run this long; with one retry a call can take about twice that,
// which is what the nginx proxy_read_timeout in web/nginx.conf is sized for.
const UPSTREAM_TIMEOUT_MS = 280_000;
// The whole relay call, resumed searches included, ends inside the proxy's 600 s. A paused search is
// only continued while enough of this budget is left for one more attempt, and that attempt gets
// what remains, without a retry.
const CALL_DEADLINE_MS = 560_000;
const RESUME_MIN_MS = 60_000;

const NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const MODEL_RE = /^[\w.:@-]{1,100}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const bytes = s => Buffer.byteLength(s, 'utf8');
const positiveInt = (v, fallback) => { const n = Number.parseInt(v, 10); return n >= 1 ? n : fallback; };

export function loadAIConfig(env = process.env) {
  const apiKey = (env.ANTHROPIC_API_KEY || '').trim();
  const model = (v, d) => (MODEL_RE.test((v || '').trim()) ? v.trim() : d);
  // "none" omits the effort parameter, for an overridden model that does not accept one.
  const effort = (v, d) => { v = (v || '').trim().toLowerCase(); return v === 'none' ? null : EFFORTS.includes(v) ? v : d; };
  const dailyLimit = positiveInt(env.AI_DAILY_LIMIT, 200);
  return {
    enabled: !!apiKey,
    apiKey,
    tiers: {
      fast: { model: model(env.AI_MODEL_FAST, DEFAULT_MODELS.fast), effort: effort(env.AI_EFFORT_FAST, DEFAULT_EFFORT.fast), maxTokens: MAX_TOKENS.fast },
      complex: { model: model(env.AI_MODEL_COMPLEX, DEFAULT_MODELS.complex), effort: effort(env.AI_EFFORT_COMPLEX, DEFAULT_EFFORT.complex), maxTokens: MAX_TOKENS.complex },
    },
    dailyLimit,
    // Open signup means anyone can mint accounts, so a per-user budget alone does not bound
    // the bill. This caps all users together.
    dailyLimitTotal: positiveInt(env.AI_DAILY_LIMIT_TOTAL, dailyLimit * 5),
    concurrency: 2,
    // Retry a request the safety classifiers decline on the model Anthropic recommends for it.
    fallback: !/^(0|false|no|off)$/i.test((env.AI_REFUSAL_FALLBACK || '').trim()),
    // Off unless asked for: lets a call that sends `web: true` use Anthropic's web search tool.
    web: /^(1|true|yes|on)$/i.test((env.AI_WEB_SEARCH || '').trim()),
  };
}

/* ---------- per-user budget (in memory; resets at 00:00 UTC and on restart) ---------- */
export function createLimiter({ perUser, total, concurrency, now = Date.now }) {
  let day = '', counts = new Map(), all = 0;
  const active = new Map();
  const roll = () => {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; counts = new Map(); all = 0; }
  };
  return {
    /** Reserves one relay call. Returns null when allowed, otherwise the reason it is not. */
    acquire(uid) {
      roll();
      if ((active.get(uid) || 0) >= concurrency) return 'concurrency';
      if ((counts.get(uid) || 0) >= perUser) return 'daily_limit';
      if (all >= total) return 'instance_limit';
      active.set(uid, (active.get(uid) || 0) + 1);
      counts.set(uid, (counts.get(uid) || 0) + 1);
      all++;
      return null;
    },
    /** Ends a reserved call. `refund` gives the budget unit back (the upstream call failed). */
    release(uid, refund = false) {
      const n = (active.get(uid) || 0) - 1;
      if (n > 0) active.set(uid, n); else active.delete(uid);
      if (!refund) return;
      roll();
      if (counts.get(uid) > 0) { counts.set(uid, counts.get(uid) - 1); all = Math.max(0, all - 1); }
    },
    used(uid) { roll(); return counts.get(uid) || 0; },
  };
}

/* ---------- request validation ---------- */
const bad = message => { throw new HttpError(400, message, 'invalid_request'); };
const tooLarge = message => { throw new HttpError(413, message, 'prompt_too_large'); };
const str = (v, what) => (typeof v === 'string' ? v : bad(`${what} must be a string`));
const jsonBytes = v => bytes(JSON.stringify(v));

function sanitizeTools(tools, L) {
  if (!Array.isArray(tools) || !tools.length) bad('tools must be a non-empty array');
  if (tools.length > L.maxTools) bad(`at most ${L.maxTools} tools`);
  const seen = new Set();
  return tools.map((t, i) => {
    const at = `tools[${i}]`;
    if (!isPlainObject(t)) bad(`${at} must be an object`);
    for (const k of Object.keys(t)) if (!['name', 'description', 'input_schema'].includes(k)) bad(`${at}.${k} is not accepted`);
    if (!NAME_RE.test(str(t.name, `${at}.name`))) bad(`${at}.name must be 1-64 of A-Z a-z 0-9 _ -`);
    if (seen.has(t.name)) bad(`${at}.name is used twice`);
    seen.add(t.name);
    const description = str(t.description, `${at}.description`);
    if (!description.trim() || bytes(description) > L.maxToolDescriptionBytes) bad(`${at}.description must be 1-${L.maxToolDescriptionBytes} bytes`);
    const schema = t.input_schema;
    if (!isPlainObject(schema) || schema.type !== 'object') bad(`${at}.input_schema must be a JSON Schema of type "object"`);
    if (jsonBytes(schema) > L.maxToolSchemaBytes) bad(`${at}.input_schema is over ${L.maxToolSchemaBytes} bytes`);
    return { name: t.name, description, input_schema: schema };
  });
}

/* ---------- web search blocks ----------
   A turn in which Claude searched carries three things the next request must hold unchanged:
   the `server_tool_use` block (the query), the `web_search_tool_result` block (the results,
   whose page content is encrypted and only Anthropic can read) and the citations on the text
   that quotes them. Each is rebuilt here field by field, the same way on the way out
   (shapeResponse) and on the way back in (validateRequest): known fields of the known types,
   nothing else. `fail` is called with a reason when a block is not one of them. */
const direct = c => (isPlainObject(c) && c.type === 'direct' ? { type: 'direct' } : undefined);

function webBlock(b, L, fail) {
  const s = (v, max, what) => (typeof v === 'string' && bytes(v) <= max ? v : fail(`${what} must be a string of at most ${max} bytes`));
  if (b.type === 'server_tool_use') {
    if (b.name !== 'web_search') return fail('only the web_search server tool is accepted');
    if (!isPlainObject(b.input) || jsonBytes(b.input) > L.maxFieldBytes) return fail('input must be a small object');
    const out = { type: 'server_tool_use', id: s(b.id, 200, 'id'), name: 'web_search', input: b.input };
    if (direct(b.caller)) out.caller = direct(b.caller);
    return out;
  }
  if (b.type === 'web_search_tool_result') {
    let content;
    if (Array.isArray(b.content)) {
      if (b.content.length > L.maxResults) return fail(`at most ${L.maxResults} results`);
      content = b.content.map(r => {
        if (!isPlainObject(r) || r.type !== 'web_search_result') return fail('content must hold web_search_result blocks');
        return {
          type: 'web_search_result', url: s(r.url, L.maxFieldBytes, 'url'), title: s(r.title, L.maxFieldBytes, 'title'),
          encrypted_content: s(r.encrypted_content, L.maxEncryptedBytes, 'encrypted_content'),
          page_age: typeof r.page_age === 'string' ? s(r.page_age, 200, 'page_age') : null,
        };
      });
    } else if (isPlainObject(b.content) && b.content.type === 'web_search_tool_result_error' && WEB_ERRORS.includes(b.content.error_code)) {
      content = { type: 'web_search_tool_result_error', error_code: b.content.error_code };
    } else return fail('content must be search results or a search error');
    const out = { type: 'web_search_tool_result', tool_use_id: s(b.tool_use_id, 200, 'tool_use_id'), content };
    if (direct(b.caller)) out.caller = direct(b.caller);
    return out;
  }
  return null;
}

// The citations of a text block: web search locations only.
function webCitations(list, L, fail) {
  if (!Array.isArray(list) || !list.length) return null;
  if (list.length > L.maxCitations) return fail(`at most ${L.maxCitations} citations`);
  const s = (v, what) => (typeof v === 'string' && bytes(v) <= L.maxFieldBytes ? v : fail(`${what} must be a string of at most ${L.maxFieldBytes} bytes`));
  return list.map(c => {
    if (!isPlainObject(c) || c.type !== 'web_search_result_location') return fail('only web search citations are accepted');
    return { type: 'web_search_result_location', url: s(c.url, 'url'), title: typeof c.title === 'string' ? s(c.title, 'title') : null, encrypted_index: s(c.encrypted_index, 'encrypted_index'), cited_text: s(c.cited_text, 'cited_text') };
  });
}

function sanitizeBlock(b, role, at, ctx) {
  if (!isPlainObject(b)) bad(`${at} must be an object`);
  if (role === 'user') {
    if (b.type === 'text') {
      if (!str(b.text, `${at}.text`)) bad(`${at}.text is empty`);
      return { type: 'text', text: b.text };
    }
    if (b.type === 'image') {
      const s = b.source, L = ctx.limits.images;
      if (!isPlainObject(s) || s.type !== 'base64') bad(`${at}.source must be a base64 image`);
      if (!L.mediaTypes.includes(s.media_type)) bad(`${at}.source.media_type must be one of ${L.mediaTypes.join(', ')}`);
      const data = str(s.data, `${at}.source.data`);
      if (++ctx.images > L.maxCount) bad(`at most ${L.maxCount} images`);
      if (Math.floor(data.length * 3 / 4) > L.maxInputBytes) tooLarge(`${at} is over ${L.maxInputBytes} bytes`);
      if (!BASE64_RE.test(data)) bad(`${at}.source.data is not base64`);
      ctx.imageChars += data.length;
      return { type: 'image', source: { type: 'base64', media_type: s.media_type, data } };
    }
    if (b.type === 'tool_result') {
      const content = str(b.content, `${at}.content`);
      if (bytes(content) > ctx.limits.maxToolResultBytes) tooLarge(`${at}.content is over ${ctx.limits.maxToolResultBytes} bytes`);
      ctx.toolBlocks = true;
      const out = { type: 'tool_result', tool_use_id: str(b.tool_use_id, `${at}.tool_use_id`), content };
      if (b.is_error === true) out.is_error = true;
      return out;
    }
  } else {
    // Assistant turns are earlier responses of this relay, echoed back for the next tool round.
    if (b.type === 'text') {
      const out = { type: 'text', text: str(b.text, `${at}.text`) };
      // Citations exist only on a reply that searched; without `web` they are not part of the contract.
      const cites = ctx.web ? webCitations(b.citations, ctx.limits.web, why => bad(`${at}.citations: ${why}`)) : null;
      if (cites) out.citations = cites;
      return out;
    }
    if (ctx.web) {
      const web = webBlock(b, ctx.limits.web, why => bad(`${at}: ${why}`));
      if (web) return web;
    }
    if (b.type === 'tool_use') {
      if (!NAME_RE.test(str(b.name, `${at}.name`))) bad(`${at}.name is not a tool name`);
      if (!isPlainObject(b.input)) bad(`${at}.input must be an object`);
      ctx.toolBlocks = true;
      return { type: 'tool_use', id: str(b.id, `${at}.id`), name: b.name, input: b.input };
    }
    // Thinking blocks must go back exactly as they were returned, or the next round is rejected.
    if (b.type === 'thinking') return { type: 'thinking', thinking: str(b.thinking, `${at}.thinking`), signature: str(b.signature, `${at}.signature`) };
    if (b.type === 'redacted_thinking') return { type: 'redacted_thinking', data: str(b.data, `${at}.data`) };
    if (b.type === 'fallback' && ctx.fallback) {
      const model = (side) => (isPlainObject(b[side]) && MODEL_RE.test(str(b[side].model, `${at}.${side}.model`)) ? { model: b[side].model } : bad(`${at}.${side} must name a model`));
      return { type: 'fallback', from: model('from'), to: model('to') };
    }
  }
  return bad(`${at}.type "${String(b.type).slice(0, 40)}" is not accepted in a ${role} message`);
}

/** Checks a POST /api/ai/messages body and returns a clean copy holding only accepted fields.
 *  Throws HttpError 400 `invalid_request` or 413 `prompt_too_large`. */
export function validateRequest(body, { limits = AI_LIMITS, fallback = true, web = false } = {}) {
  if (!isPlainObject(body)) bad('body must be a JSON object');
  for (const k of Object.keys(body)) {
    if (!['tier', 'system', 'messages', 'tools', 'tool_choice', 'output_schema', 'web'].includes(k)) bad(`"${k.slice(0, 40)}" is not accepted; the server chooses the model and its settings`);
  }
  if (!limits.tiers.includes(body.tier)) bad(`tier must be one of ${limits.tiers.join(', ')}`);
  const out = { tier: body.tier };
  // `web: true` asks for the web search tool. It is a switch and nothing else: the tool
  // definition is the server's (buildParams), and a server tool in `tools` stays refused.
  if (body.web !== undefined) {
    if (!web) bad('"web" is not accepted: web lookup is switched off on this server');
    if (typeof body.web !== 'boolean') bad('web must be true or false');
    if (body.web) out.web = true;
  }

  if (body.system !== undefined) {
    out.system = str(body.system, 'system');
    if (bytes(out.system) > limits.maxSystemBytes) tooLarge(`system is over ${limits.maxSystemBytes} bytes`);
  }

  if (!Array.isArray(body.messages) || !body.messages.length) bad('messages must be a non-empty array');
  if (body.messages.length > limits.maxMessages) bad(`at most ${limits.maxMessages} messages`);
  const ctx = { limits, fallback, web: out.web === true, images: 0, imageChars: 0, toolBlocks: false };
  out.messages = body.messages.map((m, i) => {
    const at = `messages[${i}]`;
    if (!isPlainObject(m) || (m.role !== 'user' && m.role !== 'assistant')) bad(`${at}.role must be "user" or "assistant"`);
    if (typeof m.content === 'string') {
      if (!m.content) bad(`${at}.content is empty`);
      return { role: m.role, content: m.content };
    }
    if (!Array.isArray(m.content) || !m.content.length) bad(`${at}.content must be a string or a non-empty array of blocks`);
    return { role: m.role, content: m.content.map((b, j) => sanitizeBlock(b, m.role, `${at}.content[${j}]`, ctx)) };
  });
  // Ending on an assistant turn would be a prefill, which lets the caller put words in the model's mouth.
  if (out.messages[0].role !== 'user' || out.messages.at(-1).role !== 'user') bad('messages must start and end with a user message');

  if (body.tools !== undefined) out.tools = sanitizeTools(body.tools, limits);
  if (out.web && out.tools && out.tools.some(t => t.name === WEB_SEARCH_TOOL.name)) bad(`a tool cannot be named ${WEB_SEARCH_TOOL.name} when web is on`);
  if (ctx.toolBlocks && !out.tools) bad('tool_use and tool_result blocks need tools');
  if (body.tool_choice !== undefined) {
    const type = isPlainObject(body.tool_choice) ? body.tool_choice.type : null;
    if (!out.tools || (type !== 'auto' && type !== 'none')) bad('tool_choice must be {type: "auto"} or {type: "none"} and needs tools');
    out.tool_choice = { type };
  }
  if (body.output_schema !== undefined) {
    if (!isPlainObject(body.output_schema)) bad('output_schema must be a JSON Schema object');
    if (jsonBytes(body.output_schema) > limits.maxOutputSchemaBytes) bad(`output_schema is over ${limits.maxOutputSchemaBytes} bytes`);
    // A reply that quotes search results carries citations, which a fixed output format cannot hold.
    if (out.web) bad('output_schema cannot be combined with web');
    out.output_schema = body.output_schema;
  }

  if (jsonBytes(out) - ctx.imageChars > limits.maxPayloadBytes) tooLarge(`request text is over ${limits.maxPayloadBytes} bytes`);
  return out;
}

/* ---------- relay shaping ---------- */
/** Builds the Messages API request. Only `validateRequest` output and server config go in. */
export function buildParams(request, config) {
  const tier = config.tiers[request.tier];
  const params = { model: tier.model, max_tokens: tier.maxTokens, messages: request.messages };
  if (request.system) params.system = request.system;
  const output = {};
  if (tier.effort) output.effort = tier.effort;
  if (request.output_schema) output.format = { type: 'json_schema', schema: request.output_schema };
  if (Object.keys(output).length) params.output_config = output;
  if (request.tools) {
    params.tools = request.tools;
    if (request.tool_choice) params.tool_choice = request.tool_choice;
    // A call with tools is several requests that each re-send everything so far (images
    // included), so the growing prefix is cached. One-shot calls would only pay the write premium.
    params.cache_control = { type: 'ephemeral' };
  }
  // The one server tool, and only as defined here: nothing about it comes from the client.
  if (request.web && config.web) params.tools = [...(params.tools || []), { ...WEB_SEARCH_TOOL, allowed_callers: [...WEB_SEARCH_TOOL.allowed_callers] }];
  if (config.fallback) { params.betas = [FALLBACK_BETA]; params.fallbacks = 'default'; }
  return params;
}

// Where a searched reply got its facts, for showing to a person: https pages only, each once,
// short strings, a bounded count. The browser never has to read the search blocks themselves.
function webSources(content, L) {
  const seen = new Map();
  const clip = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n) : '');
  const add = (url, title, age) => {
    let u;
    try { u = new URL(url); } catch { return; }
    if (u.protocol !== 'https:' || u.username || u.password || u.href.length > 500) return;
    const entry = seen.get(u.href) || (seen.size < L.maxSources ? { url: u.href, title: clip(title, 200) || u.hostname } : null);
    if (!entry) return;
    if (!entry.age && clip(age, 40)) entry.age = clip(age, 40);
    seen.set(u.href, entry);
  };
  // What the reply actually quoted comes first, then the rest of what the searches returned.
  for (const b of content) if (b.type === 'text') for (const c of b.citations || []) add(c.url, c.title);
  for (const b of content) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) add(r.url, r.title, r.page_age);
  return [...seen.values()];
}

/** Reduces a Messages API response to what the browser needs for its tool loop. With `web`
 *  (the call asked for web search and the server allows it) the search blocks and citations are
 *  kept, rebuilt field by field, and `sources` lists the pages found. */
export function shapeResponse(message, { web = false, limits = AI_LIMITS } = {}) {
  const content = [];
  // A search block or citation that does not fit the contract is left out rather than passed on
  // half-read; the next request would refuse it anyway.
  const NO = {};
  const fits = make => { try { return make(() => { throw NO; }); } catch (e) { if (e === NO) return null; throw e; } };
  for (const b of message.content || []) {
    if (b.type === 'text') {
      const out = { type: 'text', text: b.text };
      const cites = web ? (b.citations || []).map(c => fits(no => webCitations([c], limits.web, no))).filter(Boolean).map(c => c[0]) : [];
      if (cites.length) out.citations = cites;
      content.push(out);
    } else if (web && (b.type === 'server_tool_use' || b.type === 'web_search_tool_result')) {
      const out = fits(no => webBlock(b, limits.web, no));
      if (out) content.push(out);
    } else if (b.type === 'tool_use') content.push({ type: 'tool_use', id: b.id, name: b.name, input: b.input });
    else if (b.type === 'thinking') content.push({ type: 'thinking', thinking: b.thinking, signature: b.signature });
    else if (b.type === 'redacted_thinking') content.push({ type: 'redacted_thinking', data: b.data });
    // Marks where a fallback model took over; it has to be echoed back in place.
    else if (b.type === 'fallback') content.push({ type: 'fallback', from: { model: b.from?.model }, to: { model: b.to?.model } });
  }
  const shaped = {
    content,
    stop_reason: message.stop_reason,
    usage: { input_tokens: message.usage?.input_tokens ?? 0, output_tokens: message.usage?.output_tokens ?? 0 },
  };
  if (web) {
    const sources = webSources(content, limits.web);
    if (sources.length) shaped.sources = sources;
  }
  return shaped;
}

/** Maps an Anthropic SDK error to the relay's answer. Returns null when the caller went away
 *  (nothing to answer); rethrows anything that is not an API error. */
export function mapUpstreamError(err) {
  if (err instanceof Anthropic.APIUserAbortError) return null;
  if (err instanceof Anthropic.ContentTooLargeError) return { status: 413, code: 'prompt_too_large', error: 'the request is too large for Claude' };
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.OverloadedError) return { status: 429, code: 'rate_limited', error: 'Claude is rate limited or overloaded, try again shortly' };
  if (err instanceof Anthropic.APIConnectionTimeoutError) return { status: 504, code: 'unavailable', error: 'Claude took too long to answer' };
  if (err instanceof Anthropic.APIConnectionError) return { status: 502, code: 'unavailable', error: 'could not reach Claude' };
  if (err instanceof Anthropic.APIError) return { status: 502, code: 'unavailable', error: 'Claude could not handle the request' };
  throw err;
}

// What an owner needs to tell a bad key from a bad model from an outage. API validation
// messages name fields and parameters, so the short excerpt is safe to log; request bodies never are.
function describeUpstreamError(err) {
  const parts = [err.constructor.name];
  if (err.status) parts.push(`status=${err.status}`);
  if (err.type) parts.push(`type=${err.type}`);
  if (err.errorCode) parts.push(`code=${err.errorCode}`);
  if (err.requestID) parts.push(`request=${err.requestID}`);
  if (err.status >= 400 && err.status < 500 && err.status !== 429) parts.push(`message=${JSON.stringify(String(err.message).slice(0, 200))}`);
  return parts.join(' ');
}

/* ---------- routes ---------- */
/** `client` is an Anthropic SDK client (or a stub with the same `messages.create` /
 *  `beta.messages.create` surface, which is how the tests run without a network). */
export { CALL_DEADLINE_MS, RESUME_MIN_MS };
export function createAI({ config, requireUser, client, log = console, now = Date.now }) {
  const enabled = config.enabled;
  if (enabled && !client) client = new Anthropic({ apiKey: config.apiKey, timeout: UPSTREAM_TIMEOUT_MS, maxRetries: 1 });
  const limiter = createLimiter({ perUser: config.dailyLimit, total: config.dailyLimitTotal, concurrency: config.concurrency, now });
  const unavailable = () => new HttpError(503, 'AI is not configured on this server', 'unavailable');

  const routes = {
    'GET /api/ai/limits': async (req, res) => {
      const user = requireUser(req);
      if (!enabled) throw unavailable();
      json(res, 200, {
        tools: true,
        maxTools: AI_LIMITS.maxTools,
        web: config.web,
        maxPromptBytes: AI_LIMITS.maxPromptBytes,
        images: AI_LIMITS.images,
        tiers: AI_LIMITS.tiers,
        daily: { limit: config.dailyLimit, used: limiter.used(user.id) },
      });
    },

    'POST /api/ai/messages': async (req, res) => {
      const user = requireUser(req);
      if (!enabled) throw unavailable();
      let body;
      try { body = await readBody(req, AI_LIMITS.maxBodyBytes); }
      catch (e) { throw e.status === 413 ? new HttpError(413, e.message, 'prompt_too_large') : new HttpError(e.status || 400, e.message, 'invalid_request'); }
      const request = validateRequest(body, { fallback: config.fallback, web: config.web });
      body = null;

      const denied = limiter.acquire(user.id);
      if (denied) {
        const error = denied === 'concurrency' ? 'too many AI requests at once' : denied === 'daily_limit' ? "today's AI budget for this account is used up" : "today's AI budget for this server is used up";
        return json(res, 429, { error, code: 'rate_limited', reason: denied });
      }

      // Stop paying for an answer nobody is waiting for.
      const abort = new AbortController();
      res.on('close', () => { if (!res.writableEnded) abort.abort(); });

      const started = now();
      const params = buildParams(request, config);
      let refund = false;
      try {
        const api = config.fallback ? client.beta.messages : client.messages;
        const web = !!request.web;
        let message = await api.create(params, { signal: abort.signal });
        // A turn that searches runs a loop on Anthropic's side, which can stop with `pause_turn`.
        // It is continued by sending the paused reply back unchanged as an assistant turn.
        const parts = [message];
        const left = () => CALL_DEADLINE_MS - (now() - started);
        for (let i = 0; web && message.stop_reason === 'pause_turn' && i < AI_LIMITS.web.maxResumes && left() >= RESUME_MIN_MS; i++) {
          const next = { ...params, messages: [...params.messages, ...parts.map(m => ({ role: 'assistant', content: m.content }))] };
          const container = parts.map(m => m.container?.id).filter(Boolean).pop();
          if (container) next.container = container;
          message = await api.create(next, { signal: abort.signal, timeout: Math.min(UPSTREAM_TIMEOUT_MS, left()), maxRetries: 0 });
          parts.push(message);
        }
        const used = k => parts.reduce((n, m) => n + (m.usage?.[k] ?? 0), 0);
        const whole = parts.length === 1 ? message : { ...message, content: parts.flatMap(m => m.content || []), usage: { input_tokens: used('input_tokens'), output_tokens: used('output_tokens') } };
        const shaped = shapeResponse(whole, { web });
        const searches = parts.reduce((n, m) => n + (m.usage?.server_tool_use?.web_search_requests ?? 0), 0);
        log.log(`ai uid=${user.id} tier=${request.tier} model=${message.model || params.model} stop=${shaped.stop_reason} in=${shaped.usage.input_tokens} out=${shaped.usage.output_tokens} ms=${now() - started}${web ? ` web=${searches}` : ''}`);
        // Still paused after the resumes: there is no answer to hand over. The searches ran, so no refund.
        if (shaped.stop_reason === 'pause_turn') return json(res, 504, { error: 'the web lookup took too long', code: 'unavailable' });
        json(res, 200, shaped);
      } catch (err) {
        const mapped = mapUpstreamError(err);
        if (!mapped) return;
        refund = true;
        log.error(`ai uid=${user.id} tier=${request.tier} model=${params.model} failed: ${describeUpstreamError(err)}`);
        json(res, mapped.status, { error: mapped.error, code: mapped.code });
      } finally {
        limiter.release(user.id, refund);
      }
    },
  };

  return { enabled, routes, limiter };
}
