// COPD diagnosis, assessment and treatment logic (GOLD 2026/2027). Pure functions, no React.
import type { SelfTest } from './types';

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/* ───────────── Spirometry: confirmation and GOLD grade */
export type GoldGrade = 1 | 2 | 3 | 4;

/** GOLD grade from post-bronchodilator FEV1 % predicted (only meaningful once FEV1/FVC < 0.70). */
export function goldGrade(fev1Pct: number): GoldGrade {
  const f = clamp(fev1Pct, 0, 200);
  if (f >= 80) return 1;
  if (f >= 50) return 2;
  if (f >= 30) return 3;
  return 4;
}

export const GRADE_INFO: Record<GoldGrade, { name: string; range: string; hue: number }> = {
  1: { name: 'Mild', range: 'FEV1 ≥80%', hue: 140 },
  2: { name: 'Moderate', range: '50-79%', hue: 50 },
  3: { name: 'Severe', range: '30-49%', hue: 25 },
  4: { name: 'Very severe', range: '<30%', hue: 0 },
};

export interface SpiroResult {
  obstructed: boolean;
  /** single test with ratio 0.60-0.80: GOLD asks for a repeat on a separate occasion */
  repeat: boolean;
  grade: GoldGrade | null;
  prism: boolean;
}

/** Post-BD FEV1/FVC (fraction) and FEV1 % predicted → GOLD interpretation. */
export function interpretSpiro(ratio: number, fev1Pct: number, repeated = false): SpiroResult {
  const r = clamp(ratio, 0.2, 1);
  const f = clamp(fev1Pct, 5, 200);
  const obstructed = r < 0.7;
  const repeat = !repeated && r >= 0.6 && r <= 0.8;
  return { obstructed, repeat, grade: obstructed ? goldGrade(f) : null, prism: !obstructed && f < 80 };
}

/* ───────────── CAT (COPD Assessment Test, also issued as the CAAT) */
export const CAT_ITEMS: { topic: string; lo: string; hi: string }[] = [
  { topic: 'Cough', lo: 'I never cough', hi: 'I cough all the time' },
  { topic: 'Phlegm', lo: 'I have no phlegm (mucus) in my chest at all', hi: 'My chest is full of phlegm (mucus)' },
  { topic: 'Chest tightness', lo: 'My chest does not feel tight at all', hi: 'My chest feels very tight' },
  { topic: 'Hill or stairs', lo: 'When I walk up a hill or one flight of stairs I am not breathless', hi: 'When I walk up a hill or one flight of stairs I am very breathless' },
  { topic: 'Activities at home', lo: 'I am not limited doing any activities at home', hi: 'I am very limited doing activities at home' },
  { topic: 'Confidence leaving home', lo: 'I am confident leaving my home despite my lung condition', hi: 'I am not at all confident leaving my home because of my lung condition' },
  { topic: 'Sleep', lo: 'I sleep soundly', hi: "I don't sleep soundly because of my lung condition" },
  { topic: 'Energy', lo: 'I have lots of energy', hi: 'I have no energy at all' },
];

export function catTotal(items: number[]): number {
  return items.slice(0, 8).reduce((s, v) => s + Math.round(clamp(v, 0, 5)), 0);
}

/** Impact band from the CAT user guide. */
export function catBand(total: number): { band: 'Low' | 'Medium' | 'High' | 'Very high'; tone: 'ok' | 'warn' | 'stop' } {
  const t = clamp(total, 0, 40);
  if (t < 10) return { band: 'Low', tone: 'ok' };
  if (t <= 20) return { band: 'Medium', tone: 'warn' };
  if (t <= 30) return { band: 'High', tone: 'stop' };
  return { band: 'Very high', tone: 'stop' };
}

/* ───────────── mMRC */
export const MMRC: { grade: number; text: string }[] = [
  { grade: 0, text: 'Breathless only with strenuous exercise.' },
  { grade: 1, text: 'Breathless when hurrying on level ground or walking up a slight incline.' },
  { grade: 2, text: 'Walks slower than people of the same age on level ground, or has to stop for breath when walking at own pace on level ground.' },
  { grade: 3, text: 'Stops for breath after walking about 100 m or after a few minutes on level ground.' },
  { grade: 4, text: 'Too breathless to leave the house, or breathless when dressing or undressing.' },
];

/* ───────────── ABE groups */
export type Group = 'A' | 'B' | 'E';
export interface AbeInput { moderate: number; hospitalized: boolean; useCat: boolean; mmrc: number; cat: number }
export interface AbeResult { group: Group; reason: string; highSymptoms: boolean; legacyGroup: Group }

