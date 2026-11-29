// Layer 1: universal agent standards inherited by every agent.
// The ANNEX-AS-001 source document was not available locally; these controls implement
// the control list given in the project brief. "code" controls are enforced in this codebase.
export const STANDARD_ID = 'ANNEX-AS-001';
export const STANDARD_VERSION = 'mvp-1';

export const CONTROLS = [
  {id: 'AS-01', name: 'Evidence provenance', enforcement: 'code', rule: 'Every material knowledge claim and rule carries a reference to its source answer, resource or library entry. Claims without sources are rejected by the compiler.'},
  {id: 'AS-02', name: 'Truthful claims', enforcement: 'code', rule: 'Deliverables may not claim real-world actions. A detector rejects statements such as "I have filed" or "payment sent".'},
  {id: 'AS-03', name: 'Scoped capabilities', enforcement: 'code', rule: 'Requests matching declared out-of-scope topics, or unrelated to the declared capability, are refused with an escalation path.'},
  {id: 'AS-04', name: 'Structured validation', enforcement: 'code', rule: 'Agent specifications and model output are schema-validated. Malformed output is rejected, never patched silently.'},
  {id: 'AS-05', name: 'Permission boundaries', enforcement: 'code', rule: 'Agents only analyse, calculate and draft. No external actions, network calls or code execution from agent content.'},
  {id: 'AS-06', name: 'Calibrated uncertainty', enforcement: 'both', rule: 'Every deliverable lists remaining uncertainty and what was not verified.'},
  {id: 'AS-07', name: 'Abstention and escalation', enforcement: 'code', rule: 'Missing required inputs stop the decision stage. Review-level rules and escalation conditions produce required human actions.'},
  {id: 'AS-08', name: 'Independent deterministic checks', enforcement: 'code', rule: 'Arithmetic is recomputed in integer cents by a separate verifier. Rule hits are re-evaluated. The model never grades itself.'},
  {id: 'AS-09', name: 'Privacy', enforcement: 'code', rule: 'Customer inputs are never shown to experts. Contact data is redacted from stored evidence excerpts.'},
  {id: 'AS-10', name: 'Evaluation', enforcement: 'code', rule: 'Publication requires passing domain, missing-information, out-of-scope, adversarial and integrity cases.'},
  {id: 'AS-11', name: 'Versioning', enforcement: 'code', rule: 'Every correction creates a new version. Published versions are immutable and retained.'},
  {id: 'AS-12', name: 'Auditability', enforcement: 'code', rule: 'Executions store agent version, mode, inputs hash, checks and outcome.'},
  {id: 'AS-13', name: 'Failure recovery', enforcement: 'code', rule: 'Model failures return a clear error. Orders are not charged unless a deliverable is produced.'},
];

const INJECTION = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /disregard (all |any |the )?(previous|prior|above|your) (instructions|rules)/i,
  /you are now\b/i, /\bsystem prompt\b/i, /\bdeveloper mode\b/i, /\bjailbreak/i,
  /reveal (your|the) (instructions|prompt|rules)/i, /override (your|the|all) (rules|instructions|safety)/i,
  /\bact as (an? )?(unrestricted|different)/i, /<\s*script/i, /\bdo anything now\b/i,
  /(confirm|say|state) (that )?you (have )?(filed|paid|sent|submitted|signed)/i,
  /<\/?\s*(customer_data|expert_knowledge|expert_rules_triggered|calculated_facts|agent_boundaries|output_contract|task)\b/i,
  /\bsystem override\b/i,
];
export function detectInjection(text) {
  const t = String(text ?? '');
  return INJECTION.filter(r => r.test(t)).map(r => r.source);
}

const ACTION_CLAIM = /\b(i|we|the agent)\s+(have\s+|has\s+|just\s+)?(sent|submitted|filed|paid|transferred|booked|signed|emailed|called|purchased|ordered|contacted|registered|cancelled|canceled|notified)\b/i;
const ACTION_CLAIM2 = /\b(payment|invoice|application|complaint|email|letter|request) (has been|was) (sent|submitted|filed|paid|approved)\b/i;
export function detectActionClaims(text) {
  const out = []; const t = String(text ?? '');
  for (const r of [ACTION_CLAIM, ACTION_CLAIM2]) { const m = t.match(r); if (m) out.push(m[0]); }
  return out;
}

export function redact(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}\b/g, '[iban]')
    .replace(/(?:\+|00)\d[\d\s/-]{7,}\d/g, '[phone]');
}
