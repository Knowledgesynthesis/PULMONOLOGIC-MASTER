// COPD beyond drugs and COPD exacerbations: pure scoring and decision logic (no React).
import type { SelfTest } from './types';

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/* ───────────── Long-term oxygen (ATS 2020 home oxygen guideline; NOTT, MRC, LOTT) */
export type LtotVerdict = 'qualifies' | 'recheck' | 'no';
export interface LtotInput {
  /** which resting room-air measurement was entered */
  measure: 'pao2' | 'spo2';
  /** PaO2 in mmHg or SpO2/SaO2 in % */
  value: number;
  /** edema, hematocrit >= 55% or P pulmonale on ECG */
  rightHeartStrain: boolean;
  /** lowest SpO2 during exertion, % */
  exertionNadir: number;
  /** weeks since the last exacerbation ended */
  weeksSinceExac: number;
}
export interface LtotResult {
  verdict: LtotVerdict;
  /** 2 = qualifies, 1 = recheck, 0 = does not */
  code: number;
  branch: 'severe' | 'borderline-strain' | 'borderline' | 'moderate' | 'normal';
  title: string;
  why: string[];
  ambulatory: 'severe-exertional' | 'moderate-exertional' | 'none';
}
/** Applies the ATS 2020 definition of severe chronic resting hypoxemia, then the LOTT moderate band. */
export function ltotAssess(i: LtotInput): LtotResult {
  const v = i.measure === 'pao2' ? Math.round(clamp(i.value, 30, 100)) : Math.round(clamp(i.value, 70, 100));
  const nadir = clamp(i.exertionNadir, 70, 100);
  const weeks = Math.round(clamp(i.weeksSinceExac, 0, 52));
  const severe = i.measure === 'pao2' ? v <= 55 : v <= 88;
  const borderline = i.measure === 'pao2' ? v > 55 && v < 60 : v === 89;
  const moderate = i.measure === 'pao2' ? v >= 60 && v < 70 : v >= 90 && v <= 93;
  const why: string[] = [];
  let branch: LtotResult['branch'];
  let qualifies = false;
  if (severe) {
    branch = 'severe';
    qualifies = true;
    why.push(
      i.measure === 'pao2' ? `PaO2 ${v} mmHg is at or below 55 mmHg: severe chronic resting hypoxemia.` : `SpO2 ${v}% is at or below 88%: severe chronic resting hypoxemia.`,
      'NOTT: mortality with 12-hour nocturnal oxygen was 1.94 times that with continuous oxygen. MRC: oxygen at least 15 h/day, 19 of 42 died over 5 years vs 30 of 45 controls.',
    );
  } else if (borderline && i.rightHeartStrain) {
    branch = 'borderline-strain';
    qualifies = true;
    why.push(
      i.measure === 'pao2' ? `PaO2 ${v} mmHg is in the 56-59 mmHg band, and there is edema, hematocrit at or above 55% or P pulmonale.` : 'SpO2 89% with edema, hematocrit at or above 55% or P pulmonale.',
      'ATS 2020 counts this as severe chronic resting hypoxemia.',
    );
  } else if (borderline) {
    branch = 'borderline';
    why.push(
      i.measure === 'pao2' ? `PaO2 ${v} mmHg is in the 56-59 mmHg band without edema, hematocrit >= 55% or P pulmonale.` : 'SpO2 89% without edema, hematocrit >= 55% or P pulmonale.',
      'Without signs of right-heart strain this is moderate hypoxemia: LOTT found no benefit, and ATS 2020 suggests against LTOT.',
    );
  } else if (moderate) {
    branch = 'moderate';
    why.push(
      i.measure === 'pao2' ? `PaO2 ${v} mmHg is above the LTOT thresholds.` : `SpO2 ${v}% is in the moderate band (89-93%).`,
      'LOTT (738 patients, followed 1-6 years): no difference in time to death or first hospitalization (HR 0.94, 95% CI 0.79-1.12).',
    );
  } else {
    branch = 'normal';
    why.push('Resting oxygenation is above the moderate-hypoxemia band. No resting oxygen indication.');
  }
  let ambulatory: LtotResult['ambulatory'] = 'none';
  if (nadir <= 88) ambulatory = 'severe-exertional';
  else if (nadir < 90) ambulatory = 'moderate-exertional';
  const unstable = weeks < 4;
  let verdict: LtotVerdict = qualifies ? 'qualifies' : 'no';
  if (unstable && (qualifies || borderline)) verdict = 'recheck';
  const title =
    verdict === 'qualifies' ? 'Qualifies for long-term oxygen, at least 15 h/day' :
    verdict === 'recheck' ? (qualifies ? 'Meets the threshold soon after an exacerbation: give oxygen now and recheck when stable' : 'Borderline soon after an exacerbation: recheck when stable') :
    'Does not qualify for long-term resting oxygen';
  if (unstable) why.push(`Measured ${weeks} week${weeks === 1 ? '' : 's'} after an exacerbation. Hypoxemia often improves during recovery, so confirm the indication in the stable state.`);
  return { verdict, code: verdict === 'qualifies' ? 2 : verdict === 'recheck' ? 1 : 0, branch, title, why, ambulatory };
}

