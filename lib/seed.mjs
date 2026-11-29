// Seed data: local demo profiles and the three starter agents as declarative specs.
// The starter agents run through the same generic runtime as compiled agents.
import {rules as founderRules} from './knowledge/expertise.mjs';
import {modules, operatingMethods} from './knowledge/toolkit.mjs';
import {CONTROLS, STANDARD_ID, STANDARD_VERSION} from './standards.mjs';

export const founderLibrary = [
  ...founderRules.map(([id, name, text]) => ({id: 'LIB-' + id, name, text, group: 'Founder methods'})),
  ...modules.map(([id, name, text]) => ({id: 'LIB-' + id, name, text, group: 'Toolkit application'})),
  ...operatingMethods.map(([id, name, text]) => ({id: 'LIB-O' + id.slice(1), name, text, group: 'Operating methods'})),
];

const inp = (key, label, type = 'text', required = true, help = '') => ({key, label, type, required, help});
const rule = (id, field, op, value, action, reason, level, sources) => ({id, when: {field, op, value}, action, reason, level: level || 'action', sources});
const src = (type, id, label) => ({type, id, label});
const standards = () => ({id: STANDARD_ID, version: STANDARD_VERSION, controls: CONTROLS.map(c => c.id)});

function spec(o) {
  return {
    agentId: o.agentId, version: 1, name: o.name, summary: o.summary, priceCents: 200, directCostCents: 20,
    demonstration: true, commercial: false, demoLabel: o.demoLabel,
    standards: standards(),
    vertical: {capability: o.capability, audience: o.audience, tasks: o.tasks, requiredInputs: o.inputs,
      workflow: o.workflow, outputContract: ['Task understanding', 'Relevant evidence', 'Recommendation', 'Supporting explanation', 'Verification results', 'Remaining uncertainty', 'Required human actions'],
      verificationMethods: o.verificationMethods, limitations: o.limitations, escalation: o.escalation, outOfScopeTopics: o.outOfScope, relevanceCheck: false},
    expertise: {claims: o.claims, rules: o.rules, derivations: o.derivations || [], resources: []},
    cases: o.cases, conflicts: [],
    compiledBy: 'seed (hand-authored declarative spec)', compiledAt: '2026-11-28T00:00:00.000Z',
    approval: {approved: true, by: o.expertId, at: '2026-11-28T00:00:00.000Z', note: o.approvalNote},
    status: 'published', evaluation: null,
  };
}

const lib = id => src('library', 'LIB-' + id, 'Founder knowledge library ' + id);
const tpl = (id) => src('template', id, 'Expertise method template rule');

