// Demo kit for the FICTIONAL persona "Mara Lind". Used only when the active profile is the
// fictional demo persona, and every inserted answer is labelled as sample content.
// It lets a presenter show the full lifecycle without typing dozens of answers live.
export const PERSONA_PROFILE = {
  name: 'Mara Lind',
  title: 'Residential letting manager (sample profile)',
  experience: 'Fictional sample profile. Described as 12 years managing residential lets and reviewing tenancy agreements for small private landlords.',
  capability: 'Rental contract review for small landlords',
  tasks: 'Review a residential rental contract before signing\nCheck the deposit, rent and notice clauses against common practice\nPrepare questions for the tenant or a lawyer',
  audience: 'Small private landlords with one to three properties',
  limitations: 'I do not give binding legal advice\nI do not represent anyone in court or in disputes\nI do not handle commercial leases or tax questions',
  agentName: 'Rental Contract Checker',
};

export const PERSONA_CREDENTIAL = {kind: 'certification', name: 'Certificate in Residential Letting (fictional sample)', issuer: 'Sample Property Institute (fictional)', scope: 'Residential tenancy agreements, deposits and notice periods', from: '2015', to: ''};

export const PERSONA_RESOURCE = {kind: 'checklist', title: 'My rental contract review checklist',
  text: `Parties and property: check that every landlord and tenant is named with full legal names and that the property address and included rooms, parking or storage are specified.

Rent: the monthly rent, due date, payment method and any indexation clause must be explicit. An indexation clause needs a named index and a maximum frequency of increases.

Deposit: the deposit amount should not exceed three monthly rents. The contract must state where the deposit is held and the deadline for returning it after the tenancy ends.

Notice and term: fixed-term or open-ended must be clear. Check the notice period for both sides and any minimum term. A tenant waiver of notice rights is a red flag.

Repairs and condition: who pays for small repairs, and up to what amount per repair and per year. A move-in condition report with photos should be attached.

Red flags that need a lawyer: clauses waiving statutory tenant rights, penalties for late payment above normal interest, automatic eviction clauses, or rent paid in cash without receipts.`};