/* ───────────── BODE index (Celli NEJM 2004) */
export interface BodeResult { b: number; o: number; d: number; e: number; total: number; quartile: 1 | 2 | 3 | 4; survival4y: number }
/** Approximate 4-year survival by score band, as listed by the MSD Manual BODE calculator (from Celli 2004). */
export const BODE_SURVIVAL: [string, number][] = [['0-2', 80], ['3-4', 67], ['5-6', 57], ['7-10', 18]];
export function bode(bmi: number, fev1Pct: number, mmrc: number, walkM: number): BodeResult {
  const B = clamp(bmi, 10, 60);
  const F = clamp(fev1Pct, 5, 150);
  const M = Math.round(clamp(mmrc, 0, 4));
  const W = clamp(walkM, 0, 900);
  const b = B <= 21 ? 1 : 0;
  const o = F >= 65 ? 0 : F >= 50 ? 1 : F >= 36 ? 2 : 3;
  const d = M <= 1 ? 0 : M - 1;
  const e = W >= 350 ? 0 : W >= 250 ? 1 : W >= 150 ? 2 : 3;
  const total = b + o + d + e;
  const quartile = (total <= 2 ? 1 : total <= 4 ? 2 : total <= 6 ? 3 : 4) as 1 | 2 | 3 | 4;
  return { b, o, d, e, total, quartile, survival4y: BODE_SURVIVAL[quartile - 1][1] };
}

