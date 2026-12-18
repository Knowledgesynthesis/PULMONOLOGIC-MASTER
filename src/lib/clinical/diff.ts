import type { SelfTest } from './types';

/* ═════════════ Bronchiectasis Severity Index (Chalmers, AJRCCM 2014, Table 3) */

export interface BsiInput {
  age: number; // years
  bmi: number; // kg/m2
  fev1Pct: number; // % predicted
  admitted: boolean; // hospital admission in the prior 2 years
  exacerbations: number; // in the prior 12 months
  mrc: 1 | 2 | 3 | 4 | 5; // MRC dyspnoea grade
  pseudomonas: boolean; // chronic P. aeruginosa colonisation
  otherPpm: boolean; // chronic colonisation with other potentially pathogenic organisms
  radiology: boolean; // >=3 lobes involved or cystic bronchiectasis
}

export interface BsiItem { key: string; label: string; detail: string; points: number }

export function bsiItems(x: BsiInput): BsiItem[] {
  const age = x.age >= 80 ? 6 : x.age >= 70 ? 4 : x.age >= 50 ? 2 : 0;
  const bmi = x.bmi < 18.5 ? 2 : 0;
  const fev = x.fev1Pct < 30 ? 3 : x.fev1Pct < 50 ? 2 : x.fev1Pct <= 80 ? 1 : 0;
  const mrc = x.mrc === 5 ? 3 : x.mrc === 4 ? 2 : 0;
  return [
    { key: 'age', label: 'Age', detail: `${x.age} y (<50: 0, 50-69: 2, 70-79: 4, ≥80: 6)`, points: age },
    { key: 'bmi', label: 'BMI', detail: `${x.bmi} kg/m² (<18.5: 2)`, points: bmi },
    { key: 'fev1', label: 'FEV1 % predicted', detail: `${x.fev1Pct}% (>80: 0, 50-80: 1, 30-49: 2, <30: 3)`, points: fev },
    { key: 'adm', label: 'Hospital admission, prior 2 y', detail: x.admitted ? 'yes (5)' : 'no (0)', points: x.admitted ? 5 : 0 },
    { key: 'exac', label: 'Exacerbations, prior 12 mo', detail: `${x.exacerbations} (≥3: 2)`, points: x.exacerbations >= 3 ? 2 : 0 },
    { key: 'mrc', label: 'MRC dyspnoea', detail: `grade ${x.mrc} (1-3: 0, 4: 2, 5: 3)`, points: mrc },
    { key: 'pa', label: 'P. aeruginosa colonisation', detail: x.pseudomonas ? 'yes (3)' : 'no (0)', points: x.pseudomonas ? 3 : 0 },
    { key: 'ppm', label: 'Other organism colonisation', detail: x.otherPpm ? 'yes (1)' : 'no (0)', points: x.otherPpm ? 1 : 0 },
    { key: 'rad', label: '≥3 lobes or cystic on CT', detail: x.radiology ? 'yes (1)' : 'no (0)', points: x.radiology ? 1 : 0 },
  ];
}

export type BsiBand = 'low' | 'intermediate' | 'high';
/** Outcome ranges across the derivation and validation cohorts, as given on the authors' Dundee severity page. */
export const BSI_BANDS: Record<BsiBand, { range: string; label: string; mort1: string; hosp1: string; mort4: string; hosp4: string }> = {
  low: { range: '0-4', label: 'Mild (low risk)', mort1: '0-2.8%', hosp1: '0-3.4%', mort4: '0-5.3%', hosp4: '0-9.2%' },
  intermediate: { range: '5-8', label: 'Moderate (intermediate risk)', mort1: '0.8-4.8%', hosp1: '1.0-7.2%', mort4: '4-11.3%', hosp4: '9.9-19.4%' },
  high: { range: '≥9', label: 'Severe (high risk)', mort1: '7.6-10.5%', hosp1: '16.7-52.6%', mort4: '9.9-29.2%', hosp4: '41.2-80.4%' },
};

