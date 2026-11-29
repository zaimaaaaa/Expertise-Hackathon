// One configurable server-side LLM adapter. Credentials never leave the server.
// Providers: ollama (local), anthropic, openai (or any OpenAI-compatible endpoint), offline.
// Offline is an explicit, labelled demonstration mode. It never pretends to be a model.

export class LLMError extends Error { constructor(msg, kind = 'provider') { super(msg); this.kind = kind; } }

// Usage ledger: every real model HTTP request (retries included) is appended as one JSON line with
// provider, model, activity, latency, status and token usage. Never the key or the prompt.
// A hard cap (LLM_REQUEST_CAP, default 100) is enforced across processes sharing the same ledger file.
import fs from 'node:fs';
import path from 'node:path';
let ledger = null, currentActivity = 'unlabelled';
export function setActivity(a) { currentActivity = String(a || 'unlabelled').slice(0, 80); }
export function configureLedger(file, cap = 100) {
  if (!file) { ledger = null; return null; }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const count = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length; } catch { return 0; } };
  ledger = {file, cap: Number(cap) || 100, count, log: e => fs.appendFileSync(file, JSON.stringify({at: new Date().toISOString(), ...e}) + '\n')};
  return ledger;
}
export function ledgerSummary() { if (!ledger) return null; return {file: ledger.file, cap: ledger.cap, used: ledger.count(), remaining: Math.max(0, ledger.cap - ledger.count())}; }