/* ───────────── Rome severity classification of ECOPD (Celli AJRCCM 2021; criteria as applied by Zeng 2024) */
export interface RomeInput {
  vas: number; rr: number; hr: number; sao2: number;
  /** fall in SaO2 from the patient's known baseline, percentage points (0 if unknown) */
  sao2Drop: number;
  crp: number;
  abg?: { pao2: number; paco2: number; ph: number } | null;
}
export interface RomeResult { severity: 'mild' | 'moderate' | 'severe'; code: 1 | 2 | 3; met: { key: string; label: string; on: boolean }[]; count: number; why: string }
export function romeSeverity(r: RomeInput): RomeResult {
  const met = [
    { key: 'vas', label: 'Dyspnea VAS >= 5 (0-10)', on: clamp(r.vas, 0, 10) >= 5 },
    { key: 'rr', label: 'Respiratory rate >= 24/min', on: clamp(r.rr, 0, 80) >= 24 },
    { key: 'hr', label: 'Heart rate >= 95/min', on: clamp(r.hr, 0, 250) >= 95 },
    { key: 'sat', label: 'Resting SaO2 < 92% and/or fall > 3% from baseline', on: clamp(r.sao2, 50, 100) < 92 || clamp(r.sao2Drop, 0, 50) > 3 },
    { key: 'crp', label: 'CRP >= 10 mg/L', on: clamp(r.crp, 0, 500) >= 10 },
  ];
  const count = met.filter((m) => m.on).length;
  if (r.abg) {
    const ph = clamp(r.abg.ph, 6.8, 7.8);
    const pco2 = clamp(r.abg.paco2, 10, 150);
    const po2 = clamp(r.abg.pao2, 20, 200);
    if (pco2 > 45 && ph < 7.35) return { severity: 'severe', code: 3, met, count, why: `ABG shows hypercapnia (PaCO2 ${pco2} > 45 mmHg) with acidosis (pH ${ph.toFixed(2)} < 7.35): severe, whatever the other variables show.` };
    if (po2 <= 60 || pco2 > 45) {
      const parts = [po2 <= 60 ? `hypoxemia (PaO2 ${po2} <= 60 mmHg)` : '', pco2 > 45 ? `hypercapnia (PaCO2 ${pco2} mmHg)` : ''].filter(Boolean).join(' and ');
      return { severity: 'moderate', code: 2, met, count, why: `ABG shows ${parts} without acidosis: moderate.` };
    }
  }
  if (count >= 3) return { severity: 'moderate', code: 2, met, count, why: `${count} of 5 variables cross their thresholds (3 needed): moderate.` };
  return { severity: 'mild', code: 1, met, count, why: `${count} of 5 variables cross their thresholds (3 needed for moderate): mild.` };
}

/* ───────────── pH from Henderson-Hasselbalch and the NIV zones */
/** pH = 6.1 + log10(HCO3 / (0.03 x PaCO2)) */
export function phFromHH(hco3: number, paco2: number): number {
  const h = clamp(hco3, 5, 60);
  const p = clamp(paco2, 10, 150);
  return 6.1 + Math.log10(h / (0.03 * p));
}
export type NivZone = 'none' | 'compensated' | 'niv' | 'niv-icu';
/**
 * 0 = no hypercapnia, 1 = hypercapnia without acidosis (no NIV for that alone),
 * 2 = acute hypercapnic acidosis pH 7.25-7.34 (NIV indicated), 3 = pH < 7.25 (NIV only where intubation is immediately available; consider IMV).
 */
export function nivZone(ph: number, paco2: number): { zone: NivZone; code: number } {
  const p = clamp(ph, 6.8, 7.8);
  const c = clamp(paco2, 10, 150);
  if (c <= 45) return { zone: 'none', code: 0 };
  if (p >= 7.35) return { zone: 'compensated', code: 1 };
  if (p >= 7.25) return { zone: 'niv', code: 2 };
  return { zone: 'niv-icu', code: 3 };
}

