import type { SelfTest } from './types';

/* ───────────────────────── Diagnosis: variable expiratory airflow (GINA 2026 Box 1-2) */

export type AgeGroup = 'adult' | 'child';

/** Daily diurnal PEF variability, % = (day's highest − day's lowest) / mean of the two × 100 (GINA 2026 Box 1-2 footnote). */
export function diurnalVariability(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const mean = (hi + lo) / 2;
  if (!Number.isFinite(hi) || !Number.isFinite(lo) || mean <= 0) return 0;
  return ((hi - lo) / mean) * 100;
}

/** GINA threshold for average daily diurnal PEF variability over 2 weeks: >10% adults, >13% children. */
export const PEF_VAR_THRESHOLD: Record<AgeGroup, number> = { adult: 10, child: 13 };

export interface PefDay { am: number; pm: number }

const ok = (v: number) => Number.isFinite(v) && v > 0;

/** Per-day variability (NaN for days with a missing reading), their mean over complete days, and the best reading. */
export function pefDiary(days: PefDay[]) {
  const valid = days.filter((d) => ok(d.am) && ok(d.pm));
  const daily = days.map((d) => (ok(d.am) && ok(d.pm) ? diurnalVariability(d.am, d.pm) : NaN));
  const vals = valid.map((d) => diurnalVariability(d.am, d.pm));
  const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
  const best = valid.length ? Math.max(...valid.flatMap((d) => [d.am, d.pm])) : 0;
  return { daily, mean, n: valid.length, best };
}

/** % of personal best, guarded. */
export function pctOf(value: number, best: number): number {
  if (!(best > 0) || !Number.isFinite(value)) return 0;
  return (value / best) * 100;
}

/** NHLBI peak-flow zones by % personal best: green 80–100, yellow 50–79, red <50. */
export function pefZone(pct: number): 'green' | 'yellow' | 'red' {
  if (pct >= 80) return 'green';
  if (pct >= 50) return 'yellow';
  return 'red';
}

/** Bronchodilator responsiveness. Adults: rise ≥12% AND ≥200 mL from baseline. Children: rise ≥12% of predicted. */
export function bdrPositive(pre: number, post: number, group: AgeGroup, predicted = 0) {
  const ml = (post - pre) * 1000;
  const pctBase = pre > 0 ? ((post - pre) / pre) * 100 : 0;
  const pctPred = predicted > 0 ? ((post - pre) / predicted) * 100 : 0;
  const positive = group === 'adult' ? pctBase >= 12 && ml >= 200 : pctPred >= 12;
  return { ml, pctBase, pctPred, positive };
}

/** Exercise challenge. Adults: FEV1 fall >10% and >200 mL. Children: fall >12% of predicted. */
export function exercisePositive(pre: number, post: number, group: AgeGroup, predicted = 0) {
  const fallMl = (pre - post) * 1000;
  const fallPct = pre > 0 ? ((pre - post) / pre) * 100 : 0;
  const fallPred = predicted > 0 ? ((pre - post) / predicted) * 100 : 0;
  const positive = group === 'adult' ? fallPct > 10 && fallMl > 200 : fallPred > 12;
  return { fallMl, fallPct, fallPred, positive };
}

/* ───────────────────────── FeNO (ATS 2011, Dweik) */

export type FenoBand = 'low' | 'intermediate' | 'high';

/** ATS 2011 cut-points: adults low <25, high >50 ppb; children (<12 y) low <20, high >35 ppb. */
export const FENO_CUT: Record<AgeGroup, { low: number; high: number }> = { adult: { low: 25, high: 50 }, child: { low: 20, high: 35 } };

export function fenoBand(ppb: number, group: AgeGroup): FenoBand {
  const c = FENO_CUT[group];
  if (ppb < c.low) return 'low';
  if (ppb > c.high) return 'high';
  return 'intermediate';
}

/** ATS 2011 significant change between visits: >20% when the earlier value is over 50 ppb, otherwise >10 ppb. */
export function fenoChangeSignificant(before: number, after: number): boolean {
  const d = Math.abs(after - before);
  return before > 50 ? d > 0.2 * before : d > 10;
}

/* ───────────────────────── GINA symptom control (past 4 weeks) */

export type Control = 'well' | 'partly' | 'uncontrolled';
/** 0 items = well controlled, 1–2 = partly controlled, 3–4 = uncontrolled. */
export function ginaControl(items: boolean[]): Control {
  const n = items.filter(Boolean).length;
  return n === 0 ? 'well' : n <= 2 ? 'partly' : 'uncontrolled';
}

/* ───────────────────────── ICS-formoterol reliever limits (GINA 2026) */