export function bsi(x: BsiInput) {
  const items = bsiItems(x);
  const total = items.reduce((s, i) => s + i.points, 0);
  const band: BsiBand = total >= 9 ? 'high' : total >= 5 ? 'intermediate' : 'low';
  return { items, total, band, max: 26 };
}

/* ═════════════ Obesity and lung volumes (illustrative model anchored to Jones & Nzekwu, Chest 2006) */

/** Lean reference (BMI 20) adult volumes in litres used for the box diagram. */
export const LEAN = { rv: 1.6, erv: 1.4, ic: 2.9 } as const;
/** ERV falls exponentially: 47% of the BMI-20 value at BMI 30 (Jones & Nzekwu abstract). */
export const ERV_K = -Math.log(0.47) / 10;

export function obesityVolumes(bmiIn: number) {
  const bmi = Math.min(70, Math.max(15, Number.isFinite(bmiIn) ? bmiIn : 20));
  const d = bmi - 20;
  const ervRatio = Math.exp(-ERV_K * d); // >1 below BMI 20
  const erv = LEAN.erv * ervRatio;
  const rv = LEAN.rv; // little effect on RV (Dixon & Peters 2018)
  const frc = rv + erv;
  const tlc0 = LEAN.rv + LEAN.erv + LEAN.ic;
  // TLC: small linear fall; group means stay near the normal range. Modeled 0.5% per BMI unit above 20.
  const tlc = tlc0 * (1 - 0.005 * Math.max(0, d));
  const ic = tlc - frc;
  const frc0 = LEAN.rv + LEAN.erv;
  return { bmi, erv, rv, frc, tlc, ic, ervRatio, frcRatio: frc / frc0, tlcRatio: tlc / tlc0, tlc0, frc0 };
}

/* ═════════════ Neuromuscular bedside monitoring */

export interface NmInput { weightKg: number; fvcMl: number; fvcPct: number; mip: number; mep: number; uprightL: number; supineL: number; symptoms: boolean; paco2: number }
export interface NmCheck { key: string; label: string; value: string; threshold: string; met: boolean; meaning: string; src: string }

export const supineDropPct = (upright: number, supine: number) => (upright > 0 ? Math.max(0, ((upright - supine) / upright) * 100) : 0);
export const fvcPerKg = (fvcMl: number, kg: number) => (kg > 0 ? fvcMl / kg : 0);

export function nmChecks(x: NmInput): NmCheck[] {
  const perKg = fvcPerKg(x.fvcMl, x.weightKg);
  const drop = supineDropPct(x.uprightL, x.supineL);
  const mip = Math.abs(x.mip);
  return [
    { key: 'fvckg', label: 'FVC per kg', value: `${perKg.toFixed(1)} mL/kg`, threshold: '< 20 mL/kg', met: perKg < 20, meaning: 'Linked to progression to mechanical ventilation in severe GBS', src: 'df-lawn' },
    { key: 'mip30', label: 'MIP (magnitude)', value: `${mip} cmH₂O`, threshold: '< 30 cmH₂O', met: mip < 30, meaning: 'Linked to progression to mechanical ventilation in severe GBS', src: 'df-lawn' },
    { key: 'mep40', label: 'MEP', value: `${x.mep} cmH₂O`, threshold: '< 40 cmH₂O', met: x.mep < 40, meaning: 'Weak cough; linked to ventilation in GBS; also a CHEST 2023 NIV criterion', src: 'df-lawn' },
    { key: 'supine15', label: 'Upright-to-supine VC fall', value: `${drop.toFixed(0)}%`, threshold: '≥ 15%', met: drop >= 15, meaning: 'Past the ERS lower limit of normal; a fall of 15% or more is strongly linked to bilateral diaphragm dysfunction', src: 'df-laveneziana' },
    { key: 'fvc50', label: 'FVC % predicted', value: `${x.fvcPct}%`, threshold: '< 50% (or < 80% with symptoms)', met: x.fvcPct < 50 || (x.symptoms && x.fvcPct < 80), meaning: 'CHEST 2023 remark supporting NIV in neuromuscular disease', src: 'df-chestnmd' },
    { key: 'mip60', label: 'MIP (magnitude)', value: `${mip} cmH₂O`, threshold: '< 60 cmH₂O', met: mip < 60, meaning: 'CHEST 2023 Figure 1 PFT criterion for NIV', src: 'df-chestnmd' },
    { key: 'co2', label: 'Awake PaCO₂', value: `${x.paco2} mmHg`, threshold: '> 45 mmHg', met: x.paco2 > 45, meaning: 'Hypercapnia supports NIV (CHEST 2023; CMS coverage uses ≥ 45)', src: 'df-chestnmd' },
  ];
}

