import type { SelfTest } from './types';

/* ══════════════════════════════════════════════════════════════════════
   Flow-volume loops and gas exchange: pure math for the `loops` domain.
   Sources are cited in src/content/domains/loops.ts (ids lp-*).
   ══════════════════════════════════════════════════════════════════════ */

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const smin = (a: number, b: number, p = 10) => (a <= 0 || b <= 0 ? 0 : Math.pow(Math.pow(a, -p) + Math.pow(b, -p), -1 / p));

/* ───────────────────────────── Flow-volume loop model */

export type LoopPattern =
  | 'normal' | 'child' | 'obstruction' | 'severe' | 'restriction'
  | 'fixed' | 'vex' | 'vin' | 'mainstem' | 'effort' | 'cough' | 'sawtooth';

export interface LoopParams {
  pattern: LoopPattern;
  /** 0-1 slider: how marked the abnormality is */
  severity: number;
}

export interface LoopShape {
  tlc: number; rv: number; pef: number; pif: number;
  /** concavity exponent of the descending limb: <1 convex, 1 straight, >1 scooped */
  k: number;
  /** rise constant (fraction of FVC); larger = slower rise to PEF */
  tau: number;
  /** plateau caps (L/s), Infinity = none */
  capEx: number; capIn: number;
  /** fraction of inspiration completed (poor effort stops early) */
  inspDone: number;
  osc: number; coughAt: number; mainstem: number;
}

export const PATTERN_LABEL: Record<LoopPattern, string> = {
  normal: 'Normal adult',
  child: 'Normal child (8 y)',
  obstruction: 'Mild obstruction',
  severe: 'Severe obstruction + air trapping',
  restriction: 'Restriction',
  fixed: 'Fixed upper airway obstruction',
  vex: 'Variable extrathoracic obstruction',
  vin: 'Variable intrathoracic obstruction',
  mainstem: 'Unilateral main-stem obstruction',
  effort: 'Poor effort',
  cough: 'Cough artifact',
  sawtooth: 'Sawtooth (OSA / tremor)',
};

/** Shape parameters for each preset at a given severity (0-1). */
export function loopShape({ pattern, severity }: LoopParams): LoopShape {
  const s = clamp(severity, 0, 1);
  const base: LoopShape = { tlc: 6.5, rv: 1.7, pef: 9.5, pif: 6.6, k: 1.0, tau: 0.022, capEx: Infinity, capIn: Infinity, inspDone: 1, osc: 0, coughAt: 0, mainstem: 0 };
  switch (pattern) {
    case 'normal': return base;
    case 'child': return { ...base, tlc: 2.9, rv: 0.65, pef: 4.4, pif: 3.0, k: 0.8, tau: 0.03 };
    case 'obstruction': return { ...base, rv: 1.7 + 0.5 * s, pef: 9.5 * (0.9 - 0.25 * s), pif: 6.3, k: 1.5 + 1.0 * s };
    case 'severe': return { ...base, tlc: 6.9 + 0.6 * s, rv: 3.3 + 1.1 * s, pef: 9.5 * (0.45 - 0.2 * s), pif: 5.2 - 0.8 * s, k: 2.6 + 1.2 * s, tau: 0.018 };
    case 'restriction': return { ...base, tlc: 6.5 - 2.6 * (0.4 + 0.6 * s), rv: 1.7 - 0.5 * (0.4 + 0.6 * s), pef: 9.5 * (0.92 - 0.25 * s), pif: 6.0 - 1.0 * s, k: 0.82 - 0.12 * s };
    case 'fixed': { const cap = 6.5 - 4.5 * s; return { ...base, capEx: cap, capIn: cap * 0.95 }; }
    case 'vex': return { ...base, capIn: 4.8 - 3.4 * s, capEx: 12 - 3 * s };
    case 'vin': return { ...base, capEx: 4.6 - 3.6 * s };
    case 'mainstem': return { ...base, mainstem: 0.35 + 0.6 * s };
    case 'effort': return { ...base, pef: 9.5 * (0.7 - 0.3 * s), tau: 0.08 + 0.14 * s, tlc: 6.5 - 0.6 * s, inspDone: 0.85 - 0.25 * s };
    case 'cough': return { ...base, coughAt: 0.2 + 0.1 * s };
    case 'sawtooth': return { ...base, osc: 0.12 + 0.18 * s, pef: 8.8 };
  }
}

/** Unscaled expiratory shape on x in [0,1] (fraction of FVC exhaled). */
function gEx(x: number, k: number, tau: number) {
  return (1 - Math.exp(-x / tau)) * Math.pow(Math.max(0, 1 - x), k);
}
function gMax(k: number, tau: number) {
  let m = 0;
  for (let i = 1; i <= 400; i++) m = Math.max(m, gEx(i / 400, k, tau));
  return m || 1;
}

export interface LoopPoint { v: number; f: number }
export interface Loop {
  /** expiratory limb: absolute lung volume (L, from TLC to RV) and flow (L/s, positive) */
  ex: LoopPoint[];
  /** inspiratory limb: from RV back up to TLC, flow negative */
  insp: LoopPoint[];
  tlc: number; rv: number; fvc: number;
  pef: number; fev1: number; fev05: number;
  fef25: number; fef50: number; fef75: number; fif50: number; pif: number;
  /** FEF50/FIF50 */
  ratio50: number;
  /** Empey index: FEV1 (mL) / PEF (L/min) */
  empey: number;
  /** expiratory disproportion index: FEV1 (L) / PEF (L/s) x 100 */
  edi: number;
  /** FEV1/FEV0.5 */
  fev1fev05: number;
  fev1fvc: number;
}