/* ───────────── Lung volume reduction and transplant referral */
export type Distribution = 'upper' | 'heterogeneous' | 'homogeneous';
export interface LvrInput {
  dist: Distribution; fev1: number; dlco: number; rv: number; tlc: number; walk: number;
  cv: 'negative' | 'positive' | 'unknown';
  quit4mo: boolean; paco2: number; lowExercise: boolean; bode: number;
}
export interface LvrLine { option: 'LVRS' | 'Valves' | 'Transplant referral'; tone: 'ok' | 'warn' | 'stop' | 'info'; text: string }
export function lvrSelect(i: LvrInput): { lines: LvrLine[]; lvrs: boolean; valves: boolean; transplant: boolean } {
  const fev1 = Math.round(clamp(i.fev1, 5, 100)), dlco = Math.round(clamp(i.dlco, 5, 120)), rv = Math.round(clamp(i.rv, 50, 400)), tlc = Math.round(clamp(i.tlc, 50, 200));
  const walk = Math.round(clamp(i.walk, 0, 800)), paco2 = Math.round(clamp(i.paco2, 20, 100)), bodeScore = Math.round(clamp(i.bode, 0, 10));
  const lines: LvrLine[] = [];
  const highRisk = fev1 <= 20 && (i.dist === 'homogeneous' || dlco <= 20);
  const hyper = tlc >= 100 && rv >= 150;
  let lvrs = false;
  let valves = false;
  if (!i.quit4mo) {
    lines.push({ option: 'LVRS', tone: 'stop', text: 'Still smoking or quit less than 4 months ago: neither surgery nor valves yet. NETT required cotinine-confirmed abstinence; LIBERATE required 4 months without smoking.' });
  } else {
    if (highRisk) lines.push({ option: 'LVRS', tone: 'stop', text: `NETT high-risk group: FEV1 ${fev1}% (<= 20%) with ${i.dist === 'homogeneous' ? 'homogeneous emphysema' : `DLCO ${dlco}% (<= 20%)`}. 30-day surgical mortality was 16% vs 0% with medical care: do not operate.` });
    else if (fev1 > 45) lines.push({ option: 'LVRS', tone: 'warn', text: `FEV1 ${fev1}% is above the NETT ceiling of 45% predicted.` });
    else if (!hyper) lines.push({ option: 'LVRS', tone: 'warn', text: `Hyperinflation criteria not met (NETT: TLC >= 100% and RV >= 150%; here TLC ${tlc}%, RV ${rv}%).` });
    else if (paco2 > 60) lines.push({ option: 'LVRS', tone: 'warn', text: `PaCO2 ${paco2} mmHg is above the NETT limit of 60 mmHg.` });
    else if (walk < 140) lines.push({ option: 'LVRS', tone: 'warn', text: `Post-rehabilitation 6MWD ${walk} m is below the NETT minimum of 140 m.` });
    else if (i.dist === 'upper' && i.lowExercise) { lvrs = true; lines.push({ option: 'LVRS', tone: 'ok', text: 'Upper-lobe-predominant emphysema with low exercise capacity: the NETT subgroup with a survival benefit (risk ratio for death 0.47).' }); }
    else if (i.dist === 'upper') { lvrs = true; lines.push({ option: 'LVRS', tone: 'ok', text: 'Upper-lobe-predominant emphysema with high exercise capacity: NETT showed functional gain without a survival benefit.' }); }
    else if (!i.lowExercise) lines.push({ option: 'LVRS', tone: 'stop', text: 'Non-upper-lobe emphysema with high exercise capacity: NETT mortality was higher with surgery (risk ratio 2.06). Avoid LVRS.' });
    else lines.push({ option: 'LVRS', tone: 'warn', text: 'Non-upper-lobe emphysema with low exercise capacity: NETT found no survival benefit, so surgery is a weak option.' });

    const valveFev1 = fev1 >= 15 && fev1 <= 45;
    if (!valveFev1) lines.push({ option: 'Valves', tone: 'warn', text: `FEV1 ${fev1}% is outside the 15-45% predicted range used in LIBERATE.` });
    else if (i.cv === 'positive') lines.push({ option: 'Valves', tone: 'stop', text: 'Collateral ventilation present (incomplete fissure or Chartis positive): the target lobe will not collapse, so valves are not indicated.' });
    else if (i.cv === 'unknown') lines.push({ option: 'Valves', tone: 'info', text: 'Assess collateral ventilation first: fissure integrity on CT, then Chartis measurement at bronchoscopy.' });
    else if (rv < 175) lines.push({ option: 'Valves', tone: 'warn', text: `RV ${rv}% predicted: LIBERATE enrolled patients with marked hyperinflation (RV about 175% predicted or more).` });
    else { valves = true; lines.push({ option: 'Valves', tone: 'ok', text: `Severe hyperinflation, FEV1 ${fev1}%, no collateral ventilation in the target lobe: endobronchial valve candidate.${highRisk ? ' Valves stay an option where surgery is too risky.' : ''} Pneumothorax followed Zephyr placement in 26.6% in LIBERATE.` }); }
  }
  const referBode = bodeScore >= 5;
  const transplant = referBode || fev1 < 25 || paco2 > 50;
  const listBode = bodeScore >= 7;
  if (transplant) {
    const why = [referBode ? `BODE ${bodeScore} (>= 5)` : '', fev1 < 25 ? `FEV1 ${fev1}% (< 25%)` : '', paco2 > 50 ? `PaCO2 ${paco2} mmHg (> 50)` : ''].filter(Boolean).join('; ');
    lines.push({ option: 'Transplant referral', tone: listBode ? 'stop' : 'warn', text: `ISHLT 2021 referral criteria met: ${why}.${listBode ? ' BODE >= 7 is also a listing criterion.' : ''} Refer now; volume reduction can be decided in parallel.` });
  } else {
    lines.push({ option: 'Transplant referral', tone: 'info', text: `No ISHLT referral trigger yet (BODE ${bodeScore}, FEV1 ${fev1}%, PaCO2 ${paco2} mmHg).` });
  }
  return { lines, lvrs, valves, transplant };
}

