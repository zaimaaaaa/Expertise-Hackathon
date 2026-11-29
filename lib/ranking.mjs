// Marketplace ranking. Filter first (relevance, eligibility, safety), then weight measured evidence.
// Missing measurements are reported as insufficient evidence and contribute nothing.
import {tokenSet, overlap} from './util.mjs';

export const WEIGHTS = {credentials: 0.25, knowledge: 0.25, performance: 0.35, reliability: 0.15};
export const MIN_EXECUTIONS_FOR_RELIABILITY = 3;
const CRED_VALUE = {issuer_verified: 1, manually_reviewed: 0.7, evidence_submitted: 0, self_declared: 0};

export function credentialScore(creds) {
  const relevant = creds.filter(c => c.relevant && CRED_VALUE[c.status] > 0);
  if (!relevant.length) return {score: 0, measured: false, note: 'No reviewed relevant credentials'};
  // Two strong relevant credentials saturate this component.
  const s = Math.min(1, relevant.reduce((a, c) => a + CRED_VALUE[c.status], 0) / 2);
  return {score: s, measured: true, note: `${relevant.length} reviewed relevant credential${relevant.length > 1 ? 's' : ''}`};
}

export function knowledgeScore(spec) {
  const cov = spec.coverage;
  if (!cov) return {score: 0, measured: false, note: spec.demonstration ? 'Reference workflow, no questionnaire' : 'No questionnaire coverage'};
  const volume = Math.min(1, cov.accepted / 300);
  const breadth = cov.categoriesCovered / cov.categoryCount;
  return {score: volume * 0.6 + breadth * 0.4, measured: true, note: `${cov.accepted} accepted answers, ${cov.categoriesCovered}/${cov.categoryCount} areas`};
}

// Performance: share of completed customer deliverables whose independent checks all passed.
// Pre-publication evaluation cases are a gate, not a measurement, so they are reported but not scored.
export function performanceScore(spec, execs = []) {
  const done = execs.filter(e => ['completed', 'completed_with_review'].includes(e.status));
  const ev = spec.evaluation; const domain = ev ? ev.results.filter(r => r.type === 'domain') : [];
  const gate = ev ? ` Passed ${domain.filter(r => r.pass).length}/${domain.length} pre-publication cases (${ev.mode === 'live' ? 'live model' : 'rule-based checks'}), not scored.` : '';
  if (done.length < MIN_EXECUTIONS_FOR_RELIABILITY) return {score: 0, measured: false, note: `Insufficient evidence (${done.length} of ${MIN_EXECUTIONS_FOR_RELIABILITY} customer deliverables).` + gate};
  const ok = done.filter(e => e.verificationPassed).length;
  return {score: ok / done.length, measured: true, note: `${ok}/${done.length} customer deliverables passed all checks.` + gate};
}

export function reliabilityScore(execs) {
  const done = execs.filter(e => ['completed', 'completed_with_review', 'failed'].includes(e.status));
  if (done.length < MIN_EXECUTIONS_FOR_RELIABILITY) return {score: 0, measured: false, note: `Insufficient evidence (${done.length} of ${MIN_EXECUTIONS_FOR_RELIABILITY} runs needed)`};
  const ok = done.filter(e => e.status !== 'failed').length;
  return {score: ok / done.length, measured: true, note: `${ok}/${done.length} runs produced a deliverable without errors`};
}

export function eligible(spec) {
  if (spec.status !== 'published') return {ok: false, reason: 'Not published'};
  if (!spec.evaluation?.publishable) return {ok: false, reason: 'Mandatory checks not passed'};
  return {ok: true};
}

export function relevance(spec, query, extra = '') {
  if (!query || !query.trim()) return 1;
  const q = tokenSet(query);
  if (!q.size) return 1;
  const vocab = tokenSet([spec.name, spec.summary, spec.vertical.capability, ...spec.vertical.tasks, spec.vertical.audience, extra].join(' '));
  const claimVocab = tokenSet((spec.expertise.claims || []).slice(0, 200).map(c => c.text).join(' '));
  return overlap(q, tokenSet(spec.name)) * 2 + overlap(q, vocab) * 2 + Math.min(overlap(q, claimVocab), 3) * 0.5;
}

export function rankListing(spec, creds, execs) {
  const parts = {credentials: credentialScore(creds), knowledge: knowledgeScore(spec), performance: performanceScore(spec, execs), reliability: reliabilityScore(execs)};
  const total = Object.entries(WEIGHTS).reduce((s, [k, w]) => s + w * parts[k].score, 0);
  return {score: Math.round(total * 1000) / 10, parts};
}
