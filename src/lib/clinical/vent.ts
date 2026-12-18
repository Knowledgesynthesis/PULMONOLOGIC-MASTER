import type { SelfTest } from './types';

/* ───────────── helpers */
const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const r1 = (v: number) => Math.round(v * 10) / 10;

/* ───────────── Predicted body weight (ARDSNet, NEJM 2000; protocol card) */
export type Sex = 'male' | 'female';
/** PBW in kg: male 50 + 0.91 × (height cm − 152.4); female 45.5 + 0.91 × (height cm − 152.4). */
export function pbw(sex: Sex, heightCm: number): number {
  const h = clamp(heightCm, 120, 230);
  return (sex === 'male' ? 50 : 45.5) + 0.91 * (h - 152.4);
}
/** Tidal volume (mL) for a given mL/kg PBW. */
export function vtFor(sex: Sex, heightCm: number, mlPerKg: number): number {
  return Math.max(0, pbw(sex, heightCm)) * mlPerKg;
}

/* ───────────── Single-compartment, linear, passive lung (equation of motion)
   Paw = PEEP + V/C + R × flow. Exhalation is passive and exponential with τ = R × C. */
export type FlowPattern = 'square' | 'decel';
export interface VentSettings {
  rr: number; // breaths/min
  vt: number; // mL
  flow: number; // peak inspiratory flow, L/min
  peep: number; // cmH2O
  r: number; // airway resistance, cmH2O/L/s
  c: number; // respiratory system compliance, mL/cmH2O
  pattern: FlowPattern;
}

/** τ in seconds: R (cmH2O/L/s) × C (L/cmH2O). */
export function tau(r: number, cMl: number): number {
  return Math.max(0.01, r) * (Math.max(1, cMl) / 1000);
}
/** Inspiratory time (s) from Vt and peak flow. Square: Vt/flow. Decelerating ramp to zero: 2 × Vt/flow. */
export function inspTime(vt: number, flowLpm: number, pattern: FlowPattern): number {
  const q = Math.max(1, flowLpm) / 60; // L/s
  const ti = (Math.max(1, vt) / 1000) / q;
  return pattern === 'square' ? ti : 2 * ti;
}
/** Peak flow (L/min) that delivers Vt in a given Ti. */
export function flowForTi(vt: number, ti: number, pattern: FlowPattern): number {
  const t = Math.max(0.1, ti);
  const q = ((Math.max(1, vt) / 1000) / t) * 60;
  return pattern === 'square' ? q : 2 * q;
}
/** Steady-state trapped volume (mL above the relaxed volume at set PEEP) when the lung never empties.
 *  Each breath ends exhalation at (Vee + Vt) × e^(−Te/τ) = Vee, so Vee = Vt × f / (1 − f), f = e^(−Te/τ). */
export function trappedVolume(vt: number, te: number, tauS: number): number {
  const f = Math.exp(-Math.max(0, te) / Math.max(0.01, tauS));
  if (f >= 0.98) return (Math.max(0, vt) * 0.98) / 0.02; // essentially no exhalation; cap at 49 × Vt
  return (Math.max(0, vt) * f) / (1 - f);
}

export interface TracePoint { t: number; p: number; q: number; v: number }
export interface VentResult {
  pts: TracePoint[];
  /** end-expiratory alveolar pressure above PEEP (auto-PEEP), breath by breath from connection */
  stairs: number[];
  ti: number; te: number; ttot: number; tau: number; teOverTau: number; ieE: number; flowUsed: number;
  peak: number; plateau: number; autoPeep: number; totalPeep: number; vtrap: number;
  vei: number; minuteVent: number; flowLps: number; expFlowEnd: number; drivingP: number;
  tooShortTe: boolean;
}

/**
 * Simulate volume-control breaths. Starts at the relaxed volume and runs to steady state,
 * then returns either the first `firstBreaths` breaths (view = 'build') or the last 3 (view = 'steady').
 * holdInsp / holdExp add an end-inspiratory or end-expiratory occlusion to the last displayed breath.
 */
