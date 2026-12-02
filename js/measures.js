// Kitchen-measure hints: shows an approximate number of teaspoons, tablespoons
// or glasses next to a weight/volume amount, e.g. "8 г (≈ 1½ ч. л.)".
// Hints are display-only; recipe data keeps the original weight or volume.

import { formatNumber, plural } from './utils.js';

const TSP_ML = 5;
const TBSP_ML = 15;
const GLASS_ML = 250;

// Tiers in millilitres (boundaries agreed with the project owner).
const TSP_MAX_ML = 15; // below one tablespoon: teaspoons only
const COMBO_MAX_ML = 30; // 1–2 tablespoons: tablespoons + teaspoons
const TBSP_MAX_ML = 75; // up to 5 tablespoons
const GLASS_MIN_ML = GLASS_ML; // 75–250 ml: weight only, no hint
const GLASS_MAX_ML = 3 * GLASS_ML; // above 3 glasses: no hint

// Approximate density (grams per millilitre) for level spoons and a 250 ml glass.
// Only free-flowing (сипучі) and liquid ingredients are listed; anything else gets no hint.
// Matched against the start of the normalized ingredient name; longer keys win.
export const DENSITIES = {
  'борошно': 0.6,
  'цукрова пудра': 0.6,
  'цукор': 0.8,
  'сіль': 1.2,
  'сода': 0.9,
  'розпушувач': 0.8,
  'крохмаль': 0.65,
  'какао': 0.45,
  'дріжджі сухі': 0.6,
  'манна': 0.8,
  'рис': 0.8,
  'гречка': 0.8,
  'пшоно': 0.85,
  'пшениця': 0.8,
  'мак': 0.6,
  'олія': 0.92,
  'оцет': 1.0,
  'вода': 1.0,
  'молоко згущене': 1.3,
  'молоко': 1.03,
  'вершки': 1.0,
  'кефір': 1.03,
  'сметана': 1.0,
  'майонез': 0.95,
  'мед': 1.4,
  'томатна паста': 1.1,
  'соєвий соус': 1.15,
  'вино': 1.0,
  'коньяк': 0.95,
  'горілка': 0.95
};

const WEIGHT_UNITS = { 'г': 1, 'кг': 1000 };
const VOLUME_UNITS = { 'мл': 1, 'л': 1000 };

const SORTED_KEYS = Object.keys(DENSITIES).sort((a, b) => b.length - a.length);

function normalizeName(name) {
  return String(name || '').toLowerCase().replace(/[’ʼ`]/g, "'").trim();
}

export function densityFor(name) {
  const n = normalizeName(name);
  const key = SORTED_KEYS.find((k) => n === k || (n.startsWith(k) && !/[\p{L}']/u.test(n[k.length])));
  return key ? DENSITIES[key] : null;
}

// Volume in ml for an amount, or null when no hint is possible.
// `exact` is false when a density table value was used.
export function toMillilitres(name, amount, unit) {
  if (amount === null || amount === undefined) return null;
  if (VOLUME_UNITS[unit]) return { ml: amount * VOLUME_UNITS[unit], exact: true };
  if (WEIGHT_UNITS[unit]) {
    const density = densityFor(name);
    if (!density) return null;
    return { ml: (amount * WEIGHT_UNITS[unit]) / density, exact: false };
  }
  return null;
}

const roundTo = (value, step) => Math.round(value / step) * step;

const UNIT_WORDS = {
  tsp: () => 'ч. л.',
  tbsp: () => 'ст. л.',
  glass: (n) => (Number.isInteger(n) ? plural(n, ['склянка', 'склянки', 'склянок']) : 'склянки')
};

function formatMeasure(m) {
  if (m.kind === 'combo') return `${m.tbsp} ст. л. + ${formatNumber(m.tsp)} ч. л.`;
  return `${formatNumber(m.n)} ${UNIT_WORDS[m.kind](m.n)}`;
}

// Rounded kitchen measure for a volume in ml, or null when it falls outside the hint tiers.
// Result: { kind: 'tsp'|'tbsp'|'combo'|'glass', n, ml } (combo also has tbsp and tsp).
export function measureFor(ml) {
  if (!(ml > 0)) return null;
  if (ml < TSP_MAX_ML) {
    const tsp = Math.max(0.25, roundTo(ml / TSP_ML, 0.25));
    if (tsp >= 3) return { kind: 'tbsp', n: 1, ml: TBSP_ML };
    return { kind: 'tsp', n: tsp, ml: tsp * TSP_ML };
  }
  if (ml <= COMBO_MAX_ML) {
    const total = roundTo(ml / TSP_ML, 0.5);
    const tbsp = Math.floor(total / 3);
    const rest = total - tbsp * 3;
    if (rest === 0 || rest === 1.5) return { kind: 'tbsp', n: total / 3, ml: total * TSP_ML };
    return { kind: 'combo', n: total, tbsp, tsp: rest, ml: total * TSP_ML };
  }
  if (ml <= TBSP_MAX_ML) {
    const tbsp = roundTo(ml / TBSP_ML, 0.5);
    return { kind: 'tbsp', n: tbsp, ml: tbsp * TBSP_ML };
  }
  if (ml >= GLASS_MIN_ML && ml <= GLASS_MAX_ML) {
    const glasses = roundTo(ml / GLASS_ML, 0.25);
    return { kind: 'glass', n: glasses, ml: glasses * GLASS_ML };
  }
  return null;
}

const isApprox = (src, m) => !src.exact || Math.abs(m.ml - src.ml) > 0.01 * src.ml;

// Hint text without brackets, e.g. "≈ 1½ ч. л.", or '' when none applies.
// For a range both ends must land in the same simple unit, otherwise no hint.
export function measureHint(name, unit, min, max = null) {
  const a = toMillilitres(name, min, unit);
  const ma = a && measureFor(a.ml);
  if (!ma) return '';
  if (max === null || max === undefined || max === min) {
    return `${isApprox(a, ma) ? '≈ ' : ''}${formatMeasure(ma)}`;
  }
  const b = toMillilitres(name, max, unit);
  const mb = b && measureFor(b.ml);
  if (!mb || ma.kind !== mb.kind || ma.kind === 'combo') return '';
  const approx = isApprox(a, ma) || isApprox(b, mb);
  if (ma.n === mb.n) return `${approx ? '≈ ' : ''}${formatMeasure(ma)}`;
  return `${approx ? '≈ ' : ''}${formatNumber(ma.n)}–${formatMeasure(mb)}`;
}