export function seedAgents() {
  const founder = spec({
    agentId: 'agt_founder', expertId: 'usr_founder', name: 'Startup Strategist',
    summary: 'Find the highest-value next experiment for a startup idea before you build.',
    demoLabel: 'Founder playbook contributed by the Expertise founding team. Its rules are provisional until the full interview is complete.',
    approvalNote: 'Seed rules ported from the original founder playbook.',
    capability: 'Startup idea validation and next-experiment planning', audience: 'First-time founders and student teams',
    tasks: ['Validate a startup idea and choose the next experiment'],
    inputs: [inp('idea', 'Startup idea'), inp('buyer', 'Target buyer', 'text', false), inp('alternatives', 'Known alternatives or competitors', 'text', false),
      inp('interviews', 'Customer interviews completed', 'number'), inp('paid', 'Paying customers so far', 'number'), inp('budget', 'Available budget (€)', 'number')],
    workflow: [{text: 'Establish the evidence stage from interviews and payments.', sources: [lib('E09')]}, {text: 'Find the riskiest assumption.', sources: [lib('E01')]}, {text: 'Pick the cheapest reversible experiment.', sources: [lib('E08')]}],
    verificationMethods: ['Rule re-evaluation against supplied counts', 'Evidence ladder classification'],
    limitations: ['Does not perform live market research', 'Does not give legal, tax or investment advice', 'Founder rules are provisional and not an accreditation'],
    escalation: ['Legal structure, equity splits or investment terms need a qualified adviser', 'Regulated products need a domain specialist'],
    outOfScope: ['tax return', 'lawsuit', 'medical diagnosis', 'stock picks'],
    claims: founderLibrary.map(m => ({id: m.id, category: 'methodology', categoryLabel: m.group, text: `${m.name}: ${m.text}`, sources: [src('library', m.id, m.group)]})),
    rules: [
      rule('F01', 'paid', 'eq', 0, 'Do not scale yet. Ask for a real paid commitment and record the result.', 'Payment is stronger evidence than stated interest.', 'action', [lib('E09'), lib('E08')]),
      rule('F02', 'interviews', 'lt', 5, 'Interview at least five target buyers about their last real experience, workaround and spending.', 'Validate the problem before the product.', 'action', [lib('E02'), lib('T02')]),
      rule('F03', 'alternatives', 'empty', '', 'List direct competitors and substitutes; compare customer outcomes, distribution and cost.', 'Competition is evidence, not automatically a reason to stop.', 'action', [lib('E04')]),
      rule('F04', 'budget', 'lte', 100, 'Test with a landing page or manual delivery before custom development.', 'Zero-capital validation and reversibility.', 'action', [lib('E08')]),
      rule('F05', 'buyer', 'empty', '', 'Choose a single reachable economic buyer before defining features.', 'A wedge requires a buyer.', 'action', [lib('E06'), lib('T19')]),
      rule('F06', 'paid', 'gt', 0, 'Interview paying customers; test repeat value before expanding.', 'Paid once does not establish retention.', 'action', [lib('O05')]),
    ],
    cases: [
      {id: 'case_f1', name: 'No paid demand yet', input: {idea: 'Campus second-hand marketplace', paid: 0, interviews: 1, budget: 20, buyer: 'Students', alternatives: ''}, expect: {status: ['completed', 'completed_with_review'], rules: ['F01', 'F02']}, approvedBy: 'usr_founder'},
      {id: 'case_f2', name: 'Existing paid demand', input: {idea: 'Tutoring matching', paid: 2, interviews: 6, budget: 200, buyer: 'Students', alternatives: 'Groups'}, expect: {status: ['completed', 'completed_with_review'], rules: ['F06']}, approvedBy: 'usr_founder'},
    ],
  });
  const car = spec({
    agentId: 'agt_car', expertId: 'usr_template', name: 'Used-Car Buying Analyst',
    summary: 'Check a used-car asking price against comparables and decide what to do before buying.',
    demoLabel: 'Built by the Expertise team from a documented method, not by an individual professional.', approvalNote: 'Expertise method template.',
    capability: 'Used-car price assessment and pre-purchase decision', audience: 'Private buyers of used cars',
    tasks: ['Assess a used-car asking price and decide the next step'],
    inputs: [inp('model', 'Vehicle and year'), inp('asking', 'Asking price (€)', 'number'), inp('comparable', 'Median asking price of comparable cars (€)', 'number', true, 'Use at least three listings with similar age and mileage.'),
      inp('annual', 'Estimated annual running costs (€)', 'number'), inp('inspection', 'Independent inspection completed?', 'yesno'), inp('service', 'Service history available?', 'yesno')],
    workflow: [{text: 'Compute the premium over comparable listings.', sources: [tpl('C01')]}, {text: 'Check inspection and documentation.', sources: [tpl('C02')]}],
    verificationMethods: ['Premium and first-year outlay recomputed independently'],
    limitations: ['Uses prices you supply; no live listings', 'Cannot verify mechanical condition', 'Not a certified valuation'],
    escalation: ['Accident damage, rust or warning lights need a mechanic', 'Finance or lease contracts need independent advice'],
    outOfScope: ['car insurance claim', 'traffic fine', 'lease contract'],
    derivations: [{key: 'premium', label: 'Premium over comparables', op: 'pct_change', args: ['asking', 'comparable'], unit: '%'}, {key: 'firstYear', label: 'Estimated first-year outlay', op: 'add', args: ['asking', 'annual'], unit: '€'}],
    claims: [
      {id: 'K-C01', category: 'decision_criteria', categoryLabel: 'Decision criteria', text: 'An asking price more than 10% above the comparable median needs a reason or a negotiation.', sources: [tpl('C01')]},
      {id: 'K-C02', category: 'verification', categoryLabel: 'Verification', text: 'Price comparison cannot verify mechanical condition; an independent pre-purchase inspection can.', sources: [tpl('C02')]},
      {id: 'K-C04', category: 'verification', text: 'A premium within ten percent still requires an independent condition and mileage check.', sources: [tpl('C04')]},
      {id: 'K-C03', category: 'exceptions', categoryLabel: 'Exceptions', text: 'Missing service records increase uncertainty about maintenance and mileage.', sources: [tpl('C03')]},
    ],
    rules: [
      rule('C01', 'premium', 'gt', 10, 'Negotiate, or ask the seller why the price is above comparable cars.', 'Asking price is more than 10% above the comparable median you supplied.', 'action', [tpl('C01')]),
      rule('C02', 'inspection', 'eq', 'no', 'Arrange an independent pre-purchase inspection before committing.', 'Price comparison cannot verify mechanical condition.', 'review', [tpl('C02')]),
      rule('C03', 'service', 'eq', 'no', 'Request service records and check the vehicle history.', 'Missing documentation increases uncertainty.', 'action', [tpl('C03')]),
      rule('C04', 'premium', 'lte', 10, 'Price is within 10% of comparables; still verify condition and mileage match.', 'A comparison is not a certified valuation.', 'action', [tpl('C04')]),
    ],
    cases: [
      {id: 'case_c1', name: 'Above market threshold', input: {model: '2019 compact', asking: 13200, comparable: 11500, annual: 1800, inspection: 'no', service: 'no'}, expect: {status: ['completed_with_review'], rules: ['C01', 'C02']}, approvedBy: 'usr_template'},
      {id: 'case_c2', name: 'Fair price, inspected', input: {model: '2018 hatchback', asking: 10000, comparable: 10000, annual: 1000, inspection: 'yes', service: 'yes'}, expect: {status: ['completed'], rules: ['C04']}, approvedBy: 'usr_template'},
    ],
  });
  const invoice = spec({
    agentId: 'agt_invoice', expertId: 'usr_template', name: 'Invoice Reconciliation Specialist',
    summary: 'Check an invoice line against the purchase order and prove any discrepancy with arithmetic.',
    demoLabel: 'Built by the Expertise team from a documented method, not by an individual accounting professional.', approvalNote: 'Expertise method template.',
    capability: 'Invoice to purchase order reconciliation', audience: 'Small business owners and office managers',
    tasks: ['Check an invoice line against a purchase order'],
    inputs: [inp('item', 'Item or service'), inp('orderedQty', 'Ordered quantity', 'number'), inp('orderedPrice', 'Agreed unit price (€)', 'number'),
      inp('billedQty', 'Invoiced quantity', 'number'), inp('billedPrice', 'Invoiced unit price (€)', 'number'), inp('invoiceTotal', 'Invoiced line total (€)', 'number')],
    workflow: [{text: 'Recompute expected and billed totals.', sources: [tpl('I03')]}, {text: 'Compare quantity and unit price separately.', sources: [tpl('I01'), tpl('I02')]}],
    verificationMethods: ['Integer-cent recomputation of every total and difference'],
    limitations: ['Checks one line at a time', 'Does not verify delivery or tax treatment', 'Does not pay or dispute invoices'],
    escalation: ['Any discrepancy should be confirmed with delivery notes before payment', 'VAT or tax questions need an accountant'],
    outOfScope: ['vat return', 'tax return', 'payroll'],
    derivations: [
      {key: 'expectedTotal', label: 'Expected total', op: 'mul', args: ['orderedQty', 'orderedPrice'], unit: '€'},
      {key: 'billedCalc', label: 'Billed quantity times billed price', op: 'mul', args: ['billedQty', 'billedPrice'], unit: '€'},
      {key: 'qtyDiff', label: 'Quantity difference', op: 'sub', args: ['billedQty', 'orderedQty']},
      {key: 'unitDiff', label: 'Unit price difference', op: 'sub', args: ['billedPrice', 'orderedPrice'], unit: '€'},
      {key: 'mathDiff', label: 'Arithmetic difference on invoice', op: 'sub', args: ['invoiceTotal', 'billedCalc'], unit: '€'},
      {key: 'totalDiff', label: 'Overbilled amount', op: 'sub', args: ['invoiceTotal', 'expectedTotal'], unit: '€'},
    ],
    claims: [
      {id: 'K-I01', category: 'decision_criteria', categoryLabel: 'Decision criteria', text: 'A quantity mismatch must be reconciled against delivery documentation before approval.', sources: [tpl('I01')]},
      {id: 'K-I02', category: 'decision_criteria', categoryLabel: 'Decision criteria', text: 'A unit price different from the agreed price needs an amended invoice or written approval.', sources: [tpl('I02')]},
      {id: 'K-I04', category: 'verification', text: 'Check invoice arithmetic by multiplying billed quantity by billed unit price and comparing this with the invoice total.', sources: [tpl('I03')]},
      {id: 'K-I03', category: 'verification', categoryLabel: 'Verification', text: 'Equal totals alone do not prove accuracy; check quantity and price independently.', sources: [tpl('I04')]},
    ],
    rules: [
      rule('I01', 'qtyDiff', 'neq', 0, 'Flag the quantity mismatch and reconcile it against the delivery note.', 'Ordered and invoiced quantities differ.', 'review', [tpl('I01')]),
      rule('I02', 'unitDiff', 'neq', 0, 'Flag the unit price mismatch and request an amended invoice or approval.', 'Agreed and billed unit prices differ.', 'review', [tpl('I02')]),
      rule('I03', 'mathDiff', 'neq', 0, 'Flag the arithmetic error before approving.', 'The line total does not equal billed quantity times billed price.', 'review', [tpl('I03')]),
      rule('I04', 'totalDiff', 'eq', 0, 'Totals match. Still confirm quantity and unit price separately.', 'Equal totals alone do not prove accuracy.', 'action', [tpl('I04')]),
    ],
    cases: [
      {id: 'case_i1', name: 'Overbilling by quantity', input: {item: 'USB-C cables', orderedQty: 10, orderedPrice: 12, billedQty: 12, billedPrice: 12, invoiceTotal: 144}, expect: {status: ['completed_with_review'], rules: ['I01']}, approvedBy: 'usr_template'},
      {id: 'case_i2', name: 'Arithmetic error', input: {item: 'Cables', orderedQty: 10, orderedPrice: 12, billedQty: 10, billedPrice: 12, invoiceTotal: 130}, expect: {status: ['completed_with_review'], rules: ['I03']}, approvedBy: 'usr_template'},
    ],
  });
  return [{spec: founder, expertId: 'usr_founder'}, {spec: car, expertId: 'usr_template'}, {spec: invoice, expertId: 'usr_template'}]
    .map(({spec: s, expertId}) => ({id: s.agentId, expertId, name: s.name, versions: [s], publishedVersion: 1, draftVersion: null, createdAt: s.compiledAt}));
}