/** Formoterol (mcg) from a number of inhalations: 6 mcg metered (4.5 mcg delivered) per inhalation of budesonide-formoterol. */
export function formoterolMcg(inhalations: number, perInhalation = 6) {
  return Math.max(0, inhalations) * perInhalation;
}
/** GINA 2026: seek medical care if more than this many total inhalations of ICS-formoterol in 24 h. */
export const MART_SEEK_CARE: Record<AgeGroup, number> = { adult: 12, child: 8 };

/* ───────────────────────── ICS dose bands (GINA Box 3-6, 2020 edition, total daily mcg) */

export type DoseAge = 'adult' | 'child' | 'preschool';
export interface IcsRow {
  key: string;
  drug: string;
  device: string;
  /** low band [min, max] */
  low: [number, number];
  /** upper limit of the medium band; null when the table gives no medium band */
  mediumMax: number | null;
  /** value that starts the high band; null when none is given */
  high: number | null;
  /** table cells: low, medium, high */
  show: [string, string, string];
}

export const ICS_TABLE: Record<Exclude<DoseAge, 'preschool'>, IcsRow[]> = {
  adult: [
    { key: 'bdp-std', drug: 'Beclometasone dipropionate', device: 'pMDI, standard particle, HFA', low: [200, 500], mediumMax: 1000, high: 1000, show: ['200–500', '>500–1000', '>1000'] },
    { key: 'bdp-xf', drug: 'Beclometasone dipropionate', device: 'pMDI, extrafine particle, HFA', low: [100, 200], mediumMax: 400, high: 400, show: ['100–200', '>200–400', '>400'] },
    { key: 'bud-dpi', drug: 'Budesonide', device: 'DPI', low: [200, 400], mediumMax: 800, high: 800, show: ['200–400', '>400–800', '>800'] },
    { key: 'cic', drug: 'Ciclesonide', device: 'pMDI, extrafine particle, HFA', low: [80, 160], mediumMax: 320, high: 320, show: ['80–160', '>160–320', '>320'] },
    { key: 'ff', drug: 'Fluticasone furoate', device: 'DPI', low: [100, 100], mediumMax: null, high: 200, show: ['100', '—', '200'] },
    { key: 'fp-dpi', drug: 'Fluticasone propionate', device: 'DPI', low: [100, 250], mediumMax: 500, high: 500, show: ['100–250', '>250–500', '>500'] },
    { key: 'fp-mdi', drug: 'Fluticasone propionate', device: 'pMDI, standard particle, HFA', low: [100, 250], mediumMax: 500, high: 500, show: ['100–250', '>250–500', '>500'] },
    { key: 'mf-dpi', drug: 'Mometasone furoate', device: 'DPI', low: [200, 200], mediumMax: null, high: 400, show: ['200', '—', '400'] },
    { key: 'mf-mdi', drug: 'Mometasone furoate', device: 'pMDI, standard particle, HFA', low: [200, 400], mediumMax: null, high: 400, show: ['200–400', '—', '>400'] },
  ],
  child: [
    { key: 'bdp-std', drug: 'Beclometasone dipropionate', device: 'pMDI, standard particle, HFA', low: [100, 200], mediumMax: 400, high: 400, show: ['100–200', '>200–400', '>400'] },
    { key: 'bdp-xf', drug: 'Beclometasone dipropionate', device: 'pMDI, extrafine particle, HFA', low: [50, 100], mediumMax: 200, high: 200, show: ['50–100', '>100–200', '>200'] },
    { key: 'bud-dpi', drug: 'Budesonide', device: 'DPI', low: [100, 200], mediumMax: 400, high: 400, show: ['100–200', '>200–400', '>400'] },
    { key: 'bud-neb', drug: 'Budesonide', device: 'Nebules', low: [250, 500], mediumMax: 1000, high: 1000, show: ['250–500', '>500–1000', '>1000'] },
    { key: 'cic', drug: 'Ciclesonide', device: 'pMDI, extrafine particle, HFA', low: [80, 80], mediumMax: 160, high: 160, show: ['80', '>80–160', '>160'] },
    { key: 'ff', drug: 'Fluticasone furoate', device: 'DPI', low: [50, 50], mediumMax: null, high: null, show: ['50', '—', 'n/a'] },
    { key: 'fp-dpi', drug: 'Fluticasone propionate', device: 'DPI', low: [50, 100], mediumMax: 200, high: 200, show: ['50–100', '>100–200', '>200'] },
    { key: 'fp-mdi', drug: 'Fluticasone propionate', device: 'pMDI, standard particle, HFA', low: [50, 100], mediumMax: 200, high: 200, show: ['50–100', '>100–200', '>200'] },
    { key: 'mf-mdi', drug: 'Mometasone furoate', device: 'pMDI, standard particle, HFA', low: [100, 100], mediumMax: null, high: 200, show: ['100', '—', '200'] },
  ],
};