export function resolveConfig(env = process.env) {
  const p = (env.LLM_PROVIDER || 'auto').toLowerCase();
  return {
    requested: p,
    ollama: {baseUrl: env.OLLAMA_URL || 'http://127.0.0.1:11434', model: env.OLLAMA_MODEL || 'qwen3.5:4b', numCtx: Number(env.OLLAMA_NUM_CTX || 16384)},
    anthropic: {key: env.ANTHROPIC_API_KEY || '', model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5'},
    openai: {key: env.OPENAI_API_KEY || '', model: env.OPENAI_MODEL || 'gpt-6.1-sol', baseUrl: env.OPENAI_BASE_URL || 'https://api.openai.com/v1'},
    timeoutMs: Number(env.LLM_TIMEOUT_MS || 180000),
  };
}

export async function createLLM(env = process.env, fetcher = fetch) {
  const cfg = resolveConfig(env);
  let provider = 'offline', model = null, note = '';
  const tryOllama = async () => {
    try {
      const r = await fetcher(cfg.ollama.baseUrl + '/api/tags', {signal: AbortSignal.timeout(2000)});
      if (!r.ok) return false;
      const tags = await r.json();
      const names = (tags.models || []).map(m => m.name);
      if (!names.includes(cfg.ollama.model)) { note = `Ollama reachable but model ${cfg.ollama.model} not installed.`; return false; }
      return true;
    } catch { note = 'Ollama not reachable.'; return false; }
  };
  if (cfg.requested === 'offline') { note = 'Offline mode forced by LLM_PROVIDER=offline.'; }
  else if (cfg.requested === 'anthropic') { if (cfg.anthropic.key) { provider = 'anthropic'; model = cfg.anthropic.model; } else note = 'ANTHROPIC_API_KEY missing.'; }
  else if (cfg.requested === 'openai') { if (cfg.openai.key) { provider = 'openai'; model = cfg.openai.model; } else note = 'OPENAI_API_KEY missing.'; }
  else if (cfg.requested === 'ollama') { if (await tryOllama()) { provider = 'ollama'; model = cfg.ollama.model; } }
  else { // auto: hosted key first, then local Ollama, then offline
    if (cfg.anthropic.key) { provider = 'anthropic'; model = cfg.anthropic.model; }
    else if (cfg.openai.key) { provider = 'openai'; model = cfg.openai.model; }
    else if (await tryOllama()) { provider = 'ollama'; model = cfg.ollama.model; }
  }
  if (provider !== 'offline' && env.LLM_USAGE_LEDGER) configureLedger(env.LLM_USAGE_LEDGER, env.LLM_REQUEST_CAP || 100);
  return makeClient(provider, model, cfg, fetcher, note);
}

export function makeClient(provider, model, cfg, fetcher = fetch, note = '') {
  const live = provider !== 'offline';
  const status = () => ({
    provider, model, live, note,
    label: live ? `Live model: ${provider} ${model}` : 'Offline demonstration mode (no language model). Results come from deterministic templates and validators.',
  });

  async function complete({system, user, maxTokens = 2000}) {
    if (!live) throw new LLMError('No language model configured. Offline demonstration mode is active.', 'offline');
    if (ledger && ledger.count() >= ledger.cap) throw new LLMError(`Model request budget reached (${ledger.cap} requests). Raise LLM_REQUEST_CAP only with owner approval.`, 'budget');
    const signal = AbortSignal.timeout(cfg.timeoutMs);
    const t0 = Date.now();
    let r, usage = null, httpStatus = 0, failure = '';
    try { r = await send(signal, system, user, maxTokens); httpStatus = r.status; }
    catch (e) { failure = e.name === 'TimeoutError' ? 'timeout' : 'network'; ledger?.log({provider, model, activity: currentActivity, ms: Date.now() - t0, status: 0, failure}); throw new LLMError('Model request failed: ' + (e.name === 'TimeoutError' ? 'timed out' : e.message)); }
    if (!r.ok) { ledger?.log({provider, model, activity: currentActivity, ms: Date.now() - t0, status: httpStatus, failure: 'http'}); throw new LLMError(`Model provider returned HTTP ${r.status}. Check the key, model name and quota.`); }
    const data = await r.json();
    usage = data.usage || (data.prompt_eval_count ? {prompt_tokens: data.prompt_eval_count, completion_tokens: data.eval_count} : null);
    ledger?.log({provider, model: data.model || model, activity: currentActivity, ms: Date.now() - t0, status: httpStatus, usage});
    return extract(data);
  }
  async function send(signal, system, user, maxTokens) {
    let r;
    {
      if (provider === 'ollama') {
        r = await fetcher(cfg.ollama.baseUrl + '/api/chat', {method: 'POST', headers: {'Content-Type': 'application/json'}, signal,
          body: JSON.stringify({model, stream: false, format: 'json', think: false, options: {temperature: 0.2, num_predict: maxTokens, num_ctx: cfg.ollama.numCtx},
            messages: [{role: 'system', content: system}, {role: 'user', content: user}]})});
      } else if (provider === 'anthropic') {
        r = await fetcher('https://api.anthropic.com/v1/messages', {method: 'POST', signal,
          headers: {'Content-Type': 'application/json', 'x-api-key': cfg.anthropic.key, 'anthropic-version': '2023-06-01'},
          body: JSON.stringify({model, max_tokens: maxTokens, system, messages: [{role: 'user', content: user}]})});
      } else {
        r = await fetcher(cfg.openai.baseUrl.replace(/\/$/, '') + '/chat/completions', {method: 'POST', signal,
          headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.openai.key},
          // max_completion_tokens works across current OpenAI chat models; reasoning models (o-series,
          // gpt-5 and gpt-6 families) reject a custom temperature, so it is only sent to the others.
          // Reasoning tokens count against max_completion_tokens, so reasoning models get headroom.
          // Verified live with gpt-6.1-sol on 2026-11-28 (30 requests, all HTTP 200, JSON mode accepted).
          body: JSON.stringify({model, ...(/^(o\d|gpt-[5-9])/i.test(model)
              ? {max_completion_tokens: Math.max(maxTokens * 4, 4000), ...(process.env.OPENAI_REASONING_EFFORT ? {reasoning_effort: process.env.OPENAI_REASONING_EFFORT} : {})}
              : {max_completion_tokens: maxTokens, temperature: 0.2}), response_format: {type: 'json_object'},
            messages: [{role: 'system', content: system}, {role: 'user', content: user}]})});
      }
    }
    return r;
  }
  function extract(data) {
    const text = provider === 'ollama' ? data.message?.content
      : provider === 'anthropic' ? (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n')
      : data.choices?.[0]?.message?.content;
    if (!text || !String(text).trim()) throw new LLMError('Model returned an empty response.', 'malformed');
    return String(text);
  }

  // Ask for JSON, validate with a caller-supplied validator, retry once with the errors.
  async function completeJSON({system, user, validate, maxTokens}) {
    let lastErr = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      const u = attempt === 0 ? user : user + `\n\nYour previous reply was rejected: ${lastErr}. Reply with valid JSON only, matching the schema exactly.`;
      const text = await complete({system: system + '\nReply with a single JSON object only. No prose, no code fences.', user: u, maxTokens});
      const obj = parseJSONLoose(text);
      if (!obj) { lastErr = 'not parseable JSON'; continue; }
      const errors = validate ? validate(obj) : [];
      if (!errors.length) return obj;
      lastErr = errors.slice(0, 5).join('; ');
      if (ledger) try { fs.appendFileSync(ledger.file.replace(/\.jsonl$/, '') + '_validation.jsonl', JSON.stringify({at: new Date().toISOString(), activity: currentActivity, attempt, errors: errors.slice(0, 5).map(e => String(e).slice(0, 200))}) + '\n'); } catch {}
    }
    throw new LLMError('Model output was malformed after one retry: ' + lastErr, 'malformed');
  }

  return {status, complete, completeJSON, get live() { return live; }, get provider() { return provider; }, get model() { return model; }};
}

export function parseJSONLoose(text) {
  if (typeof text !== 'string') return null;
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  t = t.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}