const A = {
  fundamentals: [
    'The contract protects both sides only if it is specific. I start from the principle that every number in a rental contract needs a basis: rent, deposit, notice period and repair limits must be written down, not assumed. Vague clauses cause most landlord disputes I have seen.',
    'Newcomers think a template contract from the internet is enough. A template rarely matches the actual property, the deposit rules or the notice periods that apply locally, so I always compare each clause with the specific flat and the tenant situation before a landlord signs.',
  ],
  task_capabilities: [
    'I reliably review the core clauses of a residential rental contract: parties, rent and indexation, deposit amount and return deadline, notice periods, repair responsibilities, house rules and the move-in condition report. My deliverable is a clause by clause list with a status and a recommended change.',
    'The hardest part is the deposit and notice section, because small wording changes shift risk to the landlord or tenant. I compare the deposit against three monthly rents, check the return deadline and check that notice periods are symmetric unless there is a lawful reason.',
  ],
  required_information: [
    'Before I review a contract I need the full draft contract, the monthly rent, the deposit amount, the property address and type, whether the tenancy is fixed term or open ended, and any house rules or annexes. Without the full draft I cannot judge how clauses interact.',
    'The most common missing piece is the move-in condition report. Without photos and a written report the landlord cannot prove damage later, so I ask for it every time and I flag the contract as incomplete until the report is attached.',
  ],
  diagnostics: [
    'I first classify the contract: standard residential tenancy, furnished short let, room in a shared flat or something unusual. Then I check whether it was written for this property. Copied names, wrong addresses or clauses about a garden that does not exist show a careless template.',
    'Early warning signs are a deposit above three monthly rents, rent paid in cash, a tenant waiving notice rights, or penalties for late payment far above normal interest. When I see two or more of these I treat the contract as high risk and recommend a lawyer review.',
  ],
  decision_criteria: [
    'My thresholds: the deposit should not exceed three monthly rents; small repair costs charged to the tenant should be capped per repair and per year; notice periods should be at least the statutory minimum. If the deposit is above three monthly rents I recommend reducing it before signing.',
    'The factor that most often changes my recommendation is whether rent indexation is clearly tied to a named index with a maximum frequency. An open ended indexation clause makes me recommend rewriting the clause, because the landlord can lose the whole clause if it is unclear.',
  ],
  decision_sequence: [
    'My sequence is: confirm parties and property, then rent and indexation, then deposit, then term and notice, then repairs and condition report, then house rules. I finish with red flags that require a lawyer. Each step must pass before I give an overall recommendation.',
    'The first decision is whether the contract is complete enough to review. If the draft is missing pages, annexes or the rent figure, I stop and ask for them, because every later clause check depends on the full contract and the actual numbers.',
  ],
  execution: [
    'I write the review as a table: clause, what it says, the issue, the risk for the landlord, and the exact wording I recommend. I then add a short summary at the top with the three most important changes and whether the contract is safe to sign after those changes.',
    'My checklist is the one I uploaded: parties, rent, deposit, notice, repairs, condition report, red flags. I mark each item as fine, needs change or needs a lawyer, and I never mark a clause fine if I have not seen the full text of that clause.',
  ],
  examples: [
    'A landlord asked for a deposit of five monthly rents for a small flat. I recommended reducing it to three monthly rents and adding a return deadline. The tenant signed quickly after the change, and the landlord avoided a clause that would likely not hold in a dispute.',
    'One contract said the tenant pays all repairs. I pointed out that an unlimited repair clause is risky and suggested a cap per small repair and a yearly maximum. The landlord adopted the cap and added a condition report with photos to the contract.',
  ],
  outcomes: [
    'After my review the landlord should have a contract with clear numbers, a list of the changes made and the reason for each, and a decision: safe to sign, sign after changes, or get a lawyer. The review usually takes one to two days for a standard contract.',
    'I measure success by whether the landlord and tenant can answer common questions from the contract alone: how much, when, how to end it and who repairs what. If they still need to ask me, the contract is not clear enough yet.',
  ],
  exceptions: [
    'Furnished short lets and rooms in shared flats break several of my normal rules. The deposit expectations, notice periods and house rules differ, so I flag that the standard checklist only partly applies and recommend local advice for anything outside a normal residential tenancy.',
    'When the tenant is a company renting for an employee, the contract is closer to a commercial arrangement. I do not review those as standard residential contracts and I tell the landlord that commercial leases are outside what I offer.',
  ],
  failure_modes: [
    'The most common mistake is signing a template without adapting it: wrong deposit, missing return deadline, no condition report. The second is mixing up fixed term and open ended clauses so the notice period becomes unclear and the landlord cannot end the tenancy when planned.',
    'An AI agent doing my work could look correct but miss that a clause waives a statutory tenant right. That kind of clause can make the whole contract section void. The agent must flag such clauses for a lawyer instead of approving them.',
  ],
  verification: [
    'I verify by recalculating every amount: deposit divided by monthly rent, total of rent plus service charges, and any yearly repair cap. Then I cross check that names, address and dates match across the main contract and every annex.',
    'A second reviewer should check that every recommended change has a clause reference and a reason, and that the summary matches the clause table. If a recommendation has no clause reference, it is an opinion, not a verified finding.',
  ],
  boundaries: [
    'I do not give binding legal advice and I do not represent landlords or tenants in disputes or in court. I also do not handle commercial leases or any tax question about rental income. I redirect those requests to a lawyer or a tax adviser.',
    'An agent built from my knowledge should never tell a landlord that a contract is legally valid, never draft eviction notices and never promise an outcome in a dispute. It should only review, explain and recommend changes, and say when a lawyer is needed.',
  ],
  escalation: [
    'A human professional must take over when there is an existing dispute, when the contract contains clauses that waive statutory tenant rights, when eviction is being considered, or when the landlord asks whether a clause is legally enforceable.',
    'Urgent signs are a tenant who has stopped paying rent, damage to the property, or threats of legal action. In those cases I tell the landlord to contact a lawyer or the local tenancy authority straight away and I hand over my clause review as background.',
  ],
  heuristics: [
    'My rule of thumb: if a clause would surprise a reasonable tenant, it will probably cause a dispute later. I rewrite surprising clauses into plain language or remove them, even when the landlord likes them.',
    'A quick test I use is the deposit ratio: deposit divided by monthly rent. Above three is a red flag, between two and three is normal, and below one usually means the landlord is underprotected against damage.',
  ],
};

// Returns the first sample answer for a category that is not yet used in the questionnaire.
export function sampleAnswer(category, usedTexts) {
  const pool = A[category] || [].concat(...Object.values(A));
  const all = [...pool, ...[].concat(...Object.values(A))];
  return all.find(t => !usedTexts.includes(t)) || '';
}
