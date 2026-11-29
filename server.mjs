// Expertise local server. Zero dependencies. Run: npm start -> http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createStore} from './lib/store.mjs';
import {seedDb} from './lib/seed.mjs';
import {createLLM, ledgerSummary, setActivity} from './lib/llm.mjs';
import {installFeatured} from './lib/featured.mjs';
import {execute, toMarkdown, RULE_OPS, DERIVE_OPS} from './lib/runtime.mjs';
import {CONTROLS, STANDARD_ID, redact} from './lib/standards.mjs';
import {emptyQuestionnaire, stats, nextBatch, assessAnswer, reviewAnswer, profileText, CATEGORIES, MAX_QUESTIONS, DEMO_MIN_ACCEPTED, categoryLabel} from './lib/questions.mjs';
import {compileBase, compileLive, validateSpec, detectRuleConflicts, canCompile} from './lib/compiler.mjs';
import {runSuite, proposeCase} from './lib/evaluate.mjs';
import {tierFor, shareForOrder, settle, TRANSACTION_FEE_CENTS, TIERS, DEMO_PREVIEW_PCT, contributionCents, expertShareCents} from './lib/earnings.mjs';
import {rankListing, eligible, relevance, WEIGHTS} from './lib/ranking.mjs';
import {matchExperts} from './lib/matching.mjs';
import {newConversation, prepareTurn, clarification, currentInput, understoodSummary, MAX_MESSAGE, MAX_MESSAGES} from './lib/conversation.mjs';
import {createPaymentProvider} from './lib/payments.mjs';
import {uid, clampStr, splitLines, deepNoEmDash, noEmDash} from './lib/util.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(root, 'public');
const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8'};
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
const UPLOAD_TYPES = {'.pdf': 'pdf', '.png': 'png', '.jpg': 'jpg', '.jpeg': 'jpg', '.txt': 'text', '.md': 'text'};

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg, s = 400) => { throw new HttpError(s, msg); };

