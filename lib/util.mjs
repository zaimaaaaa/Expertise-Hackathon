import crypto from 'node:crypto';

export const uid = (prefix = 'id') => prefix + '_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
export const nowIso = () => new Date().toISOString();
export const clampStr = (s, n = 4000) => String(s ?? '').slice(0, n);

const STOP = new Set(('a an and are as at be been but by can could do does for from had has have how i if in into is it its just me my no not of on or our so than that the their them then there these they this to too was we were what when where which who why will with would you your yours also about after again all am any because before being both did doing down during each few further here into more most other out over own same she he should some such through under until up very while whom dont cant wont im ive youre its one get got make made use used using need needs please want help like know thing things really much many well').split(' '));

export function tokens(text) {
  return String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/[\s-]+/)
    .filter(w => w.length > 2 && !STOP.has(w)).map(stem);
}
// Very light stemming so "contracts" and "contract" overlap.
function stem(w) { return w.length > 4 ? w.replace(/(ings|ing|ies|ied|es|s|ed|ly)$/, '').replace(/e$/, '') : w; }
export const tokenSet = t => new Set(tokens(t));
export function jaccard(a, b) {
  const A = a instanceof Set ? a : tokenSet(a), B = b instanceof Set ? b : tokenSet(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}
export function overlap(a, b) {
  const A = a instanceof Set ? a : tokenSet(a), B = b instanceof Set ? b : tokenSet(b);
  let n = 0; for (const x of A) if (B.has(x)) n++; return n;
}
export const splitLines = s => String(s ?? '').split(/\r?\n|;/).map(x => x.replace(/^[-*\d.)\s]+/, '').trim()).filter(Boolean);
export const sentences = s => String(s ?? '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map(x => x.trim()).filter(x => x.length > 2);
// User-facing text must not contain em dashes.
export const noEmDash = s => typeof s === 'string' ? s.replace(/—/g, ', ').replace(/–/g, '-') : s;
export function deepNoEmDash(x) {
  if (typeof x === 'string') return noEmDash(x);
  if (Array.isArray(x)) return x.map(deepNoEmDash);
  if (x && typeof x === 'object') { const o = {}; for (const [k, v] of Object.entries(x)) o[k] = deepNoEmDash(v); return o; }
  return x;
}
export const eur = cents => '€' + (cents / 100).toFixed(2);