export function simulateVent(s: VentSettings, opts: { view?: 'steady' | 'build'; holdInsp?: boolean; holdExp?: boolean; firstBreaths?: number } = {}): VentResult {
  const rr = clamp(s.rr, 4, 40);
  const vt = clamp(s.vt, 100, 1200);
  const peep = clamp(s.peep, 0, 25);
  const r = clamp(s.r, 2, 80);
  const c = clamp(s.c, 5, 150);
  const ttot = 60 / rr;
  let flow = clamp(s.flow, 10, 150);
  let ti = inspTime(vt, flow, s.pattern);
  const maxTi = ttot * 0.8;
  if (ti > maxTi) { ti = maxTi; flow = flowForTi(vt, ti, s.pattern); }
  const te = ttot - ti;
  const tc = tau(r, c);
  const qPeak = flow / 60; // L/s
  const dt = 0.01;
  const nTi = Math.max(2, Math.round(ti / dt));
  const nTe = Math.max(2, Math.round(te / dt));
  const qAt = (k: number) => (s.pattern === 'square' ? qPeak : qPeak * (1 - (k + 0.5) / nTi));

  const breath = (v0: number, record: TracePoint[] | null, t0: number, hi = 0, he = 0) => {
    let v = v0;
    let t = t0;
    for (let k = 0; k < nTi; k++) {
      const q = qAt(k); // L/s
      v += q * 1000 * (ti / nTi);
      t += ti / nTi;
      record?.push({ t, p: peep + v / c + r * q, q: q * 60, v });
    }
    const nHi = Math.round(hi / dt);
    for (let k = 0; k < nHi; k++) { t += dt; record?.push({ t, p: peep + v / c, q: 0, v }); }
    record?.push({ t: t + 1e-4, p: peep, q: (-(v / c) / r) * 60, v });
    const decay = Math.exp(-(te / nTe) / tc);
    for (let k = 0; k < nTe; k++) {
      v *= decay;
      t += te / nTe;
      record?.push({ t, p: peep, q: (-(v / c) / r) * 60, v });
    }
    if (he > 0) {
      record?.push({ t: t + 1e-4, p: peep + v / c, q: 0, v });
      const nHe = Math.round(he / dt);
      for (let k = 0; k < nHe; k++) { t += dt; record?.push({ t, p: peep + v / c, q: 0, v }); }
    }
    return { v, t };
  };

  // breath-by-breath build-up from the relaxed volume
  const stairs: number[] = [0];
  let v = 0;
  for (let i = 0; i < 30; i++) {
    v = breath(v, null, 0).v;
    stairs.push(v / c);
  }
  const vee = trappedVolume(vt, te, tc);
  const view = opts.view ?? 'steady';
  const pts: TracePoint[] = [];
  const nShow = view === 'build' ? Math.round(clamp(opts.firstBreaths ?? 6, 2, 12)) : 3;
  let vs = view === 'build' ? 0 : vee;
  let t = 0;
  pts.push({ t: 0, p: peep, q: (-(vs / c) / r) * 60, v: vs });
  for (let b = 0; b < nShow; b++) {
    const last = b === nShow - 1;
    const out = breath(vs, pts, t, last && opts.holdInsp ? 0.6 : 0, last && opts.holdExp ? 0.8 : 0);
    vs = out.v; t = out.t;
  }
  const plateau = peep + (vee + vt) / c;
  let peak = 0;
  let vv = vee;
  for (let k = 0; k < nTi; k++) {
    const q = qAt(k);
    vv += q * 1000 * (ti / nTi);
    peak = Math.max(peak, peep + vv / c + r * q);
  }
  const autoPeep = vee / c;
  return {
    pts, stairs,
    ti, te, ttot, tau: tc, teOverTau: te / tc, ieE: te / ti, flowUsed: flow,
    peak, plateau, autoPeep, totalPeep: peep + autoPeep, vtrap: vee,
    vei: vt + vee, minuteVent: (rr * vt) / 1000, flowLps: qPeak,
    expFlowEnd: (-(vee / c) / r) * 60, drivingP: plateau - (peep + autoPeep),
    tooShortTe: te / tc < 3,
  };
}

