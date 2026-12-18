// Lung function tests: GLI Global (2022) reference equations, ATS/ERS 2022 interpretation,
// ATS/ERS 2019 spirometry quality rules, bronchodilator response, DLCO patterns and Hb adjustment.
// Pure functions only (no React).
import type { SelfTest } from './types';
import { GLI_AGE0, GLI_SPLINES, GLI_STEP } from './gliData';

/* ───────────────────────── GLI Global (Bowerman et al. AJRCCM 2023) */

export type Sex = 'M' | 'F';
export type GliParam = 'FEV1' | 'FVC' | 'RATIO';
export interface LMS { L: number; M: number; S: number }

export const GLI_AGE_MIN = 3;
export const GLI_AGE_MAX = 95;
/** LLN = 5th centile of the healthy population = z −1.645 (ERS/ATS 2022). */
export const Z_LLN = -1.645;

/** Coefficients exactly as printed in the GLI Global lookup workbook (height in cm, age in years). */
const COEF: Record<string, { m: [number, number, number]; s: [number, number]; L: (age: number) => number }> = {
  M_FEV1: { m: [-11.399108, 2.462664, -0.011394], s: [-2.256278, 0.080729], L: () => 1.22703 },
  M_FVC: { m: [-12.629131, 2.727421, 0.009174], s: [-2.195595, 0.068466], L: () => 0.9346 },
  M_RATIO: { m: [1.022608, -0.218592, -0.027586], s: [-2.882025, 0.068889], L: (a) => 3.8243 - 0.3328 * Math.log(a) },
  F_FEV1: { m: [-10.901689, 2.385928, -0.076386], s: [-2.364047, 0.129402], L: () => 1.21388 },
  F_FVC: { m: [-12.055901, 2.621579, -0.035975], s: [-2.310148, 0.120428], L: () => 0.899 },
  F_RATIO: { m: [0.9189568, -0.1840671, -0.0461306], s: [-3.171582, 0.144358], L: (a) => 6.649 - 0.992 * Math.log(a) },
};

const finite = (v: number) => Number.isFinite(v);

/** Spline values at an age, linearly interpolated between the 0.25-year age bounds of the lookup table. */
function splineAt(key: string, age: number): { ms: number; ss: number } {
  const t = GLI_SPLINES[key];
  const last = t.m.length - 1;
  const pos = (age - GLI_AGE0) / GLI_STEP;
  const i = Math.max(0, Math.min(last - 1, Math.floor(pos)));
  const f = Math.max(0, Math.min(1, pos - i));
  return { ms: t.m[i] + f * (t.m[i + 1] - t.m[i]), ss: t.s[i] + f * (t.s[i + 1] - t.s[i]) };
}

/** L, M, S for one parameter, or null when age or height is outside the usable range. */
export function gliLMS(param: GliParam, sex: Sex, age: number, heightCm: number): LMS | null {
  if (!finite(age) || !finite(heightCm) || age < GLI_AGE_MIN || age > GLI_AGE_MAX || heightCm < 60 || heightCm > 250) return null;
  const key = `${sex}_${param}`;
  const c = COEF[key];
  const { ms, ss } = splineAt(key, age);
  const M = Math.exp(c.m[0] + c.m[1] * Math.log(heightCm) + c.m[2] * Math.log(age) + ms);
  const S = Math.exp(c.s[0] + c.s[1] * Math.log(age) + ss);
  return { L: c.L(age), M, S };
}

/** Value at a given z-score (LMS inverse). */
export function lmsAt(p: LMS, z: number): number {
  const b = 1 + p.L * p.S * z;
  if (b <= 0) return 0;
  return p.M * Math.pow(b, 1 / p.L);
}
export const lln = (p: LMS) => lmsAt(p, Z_LLN);
export const uln = (p: LMS) => lmsAt(p, -Z_LLN);
/** z = ((measured/M)^L − 1)/(L·S) */
export function zOf(p: LMS, x: number): number {
  if (!(x > 0) || !(p.M > 0)) return NaN;
  return (Math.pow(x / p.M, p.L) - 1) / (p.L * p.S);
}
export const pctPred = (p: LMS, x: number) => (p.M > 0 ? (100 * x) / p.M : NaN);