export async function createApp({dataDir = path.join(root, 'data'), env = process.env, llm = null, featured} = {}) {
  const store = createStore(path.join(dataDir, 'db.json'), seedDb);
  // Featured template agents ship as a validated public asset, installed when absent.
  const featuredFile = featured === false ? null : (featured || path.join(root, 'assets', 'featured-agents.json'));
  const installed = installFeatured(store, featuredFile);
  if (installed.length) console.log('Featured agents: ' + installed.join(', '));
  const uploadDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadDir, {recursive: true});
  // Operational request ledger lives with the installation's own data (excluded from archives), so a fresh install
  // starts its allowance at zero. The archived benchmark ledger (evidence/v4/llm_usage.jsonl) is evidence only;
  // benchmark scripts set LLM_USAGE_LEDGER to it explicitly.
  if (!env.LLM_USAGE_LEDGER) env.LLM_USAGE_LEDGER = path.join(dataDir, 'llm_usage.jsonl');
  llm = llm || await createLLM(env);
  const payments = createPaymentProvider(env);
  // Seeded agents get a real offline evaluation run on first start (stored, labelled offline).
  async function evaluateSeeds() { for (const a of store.db.agents) for (const s of a.versions) if (s.status === 'published' && !s.evaluation) s.evaluation = await runSuite(s); store.save(); }
  await evaluateSeeds();
  let busy = 0;
  const inFlight = new Set(); // order ids currently executing

  const db = () => store.db;
  const user = req => { const id = req.headers['x-profile']; const u = db().users.find(u => u.id === id); if (!u) bad('Choose a local demo profile first.', 401); return u; };
  const expertOnly = req => { const u = user(req); if (u.role !== 'expert') bad('Switch to an expert profile for this action.', 403); return u; };
  const reviewerOnly = req => { const u = user(req); if (u.role !== 'reviewer') bad('Only the reviewer profile can review credentials.', 403); return u; };
  const questionnaire = uidv => (db().questionnaires[uidv] ||= emptyQuestionnaire());
  const agentOf = expertId => db().agents.find(a => a.expertId === expertId && a.id.startsWith('agt_x'));
  const published = a => a.versions.find(v => v.version === a.publishedVersion);
  const draftOf = a => a && a.versions.find(v => v.version === a.draftVersion);
  const a0 = id => (db().agents.find(x => x.id === id) || {}).draftVersion;
  const credsOf = expertId => db().credentials.filter(c => c.expertId === expertId);
  const audit = (event, data = {}) => { db().audit.push({at: new Date().toISOString(), event, ...data}); if (db().audit.length > 2000) db().audit.splice(0, 500); };

  function publicCred(c) { return {id: c.id, kind: c.kind, name: c.name, issuer: c.issuer, scope: c.scope, from: c.from, to: c.to, status: c.status, relevant: !!c.relevant, evidenceCount: c.evidence.length, reviewNote: c.reviewNote || ''}; }

  function listing(a, q = '') {
    const s = published(a); if (!s) return null;
    const expert = db().users.find(u => u.id === a.expertId);
    const creds = credsOf(a.expertId);
    const execs = db().executions.filter(e => e.agentId === a.id && e.customerId !== a.expertId);
    const rank = rankListing(s, creds, execs);
    return {id: a.id, name: s.name, summary: s.summary, version: s.version, capability: s.vertical.capability, tasks: s.vertical.tasks, audience: s.vertical.audience,
      expert: {name: expert?.name, label: expert?.label, title: expert?.profile?.title || ''}, credentials: creds.map(publicCred),
      coverage: s.coverage || null, evaluation: s.evaluation ? {passed: s.evaluation.passed, total: s.evaluation.total, mode: s.evaluation.mode, modeLabel: s.evaluation.modeLabel, at: s.evaluation.at, publishable: s.evaluation.publishable} : null,
      priceCents: s.priceCents, limitations: s.vertical.limitations, demonstration: s.demonstration, demoLabel: s.demoLabel || '', commercial: s.commercial,
      score: rank.score, scoreParts: rank.parts, relevance: relevance(s, q, (expert?.profile?.title || '') + ' ' + (expert?.name || '')), executions: execs.length};
  }

  function agentProfile(a) {
    const s = published(a); if (!s) bad('Agent not found', 404);
    const l = listing(a);
    return {...l, workflow: s.vertical.workflow, escalation: s.vertical.escalation, outOfScopeTopics: s.vertical.outOfScopeTopics, requiredInputs: s.vertical.requiredInputs,
      outputContract: s.vertical.outputContract, verificationMethods: s.vertical.verificationMethods, rules: (s.expertise.rules || []).map(r => ({id: r.id, when: r.when, action: r.action, level: r.level, sources: r.sources.length})),
      knowledge: {claims: s.expertise.claims.length, byCategory: s.expertise.claims.reduce((m, c) => (m[c.categoryLabel || c.category] = (m[c.categoryLabel || c.category] || 0) + 1, m), {}), resources: s.expertise.resources},
      standards: {id: s.standards.id, controls: CONTROLS.map(c => ({id: c.id, name: c.name, enforcement: c.enforcement}))},
      evaluationDetail: s.evaluation, compiledBy: s.compiledBy, publishedAt: s.publishedAt || s.compiledAt, example: (s.cases || [])[0]?.input || null,
      versions: a.versions.filter(v => ['published', 'superseded'].includes(v.status)).map(v => ({version: v.version, status: v.status, publishedAt: v.publishedAt || v.compiledAt}))};
  }

  function expertOverview(u) {
    const q = questionnaire(u.id), st = stats(q), tier = tierFor(st.accepted);
    const a = agentOf(u.id) || db().agents.find(x => x.expertId === u.id);
    const myAgents = db().agents.filter(x => x.expertId === u.id);
    const orders = db().orders.filter(o => o.expertId === u.id);
    const ledger = db().ledger.filter(l => l.expertId === u.id);
    return {profile: u.profile || {}, name: u.name, label: u.label, demoPersona: !!u.demoPersona,
      credentials: credsOf(u.id).map(publicCred), resources: db().resources.filter(r => r.expertId === u.id).map(r => ({id: r.id, kind: r.kind, title: r.title, analysed: r.analysed, chars: r.text?.length || 0, uploadId: r.uploadId, note: r.note})),
      consent: db().consents.find(c => c.expertId === u.id) || null, questionnaire: st, tier, tiers: TIERS, demoMin: DEMO_MIN_ACCEPTED, maxQuestions: MAX_QUESTIONS,
      agents: myAgents.map(x => ({id: x.id, name: (draftOf(x) || published(x))?.name, publishedVersion: x.publishedVersion, draftVersion: x.draftVersion,
        versions: x.versions.map(v => ({version: v.version, status: v.status, compiledAt: v.compiledAt, publishedAt: v.publishedAt, demonstration: v.demonstration, commercial: v.commercial, evaluation: v.evaluation ? {passed: v.evaluation.passed, total: v.evaluation.total, mode: v.evaluation.mode, publishable: v.evaluation.publishable, at: v.evaluation.at} : null, approved: !!v.approval?.approved}))})),
      // Private data boundary: experts see order status and amounts, never customer inputs.
      orders: orders.map(o => ({id: o.id, agentId: o.agentId, version: o.version, status: o.status, priceCents: o.priceCents, sharePct: o.sharePct, shareBasis: o.shareBasis, reservedAt: o.reservedAt, executedAt: o.executedAt, settledAt: o.settledAt})),
      executions: db().executions.filter(e => myAgents.some(x => x.id === e.agentId)).map(e => ({id: e.id, agentId: e.agentId, version: e.version, status: e.status, mode: e.mode, verificationPassed: e.verificationPassed, at: e.at})),
      ledger, totals: {simulatedExpertCents: ledger.reduce((s, l) => s + l.expertCents, 0), simulatedContributionCents: ledger.reduce((s, l) => s + l.contributionCents, 0), actualPaidCents: 0},
      primaryAgentId: a?.id || null};
  }

  function draftForEdit(u, id) {
    const a = db().agents.find(x => x.id === id && x.expertId === u.id); if (!a) bad('Agent not found', 404);
    const d = draftOf(a); if (!d) bad('This agent has no draft version. Create a new version first.', 409);
    return {a, d};
  }
  function invalidate(d) { d.approval = {approved: false}; d.evaluation = null; d.status = 'draft'; d.editedAt = new Date().toISOString(); }

  function applyPatch(d, p) {
    const S = (x, n = 400) => clampStr(String(x ?? '').trim(), n);
    if (p.name !== undefined) d.name = S(p.name, 80);
    if (p.summary !== undefined) d.summary = S(p.summary, 400);
    if (p.priceCents !== undefined) d.priceCents = Math.round(Number(p.priceCents));
    if (p.tasks !== undefined) d.vertical.tasks = (Array.isArray(p.tasks) ? p.tasks : splitLines(p.tasks)).map(x => S(x, 200)).filter(Boolean).slice(0, 10);
    for (const k of ['limitations', 'escalation']) if (p[k] !== undefined) d.vertical[k] = (Array.isArray(p[k]) ? p[k] : splitLines(p[k])).map(x => S(x, 300)).filter(Boolean).slice(0, 15);
    if (p.outOfScopeTopics !== undefined) d.vertical.outOfScopeTopics = (Array.isArray(p.outOfScopeTopics) ? p.outOfScopeTopics : String(p.outOfScopeTopics).split(',')).map(x => S(x, 60).toLowerCase()).filter(x => x.length >= 3).slice(0, 15);
    if (p.capability !== undefined) d.vertical.capability = S(p.capability, 300);
    if (p.requiredInputs !== undefined) {
      if (!Array.isArray(p.requiredInputs) || !p.requiredInputs.length || p.requiredInputs.length > 12) bad('Provide between 1 and 12 inputs.');
      d.vertical.requiredInputs = p.requiredInputs.map(f => ({key: S(f.key, 40), label: S(f.label, 120), type: ['text', 'number', 'yesno'].includes(f.type) ? f.type : 'text', required: f.required !== false, help: S(f.help, 200)}));
    }
    if (p.derivations !== undefined) {
      if (!Array.isArray(p.derivations) || p.derivations.length > 12) bad('At most 12 calculations.');
      const known = new Set(d.vertical.requiredInputs.filter(f => f.type === 'number').map(f => f.key));
      d.expertise.derivations = p.derivations.map(x => {
        const key = S(x.key, 40); if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key) || known.has(key)) bad(`Calculation key "${key}" is invalid or already used.`);
        if (!DERIVE_OPS.includes(x.op)) bad('Unsupported calculation ' + x.op);
        const args = (x.args || []).slice(0, 2).map(a => { const n = Number(a); if (String(a).trim() !== '' && Number.isFinite(n)) return n; const k = S(a, 40); if (!known.has(k)) bad(`Calculation "${key}" uses "${k}", which is not a number input or earlier calculation.`); return k; });
        if (args.length !== 2) bad(`Calculation "${key}" needs two values.`);
        known.add(key); return {key, label: S(x.label, 80) || key, op: x.op, args, unit: ['', '€', '%'].includes(x.unit) ? x.unit : ''};
      });
    }
    if (p.rules !== undefined) {
      if (!Array.isArray(p.rules) || p.rules.length > 40) bad('Rules must be a list of at most 40.');
      const known = new Map(d.expertise.claims.flatMap(c => c.sources).map(s => [s.id, s]));
      d.expertise.rules = p.rules.map((r, i) => ({id: S(r.id || 'R' + String(i + 1).padStart(2, '0'), 8), when: {field: S(r.when?.field, 40), op: RULE_OPS.includes(r.when?.op) ? r.when.op : 'eq', value: ['gt', 'gte', 'lt', 'lte'].includes(r.when?.op) ? Number(r.when.value) : S(r.when?.value, 120)},
        action: S(r.action, 400), reason: S(r.reason, 400), level: r.level === 'review' ? 'review' : 'action', sources: (r.sources || []).map(s => known.get(s.id || s)).filter(Boolean)}));
    }
    if (p.claimEdits) for (const e of p.claimEdits) { const c = d.expertise.claims.find(c => c.id === e.id); if (!c) continue; if (e.remove) d.expertise.claims = d.expertise.claims.filter(x => x.id !== e.id); else { c.text = S(e.text, 1500); c.editedByExpert = true; } }
    if (p.cases !== undefined) {
      if (!Array.isArray(p.cases) || p.cases.length > 12) bad('At most 12 evaluation cases.');
      d.cases = p.cases.map((c, i) => ({id: c.id || 'case_' + (i + 1), name: S(c.name, 120) || 'Case ' + (i + 1), input: Object.fromEntries(Object.entries(c.input || {}).map(([k, v]) => [S(k, 40), typeof v === 'number' ? v : S(v, 2000)])),
        expect: {status: (c.expect?.status || ['completed', 'completed_with_review']).filter(s => ['completed', 'completed_with_review', 'needs_input', 'out_of_scope'].includes(s)), rules: (c.expect?.rules || []).map(x => S(x, 8)), mention: (c.expect?.mention || []).map(x => S(x, 60)).filter(Boolean)}, approvedBy: 'expert'}));
    }
    if (p.resolveConflicts) for (const r of p.resolveConflicts) { const c = (d.conflicts || []).find(c => c.id === r.id); if (c && S(r.resolution, 400).length >= 5) { c.resolved = true; c.resolution = S(r.resolution, 400); } }
    deepNoEmDashInPlace(d);
  }
  const deepNoEmDashInPlace = d => { const clean = deepNoEmDash(d); Object.assign(d, clean); };

  const routes = [];
  const on = (method, pattern, handler) => routes.push({method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler});

  on('GET', '/api/status', () => ({llm: llm.status(), budget: ledgerSummary(), standard: STANDARD_ID, weights: WEIGHTS, tiers: TIERS, demoPreviewPct: DEMO_PREVIEW_PCT, demoMin: DEMO_MIN_ACCEPTED, categories: CATEGORIES, feeCents: TRANSACTION_FEE_CENTS, ruleOps: RULE_OPS, deriveOps: DERIVE_OPS}));
  on('GET', '/api/users', () => db().users.map(u => ({id: u.id, role: u.role, name: u.name, label: u.label, demoPersona: !!u.demoPersona})));
  on('POST', '/api/users', (req, b) => {
    const name = noEmDash(clampStr(String(b.name || '').trim(), 80)); if (name.length < 2) bad('Enter a name with at least 2 characters.');
    const u = {id: uid('usr'), role: 'expert', name, label: 'Expert', profile: {}};
    store.tx(d => d.users.push(u)); return {id: u.id, role: u.role, name: u.name, label: u.label};
  });

  // Marketplace
  on('GET', '/api/market', (req, b, m, url) => {
    const q = clampStr(url.searchParams.get('q') || '', 300);
    const all = db().agents.map(a => ({a, s: published(a)})).filter(x => x.s);
    const filtered = [];
    const excluded = [];
    for (const {a, s} of all) {
      const el = eligible(s);
      if (!el.ok) { excluded.push({name: s.name, reason: el.reason}); continue; }
      const l = listing(a, q);
      if (q && l.relevance <= 0) continue;
      filtered.push(l);
    }
    filtered.sort((x, y) => q ? (y.relevance - x.relevance) || (y.score - x.score) : (y.score - x.score));
    return {query: q, results: filtered, excluded, weights: WEIGHTS};
  });
  // Chat with Expertise: platform matching over published, eligible agents only.
  const eligibleCandidates = () => db().agents.map(a => ({a, s: published(a)})).filter(x => x.s && eligible(x.s).ok)
    .map(({a, s}) => { const ex = db().users.find(u => u.id === a.expertId); return {listing: listing(a), spec: s, extra: (ex?.profile?.title || '') + ' ' + (ex?.name || '')}; });
  on('POST', '/api/match', async (req, b) => {
    if (!Array.isArray(b.messages) || !b.messages.length) bad('Send at least one message.');
    if (b.useModel && !llm.live) bad('No AI model is connected. Matching will use keyword search.', 409);
    if (busy > 2) bad('Busy. Try again in a moment.', 429);
    busy++;
    try {
      const r = await matchExperts(b.messages.slice(-8), eligibleCandidates(), llm, b.useModel !== false);
      return {...r, modeLabel: r.mode === 'live' ? 'Matched by AI' : 'Matched by keyword search'};
    } finally { busy--; }
  });
  on('GET', '/api/agents/:id', (req, b, m) => { const a = db().agents.find(x => x.id === m.id); if (!a) bad('Agent not found', 404); return agentProfile(a); });

  // Orders and execution. Payments go through lib/payments.mjs (no provider connected: nothing is charged).
  function createOrder(u, a) {
    const s = published(a); if (!s || !eligible(s).ok) bad('This expert is not available right now.', 409);
    if (u.id === a.expertId) bad('Experts cannot buy their own agent. Switch to the customer account to try it.', 403);
    const share = shareForOrder(stats(questionnaire(a.expertId)).accepted, s);
    return {id: uid('ord'), agentId: a.id, version: s.version, customerId: u.id, expertId: a.expertId, priceCents: s.priceCents, directCostCents: s.directCostCents, feeCents: TRANSACTION_FEE_CENTS, refundCents: 0,
      sharePct: share.pct, shareBasis: share.basis, status: 'reserved', payment: payments.label, reservedAt: new Date().toISOString()};
  }
  // Runs the existing runtime for an open order. Charged only for a fully verified deliverable.
  async function runOrder(orderId, input, useModel, untrustedContext = '') {
    const o = db().orders.find(x => x.id === orderId);
    if (o.status !== 'reserved') bad(`This task is already ${o.status}. Start a new task to run the expert again.`, 409);
    if (inFlight.has(o.id)) bad('This task is already running.', 409);
    const a = db().agents.find(x => x.id === o.agentId); const s = a.versions.find(v => v.version === o.version);
    if (busy > 2) bad('The expert is busy. Try again in a moment.', 429);
    busy++; inFlight.add(o.id);
    let r; try { r = await execute(s, input || {}, {llm, useModel: !!useModel, untrustedContext}); } finally { busy--; inFlight.delete(o.id); }
    const verificationPassed = (r.verification || []).every(v => v.pass);
    const e = {id: uid('exe'), orderId: o.id, agentId: a.id, version: s.version, customerId: o.customerId, status: r.status, mode: r.mode, verificationPassed,
      inputHash: crypto.createHash('sha256').update(JSON.stringify(input || {})).digest('hex').slice(0, 16), input: input || {}, result: r, at: r.at};
    let o2;
    store.tx(d => {
      d.executions.push(e);
      const o = o2 = d.orders.find(x => x.id === orderId); // re-read after the await
      if (o.status === 'reserved' && ['completed', 'completed_with_review'].includes(r.status) && verificationPassed) { o.status = 'executed'; o.executedAt = e.at; o.executionId = e.id; }
      else o.lastAttemptId = e.id; // needs input, out of scope, failed or unverified: not charged, task stays open
    });
    audit('order.execute', {orderId, status: r.status, mode: r.mode});
    return {order: o2, result: r, execution: e, charged: o2.executionId === e.id};
  }
  on('POST', '/api/agents/:id/orders', (req, b, m) => {
    const u = user(req); const a = db().agents.find(x => x.id === m.id); if (!a) bad('Agent not found', 404);
    const o = createOrder(u, a); store.tx(d => d.orders.push(o)); audit('order.reserved', {orderId: o.id}); return o;
  });
  const myOrder = (req, id) => { const u = user(req); const o = db().orders.find(o => o.id === id); if (!o || o.customerId !== u.id) bad('Order not found', 404); return o; };
  on('GET', '/api/orders/:id', (req, b, m) => { const o = myOrder(req, m.id); return {order: o, execution: db().executions.find(e => e.id === o.executionId) || null}; });
  on('GET', '/api/my/orders', req => { const u = user(req); return db().orders.filter(o => o.customerId === u.id).map(o => ({...o, agentName: db().agents.find(a => a.id === o.agentId)?.name})); });
  on('POST', '/api/orders/:id/execute', async (req, b, m) => {
    const o = myOrder(req, m.id);
    if (b.useModel && !llm.live) bad('No AI model is connected. Run without the model instead.', 409);
    const out = await runOrder(o.id, b.input || {}, !!b.useModel);
    return {order: out.order, result: out.result, charged: out.charged};
  });
  on('POST', '/api/orders/:id/settle', async (req, b, m) => {
    const o = myOrder(req, m.id);
    if (o.status !== 'executed' && !db().ledger.some(l => l.orderId === o.id)) bad(`Only a completed task can be paid for (this one is ${ORDER_WORDS[o.status] || o.status}).`, 409);
    const pay = db().ledger.some(l => l.orderId === o.id) ? null : await payments.capture(o);
    const res = store.tx(d => { const oo = d.orders.find(x => x.id === o.id); if (pay) oo.payment = pay.status; return settle(d, oo); });
    audit('order.settle', {orderId: o.id, duplicate: res.duplicate});
    return {order: db().orders.find(x => x.id === o.id), ledger: res.entry, duplicate: res.duplicate, payment: payments.label};
  });
  on('POST', '/api/orders/:id/refund', async (req, b, m) => {
    const o = myOrder(req, m.id);
    if (o.status !== 'executed') bad('Only a completed task that has not been paid for can be refunded.', 409);
    await payments.refund(o);
    const res = store.tx(d => { const oo = d.orders.find(x => x.id === o.id); oo.refundCents = oo.priceCents; const r = settle(d, oo); oo.status = 'refunded'; r.entry.refunded = true; return r; });
    return {order: db().orders.find(x => x.id === o.id), ledger: res.entry};
  });
  on('POST', '/api/orders/:id/release', (req, b, m) => {
    const o = myOrder(req, m.id); if (o.status !== 'reserved') bad('Only an open task can be cancelled.', 409);
    if (inFlight.has(o.id) || db().conversations.some(c => c.orderId === o.id && convLocks.has(c.id))) bad('The expert is still working on this task.', 409);
    store.tx(d => { const oo = d.orders.find(x => x.id === o.id); oo.status = 'released'; oo.releasedAt = new Date().toISOString(); const c = d.conversations.find(c => c.orderId === o.id); if (c) c.status = 'cancelled'; });
    return {order: db().orders.find(x => x.id === o.id)};
  });
  on('GET', '/api/orders/:id/deliverable', (req, b, m) => {
    const o = myOrder(req, m.id); const e = db().executions.find(x => x.id === (o.executionId || o.lastAttemptId)); if (!e || !e.result.deliverable) bad('No result yet', 404);
    const a = db().agents.find(x => x.id === o.agentId); const s = a.versions.find(v => v.version === o.version);
    return {markdown: toMarkdown(s, e.result), filename: `${s.name.replace(/\W+/g, '-').toLowerCase()}-result.md`};
  });

  // Task conversations: one order per conversation, created with the first message.
  const ORDER_WORDS = {reserved: 'in progress', executed: 'ready to confirm', settled: 'completed', refunded: 'refunded', released: 'cancelled'};
  const convLocks = new Set();
  const myConv = (req, id) => { const u = user(req); const c = (db().conversations ||= []).find(c => c.id === id); if (!c || c.customerId !== u.id) bad('Conversation not found', 404); return c; };
  function convView(c) {
    const o = db().orders.find(x => x.id === c.orderId);
    return {id: c.id, agentId: c.agentId, version: c.version, status: c.status, order: o ? {id: o.id, status: o.status, priceCents: o.priceCents, payment: o.payment} : null,
      inputs: c.inputs, history: c.history, pending: c.pending, awaitingConfirm: !!c.awaitingConfirm,
      messages: c.messages.map(m => ({id: m.id, role: m.role, text: m.text, kind: m.kind, at: m.at, requestId: m.requestId, understood: m.understood, extraction: m.extraction,
        result: m.executionId ? db().executions.find(e => e.id === m.executionId)?.result : undefined, charged: m.charged}))};
  }
  const cleanText = t => { const s = clampStr(String(t ?? ''), MAX_MESSAGE).trim(); if (!s) bad('Write a message first.'); return s; };
  const cleanReq = r => (typeof r === 'string' && /^[\w-]{6,64}$/.test(r)) ? r : null;
  async function processTurn(convId, text, requestId, useModel) {
    if (convLocks.has(convId)) bad('Your previous message is still being handled.', 409);
    convLocks.add(convId);
    try {
      const msgId = uid('m');
      store.tx(d => { const c = d.conversations.find(x => x.id === convId); if (c.messages.length >= MAX_MESSAGES) bad('This conversation is too long. Start a new task.', 409); c.messages.push({id: msgId, role: 'customer', text, requestId, at: new Date().toISOString()}); if (c.status === 'out_of_scope') c.status = 'collecting'; });
      const c0 = db().conversations.find(x => x.id === convId);
      const spec = db().agents.find(a => a.id === c0.agentId).versions.find(v => v.version === c0.version);
      const work = structuredClone(c0);
      const turn = await prepareTurn({conv: work, spec, text, msgId, llm, useModel});
      const saveWork = (msg, status) => store.tx(d => { const c = d.conversations.find(x => x.id === convId); Object.assign(c, {inputs: work.inputs, history: work.history, pending: work.pending, ambiguous: work.ambiguous, awaitingConfirm: !!work.awaitingConfirm}); c.messages.push({id: uid('m'), role: 'agent', at: new Date().toISOString(), extraction: turn.mode, ...msg}); if (status) c.status = status; });
      if (turn.action !== 'execute') { saveWork({kind: turn.action === 'out_of_scope' ? 'out_of_scope' : 'clarify', text: turn.reply}, turn.action === 'out_of_scope' ? 'out_of_scope' : 'collecting'); return; }
      let out;
      try { out = await runOrder(work.orderId, currentInput(work), useModel, work.messages.filter(x => x.role === 'customer').map(x => x.text).join('\n')); }
      catch (e) { work.awaitingConfirm = true; saveWork({kind: 'error', text: 'I could not complete the analysis just now. Nothing was charged. Reply yes to retry.'}); return; }
      const r = out.result;
      if (r.status === 'needs_input') { saveWork({kind: 'clarify', text: clarification(spec, work, r.missing || [], r.invalid || [])}); return; }
      if (r.status === 'out_of_scope') { saveWork({kind: 'out_of_scope', text: `${r.reason} A qualified professional can help with this.`}, 'out_of_scope'); return; }
      if (r.status === 'failed') { work.awaitingConfirm = true; saveWork({kind: 'error', text: 'The analysis could not be completed. Nothing was charged. Reply yes to retry.'}); return; }
      saveWork({kind: 'result', text: r.deliverable?.decisionSummary || 'Here is my assessment.', executionId: out.execution.id, understood: understoodSummary(spec, work), charged: out.charged}, out.charged ? 'completed' : 'collecting');
    } finally { convLocks.delete(convId); }
  }
  on('POST', '/api/conversations', async (req, b) => {
    const u = user(req); const text = cleanText(b.text); const requestId = cleanReq(b.requestId);
    db().conversations ||= [];
    const dup = requestId && db().conversations.find(c => c.customerId === u.id && c.createRequestId === requestId);
    if (dup) return convView(dup); // retried submit: no second order
    const a = db().agents.find(x => x.id === b.agentId); if (!a) bad('Expert not found', 404);
    if (b.useModel && !llm.live) bad('No AI model is connected.', 409);
    const o = createOrder(u, a);
    const c = newConversation({id: uid('cv'), agentId: a.id, version: o.version, customerId: u.id, orderId: o.id, requestId});
    store.tx(d => { d.orders.push(o); (d.conversations ||= []).push(c); });
    audit('conversation.start', {conversationId: c.id, orderId: o.id});
    await processTurn(c.id, text, requestId, !!b.useModel);
    return convView(db().conversations.find(x => x.id === c.id));
  });
  on('POST', '/api/conversations/:id/messages', async (req, b, m) => {
    const c = myConv(req, m.id); const text = cleanText(b.text); const requestId = cleanReq(b.requestId);
    if (requestId && c.messages.some(x => x.requestId === requestId)) return convView(c); // retried send
    if (['completed', 'cancelled'].includes(c.status)) bad('This task is finished. Start a new task for another question.', 409);
    if (b.useModel && !llm.live) bad('No AI model is connected.', 409);
    await processTurn(c.id, text, requestId, !!b.useModel);
    return convView(db().conversations.find(x => x.id === c.id));
  });
  on('GET', '/api/conversations/:id', (req, b, m) => convView(myConv(req, m.id)));
  on('GET', '/api/my/conversations', req => { const u = user(req); return (db().conversations || []).filter(c => c.customerId === u.id).map(c => ({id: c.id, agentId: c.agentId, orderId: c.orderId, status: c.status, createdAt: c.createdAt})); });
  // Expert
  on('GET', '/api/expert', req => expertOverview(expertOnly(req)));
  on('PUT', '/api/expert/profile', (req, b) => {
    const u = expertOnly(req); const S = (x, n) => noEmDash(clampStr(String(x ?? '').trim(), n));
    const p = {title: S(b.title, 120), experience: S(b.experience, 3000), capability: S(b.capability, 300), tasks: S(b.tasks, 2000), audience: S(b.audience, 300), limitations: S(b.limitations, 2000), agentName: S(b.agentName, 80)};
    const missing = ['title', 'experience', 'capability', 'tasks', 'audience', 'limitations'].filter(k => !p[k]);
    if (missing.length) bad('Complete these fields: ' + missing.join(', ') + '.');
    if (b.name && S(b.name, 80).length >= 2) u.name = S(b.name, 80);
    store.tx(() => { u.profile = deepNoEmDash(p); }); return expertOverview(u);
  });
  on('POST', '/api/uploads', (req, b) => {
    const u = expertOnly(req);
    const filename = clampStr(path.basename(String(b.filename || '')), 120); const ext = path.extname(filename).toLowerCase();
    if (!UPLOAD_TYPES[ext]) bad('Unsupported file type. Use PDF, PNG, JPG, TXT or MD.');
    if (!['credential', 'resource'].includes(b.purpose)) bad('Unknown upload purpose.');
    if (typeof b.dataBase64 !== 'string') bad('Missing file data.');
    const buf = Buffer.from(b.dataBase64, 'base64');
    if (!buf.length) bad('The file is empty.');
    if (buf.length > UPLOAD_MAX_BYTES) bad('Files are limited to 5 MB.');
    const kind = UPLOAD_TYPES[ext];
    const magic = {pdf: buf.subarray(0, 4).toString() === '%PDF', png: buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])), jpg: buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff};
    let text = null;
    if (kind === 'text') { if (buf.includes(0)) bad('This text file contains binary data.'); text = buf.toString('utf8'); if (text.includes('�')) bad('Text files must be UTF-8.'); }
    else if (!magic[kind]) bad(`The file content does not match a ${ext} file.`);
    const id = uid('upl'); const stored = id + ext;
    fs.writeFileSync(path.join(uploadDir, stored), buf);
    const rec = {id, ownerId: u.id, purpose: b.purpose, filename, ext, bytes: buf.length, stored, extractable: kind === 'text', at: new Date().toISOString()};
    store.tx(d => d.uploads.push(rec));
    return {id, filename, bytes: buf.length, extractable: rec.extractable, textChars: text?.length || 0};
  });
  on('GET', '/api/uploads/:id', (req, b, m, url, res) => {
    const u = user(req); const rec = db().uploads.find(x => x.id === m.id); if (!rec) bad('Not found', 404);
    const reviewerMayRead = u.role === 'reviewer' && rec.purpose === 'credential' && db().credentials.some(c => c.evidence.includes(rec.id));
    if (rec.ownerId !== u.id && !reviewerMayRead) bad('Not allowed', 403);
    res.writeHead(200, {'Content-Type': MIME[rec.ext] || 'application/octet-stream', 'Content-Disposition': `attachment; filename="${rec.filename.replace(/[^\w.-]/g, '_')}"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'});
    res.end(fs.readFileSync(path.join(uploadDir, rec.stored))); return undefined;
  });
  const CRED_KINDS = ['degree', 'certification', 'training', 'employment', 'membership', 'portfolio', 'other'];
  on('POST', '/api/expert/credentials', (req, b) => {
    const u = expertOnly(req); const S = (x, n) => noEmDash(clampStr(String(x ?? '').trim(), n));
    if (!CRED_KINDS.includes(b.kind)) bad('Choose a credential type.');
    if (S(b.name, 200).length < 2 || S(b.issuer, 200).length < 2) bad('Enter the credential name and issuing institution.');
    const ev = (Array.isArray(b.uploadIds) ? b.uploadIds : []).filter(id => db().uploads.some(x => x.id === id && x.ownerId === u.id && x.purpose === 'credential'));
    // issuer_verified is never assigned: no issuer integration exists.
    const c = {id: uid('cred'), expertId: u.id, kind: b.kind, name: S(b.name, 200), issuer: S(b.issuer, 200), scope: S(b.scope, 400), from: S(b.from, 20), to: S(b.to, 20), evidence: ev, status: ev.length ? 'evidence_submitted' : 'self_declared', relevant: false, at: new Date().toISOString()};
    store.tx(d => d.credentials.push(c)); return publicCred(c);
  });
  on('DELETE', '/api/expert/credentials/:id', (req, b, m) => {
    const u = expertOnly(req); const i = db().credentials.findIndex(c => c.id === m.id && c.expertId === u.id); if (i < 0) bad('Not found', 404);
    store.tx(d => d.credentials.splice(i, 1)); return {ok: true};
  });
  const RES_KINDS = ['framework', 'procedure', 'checklist', 'worked_example', 'reference', 'methodology', 'decision_tree', 'experience', 'common_mistakes'];
  on('POST', '/api/expert/resources', (req, b) => {
    const u = expertOnly(req);
    if (b.rights !== true) bad('Confirm that you have the right to contribute this resource.');
    if (!RES_KINDS.includes(b.kind)) bad('Choose a resource type.');
    const title = clampStr(String(b.title || '').trim(), 160); if (title.length < 2) bad('Give the resource a title.');
    let text = '', analysed = false, uploadId = null, note = '';
    if (b.uploadId) {
      const rec = db().uploads.find(x => x.id === b.uploadId && x.ownerId === u.id && x.purpose === 'resource'); if (!rec) bad('Upload not found.');
      uploadId = rec.id;
      if (rec.extractable) { text = fs.readFileSync(path.join(uploadDir, rec.stored), 'utf8'); analysed = true; note = 'Text extracted.'; }
      else note = 'Stored as evidence only. Text was not extracted from this file type, so it was not analysed.';
    } else { text = String(b.text || ''); if (text.trim().length < 40) bad('Paste at least a short paragraph, or upload a TXT or MD file.'); analysed = true; note = 'Text pasted by the expert.'; }
    // Untrusted data: stored as text, never interpreted as instructions. Contact details redacted.
    const r = {id: uid('res'), expertId: u.id, kind: b.kind, title, text: clampStr(redact(text), 60000), analysed, uploadId, note, rights: true, at: new Date().toISOString()};
    store.tx(d => d.resources.push(r)); return {id: r.id, title, analysed, chars: r.text.length, note};
  });
  on('DELETE', '/api/expert/resources/:id', (req, b, m) => {
    const u = expertOnly(req); const i = db().resources.findIndex(r => r.id === m.id && r.expertId === u.id); if (i < 0) bad('Not found', 404);
    store.tx(d => d.resources.splice(i, 1)); return {ok: true};
  });
  on('POST', '/api/expert/consent', (req, b) => {
    const u = expertOnly(req);
    if (b.rights !== true || b.distribution !== true) bad('Both confirmations are required to build an agent.');
    store.tx(d => { d.consents = d.consents.filter(c => c.expertId !== u.id); d.consents.push({expertId: u.id, rights: true, distribution: true, text: 'I confirm I have the right to contribute this knowledge and permit Expertise to compile it into an agent and distribute that agent to customers.', at: new Date().toISOString()}); });
    return {ok: true};
  });

  // Questionnaire
  const qView = u => {
    const q = questionnaire(u.id);
    return {questions: q.questions.map(x => ({...x, categoryLabel: categoryLabel(x.category), answer: q.answers[x.id] || null})), extra: q.extra, batches: q.batches, cursor: q.cursor, stats: stats(q), tier: tierFor(stats(q).accepted)};
  };
  on('GET', '/api/expert/questionnaire', req => qView(expertOnly(req)));
  on('POST', '/api/expert/questionnaire/batch', async (req, b) => {
    const u = expertOnly(req); const p = u.profile || {};
    if (!p.capability || !p.tasks) bad('Complete your professional profile first.');
    const q = questionnaire(u.id);
    const extras = {resources: db().resources.filter(r => r.expertId === u.id && r.analysed), credentials: credsOf(u.id)};
    const useModel = b.useModel !== false && llm.live;
    let out;
    try { out = await nextBatch(q, p, {llm: useModel ? llm : null, size: b.size, extras}); }
    catch (e) {
      store.tx(() => questionnaire(u.id).batches.push({n: q.batches.length + 1, at: new Date().toISOString(), by: useModel ? llm.status().label : 'offline', count: 0, error: e.message}));
      bad(e.kind ? 'Question generation failed: ' + e.message + ' No questions were added. Retry, or switch to offline templates.' : e.message, e.kind ? 502 : 400);
    }
    store.tx(() => { const q = questionnaire(u.id); q.questions.push(...deepNoEmDash(out.created)); q.batches.push(out.batch); if (!q.cursor) q.cursor = out.created[0].id; });
    return qView(u);
  });
  on('PUT', '/api/expert/questionnaire/answers/:qid', async (req, b, m) => {
    const u = expertOnly(req); const q0 = questionnaire(u.id);
    const qu = q0.questions.find(x => x.id === m.qid); if (!qu) bad('Question not found', 404);
    const text = String(b.text ?? '');
    const others = Object.entries(q0.answers).filter(([k, a]) => k !== qu.id && a.status === 'accepted').map(([, a]) => a.text); // only accepted answers can make a new one a duplicate
    let verdict = assessAnswer(text, qu.text, profileText(u.profile || {}), others);
    // Optional second opinion (LLM_ANSWER_REVIEW=on): the model may only reject an answer the fixed rules accepted.
    if (verdict.status === 'accepted' && llm.live && env.LLM_ANSWER_REVIEW === 'on') {
      try { const rv = await reviewAnswer(llm, qu.text, text, u.profile || {}); if (!rv.substantive) verdict = {status: 'not_counted', reason: 'Not counted: ' + rv.reason}; } catch { /* keep the rule verdict */ }
    }
    const q = questionnaire(u.id);
    store.tx(() => {
      const prev = q.answers[qu.id];
      q.answers[qu.id] = {text: clampStr(text, 8000), status: verdict.status, reason: verdict.reason, at: new Date().toISOString(), edits: (prev?.edits || 0) + (prev ? 1 : 0)};
      if (b.advance) { const i = q.questions.findIndex(x => x.id === qu.id); q.cursor = q.questions[i + 1]?.id || qu.id; } else q.cursor = qu.id;
    });
    return {verdict, ...qView(u)};
  });
  on('POST', '/api/expert/questionnaire/cursor', (req, b) => { const u = expertOnly(req); const q = questionnaire(u.id); if (!q.questions.some(x => x.id === b.id)) bad('Question not found', 404); store.tx(() => { q.cursor = b.id; }); return {ok: true}; });
  on('POST', '/api/expert/questionnaire/extra', (req, b) => {
    const u = expertOnly(req); const q = questionnaire(u.id); const t = clampStr(String(b.text || '').trim(), 8000);
    if (t.length < 40) bad('Add at least a few sentences of knowledge.');
    store.tx(() => q.extra.push({id: uid('x'), text: t, at: new Date().toISOString()})); return qView(u);
  });

  // Compile, review, evaluate, publish
  on('POST', '/api/expert/compile', async (req, b) => {
    const u = expertOnly(req); const q = questionnaire(u.id); const st = stats(q);
    if (!db().consents.some(c => c.expertId === u.id)) bad('Give consent to compile and distribute your agent first.');
    const err = canCompile(st, !!b.demonstration); if (err) bad(err, 409);
    let a = agentOf(u.id);
    const version = a ? Math.max(...a.versions.map(v => v.version)) + 1 : 1;
    const agentId = a?.id || uid('agt_x');
    const resources = db().resources.filter(r => r.expertId === u.id);
    let spec = compileBase({agentId, version, expert: u, q, resources, credentials: credsOf(u.id), demonstration: !!b.demonstration});
    let compileNote = 'Your agent draft is ready. Check it, then approve, test and publish.';
    if (b.useModel && !llm.live) bad('Connect a live model before compiling in live mode.', 409);
    if (b.useModel && llm.live) {
      try { spec = await compileLive(llm, spec, q); compileNote = 'Your agent draft is ready. Check whether each cited source supports its rule or workflow step. Review it, then approve, test and publish.'; }
      catch (e) { bad('Live compilation failed: ' + e.message + ' Nothing was saved. Retry or compile offline.', 502); }
    }
    // Carry forward expert-authored corrections from the previous version.
    const prev = a && (draftOf(a) || published(a));
    if (prev && b.carryForward !== false) {
      spec.cases = structuredClone(prev.cases || []);
      if (!b.useModel) { spec.expertise.rules = structuredClone(prev.expertise.rules || []); spec.expertise.derivations = structuredClone(prev.expertise.derivations || []); spec.vertical.requiredInputs = structuredClone(prev.vertical.requiredInputs); spec.name = prev.name; spec.priceCents = prev.priceCents; spec.vertical.outOfScopeTopics = prev.vertical.outOfScopeTopics; }
    }
    spec.conflicts = [...(spec.conflicts || []), ...detectRuleConflicts(spec)];
    store.tx(d => {
      a = agentOf(u.id); if (!a) { a = {id: agentId, expertId: u.id, name: spec.name, versions: [], publishedVersion: null, draftVersion: null, createdAt: spec.compiledAt}; d.agents.push(a); }
      for (const v of a.versions) if (['draft', 'approved'].includes(v.status)) v.status = 'discarded';
      a.versions.push(spec); a.draftVersion = spec.version; a.name = spec.name;
    });
    audit('agent.compile', {agentId, version, by: spec.compiledBy});
    return {agentId, version, note: compileNote, spec};
  });
  on('GET', '/api/expert/agents/:id', (req, b, m) => {
    const u = expertOnly(req); const a = db().agents.find(x => x.id === m.id && x.expertId === u.id); if (!a) bad('Agent not found', 404);
    const d = draftOf(a);
    return {agent: {id: a.id, publishedVersion: a.publishedVersion, draftVersion: a.draftVersion}, draft: d || null, published: published(a) || null, validation: d ? validateSpec(d) : [], versions: a.versions.map(v => ({version: v.version, status: v.status, compiledAt: v.compiledAt, publishedAt: v.publishedAt, compiledBy: v.compiledBy}))};
  });
  on('PUT', '/api/expert/agents/:id/draft', (req, b, m) => {
    const u = expertOnly(req); const {d} = draftForEdit(u, m.id);
    store.tx(() => { applyPatch(d, b); d.conflicts = [...(d.conflicts || []).filter(c => c.kind !== 'rule' || c.resolved), ...detectRuleConflicts(d).filter(n => !(d.conflicts || []).some(c => c.id === n.id && c.resolved))]; invalidate(d); });
    return {draft: d, validation: validateSpec(d)};
  });
  on('POST', '/api/expert/agents/:id/cases/propose', (req, b, m) => { const u = expertOnly(req); const {d} = draftForEdit(u, m.id); const c = proposeCase(d); if (!c) bad('No knowledge available to build a case.'); return c; });
  on('POST', '/api/expert/agents/:id/approve', (req, b, m) => {
    const u = expertOnly(req); const {d} = draftForEdit(u, m.id);
    if (b.confirm !== true) bad('Confirm that you reviewed the capabilities, limitations and rules.');
    const v = validateSpec(d); if (v.length) bad('Fix these issues before approving: ' + v.join(' '), 409);
    store.tx(() => { d.approval = {approved: true, by: u.id, at: new Date().toISOString(), statement: 'Expert reviewed and approved this agent specification.'}; d.status = 'approved'; });
    return {draft: d};
  });
  on('POST', '/api/expert/agents/:id/evaluate', async (req, b, m) => {
    const u = expertOnly(req); const {d} = draftForEdit(u, m.id);
    if (b.useModel && !llm.live) bad('No language model is configured. Run the offline validator instead.', 409);
    const stamp = JSON.stringify([d.editedAt, d.version, a0(m.id)]);
    const ev = await runSuite(structuredClone(d), {llm, useModel: !!b.useModel});
    const now = draftOf(db().agents.find(x => x.id === m.id));
    if (!now || JSON.stringify([now.editedAt, now.version, a0(m.id)]) !== stamp) bad('The draft changed while the evaluation was running. Run the evaluation again.', 409);
    const d2 = now;
    store.tx(() => { const d = d2; d.evaluation = ev; (d.evaluationHistory ||= []).push({at: ev.at, mode: ev.mode, passed: ev.passed, total: ev.total, publishable: ev.publishable}); });
    audit('agent.evaluate', {agentId: m.id, version: d.version, mode: ev.mode, passed: ev.passed, total: ev.total});
    return {evaluation: ev};
  });
  on('POST', '/api/expert/agents/:id/publish', (req, b, m) => {
    const u = expertOnly(req); const {a, d} = draftForEdit(u, m.id);
    const blockers = [];
    if (!d.approval?.approved) blockers.push('Approve the specification first.');
    if (d.compiledBy?.startsWith('Live model compiler') && d.evaluation?.mode !== 'live') blockers.push('Run a live evaluation of this model-compiled version.');
    if (!d.evaluation) blockers.push('Run the evaluation suite first.');
    else if (!d.evaluation.publishable) blockers.push(`${d.evaluation.mandatoryFailed} mandatory evaluation check(s) failed.`);
    const v = validateSpec(d); if (v.length) blockers.push(...v);
    const st = stats(questionnaire(u.id));
    if (!d.demonstration && !tierFor(st.accepted).commercial) blockers.push('Commercial publication needs 100 accepted answers.');
    if (blockers.length) bad('Publication blocked. ' + blockers.join(' '), 409);
    store.tx(() => {
      const prev = published(a); if (prev) prev.status = 'superseded';
      d.status = 'published'; d.publishedAt = new Date().toISOString(); if (!d.demonstration) d.publishedTierPct = tierFor(st.accepted).pct; a.publishedVersion = d.version; a.draftVersion = null; a.name = d.name;
    });
    audit('agent.publish', {agentId: a.id, version: d.version});
    return {agentId: a.id, version: d.version};
  });
  on('POST', '/api/expert/agents/:id/revise', (req, b, m) => {
    const u = expertOnly(req); const a = db().agents.find(x => x.id === m.id && x.expertId === u.id); if (!a) bad('Agent not found', 404);
    if (a.draftVersion) return {version: a.draftVersion};
    const p = published(a); if (!p) bad('Nothing to revise.', 409);
    const n = structuredClone(p); n.version = Math.max(...a.versions.map(v => v.version)) + 1; delete n.publishedAt; invalidate(n); n.revisedFrom = p.version; n.compiledAt = new Date().toISOString();
    store.tx(() => { a.versions.push(n); a.draftVersion = n.version; });
    return {version: n.version};
  });

  // Reviewer
  on('GET', '/api/review/credentials', req => { reviewerOnly(req); return db().credentials.map(c => ({...publicCred(c), expertId: c.expertId, expertName: db().users.find(u => u.id === c.expertId)?.name, capability: db().users.find(u => u.id === c.expertId)?.profile?.capability || '', evidence: c.evidence.map(id => { const r = db().uploads.find(x => x.id === id); return r ? {id, filename: r.filename, bytes: r.bytes} : null; }).filter(Boolean)})); });
  on('POST', '/api/review/credentials/:id', (req, b, m) => {
    const u = reviewerOnly(req); const c = db().credentials.find(x => x.id === m.id); if (!c) bad('Not found', 404);
    if (b.status === 'issuer_verified') bad('Issuer verification requires confirmation from the issuing institution, which this MVP cannot perform.', 422);
    if (!['self_declared', 'evidence_submitted', 'manually_reviewed'].includes(b.status)) bad('Unknown status.');
    if (b.status === 'manually_reviewed' && !c.evidence.length) bad('A credential needs submitted evidence before it can be marked manually reviewed.', 409);
    store.tx(() => { c.status = b.status; c.relevant = b.status === 'manually_reviewed' && b.relevant === true; c.reviewedBy = u.id; c.reviewedAt = new Date().toISOString(); c.reviewNote = noEmDash(clampStr(String(b.note || ''), 400)); });
    return publicCred(c);
  });

  on('POST', '/api/admin/reset', async (req, b) => { user(req); if (b.confirm !== 'RESET') bad('Confirmation required.'); store.reset(); installFeatured(store, featuredFile); inFlight.clear(); await evaluateSeeds(); return {ok: true}; });

  // Earnings preview (no persistence): used by the dashboard calculator.
  on('GET', '/api/earnings/preview', (req, b, m, url) => {
    const price = Number(url.searchParams.get('price') || 200), cost = Number(url.searchParams.get('cost') || 20);
    if (!Number.isInteger(price) || price < 0 || !Number.isInteger(cost) || cost < 0) bad('price and cost must be non-negative whole cents.');
    const profit = contributionCents({priceCents: price, directCostCents: cost, feeCents: TRANSACTION_FEE_CENTS});
    return {priceCents: price, directCostCents: cost, feeCents: TRANSACTION_FEE_CENTS, contributionCents: profit, tiers: TIERS.map(t => ({...t, expertCents: expertShareCents(profit, t.pct)}))};
  });

  async function readBody(req) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 8 * 1024 * 1024) throw new HttpError(413, 'Request too large. Files are limited to 5 MB.'); chunks.push(c); }
    if (!size) return {};
    let v; try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON body.'); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'The request body must be a JSON object.');
    return v;
  }

  const statics = new Set(fs.readdirSync(PUBLIC));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, obj) => { res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}); res.end(JSON.stringify(obj)); };
    try {
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) throw new HttpError(403, 'This local server only answers requests addressed to localhost.');
      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) throw new HttpError(403, 'Cross-origin request refused.');
        setActivity(String(req.headers['x-activity'] || '').slice(0, 60) || url.pathname.replace(/\/(agt|ord|cv|usr|q|exe|cred|res|upl)_[A-Za-z0-9_]+/g, '/:id'));
        const r = routes.find(r => r.method === req.method && r.re.test(url.pathname));
        if (!r) throw new HttpError(404, 'Unknown endpoint');
        const m = url.pathname.match(r.re).groups || {};
        const body = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {};
        const out = await r.handler(req, body, m, url, res);
        if (out !== undefined) send(200, out);
        return;
      }
      let name; try { name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); } catch { name = ''; }
      if (req.method !== 'GET' || !statics.has(name)) { res.writeHead(404, {'Content-Type': 'text/plain'}); res.end('Not found'); return; }
      res.writeHead(200, {'Content-Type': MIME[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'"});
      res.end(fs.readFileSync(path.join(PUBLIC, name)));
    } catch (e) {
      if (e instanceof HttpError) return send(e.status, {error: e.message});
      if (e instanceof TypeError) return send(400, {error: 'Invalid request data.'});
      console.error(e);
      send(500, {error: 'Internal error: ' + e.message});
    }
  });
  return {server, store, llm};
}

// Server-side .env support. Values already set in the environment win. Keys are never logged or sent to the browser.
export function loadDotEnv(file = path.join(root, '.env'), env = process.env) {
  if (!fs.existsSync(file)) return 0;
  let n = 0;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/); if (!m) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (env[m[1]] === undefined && v !== '') { env[m[1]] = v; n++; }
  }
  return n;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const loaded = loadDotEnv();
  if (loaded) console.log(`Loaded ${loaded} setting(s) from .env`);
  const port = Number(process.env.PORT || 3000);
  const {server, llm} = await createApp();
  server.listen(port, '127.0.0.1', () => {
    console.log(`Expertise running at http://localhost:${port}`);
    console.log(llm.status().label + (llm.status().note ? ' (' + llm.status().note + ')' : ''));
  });
}