/* ───────────── Peak and plateau pressure → resistance vs compliance */
export interface PeakPlatResult { r: number; c: number; gradient: number; driving: number; highR: boolean; lowC: boolean; kind: 'resistance' | 'compliance' | 'both' | 'normal' }
/** R = (Ppeak − Pplat) / flow (square flow, L/s); Crs = Vt / (Pplat − PEEP). Normal R < 15 cmH2O/L/s; normal Crs 60-80 mL/cmH2O (Walter 2018). */
export function peakPlat(peak: number, plat: number, peep: number, flowLpm: number, vt: number): PeakPlatResult {
  const pk = Math.max(peak, plat);
  const q = Math.max(1, flowLpm) / 60;
  const gradient = Math.max(0, pk - plat);
  const driving = Math.max(0.5, plat - peep);
  const r = gradient / q;
  const c = Math.max(0, vt) / driving;
  const highR = r >= 15;
  const lowC = c < 60;
  const kind = highR && lowC ? 'both' : highR ? 'resistance' : lowC ? 'compliance' : 'normal';
  return { r, c, gradient, driving, highR, lowC, kind };
}

/* ───────────── Time constants and auto-PEEP from RR and I:E */
export interface AutoPeepInput { r: number; c: number; rr: number; ie: number; vt: number }
export interface AutoPeepResult { tau: number; ttot: number; ti: number; te: number; nTau: number; leftFrac: number; vtrap: number; autoPeep: number }
export function autoPeepCalc(x: AutoPeepInput): AutoPeepResult {
  const tc = tau(x.r, x.c);
  const rr = clamp(x.rr, 4, 40);
  const ie = clamp(x.ie, 0.5, 8);
  const ttot = 60 / rr;
  const ti = ttot / (1 + ie);
  const te = ttot - ti;
  const nTau = te / tc;
  const leftFrac = Math.exp(-nTau);
  const vtrap = trappedVolume(clamp(x.vt, 100, 1200), te, tc);
  return { tau: tc, ttot, ti, te, nTau, leftFrac, vtrap, autoPeep: vtrap / clamp(x.c, 5, 150) };
}
/** The three classic fixes, each applied alone; ranked by auto-PEEP achieved. Faster flow = same Vt in 60% of the Ti. */
export function rankFixes(x: AutoPeepInput) {
  const base = autoPeepCalc(x);
  const ti0 = base.ti;
  const lowRR = { ...x, rr: Math.max(6, x.rr - 6) };
  const lowVt = { ...x, vt: Math.max(250, x.vt - 150) };
  const tiFast = ti0 * 0.6;
  const fast = { ...x, ie: (base.ttot - tiFast) / tiFast };
  const opts = [
    { key: 'rr', label: `Lower RR ${x.rr} → ${lowRR.rr}/min`, why: 'Lengthens every expiration: the biggest lever on Te.', res: autoPeepCalc(lowRR) },
    { key: 'vt', label: `Lower Vt ${x.vt} → ${lowVt.vt} mL`, why: 'Less volume to empty in the same Te.', res: autoPeepCalc(lowVt) },
    { key: 'flow', label: `Faster inspiratory flow (Ti ${ti0.toFixed(2)} → ${tiFast.toFixed(2)} s)`, why: 'Shortens Ti and gives the time to Te; gains little when Ti is already a small part of the cycle.', res: autoPeepCalc(fast) },
  ];
  return opts.sort((a, b) => a.res.autoPeep - b.res.autoPeep);
}

/* ───────────── Westley croup score */
export interface WestleyItems { loc: number; cyanosis: number; stridor: number; air: number; retractions: number }
export type CroupBand = 'mild' | 'moderate' | 'severe' | 'failure';
export function westley(i: WestleyItems): { total: number; band: CroupBand } {
  const total = i.loc + i.cyanosis + i.stridor + i.air + i.retractions;
  const band: CroupBand = total <= 2 ? 'mild' : total <= 7 ? 'moderate' : total <= 11 ? 'severe' : 'failure';
  return { total, band };
}
/** Dexamethasone 0.6 mg/kg once (max 12 mg, AAFP 2026); 0.15 mg/kg may be as effective (Cochrane 2023).
 *  L-epinephrine 1 mg/mL (1:1000) nebulized 0.5 mL/kg, max 5 mL. Racemic 2.25% 0.5 mL. */