const N = 240;

/** Expiratory flow (L/s) at exhaled fraction x for a shape, before time-dependent artifacts. */
function exFlow(sh: LoopShape, x: number, gm: number) {
  let f = sh.pef * gEx(x, sh.k, sh.tau) / gm;
  if (Number.isFinite(sh.capEx)) f = smin(f, Math.max(0.2, sh.capEx));
  return f;
}

/** Time course along the expiratory limb (back-extrapolated time zero, as ATS/ERS 2019). */
function timeAlong(vol: number[], flow: number[]) {
  let iPef = 0;
  for (let i = 0; i < flow.length; i++) if (flow[i] > flow[iPef]) iPef = i;
  const pef = Math.max(0.05, flow[iPef]);
  const t = new Array<number>(vol.length).fill(0);
  t[iPef] = vol[iPef] / pef; // time zero = t(PEF) - V(PEF)/PEF
  for (let i = iPef + 1; i < vol.length; i++) {
    const fm = Math.max(0.03, (flow[i] + flow[i - 1]) / 2);
    t[i] = t[i - 1] + (vol[i] - vol[i - 1]) / fm;
  }
  for (let i = iPef - 1; i >= 0; i--) {
    const fm = Math.max(0.03, (flow[i] + flow[i + 1]) / 2);
    t[i] = Math.max(0, t[i + 1] - (vol[i + 1] - vol[i]) / fm);
  }
  return t;
}
function volAtTime(vol: number[], t: number[], target: number) {
  for (let i = 1; i < vol.length; i++) {
    if (t[i] >= target) {
      const span = t[i] - t[i - 1] || 1;
      return vol[i - 1] + ((target - t[i - 1]) / span) * (vol[i] - vol[i - 1]);
    }
  }
  return vol[vol.length - 1];
}
function interp(xs: number[], ys: number[], x: number) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (xs[i] >= x) { const sp = xs[i] - xs[i - 1] || 1; return ys[i - 1] + ((x - xs[i - 1]) / sp) * (ys[i] - ys[i - 1]); }
  return ys[ys.length - 1];
}

/** Two-lung time-domain model for a unilateral main-stem stenosis: one lung empties fast, the other slowly. */
function mainstemCurve(sh: LoopShape, fvc: number) {
  const half = fvc / 2;
  const gm = gMax(sh.k, sh.tau);
  const cap = Math.max(0.25, 4.2 * (1 - sh.mainstem));
  const lungFlow = (v: number, capped: boolean) => {
    const x = clamp(v / half, 0, 1);
    const f = (sh.pef / 2) * gEx(Math.max(x, 0.004), sh.k, sh.tau) / gm;
    return capped ? smin(f, cap) : f;
  };
  let v1 = 0, v2 = 0;
  const vol: number[] = [], flow: number[] = [];
  const dt = 0.004;
  for (let step = 0; step < 6000 && v1 + v2 < fvc * 0.999; step++) {
    const f1 = v1 < half * 0.999 ? lungFlow(v1, false) : 0;
    const f2 = v2 < half * 0.999 ? lungFlow(v2, true) : 0;
    if (f1 + f2 < 0.02) break;
    vol.push(v1 + v2); flow.push(f1 + f2);
    v1 = Math.min(half, v1 + f1 * dt); v2 = Math.min(half, v2 + f2 * dt);
  }
  vol.push(fvc); flow.push(0);
  const xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= N; i++) { const v = (i / N) * fvc; xs.push(v); ys.push(interp(vol, flow, v)); }
  return { xs, ys };
}