export interface GliRow { param: GliParam; lms: LMS; pred: number; lln: number; uln: number; measured: number; z: number; pct: number }
/** Full GLI Global result for FEV1, FVC and FEV1/FVC. Returns null out of range. */
export function gliSpirometry(sex: Sex, age: number, heightCm: number, fev1: number, fvc: number): GliRow[] | null {
  const out: GliRow[] = [];
  const meas: Record<GliParam, number> = { FEV1: fev1, FVC: fvc, RATIO: fvc > 0 ? fev1 / fvc : NaN };
  for (const param of ['FEV1', 'FVC', 'RATIO'] as GliParam[]) {
    const p = gliLMS(param, sex, age, heightCm);
    if (!p) return null;
    out.push({ param, lms: p, pred: p.M, lln: lln(p), uln: uln(p), measured: meas[param], z: zOf(p, meas[param]), pct: pctPred(p, meas[param]) });
  }
  return out;
}

/* ───────────────────────── Severity and interpretation (ERS/ATS 2022) */

export type Severity = 'normal' | 'mild' | 'moderate' | 'severe';
/** ERS/ATS 2022 three-level z-score scheme: mild −1.65 to −2.5, moderate −2.51 to −4, severe below −4. */
export function severityOf(z: number): Severity {
  if (!finite(z) || z >= Z_LLN) return 'normal';
  if (z >= -2.5) return 'mild';
  if (z >= -4) return 'moderate';
  return 'severe';
}

export type Pattern = 'normal' | 'obstruction' | 'mixed' | 'restriction' | 'nonspecific' | 'prism';
export interface PftInput { ratio: number; fvc: number; fev1: number; tlc: number | null; dlco: number | null; kco: number | null }
export interface PftResult {
  pattern: Pattern; name: string; severity: Severity; severityBy: string; path: string[]; why: string[]; next: string[];
  hyperinflated: boolean; dlcoNote: string | null;
}

const low = (z: number) => z < Z_LLN;
const high = (z: number) => z > -Z_LLN;