export function croupDoses(kg: number) {
  const w = clamp(kg, 2, 60);
  return { dexStd: Math.min(12, 0.6 * w), dexLow: Math.min(12, 0.15 * w), lEpiMl: Math.min(5, 0.5 * w), racemicMl: 0.5 };
}

/* ───────────── Modified Asthma Predictive Index (Guilbert 2004; criteria as tabulated by Chang 2013) */
export interface MapiInput {
  episodes4: boolean;
  parentAsthma: boolean; eczema: boolean; aeroSens: boolean;
  wheezeNoCold: boolean; eos4: boolean; foodSens: boolean;
}
export function mapi(x: MapiInput) {
  const major = [x.parentAsthma, x.eczema, x.aeroSens].filter(Boolean).length;
  const minor = [x.wheezeNoCold, x.eos4, x.foodSens].filter(Boolean).length;
  const secondary = major >= 1 || minor >= 2;
  return { major, minor, secondary, positive: x.episodes4 && secondary };
}
/** Post-test probability from a pre-test probability and a likelihood ratio. */
export function postTest(pre: number, lr: number) {
  const p = clamp(pre, 0.001, 0.999);
  const odds = (p / (1 - p)) * Math.max(0, lr);
  return odds / (1 + odds);
}

/* ───────────── Self-tests (hand-worked) */
const sim = simulateVent({ rr: 24, vt: 700, flow: 40, peep: 5, r: 35, c: 50, pattern: 'square' });
const normal = simulateVent({ rr: 14, vt: 500, flow: 60, peep: 5, r: 10, c: 60, pattern: 'square' });
const ap = autoPeepCalc({ r: 20, c: 50, rr: 20, ie: 2, vt: 500 });
const pp = peakPlat(45, 20, 5, 60, 500);
export const TESTS: SelfTest[] = [
  // 50 + 0.91 × (175 − 152.4) = 50 + 20.566 = 70.57 kg
  ['vent PBW male 175 cm', pbw('male', 175), 70.57, 0.02],
  // 45.5 + 0.91 × (160 − 152.4) = 45.5 + 6.916 = 52.42 kg
  ['vent PBW female 160 cm', pbw('female', 160), 52.42, 0.02],
  // Vt 700, Te 1.45 s, τ 1.75 s: f = e^−0.8286 = 0.4367; Vee = 700 × 0.4367/0.5633 = 542.6 mL
  ['vent trapped volume bad asthma', trappedVolume(700, 1.45, 1.75), 542.6, 1],
  // Simulator, same settings: Ti = 0.7 L ÷ 0.667 L/s = 1.05 s, Te = 1.45 s → auto-PEEP 542.6/50 = 10.85
  ['vent sim auto-PEEP bad asthma', r1(sim.autoPeep), 10.9, 0.15],
  // Build-up converges to the same value after 30 breaths (factor 0.437 per breath)
  ['vent sim build-up reaches steady state', sim.stairs[30], 10.85, 0.1],
  // Normal lungs: Ppeak = 5 + 500.9/60 + 10 × 1 L/s = 23.35 cmH2O
  ['vent sim peak normal lungs', normal.peak, 23.35, 0.15],
  // τ 1 s, RR 20, I:E 1:2 → Te 2 s; trapped = 500 × e^−2/(1 − e^−2) = 78.26 mL; auto-PEEP 1.57
  ['vent auto-PEEP calc', ap.autoPeep, 1.565, 0.01],
  // R = (45 − 20) ÷ 1 L/s = 25 cmH2O/L/s
  ['vent resistance from peak-plateau', pp.r, 25, 0.01],
  // C = 500 ÷ (20 − 5) = 33.3 mL/cmH2O
  ['vent compliance from plateau', pp.c, 33.33, 0.01],
  // stridor at rest 2 + moderate retractions 2 + decreased air entry 1 = 5
  ['vent Westley total', westley({ loc: 0, cyanosis: 0, stridor: 2, air: 1, retractions: 2 }).total, 5, 0],
  // 25 kg × 0.6 = 15 → capped at 12 mg
  ['vent dexamethasone cap', croupDoses(25).dexStd, 12, 0],
  // pre 30%, LR+ 21: odds 0.4286 × 21 = 9.0 → 0.90
  ['vent mAPI post-test', postTest(0.3, 21), 0.9, 0.005],
];