/** Build the full loop and its indices. */
export function makeLoop(p: LoopParams): Loop {
  const sh = loopShape(p);
  const fvc = Math.max(0.3, sh.tlc - sh.rv);
  const gm = gMax(sh.k, sh.tau);
  let vols: number[] = [], flows: number[] = [];
  if (sh.mainstem > 0) {
    const m = mainstemCurve(sh, fvc); vols = m.xs; flows = m.ys;
  } else {
    for (let i = 0; i <= N; i++) { const x = i / N; vols.push(x * fvc); flows.push(exFlow(sh, x, gm)); }
  }
  const t = timeAlong(vols, flows);
  // time-dependent artifacts on the expiratory limb
  if (sh.osc > 0) flows = flows.map((f, i) => Math.max(0, f * (1 + sh.osc * Math.sin(2 * Math.PI * 6 * t[i]))));
  if (sh.coughAt > 0) {
    flows = flows.map((f, i) => {
      const x = vols[i] / fvc, d = (x - sh.coughAt) / 0.025;
      const notch = Math.exp(-d * d);
      return Math.max(0, f * (1 - 0.85 * notch) + 3.5 * Math.exp(-(((x - sh.coughAt - 0.05) / 0.02) ** 2)));
    });
  }
  // inspiratory limb: RV -> TLC (or short of it with poor effort)
  const insp: LoopPoint[] = [];
  const done = clamp(sh.inspDone, 0.3, 1);
  for (let i = 0; i <= N; i++) {
    const x = i / N; // fraction of FVC inspired
    let f = sh.pif * Math.pow(Math.sin(Math.PI * Math.min(1, x / done)), 0.75);
    if (x > done) f = 0;
    if (Number.isFinite(sh.capIn)) f = smin(f, Math.max(0.2, sh.capIn));
    if (sh.mainstem > 0) f = smin(f, Math.max(1.2, 6 * (1 - sh.mainstem * 0.6)));
    if (sh.osc > 0) f = Math.max(0, f * (1 + sh.osc * Math.sin(2 * Math.PI * 9 * x)));
    insp.push({ v: sh.rv + x * fvc, f: -f });
  }
  const ex: LoopPoint[] = vols.map((v, i) => ({ v: sh.tlc - v, f: flows[i] }));
  const pef = Math.max(...flows);
  const fev1 = volAtTime(vols, t, 1);
  const fev05 = volAtTime(vols, t, 0.5);
  const at = (frac: number) => interp(vols, flows, frac * fvc);
  const fif50 = -interp(insp.map((q) => q.v - sh.rv), insp.map((q) => q.f), 0.5 * fvc);
  const fef50 = at(0.5);
  const safe = (a: number, b: number) => (b > 1e-6 ? a / b : 0);
  return {
    ex, insp, tlc: sh.tlc, rv: sh.rv, fvc, pef, fev1, fev05,
    fef25: at(0.25), fef50, fef75: at(0.75), fif50, pif: Math.max(...insp.map((q) => -q.f)),
    ratio50: safe(fef50, fif50),
    empey: safe(fev1 * 1000, pef * 60),
    edi: safe(fev1, pef) * 100,
    fev1fev05: safe(fev1, fev05),
    fev1fvc: safe(fev1, fvc),
  };
}

/** Volume-time curve (s, L exhaled) rebuilt from the expiratory limb, time zero by back-extrapolation. */
export function volumeTime(l: Loop): [number, number][] {
  const vols = l.ex.map((q) => l.tlc - q.v);
  const flows = l.ex.map((q) => q.f);
  const t = timeAlong(vols, flows);
  const pts: [number, number][] = [[0, 0]];
  for (let i = 0; i < vols.length; i++) if (t[i] > 0 && t[i] <= 8) pts.push([t[i], vols[i]]);
  const last = pts[pts.length - 1];
  if (last[0] < 8) pts.push([8, last[1]]);
  return pts;
}

/** Thresholds for upper-airway obstruction indices (Empey 1972, Rotman 1975, Nouraei 2013, Miller & Hyatt 1973). */
export const UAO = {
  empey: 10, // FEV1 (mL) / PEF (L/min) > 10
  edi: 50, // FEV1 (L) / PEF (L/s) x 100 > 50
  fev1fev05: 1.5, // >= 1.5
  fif50Lmin: 100, // FIF50 <= 100 L/min
  ratioVex: 1, // FEF50/FIF50 >= 1 suggests variable extrathoracic
  ratioVin: 0.3, // < 0.3 suggests variable intrathoracic
};

export interface UaoFlags { empey: boolean; edi: boolean; fev1fev05: boolean; fif50: boolean; ratioHigh: boolean; ratioLow: boolean }
export function uaoFlags(l: Loop): UaoFlags {
  return {
    empey: l.empey > UAO.empey,
    edi: l.edi > UAO.edi,
    fev1fev05: l.fev1fev05 >= UAO.fev1fev05,
    fif50: l.fif50 * 60 <= UAO.fif50Lmin,
    ratioHigh: l.ratio50 >= UAO.ratioVex,
    ratioLow: l.ratio50 < UAO.ratioVin,
  };
}

/* ───────────────────────────── Drill: random loop of a pattern */

export const DRILL_PATTERNS: LoopPattern[] = ['normal', 'obstruction', 'restriction', 'fixed', 'vex', 'vin', 'mainstem', 'sawtooth'];

/** Deterministic PRNG (mulberry32) so a seed always draws the same loop. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function drillCase(seed: number): { pattern: LoopPattern; severity: number } {
  const r = rng(seed);
  const pattern = DRILL_PATTERNS[Math.floor(r() * DRILL_PATTERNS.length) % DRILL_PATTERNS.length];
  const severity = pattern === 'normal' ? 0 : 0.35 + 0.6 * r();
  return { pattern, severity };
}

/* ───────────────────────────── Gas exchange */

export const PH2O = 47; // mmHg at 37 °C

/** Barometric pressure (mmHg) at altitude h (m), West 1996 model atmosphere. */
export function pbAtAltitude(meters: number) {
  const h = clamp(meters, 0, 9000) / 1000;
  return Math.exp(6.63268 - 0.1112 * h - 0.00149 * h * h);
}

/** Simplified alveolar gas equation: PAO2 = FiO2 (PB - PH2O) - PaCO2 / R. */
export function alveolarPO2(fio2: number, paco2: number, pb = 760, r = 0.8) {
  const f = clamp(fio2, 0.21, 1), c = clamp(paco2, 5, 150), rr = clamp(r, 0.6, 1.2);
  return Math.max(0, f * (clamp(pb, 150, 800) - PH2O) - c / rr);
}