/** Walks the ERS/ATS 2022 spirometry → lung volume → DLCO algorithm on z-scores. `path` lists node ids for the diagram. */
export function interpretPft(x: PftInput): PftResult {
  const path: string[] = ['ratio'];
  const why: string[] = [];
  const next: string[] = [];
  let pattern: Pattern;
  let hyper = false;
  if (low(x.ratio)) {
    why.push(`FEV1/FVC z ${x.ratio.toFixed(2)} is below the LLN (z −1.645): obstruction.`);
    path.push('obs', 'tlcA');
    if (x.tlc === null) {
      pattern = 'obstruction';
      path.push('obsOnly');
      if (low(x.fvc)) next.push('FVC is also low: measure TLC (plethysmography) to separate air trapping from a coexisting restriction.');
    } else if (low(x.tlc)) {
      pattern = 'mixed'; path.push('mixed');
      why.push(`TLC z ${x.tlc.toFixed(2)} is also below the LLN: mixed disorder (both FEV1/FVC and TLC < LLN).`);
    } else {
      pattern = 'obstruction'; path.push('obsOnly');
      if (high(x.tlc)) { hyper = true; why.push(`TLC z ${x.tlc.toFixed(2)} is above the ULN: large lungs, consistent with hyperinflation.`); }
    }
    next.push('Bronchodilator responsiveness: change in FEV1 or FVC >10% of the predicted value (ERS/ATS 2022).');
  } else {
    why.push(`FEV1/FVC z ${x.ratio.toFixed(2)} is at or above the LLN: no obstruction.`);
    path.push('fvc');
    if (!low(x.fvc) && !low(x.fev1)) {
      pattern = 'normal'; path.push('normal');
      why.push('FVC and FEV1 are at or above the LLN: normal spirometry.');
    } else {
      path.push('tlcB');
      if (x.tlc === null) {
        pattern = 'prism';
        path.push('measureTlc');
        why.push(low(x.fvc)
          ? `FVC z ${x.fvc.toFixed(2)} is low with a preserved ratio (PRISm). Spirometry can only suggest restriction: TLC decides between restriction and the non-specific pattern.`
          : `FEV1 z ${x.fev1.toFixed(2)} is low with a preserved ratio and normal FVC: preserved-ratio impaired spirometry (PRISm).`);
        next.push('Measure static lung volumes (body plethysmography preferred) to look for a TLC below the LLN.');
      } else if (low(x.tlc)) {
        pattern = 'restriction'; path.push('restr');
        why.push(`TLC z ${x.tlc.toFixed(2)} is below the LLN: restriction confirmed.`);
        next.push('Use DLCO and KCO to separate parenchymal (low KCO) from extraparenchymal (high KCO) restriction.');
      } else {
        pattern = 'nonspecific'; path.push('nonspec');
        why.push('Reduced FVC and/or FEV1 with a normal ratio and normal TLC: the "non-specific" pattern (small-airway disease, obesity or submaximal effort are common causes).');
        next.push('Repeat after bronchodilator and follow over time; check effort and body mass index.');
      }
    }
  }
  const restrictive = pattern === 'restriction';
  const sevZ = restrictive ? Math.min(x.fvc, x.fev1) : x.fev1;
  const severity = pattern === 'normal' ? 'normal' : severityOf(sevZ);
  let dlcoNote: string | null = null;
  if (x.dlco !== null) {
    path.push('dlco');
    if (high(x.dlco)) { path.push('dlcoHigh'); dlcoNote = 'DLCO above the ULN: more blood in the alveolar capillaries or airspaces (polycythaemia, alveolar haemorrhage, left-to-right shunt) or, most often, obesity and asthma.'; }
    else if (!low(x.dlco)) { path.push('dlcoNormal'); dlcoNote = 'DLCO within normal limits.'; }
    else {
      path.push('dlcoLow');
      const k = x.kco;
      if (k !== null && high(k)) dlcoNote = 'Low DLCO with high KCO: normal alveolar-capillary units in a small lung volume (extraparenchymal restriction, lung resection, incomplete inspiration).';
      else if (pattern === 'normal' || pattern === 'nonspecific') dlcoNote = 'Isolated low DLCO with normal volumes: pulmonary vascular disease (PAH, chronic thromboembolism), early emphysema or anaemia. Check haemoglobin, then echocardiography and V/Q scan.';
      else dlcoNote = 'Low DLCO with low or normal KCO: loss of alveolar-capillary units (emphysema, ILD).';
    }
    why.push(dlcoNote);
  }
  const names: Record<Pattern, string> = {
    normal: 'Normal', obstruction: hyper ? 'Obstruction with hyperinflation' : 'Obstruction', mixed: 'Mixed obstruction and restriction',
    restriction: 'Restriction', nonspecific: 'Non-specific pattern', prism: 'PRISm: TLC needed to classify',
  };
  return { pattern, name: names[pattern], severity, severityBy: restrictive ? 'the lower of FVC and FEV1 z' : 'FEV1 z', path, why, next, hyperinflated: hyper, dlcoNote };
}

/* ───────────────────────── DLCO pattern map (ERS/ATS 2022 fig. 11; Hughes & Pride 2012) */