/** GINA low total daily ICS dose for children ≤5 years (GINA 2020 Box 6-6). Only a low dose is defined. */
export const ICS_PRESCHOOL: { key: string; drug: string; device: string; low: number }[] = [
  { key: 'bdp-std', drug: 'Beclometasone dipropionate', device: 'pMDI, standard particle, HFA', low: 100 },
  { key: 'bdp-xf', drug: 'Beclometasone dipropionate', device: 'pMDI, extrafine particle, HFA', low: 50 },
  { key: 'bud-neb', drug: 'Budesonide', device: 'Nebules', low: 500 },
  { key: 'fp-mdi', drug: 'Fluticasone propionate', device: 'pMDI, standard particle, HFA', low: 50 },
  { key: 'mf-mdi', drug: 'Mometasone furoate', device: 'pMDI, standard particle, HFA', low: 100 },
];

export type DoseBand = 'below' | 'low' | 'medium' | 'high' | 'between';

/** Classify a total daily dose against a table row. Rows without a medium band return 'between' for doses between the listed low and high values. */
export function icsBand(row: IcsRow, mcg: number): DoseBand {
  if (!(mcg > 0) || !Number.isFinite(mcg)) return 'below';
  const [lmin, lmax] = row.low;
  if (mcg < lmin) return 'below';
  if (mcg <= lmax) return 'low';
  if (row.mediumMax != null) return mcg <= row.mediumMax ? 'medium' : 'high';
  if (row.high == null) return 'between';
  const exclusive = row.show[2].startsWith('>');
  if (exclusive ? mcg > row.high : mcg >= row.high) return 'high';
  return 'between';
}

/* ───────────────────────── Self-tests (hand-worked) */

export const TESTS: SelfTest[] = [
  // 420 vs 380: 40 / 400 × 100 = 10.0%
  ['asthma: diurnal PEF variability 380/420 = 10%', diurnalVariability(380, 420), 10, 0.001],
  // 300 vs 240: 60 / 270 × 100 = 22.22%
  ['asthma: diurnal PEF variability 240/300 = 22.2%', diurnalVariability(240, 300), 22.222, 0.01],
  // mean of 10% and 22.22% = 16.11%
  ['asthma: PEF diary mean of two days', pefDiary([{ am: 380, pm: 420 }, { am: 240, pm: 300 }]).mean, 16.111, 0.01],
  // FEV1 2.50 → 2.85 L: +350 mL, +14% → positive (adult rule)
  ['asthma: adult BDR 2.50→2.85 L positive (1=yes)', bdrPositive(2.5, 2.85, 'adult').positive ? 1 : 0, 1, 0],
  // FEV1 3.00 → 3.30 L: +300 mL but +10% → negative
  ['asthma: adult BDR 3.00→3.30 L negative (0=no)', bdrPositive(3.0, 3.3, 'adult').positive ? 1 : 0, 0, 0],
  // child: 1.60 → 1.85 L, predicted 2.00 L: 0.25 / 2.00 = 12.5% of predicted
  ['asthma: child BDR 12.5% of predicted', bdrPositive(1.6, 1.85, 'child', 2.0).pctPred, 12.5, 0.001],
  // exercise, adult: 3.20 → 2.80 L = 12.5% and 400 mL fall → positive
  ['asthma: adult exercise fall 3.20→2.80 L positive (1=yes)', exercisePositive(3.2, 2.8, 'adult').positive ? 1 : 0, 1, 0],
  // 12 inhalations × 6 mcg metered = 72 mcg; 8 × 4.5 delivered = 36 mcg
  ['asthma: 12 inhalations budesonide-formoterol = 72 mcg metered formoterol', formoterolMcg(12), 72, 0],
  ['asthma: 8 inhalations = 36 mcg delivered formoterol', formoterolMcg(8, 4.5), 36, 0],
  // FeNO 40 → 52: Δ12 ppb > 10 ppb → significant
  ['asthma: FeNO 40→52 significant (1=yes)', fenoChangeSignificant(40, 52) ? 1 : 0, 1, 0],
  // FeNO 80 → 68: Δ12 = 15% of 80 → not significant (>20% needed)
  ['asthma: FeNO 80→68 not significant (0=no)', fenoChangeSignificant(80, 68) ? 1 : 0, 0, 0],
  // 320 / 400 = 80% personal best
  ['asthma: 320 L/min of best 400 = 80%', pctOf(320, 400), 80, 0.001],
  // budesonide DPI 800 mcg/day in an adult = medium (>400–800) → 2 on a 1/2/3 scale
  ['asthma: budesonide DPI 800 mcg adult = medium (2)', ['below', 'low', 'medium', 'high', 'between'].indexOf(icsBand(ICS_TABLE.adult[2], 800)), 2, 0],
];