/**
 * GOLD ABE tool as revised in 2026 and kept in 2027: ≥1 moderate or severe (hospitalized) exacerbation in the
 * previous 12 months → E; otherwise mMRC ≥2 or CAT ≥10 → B; else A.
 * legacyGroup applies the 2023-2025 rule (≥2 moderate or ≥1 hospitalization) for comparison.
 */
export function abeGroup(i: AbeInput): AbeResult {
  const mod = Math.round(clamp(i.moderate, 0, 20));
  const cat = Math.round(clamp(i.cat, 0, 40));
  const mmrc = Math.round(clamp(i.mmrc, 0, 4));
  const symHigh = i.useCat ? cat >= 10 : mmrc >= 2;
  const symText = i.useCat ? `CAT ${cat} ${symHigh ? '≥' : '<'} 10` : `mMRC ${mmrc} ${symHigh ? '≥' : '<'} 2`;
  const legacyGroup: Group = mod >= 2 || i.hospitalized ? 'E' : symHigh ? 'B' : 'A';
  if (i.hospitalized) return { group: 'E', reason: 'An exacerbation that led to hospital admission in the past 12 months puts the patient in E, whatever the symptoms.', highSymptoms: symHigh, legacyGroup };
  if (mod >= 1) return { group: 'E', reason: `${mod} moderate exacerbation${mod > 1 ? 's' : ''} in the past 12 months: since GOLD 2026, one moderate exacerbation is enough for group E, and symptoms no longer matter.`, highSymptoms: symHigh, legacyGroup };
  if (symHigh) return { group: 'B', reason: `No exacerbations, but ${symText}: high symptom burden, so group B.`, highSymptoms: true, legacyGroup };
  return { group: 'A', reason: `No exacerbations and ${symText}: low symptom burden, so group A.`, highSymptoms: false, legacyGroup };
}

/* ───────────── Initial pharmacologic treatment (GOLD 2027) */
export function initialTx(g: Group, eos: number): { main: string; detail: string[] } {
  const e = clamp(eos, 0, 3000);
  if (g === 'A') return { main: 'LAMA', detail: ['GOLD 2027 changed group A: start a long-acting muscarinic antagonist.', 'A short-acting bronchodilator is the fallback only where a LAMA is unavailable or unaffordable.', 'Reassess: continue if it helps.'] };
  if (g === 'B') return { main: 'LABA + LAMA', detail: ['Dual long-acting bronchodilation is the default for group B.', 'One combination inhaler is simpler than two devices.', 'Assess for pulmonary rehabilitation at diagnosis.'] };
  return e >= 300
    ? { main: 'LABA + LAMA + ICS', detail: [`Blood eosinophils ${Math.round(e)} cells/µL (≥300): consider starting triple therapy.`, 'LABA + LAMA remains the base; the ICS is added for the eosinophilic exacerbator.', 'Pulmonary rehabilitation belongs in the plan.'] }
    : { main: 'LABA + LAMA', detail: [`Blood eosinophils ${Math.round(e)} cells/µL (<300): start dual bronchodilation.`, 'If exacerbations recur and eosinophils are ≥100 cells/µL, escalate to triple.', 'Pulmonary rehabilitation belongs in the plan.'] };
}

/* ───────────── Follow-up algorithm */
export type Therapy = 'none' | 'lama' | 'laba' | 'laba_lama' | 'laba_ics' | 'triple';
export interface FollowInput {
  current: Therapy;
  problem: 'dyspnea' | 'exac';
  eos: number;
  chronicBronchitis: boolean;
  fev1Pct: number;
  smoker: 'current' | 'former' | 'never';
  pneumonia: boolean;
}
export interface Step { title: string; why: string; kind: 'escalate' | 'add' | 'switch' | 'review' | 'deescalate' }
export interface FollowResult { headline: string; steps: Step[] }

const hasIcs = (t: Therapy) => t === 'laba_ics' || t === 'triple';