export function nmSummary(x: NmInput) {
  const c = nmChecks(x);
  const by = Object.fromEntries(c.map((k) => [k.key, k.met])) as Record<string, boolean>;
  const gbsCount = ['fvckg', 'mip30', 'mep40'].filter((k) => by[k]).length;
  const nivCount = ['fvc50', 'mip60', 'mep40', 'co2'].filter((k) => by[k]).length;
  return { checks: c, gbsCount, nivCount };
}

/* ═════════════ Restriction classifier (walker logic) */

export type RestrictClass = 0 | 1 | 2 | 3; // 0 not restriction, 1 intrinsic (parenchymal), 2 extrinsic, 3 indeterminate
/** TLC below LLN defines restriction; supra-normal KCO points extraparenchymal, normal or low KCO with VA near TLC points parenchymal. */
export function classifyRestriction(tlcBelowLln: boolean, kco: 'high' | 'normal' | 'low' | 'unknown'): RestrictClass {
  if (!tlcBelowLln) return 0;
  if (kco === 'high') return 2;
  if (kco === 'low' || kco === 'normal') return 1;
  return 3;
}

/* ═════════════ Dyspnea / wheeze differential engine (deterministic rule table) */

export type Spiro = 'normal' | 'obstructive' | 'lowfvc' | 'mixed';
export type Loop = 'normal' | 'concave' | 'flatInsp' | 'flatExp' | 'flatBoth';
export type Dlco = 'notdone' | 'normal' | 'high' | 'lowLowK' | 'lowHighK';
export type Ct = 'notdone' | 'normal' | 'emphysema' | 'bronchiectasis' | 'ham' | 'uip' | 'mosaic' | 'hpNodules' | 'perilymph' | 'airway' | 'smallVol';
export type Eos = 'unknown' | 'normal' | 'mid' | 'high';
export type Hx = 'none' | 'smoker' | 'atopy' | 'youngFixed' | 'exertThroat' | 'orthopnea' | 'sputum' | 'transplant' | 'exposure' | 'polypsNeuro' | 'weakness' | 'obesity' | 'sighing' | 'intubation';

export interface DxInput { spiro: Spiro; loop: Loop; dlco: Dlco; ct: Ct; eos: Eos; hx: Hx }

interface Rule { f: keyof DxInput; v: string; w: number; why: string }
interface DxDef { id: string; name: string; next: string; rules: Rule[] }