export type DlcoPattern = 'high' | 'normal' | 'vascular' | 'parenchymal' | 'lowVolume' | 'normalLowVolume';
export interface DlcoResult { pattern: DlcoPattern; title: string; diseases: string[]; why: string }
/** Inputs are classed as -1 (low), 0 (normal), 1 (high). */
export function dlcoPattern(dl: -1 | 0 | 1, va: -1 | 0 | 1, kco: -1 | 0 | 1): DlcoResult {
  if (dl === 1) return { pattern: 'high', title: 'High DLCO', diseases: ['Obesity', 'Asthma', 'Polycythaemia', 'Alveolar haemorrhage', 'Left-to-right shunt'], why: 'More haemoglobin in the capillaries or airspaces takes up more CO.' };
  if (dl === 0) {
    if (va === -1 && kco === 1) return { pattern: 'normalLowVolume', title: 'Normal DLCO, low VA, high KCO', diseases: ['Mild extraparenchymal restriction (obesity, chest wall, neuromuscular)', 'After lung resection'], why: 'KCO rises when normal lungs are not fully expanded, offsetting the small VA.' };
    return { pattern: 'normal', title: 'Normal gas transfer', diseases: ['Normal', 'Asthma (often normal or high)', 'Chronic bronchitis without emphysema'], why: 'DLCO within the 5th to 95th centile.' };
  }
  if (va === 0 || va === 1) return { pattern: 'vascular', title: 'Low DLCO with normal VA', diseases: ['Pulmonary arterial hypertension', 'Chronic thromboembolic disease', 'Early emphysema', 'Anaemia', 'Pulmonary vasculitis'], why: 'Normal accessible volume but reduced uptake per litre: the capillary bed or haemoglobin is reduced.' };
  if (kco === 1) return { pattern: 'lowVolume', title: 'Low DLCO, low VA, high KCO', diseases: ['Neuromuscular weakness', 'Kyphoscoliosis or chest wall disease', 'Pleural disease', 'Obesity', 'Pneumonectomy or lobectomy', 'Incomplete inspiration'], why: 'Healthy units in a small lung: capillary blood is concentrated in fewer, unexpanded alveoli.' };
  return { pattern: 'parenchymal', title: 'Low DLCO, low VA, low or normal KCO', diseases: ['Interstitial lung disease', 'Emphysema', 'Combined pulmonary fibrosis and emphysema', 'Pneumonitis or alveolar filling'], why: 'Alveolar-capillary units are lost or damaged; in obstruction, poor gas mixing also lowers VA.' };
}
/** Class from a z-score (±1.645) or from % predicted with conventional 80/120 % bands. */
export function classOf(v: number, mode: 'z' | 'pct'): -1 | 0 | 1 {
  if (!finite(v)) return 0;
  if (mode === 'z') return v < Z_LLN ? -1 : v > -Z_LLN ? 1 : 0;
  return v < 80 ? -1 : v > 120 ? 1 : 0;
}

/* ───────────────────────── Haemoglobin adjustment of predicted DLCO (ERS/ATS 2017) */

/** Factor applied to predicted DLCO: 1.7·Hb/(k + Hb), k = 10.22 for males ≥15 y, 9.38 for females and children <15 y. Hb in g/dL. */
export function hbFactor(hb: number, sex: Sex, age: number): number {
  if (!(hb > 0)) return NaN;
  const k = sex === 'M' && age >= 15 ? 10.22 : 9.38;
  return (1.7 * hb) / (k + hb);
}
/** Reference Hb for which the factor equals 1 (k/0.7): 14.6 g/dL males ≥15 y, 13.4 g/dL females and children <15 y. */
export const hbRef = (sex: Sex, age: number) => (sex === 'M' && age >= 15 ? 14.6 : 13.4);

/* ───────────────────────── Bronchodilator response */

export interface BdrResult {
  dFev1: number; dFvc: number; relFev1: number; relFvc: number;
  ats2022: { fev1: number; fvc: number; positive: boolean };
  ats2005: { positive: boolean; fev1: boolean; fvc: boolean };
  gina: { positive: boolean; rule: string };
}
export function bdr(pre1: number, post1: number, preC: number, postC: number, pred1: number, predC: number, child: boolean): BdrResult {
  const d1 = post1 - pre1;
  const dC = postC - preC;
  const pct = (d: number, base: number) => (base > 0 ? (100 * d) / base : 0);
  const p1 = pct(d1, pred1);
  const pC = pct(dC, predC);
  const r1 = pct(d1, pre1);
  const rC = pct(dC, preC);
  // ATS/ERS 2005 as restated in ERS/ATS 2022: >200 mL AND ≥12 % in FEV1 and/or FVC
  const o1 = d1 > 0.2 + 1e-9 && r1 >= 12;
  const oC = dC > 0.2 + 1e-9 && rC >= 12;
  // GINA 2026: adults FEV1 or FVC ≥12 % and ≥200 mL from pre; children FEV1 rise ≥12 % of predicted
  const g = child ? p1 >= 12 : (d1 >= 0.2 - 1e-9 && r1 >= 12) || (dC >= 0.2 - 1e-9 && rC >= 12);
  return {
    dFev1: d1, dFvc: dC, relFev1: r1, relFvc: rC,
    ats2022: { fev1: p1, fvc: pC, positive: p1 > 10 || pC > 10 },
    ats2005: { positive: o1 || oC, fev1: o1, fvc: oC },
    gina: { positive: g, rule: child ? 'FEV1 rise ≥12% of predicted (children 6–11 y)' : 'FEV1 or FVC rise ≥12% and ≥200 mL (adults)' },
  };
}

