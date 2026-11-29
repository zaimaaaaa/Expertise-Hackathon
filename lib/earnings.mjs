// Profit-sharing tiers and simulated settlement. Integer cents throughout.
export const TIERS = [
  {min: 300, pct: 50, label: '50% tier'},
  {min: 200, pct: 40, label: '40% tier'},
  {min: 100, pct: 30, label: '30% tier'},
];
export const DEMO_PREVIEW_PCT = 30;
export const TRANSACTION_FEE_CENTS = Number(process.env.SIM_TRANSACTION_FEE_CENTS || 0);

export function tierFor(accepted) {
  const t = TIERS.find(t => accepted >= t.min);
  const next = [...TIERS].reverse().find(t => accepted < t.min);
  return t ? {pct: t.pct, label: t.label, commercial: true, next: next ? {at: next.min, pct: next.pct, remaining: next.min - accepted} : null}
    : {pct: 0, label: 'Not yet eligible', commercial: false, next: {at: 100, pct: 30, remaining: 100 - accepted}};
}

export function contributionCents({priceCents, directCostCents = 0, feeCents = 0, refundCents = 0}) {
  for (const v of [priceCents, directCostCents, feeCents, refundCents]) if (!Number.isInteger(v)) throw new Error('Amounts must be integer cents');
  return priceCents - directCostCents - feeCents - refundCents;
}

export function expertShareCents(profit, pct) {
  if (!Number.isInteger(profit) || !Number.isInteger(pct) || pct < 0 || pct > 50) throw new Error('Invalid share inputs');
  if (profit <= 0) return 0;
  return Math.floor((profit * pct + 50) / 100); // half-up rounding in integer arithmetic
}

// Determine the share applicable when the order is created. Stored on the order so later tier
// changes never alter historical earnings.
export function shareForOrder(accepted, spec) {
  if (spec.demonstration || !spec.commercial) return {pct: DEMO_PREVIEW_PCT, basis: 'demo_preview'};
  const t = tierFor(accepted);
  // A commercial agent keeps at least the tier it was published with.
  const pct = Math.max(t.pct, spec.publishedTierPct || 0);
  if (!pct) throw new Error('This commercial agent has no valid share tier.');
  return {pct, basis: 'tier'};
}

// Idempotent: a second settlement of the same order returns the existing entry.
export function settle(db, order, now = new Date().toISOString()) {
  const existing = db.ledger.find(l => l.orderId === order.id);
  if (existing) return {entry: existing, duplicate: true};
  if (order.status !== 'executed') throw new Error(`Only executed orders can be settled (status: ${order.status}).`);
  const profit = contributionCents(order);
  const expertCents = expertShareCents(profit, order.sharePct);
  const entry = {id: 'led_' + order.id.slice(4), orderId: order.id, agentId: order.agentId, version: order.version, expertId: order.expertId,
    priceCents: order.priceCents, directCostCents: order.directCostCents, feeCents: order.feeCents, refundCents: order.refundCents,
    contributionCents: profit, sharePct: order.sharePct, shareBasis: order.shareBasis, expertCents, platformCents: profit - expertCents,
    simulated: true, actualPayment: 'none (simulated)', at: now};
  db.ledger.push(entry);
  order.status = 'settled'; order.settledAt = now;
  return {entry, duplicate: false};
}