/** Mean normal A-a difference on air (Mellemgaard 1966 regression) and a bedside upper limit (age/4 + 4). */
export function expectedAa(age: number) {
  const a = clamp(age, 0, 110);
  return { mean: 2.5 + 0.21 * a, upper: a / 4 + 4 };
}

export function aaGradient(input: { fio2: number; paco2: number; pao2: number; age: number; pb?: number; r?: number }) {
  const pAO2 = alveolarPO2(input.fio2, input.paco2, input.pb ?? 760, input.r ?? 0.8);
  const pao2 = clamp(input.pao2, 10, 700);
  const aa = pAO2 - pao2;
  const exp = expectedAa(input.age);
  return { pAO2, aa, aRatio: pAO2 > 0 ? pao2 / pAO2 : 0, pf: pao2 / clamp(input.fio2, 0.21, 1), ...exp, high: aa > exp.upper };
}

/* Oxygen-haemoglobin dissociation */

/** Severinghaus 1979 eq. 1: standard human blood (pH 7.40, 37 °C, PCO2 40, P50 26.8 mmHg). Returns fraction 0-1. */
export function sevSat(po2: number) {
  const p = Math.max(0, po2);
  if (p === 0) return 0;
  return 1 / (23400 / (p * p * p + 150 * p) + 1);
}

export const P50_STD = 26.8;
export const P50_FETAL = 19;

/** P50 (mmHg) from pH, PCO2, 2,3-DPG (mmol/L) and temperature, Dash et al. 2016 eqs 9a-d and 10. */
export function p50Of(o: { ph?: number; pco2?: number; dpg?: number; temp?: number; fetal?: boolean }) {
  const dph = clamp(o.ph ?? 7.4, 6.8, 7.8) - 7.4;
  const dco2 = clamp(o.pco2 ?? 40, 10, 120) - 40;
  const ddpg = (clamp(o.dpg ?? 4.65, 1, 10) - 4.65) / 1000; // mol/L
  const dt = clamp(o.temp ?? 37, 30, 43) - 37;
  const base = o.fetal ? P50_FETAL : P50_STD;
  const pH = P50_STD - 25.535 * dph + 10.646 * dph ** 2 - 1.764 * dph ** 3;
  const pC = P50_STD + 0.1273 * dco2 + 1.083e-4 * dco2 ** 2;
  const pD = P50_STD + 795.63 * ddpg - 19660.89 * ddpg ** 2;
  const pT = P50_STD + 1.435 * dt + 4.163e-2 * dt ** 2 + 6.86e-4 * dt ** 3;
  return base * (pH / P50_STD) * (pC / P50_STD) * (pD / P50_STD) * (pT / P50_STD);
}

/** Saturation with a shifted curve: Severinghaus shape, PO2 scaled by P50_STD/P50. */
export function satShifted(po2: number, p50: number) {
  return sevSat(po2 * (P50_STD / Math.max(5, p50)));
}

/**
 * Carbon monoxide by Haldane's competitive binding: CO acts like extra ligand pressure X (mmHg O2-equivalent).
 * X is chosen so that COHb equals `cohb` at PO2 100. Returns O2Hb and COHb fractions of total Hb.
 */
export function coHbCurve(po2: number, p50: number, cohb: number) {
  const target = clamp(cohb, 0, 0.8);
  const S = (p: number) => satShifted(p, p50);
  if (target <= 0) return { o2hb: S(po2), cohb: 0 };
  let lo = 0, hi = 1e5;
  for (let i = 0; i < 80; i++) {
    const x = (lo + hi) / 2;
    const c = S(100 + x) * x / (100 + x);
    if (c < target) lo = x; else hi = x;
  }
  const X = (lo + hi) / 2;
  const tot = S(po2 + X);
  const denom = po2 + X || 1;
  return { o2hb: tot * po2 / denom, cohb: tot * X / denom };
}

/** Arterial O2 content (mL/dL) = 1.34 x Hb x SaO2 + 0.003 x PaO2. */
export function o2Content(hb: number, sat: number, po2: number) {
  return 1.34 * clamp(hb, 1, 25) * clamp(sat, 0, 1) + 0.003 * Math.max(0, po2);
}