/* ───────────────────────── Forced manoeuvre simulator and ATS/ERS 2019 quality rules */

export interface Patient { id: string; label: string; age: number; fvc: number; tau1: number; tau2: number; a: number }
export const PATIENTS: Patient[] = [
  { id: 'adult', label: 'Adult 45 y, healthy', age: 45, fvc: 4.6, tau1: 0.32, tau2: 1.4, a: 0.88 },
  { id: 'copd', label: 'Adult 68 y, COPD', age: 68, fvc: 3.2, tau1: 0.45, tau2: 4.5, a: 0.55 },
  { id: 'child', label: 'Child 5 y', age: 5, fvc: 1.1, tau1: 0.2, tau2: 0.6, a: 0.92 },
];

export interface ManeuverOpts {
  effort: number; // 0.5–1
  slowStart: number; // 0–1 (hesitation)
  earlyStop: boolean; // stops blowing at 2.5 s (1.2 s in a child)
  cough: boolean; // cough in the first second (first 0.75 s if ≤6 y)
  glottic: 'none' | 'early' | 'late';
  variable: boolean; // variable effort after the peak
  trial?: number; // trial index, for small between-blow scatter
}
export interface Maneuver {
  t: number[]; v: number[]; f: number[];
  t0: number; bev: number; pef: number; fev1: number; fev075: number; fvc: number; fet: number; plateau: boolean; win: number;
}