export const DX: DxDef[] = [
  { id: 'asthma', name: 'Asthma', next: 'Bronchodilator responsiveness, PEF variability or bronchial challenge; FeNO', rules: [
    { f: 'spiro', v: 'obstructive', w: 2, why: 'Airflow obstruction' }, { f: 'spiro', v: 'normal', w: 1, why: 'Spirometry can be normal between attacks' },
    { f: 'loop', v: 'concave', w: 1, why: 'Scooped expiratory limb' }, { f: 'dlco', v: 'normal', w: 1, why: 'DLCO normal' }, { f: 'dlco', v: 'high', w: 2, why: 'DLCO normal or high in asthma' },
    { f: 'eos', v: 'mid', w: 2, why: 'Blood eosinophilia, type 2 signal' }, { f: 'hx', v: 'atopy', w: 3, why: 'Childhood onset with atopy' }, { f: 'ct', v: 'normal', w: 1, why: 'No emphysema or bronchiectasis' },
    { f: 'dlco', v: 'lowLowK', w: -2, why: 'Low KCO argues against pure asthma' }, { f: 'ct', v: 'emphysema', w: -1, why: 'Emphysema points to COPD' } ] },
  { id: 'copd', name: 'COPD with emphysema', next: 'Post-bronchodilator FEV1/FVC; CT; alpha-1 antitrypsin level once', rules: [
    { f: 'spiro', v: 'obstructive', w: 2, why: 'Airflow obstruction' }, { f: 'spiro', v: 'mixed', w: 1, why: 'Hyperinflation can lower FVC' }, { f: 'loop', v: 'concave', w: 2, why: 'Scooped expiratory limb' },
    { f: 'dlco', v: 'lowLowK', w: 3, why: 'Low DLCO with low KCO: alveolar-capillary loss' }, { f: 'ct', v: 'emphysema', w: 3, why: 'Emphysema on CT' }, { f: 'hx', v: 'smoker', w: 3, why: 'Heavy smoking, later onset' },
    { f: 'dlco', v: 'high', w: -2, why: 'High DLCO argues against emphysema' } ] },
  { id: 'aatd', name: 'Alpha-1 antitrypsin deficiency', next: 'Serum AAT level and genotype; test anyone with fixed obstruction', rules: [
    { f: 'spiro', v: 'obstructive', w: 1, why: 'Fixed obstruction' }, { f: 'hx', v: 'youngFixed', w: 4, why: 'Obstruction out of proportion to age and smoking' }, { f: 'ct', v: 'emphysema', w: 2, why: 'Emphysema (often panlobular)' },
    { f: 'dlco', v: 'lowLowK', w: 1, why: 'Low DLCO (can be normal in AATD)' } ] },
  { id: 'bx', name: 'Bronchiectasis', next: 'HRCT (airway-artery ratio ≥ 1, no tapering); sputum culture incl. NTM; cause panel', rules: [
    { f: 'ct', v: 'bronchiectasis', w: 4, why: 'Dilated non-tapering airways on CT' }, { f: 'hx', v: 'sputum', w: 3, why: 'Daily sputum and recurrent infections' }, { f: 'spiro', v: 'obstructive', w: 1, why: 'Obstruction is common' },
    { f: 'spiro', v: 'normal', w: 1, why: 'Spirometry may be normal' } ] },
  { id: 'abpa', name: 'ABPA', next: 'A. fumigatus IgE, total IgE (≥ 500 IU/mL), A. fumigatus IgG, CT for high-attenuation mucus', rules: [
    { f: 'ct', v: 'ham', w: 5, why: 'High-attenuation mucus is pathognomonic' }, { f: 'ct', v: 'bronchiectasis', w: 1, why: 'Bronchiectasis and plugging' }, { f: 'eos', v: 'mid', w: 2, why: 'Eosinophils ≥ 500/µL is a criterion' },
    { f: 'eos', v: 'high', w: 2, why: 'Marked eosinophilia' }, { f: 'hx', v: 'atopy', w: 1, why: 'Asthma is the usual soil' }, { f: 'spiro', v: 'obstructive', w: 1, why: 'Asthma-like obstruction' } ] },
  { id: 'egpa', name: 'EGPA', next: 'ANCA, urinalysis, nerve conduction, tissue biopsy; ACR/EULAR 2022 score', rules: [
    { f: 'eos', v: 'high', w: 4, why: 'Eosinophils ≥ 1×10⁹/L (+5 in ACR/EULAR)' }, { f: 'hx', v: 'polypsNeuro', w: 4, why: 'Nasal polyps or mononeuritis' }, { f: 'spiro', v: 'obstructive', w: 2, why: 'Obstructive airway disease (+3)' },
    { f: 'eos', v: 'mid', w: 1, why: 'Eosinophilia' } ] },
  { id: 'ilo', name: 'Inducible laryngeal obstruction', next: 'Laryngoscopy during provocation (continuous laryngoscopy during exercise)', rules: [
    { f: 'hx', v: 'exertThroat', w: 4, why: 'Throat tightness, inspiratory noise, rapid resolution' }, { f: 'loop', v: 'flatInsp', w: 3, why: 'Flattened inspiratory limb (insensitive between attacks)' },
    { f: 'spiro', v: 'normal', w: 2, why: 'Normal spirometry between episodes' }, { f: 'ct', v: 'normal', w: 1, why: 'Normal lungs' } ] },
  { id: 'cao', name: 'Central airway obstruction', next: 'CT neck/chest with airway reconstruction, bronchoscopy', rules: [
    { f: 'loop', v: 'flatBoth', w: 4, why: 'Both limbs flattened: fixed obstruction' }, { f: 'loop', v: 'flatExp', w: 3, why: 'Expiratory plateau: variable intrathoracic' }, { f: 'loop', v: 'flatInsp', w: 1, why: 'Inspiratory plateau: variable extrathoracic' },
    { f: 'hx', v: 'intubation', w: 4, why: 'Prior intubation or tracheostomy: stenosis' }, { f: 'ct', v: 'airway', w: 4, why: 'Tracheal or main-bronchus lesion' } ] },
  { id: 'hf', name: 'Heart failure ("cardiac asthma")', next: 'NT-proBNP (upper normal 125 pg/mL non-acute), echocardiogram', rules: [
    { f: 'hx', v: 'orthopnea', w: 4, why: 'Orthopnea, PND, edema' }, { f: 'spiro', v: 'lowfvc', w: 1, why: 'Congestion lowers FVC' }, { f: 'spiro', v: 'obstructive', w: 1, why: 'Bronchial edema can obstruct' },
    { f: 'dlco', v: 'lowLowK', w: 1, why: 'Low DLCO in chronic HF' } ] },
  { id: 'ipf', name: 'Fibrotic ILD (IPF / UIP)', next: 'HRCT pattern, MDT review, serology; full PFT with DLCO; 6MWT', rules: [
    { f: 'ct', v: 'uip', w: 5, why: 'Subpleural basal reticulation / honeycombing' }, { f: 'spiro', v: 'lowfvc', w: 2, why: 'Low FVC with normal or high ratio' }, { f: 'dlco', v: 'lowLowK', w: 3, why: 'Low DLCO with low or normal KCO: parenchymal' },
    { f: 'hx', v: 'smoker', w: 1, why: 'Older ex-smoker' } ] },
  { id: 'hp', name: 'Hypersensitivity pneumonitis', next: 'Exposure questionnaire, serum IgG panel, BAL lymphocytes', rules: [
    { f: 'hx', v: 'exposure', w: 4, why: 'Bird, mold or other antigen exposure' }, { f: 'ct', v: 'hpNodules', w: 3, why: 'Ground glass, centrilobular nodules' }, { f: 'ct', v: 'mosaic', w: 2, why: 'Mosaic attenuation with air trapping' },
    { f: 'spiro', v: 'lowfvc', w: 1, why: 'Restriction' }, { f: 'spiro', v: 'mixed', w: 1, why: 'Restriction with small-airway obstruction' }, { f: 'dlco', v: 'lowLowK', w: 1, why: 'Low DLCO' } ] },
  { id: 'sarc', name: 'Sarcoidosis', next: 'Biopsy of accessible node (EBUS), calcium, ECG, eye exam', rules: [
    { f: 'ct', v: 'perilymph', w: 5, why: 'Perilymphatic nodules and hilar nodes' }, { f: 'spiro', v: 'lowfvc', w: 1, why: 'Restriction' }, { f: 'spiro', v: 'obstructive', w: 1, why: 'Airway sarcoid can obstruct' },
    { f: 'dlco', v: 'lowLowK', w: 1, why: 'Low DLCO' } ] },
  { id: 'bo', name: 'Bronchiolitis obliterans', next: 'Expiratory CT, full PFT (air trapping), transplant team', rules: [
    { f: 'hx', v: 'transplant', w: 5, why: 'After HSCT or lung transplant' }, { f: 'ct', v: 'mosaic', w: 3, why: 'Mosaic attenuation, expiratory air trapping' }, { f: 'spiro', v: 'obstructive', w: 2, why: 'Fixed obstruction' },
    { f: 'dlco', v: 'normal', w: 1, why: 'DLCO often preserved' } ] },
  { id: 'nm', name: 'Neuromuscular weakness', next: 'MIP, MEP, SNIP, upright and supine VC, PaCO₂', rules: [
    { f: 'hx', v: 'weakness', w: 4, why: 'Progressive limb or bulbar weakness, orthopnea' }, { f: 'spiro', v: 'lowfvc', w: 2, why: 'Low FVC' }, { f: 'dlco', v: 'lowHighK', w: 3, why: 'Low DLCO with high KCO: extraparenchymal' },
    { f: 'ct', v: 'smallVol', w: 2, why: 'Small lung volumes, raised hemidiaphragm' }, { f: 'ct', v: 'normal', w: 1, why: 'Normal parenchyma' } ] },
  { id: 'obes', name: 'Obesity effect', next: 'Lung volumes: ERV and FRC fall first; TLC usually preserved', rules: [
    { f: 'hx', v: 'obesity', w: 4, why: 'Raised BMI' }, { f: 'spiro', v: 'lowfvc', w: 1, why: 'FVC slightly reduced' }, { f: 'dlco', v: 'normal', w: 1, why: 'DLCO normal' }, { f: 'dlco', v: 'high', w: 1, why: 'DLCO may be high in severe obesity' },
    { f: 'dlco', v: 'lowHighK', w: 1, why: 'Extraparenchymal pattern' } ] },
  { id: 'pvd', name: 'Pulmonary vascular disease', next: 'Echocardiogram, CT pulmonary angiogram or V/Q scan', rules: [
    { f: 'dlco', v: 'lowLowK', w: 2, why: 'Low DLCO' }, { f: 'spiro', v: 'normal', w: 2, why: 'Isolated low DLCO with normal spirometry' }, { f: 'ct', v: 'normal', w: 2, why: 'Normal parenchyma' } ] },
  { id: 'dys', name: 'Dysfunctional breathing', next: 'Breathing-pattern assessment once organic causes are excluded', rules: [
    { f: 'hx', v: 'sighing', w: 4, why: 'Sighing, air hunger, tingling with normal tests' }, { f: 'spiro', v: 'normal', w: 2, why: 'Normal spirometry' }, { f: 'dlco', v: 'normal', w: 1, why: 'Normal DLCO' }, { f: 'ct', v: 'normal', w: 1, why: 'Normal CT' } ] },
];