export function followUp(i: FollowInput): FollowResult {
  const eos = Math.round(clamp(i.eos, 0, 3000));
  const fev1 = Math.round(clamp(i.fev1Pct, 5, 150));
  const steps: Step[] = [];
  if (i.current === 'none') {
    return { headline: 'Not on maintenance therapy: start by ABE group', steps: [{ title: 'Assign the ABE group, then use the initial-treatment figure', why: 'The follow-up algorithm applies only to patients already on maintenance therapy.', kind: 'review' }] };
  }
  steps.push({ title: 'Review first: inhaler technique, adherence, smoking, non-drug care, comorbidities', why: 'GOLD reviews before it adjusts; persistent dyspnea prompts a check of inhaler choice and technique.', kind: 'review' });
  if (hasIcs(i.current) && i.pneumonia) {
    steps.push({
      title: 'Consider de-escalating the ICS',
      why: eos >= 300 ? `Pneumonia on ICS argues for de-escalation, but with eosinophils ${eos} cells/µL (≥300) withdrawal is more likely to be followed by exacerbations: weigh both.` : 'Pneumonia or other considerable ICS side effects are the GOLD reason to de-escalate the ICS.',
      kind: 'deescalate',
    });
  }
  const done = (): FollowResult => {
    const first = steps.find((s) => s.kind !== 'review' && s.kind !== 'deescalate') ?? steps[steps.length - 1];
    return { headline: first.title, steps };
  };
  if (i.problem === 'dyspnea') {
    if (i.current === 'lama' || i.current === 'laba') steps.push({ title: 'Escalate to LABA + LAMA', why: 'Dyspnea on one long-acting bronchodilator: dual bronchodilation is the next step.', kind: 'escalate' });
    else if (i.current === 'laba_ics') steps.push(eos >= 100
      ? { title: 'Add a LAMA (LABA + LAMA + ICS)', why: `On LABA + ICS with dyspnea and eosinophils ${eos} cells/µL (≥100): escalate to triple.`, kind: 'escalate' }
      : { title: 'Switch to LABA + LAMA', why: `Eosinophils ${eos} cells/µL (<100) and no exacerbations: the ICS adds little, and LABA + ICS is no longer encouraged in COPD.`, kind: 'switch' });
    else {
      steps.push({ title: 'Consider another device or molecule; look for other causes of dyspnea', why: 'On full inhaled bronchodilation, more of the same does not help; heart failure, anemia, deconditioning and anxiety are common.', kind: 'switch' });
      steps.push({ title: 'Pulmonary rehabilitation', why: 'Non-pharmacologic care is foundational and treats dyspnea directly.', kind: 'add' });
      steps.push({ title: 'Consider ensifentrine (nebulized PDE3/4 inhibitor, 3 mg twice daily)', why: 'GOLD lists ensifentrine as an add-on for persistent symptoms; FDA-approved for COPD maintenance in June 2024.', kind: 'add' });
    }
    return done();
  }
  // Exacerbation track: ≥1 moderate or severe exacerbation on current treatment
  if (i.current === 'lama' || i.current === 'laba') {
    steps.push(eos >= 300
      ? { title: 'Escalate to LABA + LAMA + ICS', why: `Exacerbating on one bronchodilator with eosinophils ${eos} cells/µL (≥300).`, kind: 'escalate' }
      : { title: 'Escalate to LABA + LAMA', why: `Exacerbating on one bronchodilator with eosinophils ${eos} cells/µL (<300).`, kind: 'escalate' });
    return done();
  }
  const nonIcs = () => {
    if (fev1 < 50 && i.chronicBronchitis) steps.push({ title: 'Add roflumilast 500 µg once daily (250 µg for the first 4 weeks)', why: `FEV1 ${fev1}% (<50%) with chronic bronchitis: the roflumilast criteria are met.`, kind: 'add' });
    if (i.smoker === 'current') steps.push({ title: 'Treat tobacco dependence: azithromycin works less well in current smokers', why: 'GOLD prefers azithromycin in former smokers.', kind: 'review' });
    else steps.push({ title: 'Consider azithromycin 250 mg daily', why: `${i.smoker === 'former' ? 'Former smoker' : 'Does not smoke'}: GOLD prefers azithromycin in people who do not smoke. Check QTc and hearing first.`, kind: 'add' });
    if (!(fev1 < 50 && i.chronicBronchitis)) steps.push({ title: 'Roflumilast not indicated', why: `Needs FEV1 <50% and chronic bronchitis (here FEV1 ${fev1}%, chronic bronchitis ${i.chronicBronchitis ? 'yes' : 'no'}).`, kind: 'review' });
  };
  if (i.current === 'laba_lama') {
    if (eos >= 100) steps.push({ title: 'Escalate to LABA + LAMA + ICS', why: `Exacerbating on dual bronchodilation with eosinophils ${eos} cells/µL (≥100).`, kind: 'escalate' });
    else nonIcs();
  } else if (i.current === 'laba_ics') {
    if (eos >= 100) steps.push({ title: 'Escalate to LABA + LAMA + ICS', why: `Exacerbating on LABA + ICS with eosinophils ${eos} cells/µL (≥100): add the LAMA.`, kind: 'escalate' });
    else { steps.push({ title: 'Switch to LABA + LAMA', why: `Eosinophils ${eos} cells/µL (<100): the ICS is unlikely to help; switch, then use the non-ICS add-ons.`, kind: 'switch' }); nonIcs(); }
  } else {
    if (eos >= 300 && i.chronicBronchitis) steps.push({ title: 'Add dupilumab 300 mg SC every 2 weeks', why: `On triple with eosinophils ${eos} cells/µL (≥300) and chronic bronchitis: the BOREAS/NOTUS population.`, kind: 'add' });
    if (eos >= 300) steps.push({ title: `${i.chronicBronchitis ? 'Or add' : 'Add'} mepolizumab 100 mg SC every 4 weeks`, why: `On triple with eosinophils ${eos} cells/µL (≥300), with or without chronic bronchitis: the MATINEE population.`, kind: 'add' });
    if (eos < 300) steps.push({ title: 'Biologics not indicated', why: `Dupilumab and mepolizumab need eosinophils ≥300 cells/µL (here ${eos}).`, kind: 'review' });
    nonIcs();
  }
  return done();
}