const DT = 0.01;
/** Generates a volume–time / flow–volume trace for one forced expiration (two-compartment emptying model). */
export function simulate(p: Patient, o: ManeuverOpts): Maneuver {
  const eff = Math.max(0.5, Math.min(1, finite(o.effort) ? o.effort : 1));
  const ss = Math.max(0, Math.min(1, finite(o.slowStart) ? o.slowStart : 0));
  const k = o.trial ?? 0;
  const jit = (((k * 7919) % 13) - 6) / 6;
  const fvcTarget = p.fvc * (0.93 + 0.07 * eff) * (1 + 0.012 * jit);
  const tau1 = p.tau1 / (0.55 + 0.45 * eff);
  const rise = 0.04 + 0.3 * ss;
  // hesitation: a slow dribble of gas before the blast (raises the back-extrapolated volume)
  const hes = 0.9 * ss;
  const fd = 0.25 + 0.05 * p.fvc;
  const dribble = fd * hes;
  const scale = Math.max(0.1, (fvcTarget - dribble) / fvcTarget);
  const win = p.age <= 6 ? 0.75 : 1;
  const tEnd = o.earlyStop ? (p.age <= 6 ? 1.2 : 2.5) : 15;
  const gClose = o.glottic === 'early' ? win * 0.7 : o.glottic === 'late' ? (p.age <= 6 ? 1.0 : 2.0) : Infinity;
  const t: number[] = [];
  const v: number[] = [];
  const f: number[] = [];
  // effort builds up over `rise` seconds: the emptying curve runs on an effective clock u (du/dt = ramp)
  const vBase = (u: number) => fvcTarget * (1 - p.a * Math.exp(-u / tau1) - (1 - p.a) * Math.exp(-u / p.tau2));
  const fBase = (u: number) => fvcTarget * ((p.a / tau1) * Math.exp(-u / tau1) + ((1 - p.a) / p.tau2) * Math.exp(-u / p.tau2));
  let vol = 0;
  let u = 0;
  const n = Math.round(15 / DT);
  for (let i = 0; i <= n; i++) {
    const ti = i * DT;
    const inDribble = ti >= 0.05 && ti < 0.05 + hes;
    const s = Math.max(0, ti - 0.05 - hes);
    const ramp = s <= 0 ? 0 : s >= rise ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * s) / rise);
    let flow = inDribble ? fd : fBase(u) * ramp * scale;
    const c0 = win * 0.35;
    if (o.cough && s > c0 && s < c0 + 0.12) flow *= 0.15 + 0.85 * Math.abs(Math.cos(((s - c0) / 0.12) * Math.PI));
    if (o.variable && s > 0.4) flow *= 1 - 0.28 * Math.max(0, Math.sin(s * 5.5));
    if (ti >= gClose || ti >= tEnd) flow = 0;
    t.push(ti); v.push(vol); f.push(flow);
    vol = Math.min(fvcTarget, vol + flow * DT);
    if (!inDribble && flow > 0) u = Math.min(60, u + ramp * DT * (flow / Math.max(1e-9, fBase(u) * ramp * scale)));
    if (vBase(u) > fvcTarget - 1e-6 && vol >= fvcTarget - 1e-6) u = 60;
  }
  let ip = 0;
  for (let i = 1; i < f.length; i++) if (f[i] > f[ip]) ip = i;
  const pef = f[ip];
  const t0 = pef > 0 ? t[ip] - v[ip] / pef : 0;
  const volAt = (tt: number) => {
    if (tt <= 0) return 0;
    const i = Math.min(v.length - 1, Math.floor(tt / DT));
    const j = Math.min(v.length - 1, i + 1);
    const fr = Math.max(0, Math.min(1, tt / DT - i));
    return v[i] + (v[j] - v[i]) * fr;
  };
  const bev = volAt(t0);
  const fvc = v[v.length - 1];
  const fev1 = volAt(t0 + 1);
  const fev075 = volAt(t0 + 0.75);
  let iEnd = 0;
  for (let i = f.length - 1; i >= 0; i--) if (f[i] > 1e-3) { iEnd = i; break; }
  const fet = Math.max(0, t[iEnd] - t0);
  const iBack = Math.max(0, iEnd - Math.round(1 / DT));
  const plateau = iEnd - iBack >= Math.round(1 / DT) && v[iEnd] - v[iBack] <= 0.025;
  return { t, v, f, t0, bev, pef, fev1, fev075, fvc, fet, plateau, win };
}

export interface Check { id: string; label: string; pass: boolean; affects: string; detail: string }
export interface Assessed { checks: Check[]; fev1Acc: boolean; fev1Use: boolean; fvcAcc: boolean; fvcUse: boolean }

/** Repeatability tolerance (L): grade A/B 0.150 L if >6 y; ≤6 y 0.100 L or 10 % of the highest value, whichever is greater. level 1 = grade C, 2 = grade D. */
export function repTol(age: number, highest: number, level: 0 | 1 | 2 = 0): number {
  if (age > 6) return [0.15, 0.2, 0.25][level];
  return Math.max([0.1, 0.15, 0.2][level], 0.1 * highest);
}

