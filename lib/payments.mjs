// Payment provider boundary. A real provider (for example a card processor) can be connected by
// implementing authorize/capture/refund with the same shape, selected by PAYMENT_PROVIDER.
// Until then no card is charged and every order records payment status "not_charged".
export function createPaymentProvider(env = process.env) {
  const name = (env.PAYMENT_PROVIDER || 'none').toLowerCase();
  if (name !== 'none') console.warn(`PAYMENT_PROVIDER=${name} is not implemented. No payments will be taken.`);
  return {
    name: 'none', live: false, label: 'not_charged',
    async capture(order) { return {status: 'not_charged', reference: null, amountCents: order.priceCents}; },
    async refund(order) { return {status: 'not_charged', reference: null, amountCents: order.priceCents}; },
  };
}