export interface DxResult { id: string; name: string; score: number; reasons: string[]; against: string[]; next: string }

export function rankDifferential(x: DxInput, n = 5): DxResult[] {
  const out: DxResult[] = DX.map((d) => {
    let score = 0;
    const reasons: string[] = [];
    const against: string[] = [];
    for (const r of d.rules) {
      if (x[r.f] === r.v) { score += r.w; (r.w > 0 ? reasons : against).push(r.why); }
    }
    return { id: d.id, name: d.name, score, reasons, against, next: d.next };
  });
  return out.filter((r) => r.score > 0 && r.reasons.length > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, n);
}

/* ═════════════ Flow-volume loop shapes for ILO vs asthma (normalised, schematic) */

export type LoopMode = 'normal' | 'ilo' | 'asthma' | 'both';
/** Expiratory limb (positive flow) and inspiratory limb (negative flow), volume 0 = TLC, in L and L/s. */
export function loopShape(mode: LoopMode, n = 40): { exp: [number, number][]; insp: [number, number][]; fvc: number } {
  const obstructed = mode === 'asthma' || mode === 'both';
  const laryngeal = mode === 'ilo' || mode === 'both';
  const fvc = obstructed ? 3.6 : 4.5;
  const pef = obstructed ? 6.2 : 8.5;
  const pifNormal = 5.5;
  const plateau = 1.6;
  const power = obstructed ? 2.2 : 1;
  const exp: [number, number][] = [];
  const insp: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const v = t * fvc;
    const f = t < 0.12 ? pef * Math.sin(((t / 0.12) * Math.PI) / 2) : pef * (Math.pow(1 - t, power) / Math.pow(0.88, power));
    exp.push([Number(v.toFixed(3)), Number(Math.max(0, f).toFixed(3))]);
    const s = Math.sin(Math.PI * t);
    const fi = laryngeal ? Math.min(plateau, pifNormal * s) : pifNormal * s;
    insp.push([Number(v.toFixed(3)), Number((-fi).toFixed(3))]);
  }
  return { exp, insp, fvc };
}