/** PO2 on a shifted curve at which O2 saturation equals s (bisection; works with CO present). */
export function po2AtO2Hb(s: number, p50: number, cohb = 0) {
  const t = clamp(s, 0.001, 0.999);
  let lo = 0, hi = 800;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (coHbCurve(m, p50, cohb).o2hb < t) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/** Standard-curve PO2 from a total O2 content (mL/dL), inverting the content equation. */
export function po2FromContent(c: number, hb: number) {
  let lo = 0, hi = 2000;
  for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (o2Content(hb, sevSat(m), m) < c) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/* Hypoxaemia simulator */

export type Mechanism = 'altitude' | 'hypovent' | 'vq' | 'shunt' | 'diffusion';
export interface HypoxInput {
  mech: Mechanism;
  fio2: number;
  pb: number;
  paco2: number;
  /** shunt fraction 0-0.5 */
  shunt: number;
  /** V/Q: fraction of blood perfusing the low-V/Q unit and that unit's V/Q ratio */
  vqFrac: number; vqRatio: number;
  /** diffusion: 0-0.95 loss of diffusing capacity; exercise shortens transit */
  diff: number; exercise: boolean;
  hb?: number;
  /** a-v O2 content difference, mL/dL */
  avd?: number;
}
export interface HypoxOut { pAO2: number; pao2: number; sao2: number; paco2: number; aa: number; cao2: number; pvo2: number }

const BASE_SHUNT = 0.02; // normal venous admixture (bronchial and Thebesian veins), model assumption

export function simulateHypox(i: HypoxInput, baseline = true): HypoxOut {
  const hb = clamp(i.hb ?? 14, 5, 20);
  const avd0 = clamp(i.avd ?? 5, 2, 10);
  const avd = i.mech === 'diffusion' && i.exercise ? avd0 + 3 : avd0;
  const pb = clamp(i.pb, 200, 800);
  const fio2 = clamp(i.fio2, 0.21, 1);
  const paco2 = clamp(i.paco2, 15, 120);
  const pAO2 = alveolarPO2(fio2, paco2, pb);
  const pio2 = fio2 * (pb - PH2O);
  const s = (i.mech === 'shunt' ? clamp(i.shunt, 0, 0.5) : 0) + (baseline ? BASE_SHUNT : 0);
  const fq = i.mech === 'vq' ? clamp(i.vqFrac, 0, 0.8) : 0;
  const r = clamp(i.vqRatio, 0.01, 1);
  const cont = (p: number) => o2Content(hb, sevSat(p), p);
  let ca = cont(pAO2) - avd * s / Math.max(0.01, 1 - s);
  let pv = 40;
  for (let it = 0; it < 80; it++) {
    const cv = ca - avd;
    pv = po2FromContent(Math.max(0.5, cv), hb);
    // normal units: alveolar PO2 = ideal PAO2; diffusion limitation leaves end-capillary below it
    let pc = pAO2;
    if (i.mech === 'diffusion') {
      const kNorm = 18; // 1/s: equilibrium in about 0.25 s at rest
      const k = kNorm * (1 - clamp(i.diff, 0, 0.95));
      const transit = i.exercise ? 0.25 : 0.75;
      pc = pAO2 - (pAO2 - pv) * Math.exp(-k * transit);
    }
    let cLow = 0;
    if (fq > 0) {
      // low-V/Q unit: O2 mass balance  r (PIO2 - P)/(PB - 47) = (Cc(P) - Cv)/100
      let lo = Math.min(pv, pio2), hi = Math.max(pio2, lo + 0.1);
      for (let j = 0; j < 60; j++) {
        const m = (lo + hi) / 2;
        const h = r * (pio2 - m) / (pb - PH2O) - (cont(m) - cv) / 100;
        if (h > 0) lo = m; else hi = m;
      }
      cLow = cont((lo + hi) / 2);
    }
    const next = (1 - s - fq) * cont(pc) + fq * cLow + s * cv;
    ca = ca + 0.6 * (next - ca);
  }
  const pao2 = po2FromContent(ca, hb);
  return { pAO2, pao2, sao2: sevSat(pao2), paco2, aa: pAO2 - pao2, cao2: ca, pvo2: pv };
}

/** Iso-shunt line: PaO2 at FiO2 for a pure shunt (default Hb 14 g/dL, a-v difference 5 mL/dL, PaCO2 40, sea level). */
export function isoShunt(shunt: number, fio2: number, hb = 14, avd = 5) {
  return simulateHypox({ mech: 'shunt', fio2, pb: 760, paco2: 40, shunt, vqFrac: 0, vqRatio: 1, diff: 0, exercise: false, hb, avd }, false).pao2;
}

/* ───────────────────────────── Acid-base */

/** Henderson-Hasselbalch: pH = 6.1 + log10(HCO3 / (0.03 x PaCO2)). */
export function phFrom(hco3: number, paco2: number) {
  return 6.1 + Math.log10(Math.max(0.5, hco3) / (0.03 * Math.max(5, paco2)));
}
export function hco3From(ph: number, paco2: number) {
  return 0.03 * Math.max(5, paco2) * Math.pow(10, clamp(ph, 6.5, 8) - 6.1);
}

export type Primary = 'normal' | 'resp-acid' | 'met-acid' | 'resp-alk' | 'met-alk' | 'mixed-acid' | 'mixed-alk' | 'compensated';
export interface AbgIn { ph: number; paco2: number; hco3: number; na: number; cl: number; albumin: number; fio2: number; pao2: number; age: number; chronic: boolean; pb?: number }
export interface AbgStep { title: string; text: string; tone: 'ok' | 'warn' | 'stop' | 'info' }
export interface AbgOut {
  primary: Primary; label: string;
  expected: { lo: number; hi: number; what: 'HCO3' | 'PaCO2'; rule: string } | null;
  compOk: boolean | null;
  ag: number; agCorr: number; agHigh: boolean; deltaRatio: number | null;
  aa: ReturnType<typeof aaGradient>;
  pf: number; ardsBand: string;
  steps: AbgStep[];
}

export const AG_UPPER = 14; // Hamilton 2017: investigate above 14 mmol/L (K+ not included)
export const AG_NORMAL = 12;

export function interpretAbg(x: AbgIn): AbgOut {
  const ph = clamp(x.ph, 6.8, 7.8), co2 = clamp(x.paco2, 10, 150), h = clamp(x.hco3, 2, 60);
  const acidemia = ph < 7.35, alkalemia = ph > 7.45;
  const highCO2 = co2 > 45, lowCO2 = co2 < 35, lowH = h < 22, highH = h > 26;
  let primary: Primary = 'normal';
  if (acidemia) primary = highCO2 && lowH ? 'mixed-acid' : highCO2 ? 'resp-acid' : 'met-acid';
  else if (alkalemia) primary = lowCO2 && highH ? 'mixed-alk' : highH && !lowCO2 ? 'met-alk' : 'resp-alk';
  else if (highCO2 || lowCO2 || lowH || highH) primary = 'compensated';
  const labels: Record<Primary, string> = {
    normal: 'No acid-base disorder', 'resp-acid': 'Respiratory acidosis', 'met-acid': 'Metabolic acidosis',
    'resp-alk': 'Respiratory alkalosis', 'met-alk': 'Metabolic alkalosis', 'mixed-acid': 'Mixed respiratory and metabolic acidosis',
    'mixed-alk': 'Mixed respiratory and metabolic alkalosis', compensated: 'Normal pH with abnormal PaCO2 or HCO3: compensated chronic or mixed disorder',
  };
  // a normal pH: judge by the side of 7.40 and which value moved
  let base: Primary = primary;
  if (primary === 'compensated') {
    if (highCO2 && highH) base = ph <= 7.4 ? 'resp-acid' : 'met-alk';
    else if (lowCO2 && lowH) base = ph >= 7.4 ? 'resp-alk' : 'met-acid';
    else base = highCO2 ? 'resp-acid' : lowCO2 ? 'resp-alk' : lowH ? 'met-acid' : 'met-alk';
  }
  let expected: AbgOut['expected'] = null;
  const d = co2 - 40;
  if (base === 'resp-acid') {
    const k = x.chronic ? 0.35 : 0.1; const e = 24 + k * d;
    expected = { lo: e - 2, hi: e + 2, what: 'HCO3', rule: x.chronic ? 'Chronic respiratory acidosis: HCO3 rises 3.5 per 10 mmHg PaCO2' : 'Acute respiratory acidosis: HCO3 rises 1 per 10 mmHg PaCO2' };
  } else if (base === 'resp-alk') {
    const k = x.chronic ? 0.4 : 0.2; const e = 24 + k * d;
    expected = { lo: e - 2, hi: e + 2, what: 'HCO3', rule: x.chronic ? 'Chronic respiratory alkalosis: HCO3 falls 4 per 10 mmHg PaCO2' : 'Acute respiratory alkalosis: HCO3 falls 2 per 10 mmHg PaCO2' };
  } else if (base === 'met-acid') {
    const e = 1.5 * h + 8;
    expected = { lo: e - 2, hi: e + 2, what: 'PaCO2', rule: "Winter's formula: PaCO2 = 1.5 × HCO3 + 8 ± 2" };
  } else if (base === 'met-alk') {
    const e = 0.7 * h + 20;
    expected = { lo: e - 5, hi: e + 5, what: 'PaCO2', rule: 'Metabolic alkalosis: PaCO2 = 0.7 × HCO3 + 20 ± 5' };
  }
  let compOk: boolean | null = null;
  if (expected && primary !== 'mixed-acid' && primary !== 'mixed-alk') {
    const val = expected.what === 'HCO3' ? h : co2;
    compOk = val >= expected.lo && val <= expected.hi;
  }
  const ag = clamp(x.na, 100, 180) - clamp(x.cl, 60, 140) - h;
  const agCorr = ag + 2.5 * (4 - clamp(x.albumin, 0.5, 6));
  const agHigh = agCorr > AG_UPPER;
  const dHCO3 = 24 - h;
  const deltaRatio = agHigh && dHCO3 > 0.5 ? (agCorr - AG_NORMAL) / dHCO3 : null;
  const aa = aaGradient({ fio2: x.fio2, paco2: co2, pao2: x.pao2, age: x.age, pb: x.pb });
  const pf = aa.pf;
  const ardsBand = pf > 300 ? 'above 300: outside the ARDS range' : pf > 200 ? '200-300: mild band' : pf > 100 ? '100-200: moderate band' : '100 or less: severe band';
  const steps: AbgStep[] = [];
  steps.push({ title: '1. pH', tone: acidemia || alkalemia ? 'warn' : 'ok', text: acidemia ? `pH ${ph.toFixed(2)} is below 7.35: acidaemia.` : alkalemia ? `pH ${ph.toFixed(2)} is above 7.45: alkalaemia.` : `pH ${ph.toFixed(2)} is within 7.35-7.45.` });
  steps.push({ title: '2. Primary process', tone: primary === 'normal' ? 'ok' : 'warn', text: `${labels[primary]}. PaCO2 ${co2.toFixed(0)} mmHg (35-45), HCO3 ${h.toFixed(1)} mmol/L (22-26).` });
  if (expected) {
    const val = expected.what === 'HCO3' ? h : co2;
    steps.push({
      title: '3. Expected compensation', tone: compOk === null ? 'info' : compOk ? 'ok' : 'stop',
      text: `${expected.rule}. Expected ${expected.what} ${expected.lo.toFixed(1)}-${expected.hi.toFixed(1)}; measured ${val.toFixed(1)}. ` +
        (compOk === null ? 'PaCO2 and HCO3 both push the pH the same way: two primary processes.'
          : compOk ? 'Within range: one disorder explains the gas.'
            : expected.what === 'HCO3'
              ? (h > expected.hi ? 'HCO3 higher than expected: an added metabolic alkalosis, or the process is more chronic than assumed.'
                : x.chronic && base === 'resp-acid' && h >= 24 + 0.1 * d - 2 ? 'HCO3 between the acute and chronic ranges: an acute rise in PaCO2 on top of chronic retention (acute-on-chronic), or an added metabolic acidosis.'
                  : 'HCO3 lower than expected: an added metabolic acidosis, or the process is more acute than assumed.')
              : (co2 > expected.hi ? 'PaCO2 higher than expected: an added respiratory acidosis (ventilation is failing).' : 'PaCO2 lower than expected: an added respiratory alkalosis.')),
    });
  }
  steps.push({
    title: '4. Anion gap', tone: agHigh ? 'stop' : 'ok',
    text: `AG = Na − (Cl + HCO3) = ${ag.toFixed(1)}; albumin-corrected ${agCorr.toFixed(1)} mmol/L (add 2.5 for each 1 g/dL of albumin below 4.0). ` +
      (agHigh ? `Above ${AG_UPPER}: a high-gap metabolic acidosis is present` + (deltaRatio !== null ? `. Delta ratio ${deltaRatio.toFixed(2)}: below 1 hints at an added normal-gap acidosis, above 2 at an added metabolic alkalosis (the 1:1 assumption varies between patients).` : '.') : 'Not elevated.'),
  });
  steps.push({
    title: '5. Oxygenation', tone: aa.high ? 'warn' : 'ok',
    text: `PAO2 ${aa.pAO2.toFixed(0)} mmHg; A-a ${aa.aa.toFixed(0)} mmHg vs expected up to ${aa.upper.toFixed(0)} at age ${Math.round(clamp(x.age, 0, 110))}` +
      (x.fio2 > 0.21 ? ' (age norms are for room air; the difference widens on supplemental O2).' : '.') +
      ` ${aa.high ? 'Widened: V/Q mismatch, shunt or diffusion limitation.' : 'Normal: if hypoxaemic, the cause is hypoventilation or low inspired O2.'} P/F ${pf.toFixed(0)} (${ardsBand}).`,
  });
  return { primary, label: labels[primary], expected, compOk, ag, agCorr, agHigh, deltaRatio, aa, pf, ardsBand, steps };
}

/* ───────────────────────────── Oxygen devices */

export type Device = 'nc' | 'mask' | 'venturi' | 'nrb' | 'hfnc';
export const DEVICE_INFO: Record<Device, { name: string; flow: [number, number]; range: string; note: string }> = {
  nc: { name: 'Nasal cannula', flow: [1, 6], range: '1-2 L/min ≈ 24-28%; 3-4 ≈ 30-35%; 5-6 ≈ 38-44% (about +4% per L/min)', note: 'Low-flow device: the patient entrains room air, so FiO2 falls as inspiratory flow and minute ventilation rise.' },
  mask: { name: 'Simple face mask', flow: [5, 10], range: '5-10 L/min ≈ 35-55%', note: 'Low-flow device; FiO2 depends on the breathing pattern.' },
  venturi: { name: 'Venturi mask', flow: [2, 15], range: '24% at 2-3 L/min, 28% at 4 L/min (BTS); each higher port has its O2 flow printed on the valve', note: 'Fixed FiO2: turning the O2 flow above the port setting raises total flow, not concentration; BTS advises a higher flow when RR > 30.' },
  nrb: { name: 'Non-rebreather (reservoir) mask', flow: [10, 15], range: '10-15 L/min ≈ 80-95%; BTS starts it at 15 L/min', note: 'Below 10 L/min the reservoir bag can collapse on inspiration; FiO2 still depends on the breathing pattern.' },
  hfnc: { name: 'High-flow nasal cannula', flow: [10, 60], range: 'Flow up to 60 L/min (adults); FiO2 set on the blender 0.21-1.0', note: 'Flow meets inspiratory demand, so set FiO2 approximates delivered FiO2.' },
};

/**
 * Illustrative low-flow cannula model: O2 delivered during inspiration plus a 50 mL nasopharyngeal reservoir
 * filled during the end-expiratory pause, diluted into the tidal volume (I:E 1:2).
 */
export function cannulaFiO2(flowLmin: number, vtMl: number, rr: number) {
  const flow = clamp(flowLmin, 0, 6) * 1000 / 60; // mL/s
  const vt = clamp(vtMl, 150, 1500);
  const ttot = 60 / clamp(rr, 6, 60);
  const ti = ttot / 3, pause = Math.min(0.5, (ttot - ti) / 4);
  const o2 = Math.min(vt, flow * ti + Math.min(50, flow * pause));
  return clamp((o2 + 0.21 * (vt - o2)) / vt, 0.21, 1);
}

export function deviceFiO2(device: Device, flow: number, setFiO2 = 0.4, venturiPct = 28) {
  const f = clamp(flow, DEVICE_INFO[device].flow[0], DEVICE_INFO[device].flow[1]);
  switch (device) {
    case 'nc': { const mid = 0.21 + 0.04 * f; return { mid, lo: mid - 0.03, hi: mid + 0.03 }; }
    case 'mask': { const mid = 0.35 + (0.2 * (f - 5)) / 5; return { mid, lo: mid - 0.05, hi: mid + 0.05 }; }
    case 'venturi': { const v = clamp(venturiPct, 24, 60) / 100; return { mid: v, lo: v, hi: v }; }
    case 'nrb': { const mid = 0.8 + (0.15 * (f - 10)) / 5; return { mid, lo: mid - 0.05, hi: Math.min(0.95, mid + 0.05) }; }
    case 'hfnc': { const v = clamp(setFiO2, 0.21, 1); return { mid: v, lo: v, hi: v }; }
  }
}

/* ───────────────────────────── Self-tests (hand-worked) */

const nl = makeLoop({ pattern: 'normal', severity: 0 });
const fx = makeLoop({ pattern: 'fixed', severity: 0.8 });
const vin = makeLoop({ pattern: 'vin', severity: 0.8 });
const vex = makeLoop({ pattern: 'vex', severity: 0.8 });
const opioid = interpretAbg({ ph: 7.21, paco2: 70, hco3: 27.4, na: 140, cl: 104, albumin: 4, fio2: 0.21, pao2: 54, age: 30, chronic: false });

export const TESTS: SelfTest[] = [
  // PAO2 = 0.21 x (760 - 47) - 40/0.8 = 149.73 - 50 = 99.73 mmHg (Sarkar 2017 worked example: 100)
  ['lp: alveolar gas equation at sea level', alveolarPO2(0.21, 40), 99.73, 0.05],
  // 1.0 x 713 - 40/0.8 = 663
  ['lp: PAO2 on 100% O2', alveolarPO2(1, 40), 663, 0.05],
  // West 1996: exp(6.63268) = 759.6 Torr at sea level
  ['lp: West PB at 0 m', pbAtAltitude(0), 759.6, 0.5],
  // h = 8.848 km: exp(6.63268 - 0.98390 - 0.11665) = exp(5.53213) = 252.7 Torr
  ['lp: West PB at Everest summit', pbAtAltitude(8848), 252.7, 0.6],
  // Severinghaus: S(26.8) = 1/(23400/(19248.8 + 4020) + 1) = 1/(1.00566 + 1) = 0.4986
  ['lp: Severinghaus S at P50', sevSat(26.8), 0.4986, 0.002],
  // S(100) = 1/(23400/1015000 + 1) = 0.97747
  ['lp: Severinghaus S at 100 mmHg', sevSat(100), 0.9775, 0.0005],
  // Dash: pH 7.2 -> 26.8 + 5.107 + 0.4258 + 0.0141 = 32.35
  ['lp: Dash P50 at pH 7.20', p50Of({ ph: 7.2 }), 32.35, 0.02],
  // CaO2 = 1.34 x 15 x 0.98 + 0.003 x 100 = 19.698 + 0.3 = 19.998
  ['lp: O2 content Hb 15 SaO2 0.98 PaO2 100', o2Content(15, 0.98, 100), 19.998, 0.001],
  // Mellemgaard mean: 2.5 + 0.21 x 60 = 15.1; bedside 60/4 + 4 = 19
  ['lp: expected A-a mean at 60 y', expectedAa(60).mean, 15.1, 0.001],
  ['lp: expected A-a upper at 60 y', expectedAa(60).upper, 19, 0.001],
  // Henderson-Hasselbalch: HCO3 24, PaCO2 40 -> 6.1 + log10(24/1.2) = 6.1 + 1.30103 = 7.40103
  ['lp: Henderson-Hasselbalch pH', phFrom(24, 40), 7.401, 0.001],
  // Opioid ABG: AG = 140 - 104 - 27.4 = 8.6; acute expected HCO3 = 24 + 0.1 x 30 = 27
  ['lp: anion gap opioid case', opioid.ag, 8.6, 0.001],
  ['lp: acute resp acidosis expected HCO3 midpoint', opioid.expected ? (opioid.expected.lo + opioid.expected.hi) / 2 : 0, 27, 0.001],
  // Iso-shunt 50% at FiO2 1.0: Cc = 18.76 + 1.989 = 20.75; Ca = 20.75 - 5 = 15.75 -> PaO2 about 50 mmHg
  ['lp: iso-shunt 50% on FiO2 1.0 (PaO2 ~50)', isoShunt(0.5, 1), 50, 6],
  // Empey index of the normal model loop sits below 10 (Empey: normal mean 7.3)
  ['lp: normal loop Empey < 10 (pass = 1)', nl.empey < 10 ? 1 : 0, 1, 0],
  ['lp: severe fixed UAO Empey > 10 (pass = 1)', fx.empey > 10 ? 1 : 0, 1, 0],
  ['lp: variable intrathoracic FEF50/FIF50 < 0.3 (pass = 1)', vin.ratio50 < 0.3 ? 1 : 0, 1, 0],
  ['lp: variable extrathoracic FEF50/FIF50 > 1 (pass = 1)', vex.ratio50 > 1 ? 1 : 0, 1, 0],
  // Empey and EDI are the same ratio in different units: EDI = Empey x 6
  ['lp: EDI = 6 x Empey', nl.edi / nl.empey, 6, 1e-9],
];