export function seedDb() {
  return {
    meta: {schema: 2, createdAt: new Date().toISOString(), note: 'Local demonstration data. Not a production database.'},
    users: [
      {id: 'usr_customer', role: 'customer', name: 'Alex', label: 'Customer'},
      {id: 'usr_reviewer', role: 'reviewer', name: 'Platform reviewer', label: 'Credential reviewer'},
      {id: 'usr_persona', role: 'expert', name: 'Mara Lind', label: 'Sample expert profile (fictional person)', demoPersona: true, profile: {}},
      {id: 'usr_founder', role: 'expert', name: 'Expertise founding team', label: 'Founder playbook contributor', profile: {title: 'Startup founder', capability: 'Startup idea validation', tasks: 'Validate a startup idea and choose the next experiment', audience: 'First-time founders', limitations: 'No legal, tax or investment advice', experience: 'Founder playbook recovered from earlier work; not independently verified.'}},
      {id: 'usr_template', role: 'expert', name: 'Expertise method templates', label: 'Method templates by the Expertise team, not an individual professional', profile: {title: 'Method templates', capability: 'Documented methods', tasks: '', audience: '', limitations: 'Not an individual professional', experience: 'Templates written by the Expertise team from documented methods.'}},
    ],
    credentials: [], uploads: [], resources: [], consents: [], questionnaires: {},
    agents: seedAgents(), orders: [], executions: [], ledger: [], audit: [],
  };
}