/* ───────────── EAGLES continuous abstinence, weeks 9-12 (varenicline label, Table 17) */
export const EAGLES_CAR: { arm: string; nonPsych: number; psych: number }[] = [
  { arm: 'Varenicline', nonPsych: 38, psych: 29 },
  { arm: 'Bupropion SR', nonPsych: 26, psych: 19 },
  { arm: 'Nicotine patch', nonPsych: 26, psych: 20 },
  { arm: 'Placebo', nonPsych: 14, psych: 11 },
];

export const TESTS: SelfTest[] = [
  ['copd2 BODE BMI 20, FEV1 40%, mMRC 3, 6MWD 200 m = 7', bode(20, 40, 3, 200).total, 7, 0],
  ['copd2 BODE BMI 25, FEV1 70%, mMRC 1, 6MWD 400 m = 0', bode(25, 70, 1, 400).total, 0, 0],
  ['copd2 BODE band edges BMI 21, FEV1 50%, mMRC 2, 6MWD 350 = 3', bode(21, 50, 2, 350).total, 3, 0],
  ['copd2 BODE worst case = 10', bode(18, 30, 4, 100).total, 10, 0],
  ['copd2 pH HCO3 24 PaCO2 40 = 7.401', phFromHH(24, 40), 7.401, 0.002],
  ['copd2 pH HCO3 30 PaCO2 60 = 7.322', phFromHH(30, 60), 7.322, 0.002],
  ['copd2 Rome 3 of 5 without ABG = moderate (2)', romeSeverity({ vas: 6, rr: 26, hr: 100, sao2: 95, sao2Drop: 0, crp: 5 }).code, 2, 0],
  ['copd2 Rome PaCO2 55 pH 7.30 = severe (3)', romeSeverity({ vas: 6, rr: 26, hr: 100, sao2: 95, sao2Drop: 0, crp: 5, abg: { pao2: 62, paco2: 55, ph: 7.3 } }).code, 3, 0],
  ['copd2 Rome 2 of 5 = mild (1)', romeSeverity({ vas: 6, rr: 20, hr: 100, sao2: 95, sao2Drop: 0, crp: 5 }).code, 1, 0],
  ['copd2 LTOT SpO2 88% stable = qualifies (2)', ltotAssess({ measure: 'spo2', value: 88, rightHeartStrain: false, exertionNadir: 85, weeksSinceExac: 12 }).code, 2, 0],
  ['copd2 LTOT PaO2 57 with edema = qualifies (2)', ltotAssess({ measure: 'pao2', value: 57, rightHeartStrain: true, exertionNadir: 85, weeksSinceExac: 12 }).code, 2, 0],
  ['copd2 LTOT SpO2 91% = does not (0)', ltotAssess({ measure: 'spo2', value: 91, rightHeartStrain: false, exertionNadir: 86, weeksSinceExac: 12 }).code, 0, 0],
  ['copd2 NIV zone pH 7.30 PaCO2 60 = NIV (2)', nivZone(7.3, 60).code, 2, 0],
  ['copd2 NIV zone pH 7.38 PaCO2 58 = compensated (1)', nivZone(7.38, 58).code, 1, 0],
];