/* ═════════════ Self-tests (hand-worked) */

const bsiHigh = bsi({ age: 72, bmi: 17, fev1Pct: 45, admitted: true, exacerbations: 3, mrc: 4, pseudomonas: true, otherPpm: false, radiology: true });
const bsiLow = bsi({ age: 45, bmi: 22, fev1Pct: 85, admitted: false, exacerbations: 1, mrc: 2, pseudomonas: false, otherPpm: false, radiology: false });
const bsiMid = bsi({ age: 65, bmi: 24, fev1Pct: 60, admitted: false, exacerbations: 2, mrc: 3, pseudomonas: false, otherPpm: true, radiology: true });
const bsiMax = bsi({ age: 85, bmi: 16, fev1Pct: 25, admitted: true, exacerbations: 4, mrc: 5, pseudomonas: true, otherPpm: true, radiology: true });
const iloCase = rankDifferential({ spiro: 'normal', loop: 'flatInsp', dlco: 'normal', ct: 'normal', eos: 'normal', hx: 'exertThroat' });
const extCase = rankDifferential({ spiro: 'lowfvc', loop: 'normal', dlco: 'lowHighK', ct: 'smallVol', eos: 'normal', hx: 'weakness' });

export const TESTS: SelfTest[] = [
  // 4 age + 2 BMI + 2 FEV1 + 5 admission + 2 exacerbations + 2 MRC + 3 PA + 0 + 1 radiology = 21
  ['diff: BSI high-risk example total', bsiHigh.total, 21, 0],
  ['diff: BSI low-risk example total', bsiLow.total, 0, 0],
  // 2 age + 0 + 1 FEV1 + 0 + 0 + 0 + 0 + 1 other organism + 1 radiology = 5 (intermediate)
  ['diff: BSI intermediate example total', bsiMid.total, 5, 0],
  ['diff: BSI maximum score (paper: 26)', bsiMax.total, 26, 0],
  ['diff: ERV ratio at BMI 30 (Jones 47%)', obesityVolumes(30).ervRatio, 0.47, 0.005],
  // FRC = 1.6 + 1.4 x 0.47 = 2.258 L; 2.258 / 3.0 = 0.753 (Jones reports 75%)
  ['diff: FRC ratio at BMI 30 (Jones 75%)', obesityVolumes(30).frcRatio, 0.753, 0.01],
  ['diff: FVC per kg, 1300 mL / 70 kg', fvcPerKg(1300, 70), 18.57, 0.01],
  ['diff: supine VC fall 3.0 to 2.4 L', supineDropPct(3.0, 2.4), 20, 0.01],
  ['diff: ILO pattern ranks ILO first', iloCase[0]?.id === 'ilo' ? 1 : 0, 1, 0],
  ['diff: extrinsic pattern ranks neuromuscular first', extCase[0]?.id === 'nm' ? 1 : 0, 1, 0],
  ['diff: TLC low + KCO high = extrinsic (2)', classifyRestriction(true, 'high'), 2, 0],
];