/* ───────────── ICS effect by blood eosinophils (schematic continuum after the GOLD figure) */
/** Relative ICS effect on exacerbations, 0-1, schematic: little below 100, steep rise, strong ≥300. */
export function icsEffect(eos: number): number {
  const e = clamp(eos, 0, 1000);
  return 1 / (1 + Math.exp(-(e - 200) / 55));
}
export function eosZone(eos: number): { zone: '<100' | '100-299' | '≥300'; text: string; tone: 'stop' | 'warn' | 'ok' } {
  const e = clamp(eos, 0, 3000);
  if (e < 100) return { zone: '<100', text: 'Little or no ICS effect expected', tone: 'stop' };
  if (e < 300) return { zone: '100-299', text: 'Intermediate: ICS may help a patient who exacerbates', tone: 'warn' };
  return { zone: '≥300', text: 'Strong likelihood of ICS benefit', tone: 'ok' };
}

/* ───────────── Self-tests (hand-worked) */
const sp1 = interpretSpiro(0.65, 55);
const sp2 = interpretSpiro(0.78, 72);
const fu1 = followUp({ current: 'laba_lama', problem: 'exac', eos: 80, chronicBronchitis: true, fev1Pct: 40, smoker: 'former', pneumonia: false });
const fu2 = followUp({ current: 'triple', problem: 'exac', eos: 350, chronicBronchitis: true, fev1Pct: 45, smoker: 'former', pneumonia: false });
const fu3 = followUp({ current: 'laba_lama', problem: 'exac', eos: 150, chronicBronchitis: false, fev1Pct: 60, smoker: 'never', pneumonia: false });

export const TESTS: SelfTest[] = [
  ['copd: GOLD grade at FEV1 55% = 2', goldGrade(55), 2, 0],
  ['copd: GOLD grade at FEV1 50% = 2 (boundary)', goldGrade(50), 2, 0],
  ['copd: GOLD grade at FEV1 29.9% = 4', goldGrade(29.9), 4, 0],
  ['copd: ratio 0.65, FEV1 55% → obstructed grade 2', sp1.obstructed && sp1.grade === 2 ? 1 : 0, 1, 0],
  ['copd: ratio 0.65 single test → repeat advised (0.60-0.80)', sp1.repeat ? 1 : 0, 1, 0],
  ['copd: ratio 0.78, FEV1 72% → PRISm', sp2.prism ? 1 : 0, 1, 0],
  ['copd: CAT 3+2+1+4+3+2+1+2 = 18', catTotal([3, 2, 1, 4, 3, 2, 1, 2]), 18, 0],
  ['copd: CAT items clamp to 0-5 (all 6) = 40', catTotal([6, 6, 6, 6, 6, 6, 6, 6]), 40, 0],
  ['copd: 1 moderate exacerbation, CAT 6 → E (2026 rule)', abeGroup({ moderate: 1, hospitalized: false, useCat: true, mmrc: 0, cat: 6 }).group === 'E' ? 1 : 0, 1, 0],
  ['copd: same patient under 2023-2025 rule → A', abeGroup({ moderate: 1, hospitalized: false, useCat: true, mmrc: 0, cat: 6 }).legacyGroup === 'A' ? 1 : 0, 1, 0],
  ['copd: no exacerbation, mMRC 2 → B', abeGroup({ moderate: 0, hospitalized: false, useCat: false, mmrc: 2, cat: 0 }).group === 'B' ? 1 : 0, 1, 0],
  ['copd: ICS effect midpoint at 200 cells/µL = 0.5', icsEffect(200), 0.5, 1e-9],
  ['copd: dual BD, eos 80, FEV1 40%, CB → roflumilast fires', fu1.steps.some((s) => s.title.startsWith('Add roflumilast')) ? 1 : 0, 1, 0],
  ['copd: triple, eos 350, CB → dupilumab is the first action', fu2.headline.startsWith('Add dupilumab') ? 1 : 0, 1, 0],
  ['copd: dual BD, eos 150, exacerbating → escalate to triple', fu3.headline === 'Escalate to LABA + LAMA + ICS' ? 1 : 0, 1, 0],
];