/** Applies the ATS/ERS 2019 acceptability and usability criteria (table 7) to one manoeuvre. */
export function assess(m: Maneuver, o: ManeuverOpts, age: number, priorFvcs: number[]): Assessed {
  const bevLim = Math.max(0.05 * m.fvc, 0.1);
  const bevOk = m.bev <= bevLim;
  const coughOk = !o.cough;
  const gEarly = o.glottic === 'early';
  const gLate = o.glottic === 'late';
  const stoppedBeforeWin = o.earlyStop && m.fet < m.win;
  const maxPrior = priorFvcs.length ? Math.max(...priorFvcs) : 0;
  const repeatOk = priorFvcs.length === 0 ? true : m.fvc >= maxPrior - repTol(age, Math.max(maxPrior, m.fvc));
  const eofe = !gLate && !gEarly && (m.plateau || m.fet >= 15 || repeatOk);
  const effortOk = !o.variable;
  const w = age <= 6 ? '0.75 s' : '1 s';
  const checks: Check[] = [
    { id: 'bev', label: `Back-extrapolated volume ≤5% of FVC or 0.100 L, whichever is greater (limit ${(bevLim * 1000).toFixed(0)} mL)`, pass: bevOk, affects: 'FEV1 and FVC neither acceptable nor usable', detail: `BEV ${(m.bev * 1000).toFixed(0)} mL. A hesitant start means gas leaves before Time 0, which inflates FEV1.` },
    { id: 'cough', label: `No cough in the first ${w}`, pass: coughOk, affects: 'FEV1 neither acceptable nor usable; FVC can still be acceptable', detail: 'A cough notch early in the blow distorts FEV1 (FEV0.75 in children ≤6 y).' },
    { id: 'glottis1', label: `No glottic closure in the first ${w}`, pass: !gEarly, affects: 'FEV1 and FVC neither acceptable nor usable', detail: 'Flow stops abruptly early in the blow.' },
    { id: 'glottis2', label: 'No glottic closure after the first second', pass: !gLate, affects: 'FVC not acceptable (still usable); FEV1 unaffected', detail: 'Flow stops abruptly before the lungs are empty.' },
    { id: 'eofe', label: 'End of forced expiration: plateau ≤0.025 L in the last 1 s, FET ≥15 s, or FVC within tolerance of (or above) the largest prior FVC', pass: eofe, affects: 'FVC not acceptable (still usable); FEV1 unaffected', detail: `FET ${m.fet.toFixed(1)} s, ${m.plateau ? 'plateau reached' : 'no plateau'}${priorFvcs.length ? `, largest prior FVC ${maxPrior.toFixed(2)} L` : ', first blow of the set'}.` },
    { id: 'effort', label: 'Maximal, consistent effort (operator judgement)', pass: effortOk, affects: 'Operator overrides acceptability: usable only', detail: 'Wavering flow after the peak. The operator may override the software when effort is not maximal.' },
  ];
  const earlyFail = !bevOk || gEarly || stoppedBeforeWin;
  const fev1Use = !earlyFail && coughOk;
  const fev1Acc = fev1Use && effortOk;
  const fvcUse = !earlyFail;
  const fvcAcc = fvcUse && eofe && effortOk;
  return { checks, fev1Acc, fev1Use, fvcAcc, fvcUse };
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E' | 'U' | 'F';
/** ATS/ERS 2019 table 10 grade for one variable from its acceptable values and the count of usable-only values. */
export function gradeOf(acceptable: number[], usableCount: number, age: number): { grade: Grade; diff: number | null } {
  const a = [...acceptable].sort((x, y) => y - x);
  if (a.length === 0) return { grade: usableCount > 0 ? 'U' : 'F', diff: null };
  if (a.length === 1) return { grade: 'E', diff: null };
  const diff = a[0] - a[1];
  const eps = 1e-9;
  if (diff <= repTol(age, a[0], 0) + eps) return { grade: a.length >= 3 ? 'A' : 'B', diff };
  if (diff <= repTol(age, a[0], 1) + eps) return { grade: 'C', diff };
  if (diff <= repTol(age, a[0], 2) + eps) return { grade: 'D', diff };
  return { grade: 'E', diff };
}

/* ───────────────────────── Lung volume diagram data (illustrative adult values, litres) */

export type VolPattern = 'normal' | 'obstructive' | 'restrictive' | 'obesity';
export interface Volumes { rv: number; erv: number; tv: number; irv: number }
export const VOLUMES: Record<VolPattern, Volumes> = {
  normal: { rv: 1.5, erv: 1.5, tv: 0.5, irv: 2.5 },
  obstructive: { rv: 3.4, erv: 1.2, tv: 0.5, irv: 2.1 },
  restrictive: { rv: 1.1, erv: 0.9, tv: 0.45, irv: 1.45 },
  obesity: { rv: 1.4, erv: 0.6, tv: 0.5, irv: 3.0 },
};
export function capacities(x: Volumes) {
  const tlc = x.rv + x.erv + x.tv + x.irv;
  return { tlc, frc: x.rv + x.erv, ic: x.tv + x.irv, vc: x.erv + x.tv + x.irv, rvTlc: tlc > 0 ? x.rv / tlc : 0 };
}

/* ───────────────────────── Self-tests (hand-worked from the GLI lookup table and published equations) */

const m40 = gliLMS('FEV1', 'M', 40, 175)!;
const f10 = gliLMS('FVC', 'F', 10, 140)!;
const r70 = gliLMS('RATIO', 'M', 70.1, 170)!;
const r25 = gliLMS('RATIO', 'F', 25.5, 165)!;
const m6ft = gliLMS('FEV1', 'M', 40, 182.88)!;
const simTest = simulate(PATIENTS[0], { effort: 1, slowStart: 0, earlyStop: false, cough: false, glottic: 'none', variable: false });

export const TESTS: SelfTest[] = [
  ['GLI Global male 40 y 175 cm predicted FEV1 (L)', m40.M, 3.83546, 0.0005],
  ['GLI Global male 40 y 175 cm LLN FEV1 (L)', lln(m40), 2.9388, 0.0005],
  ['GLI Global male 40 y 175 cm z for FEV1 3.00 L', zOf(m40, 3.0), -1.536, 0.001],
  ['GLI Global female 10 y 140 cm predicted FVC (L)', f10.M, 2.15575, 0.0005],
  ['GLI Global male 70.1 y 170 cm FEV1/FVC LLN (interpolated)', lln(r70), 0.64071, 0.0002],
  ['GLI Global male 70.1 y 170 cm z for FEV1/FVC 0.65', zOf(r70, 0.65), -1.5443, 0.001],
  ['GLI Global female 25.5 y 165 cm FEV1/FVC LLN', lln(r25), 0.7614, 0.0002],
  ['GLI Global male 40 y 6 ft predicted FEV1 lies between GLI White 4.50 and GLI African American 3.84 L', m6ft.M, 4.2749, 0.0005],
  ['LMS inverse reproduces M at z 0', lmsAt(m40, 0), 3.83546, 0.0005],
  ['Hb factor male 30 y, Hb 14.6 g/dL', hbFactor(14.6, 'M', 30), 1, 0.0001],
  ['Hb factor female, Hb 10 g/dL = 17/19.38', hbFactor(10, 'F', 40), 0.87719, 0.0001],
  ['Hb factor boy 12 y uses 9.38: Hb 13.4 g/dL', hbFactor(13.4, 'M', 12), 1, 0.0001],
  ['BDR ERS/ATS 2022: +0.35 L on predicted 4.4 L = 7.95 %', bdr(2.8, 3.15, 4, 4, 4.4, 5.3, false).ats2022.fev1, 7.9545, 0.001],
  ['BDR old rule positive for +0.35 L from 2.80 L (12.5 %)', Number(bdr(2.8, 3.15, 4, 4, 4.4, 5.3, false).ats2005.positive), 1, 0],
  ['Severity z −3.0 is moderate (index 2)', ['normal', 'mild', 'moderate', 'severe'].indexOf(severityOf(-3)), 2, 0],
  ['Grade: 3 acceptable FEV1 within 0.150 L = A (index 0)', 'ABCDEUF'.indexOf(gradeOf([3.6, 3.5, 3.45], 3, 45).grade), 0, 0],
  ['Grade: 2 acceptable differing 0.18 L = C (index 2)', 'ABCDEUF'.indexOf(gradeOf([3.6, 3.42], 2, 45).grade), 2, 0],
  ['Grade child 5 y: 1.00 vs 0.91 L within 0.100 L = B (index 1)', 'ABCDEUF'.indexOf(gradeOf([1.0, 0.91], 2, 5).grade), 1, 0],
  ['Simulated healthy blow: BEV below 100 mL', Number(simTest.bev < 0.1), 1, 0],
  ['Interpretation: low ratio + low TLC = mixed', Number(interpretPft({ ratio: -3, fvc: -3, fev1: -3.5, tlc: -2.2, dlco: null, kco: null }).pattern === 'mixed'), 1, 0],
  ['Lung volumes: normal TLC 6.0 L, RV/TLC 0.25', capacities(VOLUMES.normal).rvTlc, 0.25, 0.0001],
];
