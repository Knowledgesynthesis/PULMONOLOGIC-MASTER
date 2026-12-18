import type { SelfTest } from './types';

/* ───────────── Type 2 status (GINA 2026 severe asthma guide, Stage 6) */
export const T2_THRESHOLDS = { eos: 150, eosHigh: 300, feno: 20, fenoDupi: 25, sputum: 2 } as const;

export interface T2Input { eos: number; feno: number; sputum?: number | null; allergen: boolean; maintOCS: boolean }
export interface T2Result { high: boolean; fired: string[]; caution: string[] }

/** GINA 2026: evidence of Type 2 inflammation if ANY of eos >=150/uL, FeNO >=20 ppb, sputum eos >=2%, clinically allergen-driven; maintenance OCS may mask it. */
export function t2Status(i: T2Input): T2Result {
  const fired: string[] = [];
  if (i.eos >= T2_THRESHOLDS.eos) fired.push(`Blood eosinophils ${Math.round(i.eos)}/µL ≥ 150`);
  if (i.feno >= T2_THRESHOLDS.feno) fired.push(`FeNO ${Math.round(i.feno)} ppb ≥ 20`);
  if (i.sputum != null && i.sputum >= T2_THRESHOLDS.sputum) fired.push(`Sputum eosinophils ${i.sputum}% ≥ 2%`);
  if (i.allergen) fired.push('Asthma is clinically allergen-driven');
  const caution: string[] = [];
  if (i.maintOCS) caution.push('Maintenance OCS suppresses eosinophils and FeNO: patients on OCS may still have Type 2 inflammation. Repeat eosinophils and FeNO up to 3 times on the lowest possible OCS dose.');
  if (!fired.length && !i.maintOCS) caution.push('No Type 2 marker now. Repeat blood eosinophils and FeNO up to 3 times before calling it Type 2-low.');
  return { high: fired.length > 0, fired, caution };
}

/* ───────────── Biologic eligibility (FDA labels + GINA 2026 example thresholds) */
export type BioStatus = 'eligible' | 'check' | 'no' | 'age';
export interface BioInput {
  age: number; eos: number; feno: number; ige: number; weight: number;
  sensitized: boolean; maintOCS: boolean; polyps: boolean; eczema: boolean; exacerbations: number;
}
export interface BioRow {
  key: string; drug: string; target: string; labelAge: string; route: string; dose: string;
  status: BioStatus; reasons: string[]; extras: string[]; src: string[];
}

/** Omalizumab label: dose table depends on age group. Returns the label-confirmed cell (>=12 y, IgE 30-300) or the 0.016 mg/kg per IU/mL per 4 weeks minimum. */
export interface OmaDose { inRange: boolean; label?: { mg: number; everyWeeks: 2 | 4 }; formulaMgPer4w: number; note: string }
/** Label Table 1 (>=12 y) rows confirmed from the label text: IgE >=30-100, >100-200, >200-300; columns 30-60, >60-70, >70-90, >90-150 kg. */
const OMA_T1: { max: number; cells: [number, 2 | 4][] }[] = [
  { max: 100, cells: [[150, 4], [150, 4], [150, 4], [300, 4]] },
  { max: 200, cells: [[300, 4], [300, 4], [300, 4], [225, 2]] },
  { max: 300, cells: [[300, 4], [225, 2], [225, 2], [300, 2]] },
];
export function omalizumabDose(ige: number, weight: number, age: number): OmaDose {
  const formulaMgPer4w = Math.round(0.016 * Math.max(0, weight) * Math.max(0, ige));
  const child = age < 12;
  const igeMax = child ? 1300 : 700;
  const wMin = child ? 20 : 30;
  const inRange = ige >= 30 && ige <= igeMax && weight >= wMin && weight <= 150;
  if (!inRange) {
    return { inRange, formulaMgPer4w, note: `Outside the label dosing table (IgE 30–${igeMax} IU/mL, weight ${wMin}–150 kg for ${child ? '6 to <12' : '≥12'} years).` };
  }
  if (!child && ige <= 300) {
    const row = OMA_T1.find((r) => ige <= r.max) ?? OMA_T1[2];
    const col = weight <= 60 ? 0 : weight <= 70 ? 1 : weight <= 90 ? 2 : 3;
    const [mg, everyWeeks] = row.cells[col];
    return { inRange, label: { mg, everyWeeks }, formulaMgPer4w, note: 'Label Table 1 cell (patients ≥12 years).' };
  }
  return { inRange, formulaMgPer4w, note: `Read the exact dose and interval from label Table ${child ? 2 : 1}. The trials dosed at least 0.016 mg/kg per IU/mL every 4 weeks (≈${formulaMgPer4w} mg per 4 weeks here); larger totals are given as every-2-week injections.` };
}

const exacNote = (i: BioInput) => (i.exacerbations < 1 && !i.maintOCS ? 'GINA: eligibility usually needs severe exacerbations in the past year (number set by payer); none entered.' : '');

export function biologics(i: BioInput): BioRow[] {
  const rows: BioRow[] = [];
  const ex = exacNote(i);
  const push = (r: Omit<BioRow, 'status' | 'reasons'> & { minAge: number; checks: [boolean, string][]; soft?: string[] }) => {
    const reasons: string[] = [];
    let status: BioStatus;
    if (i.age < r.minAge) { status = 'age'; reasons.push(`FDA-approved for asthma from age ${r.minAge}; patient is ${i.age}.`); }
    else {
      const failed = r.checks.filter(([ok]) => !ok).map(([, why]) => why);
      if (failed.length) { status = 'no'; reasons.push(...failed); }
      else { status = 'eligible'; reasons.push(...r.checks.map(([, why]) => why)); }
      const soft = (r.soft ?? []).filter(Boolean);
      if (status === 'eligible' && soft.length) { status = 'check'; reasons.push(...soft); }
    }
    rows.push({ key: r.key, drug: r.drug, target: r.target, labelAge: r.labelAge, route: r.route, dose: r.dose, status, reasons, extras: r.extras, src: r.src });
  };

  const oma = omalizumabDose(i.ige, i.weight, i.age);
  push({
    key: 'oma', drug: 'Omalizumab (Xolair; biosimilar omalizumab-igec)', target: 'IgE', labelAge: '≥6 y', route: 'SC',
    dose: oma.label ? `${oma.label.mg} mg every ${oma.label.everyWeeks} weeks (label table)` : oma.inRange ? '75–375 mg every 2 or 4 weeks from the IgE × weight table' : 'No label dose for these values',
    minAge: 6,
    checks: [
      [i.sensitized, i.sensitized ? 'Sensitized to a perennial aeroallergen (label requirement).' : 'Needs a positive skin test or specific IgE to a perennial aeroallergen.'],
      [oma.inRange, oma.inRange ? `IgE ${i.ige} IU/mL and weight ${i.weight} kg are inside the label table.` : oma.note],
    ],
    soft: [ex],
    extras: ['Boxed warning: anaphylaxis (≥0.2% post-marketing; after the first dose or after >1 year). Observe after each injection.', 'Max 150 mg per injection site.'],
    src: ['sa-lbl-xolair', 'sa-lbl-omlyclo', 'sa-gina-severe'],
  });
  const eosOK = i.eos >= 150;
  const eosWhy = eosOK ? `Blood eosinophils ${i.eos}/µL ≥ 150 (GINA example; some payers require ≥300).` : `Blood eosinophils ${i.eos}/µL < 150: below the usual anti-IL-5 threshold.`;
  push({
    key: 'mepo', drug: 'Mepolizumab (Nucala)', target: 'IL-5', labelAge: '≥6 y', route: 'SC',
    dose: i.age >= 12 ? '100 mg every 4 weeks' : '40 mg every 4 weeks (6–11 y)', minAge: 6,
    checks: [[eosOK, eosWhy]], soft: [ex],
    extras: ['Herpes zoster seen in trials; consider vaccination.', i.polyps && i.age >= 18 ? 'Also FDA-approved for CRSwNP (≥18 y).' : ''].filter(Boolean),
    src: ['sa-lbl-nucala', 'sa-gina-severe'],
  });
  push({
    key: 'benra', drug: 'Benralizumab (Fasenra)', target: 'IL-5 receptor α', labelAge: '≥6 y', route: 'SC',
    dose: i.age >= 12 || i.weight >= 35 ? '30 mg every 4 weeks ×3, then every 8 weeks' : '10 mg every 4 weeks ×3, then every 8 weeks (6–11 y, <35 kg)', minAge: 6,
    checks: [[eosOK, eosWhy]], soft: [ex],
    extras: ['Depletes eosinophils (antibody-dependent cell cytotoxicity).'],
    src: ['sa-lbl-fasenra', 'sa-gina-severe'],
  });
  push({
    key: 'resli', drug: 'Reslizumab (Cinqair)', target: 'IL-5', labelAge: '≥18 y', route: 'IV',
    dose: `3 mg/kg IV over 20–50 min every 4 weeks (≈${Math.round(3 * Math.max(0, i.weight))} mg)`, minAge: 18,
    checks: [[eosOK, eosWhy]], soft: [ex],
    extras: ['Boxed warning: anaphylaxis in 0.3% in placebo-controlled trials.'],
    src: ['sa-lbl-cinqair', 'sa-gina-severe'],
  });
  push({
    key: 'depe', drug: 'Depemokimab (Exdensur)', target: 'IL-5 (long-acting)', labelAge: '≥12 y', route: 'SC',
    dose: '100 mg every 6 months', minAge: 12,
    checks: [[eosOK, eosWhy]], soft: [ex],
    extras: ['FDA label revised 12/2025. GINA: judge response at 6 months, not 4.'],
    src: ['sa-lbl-exdensur', 'sa-gina-severe'],
  });
  const dupiBio = (i.eos >= 150 && i.eos <= 1500) || i.feno >= 25;
  const dupiOK = i.eos <= 1500 && (dupiBio || i.maintOCS);
  const dupiWhy = i.eos > 1500
    ? `Blood eosinophils ${i.eos}/µL > 1500: GINA advises against dupilumab (look for EGPA or another hypereosinophilic cause).`
    : dupiBio ? 'Type 2 marker met (eos 150–1500/µL or FeNO ≥25 ppb).' : i.maintOCS ? 'OCS-dependent asthma qualifies regardless of biomarkers.' : 'Needs eos 150–1500/µL, FeNO ≥25 ppb, or maintenance OCS.';
  const dupiDose = i.age >= 12
    ? (i.maintOCS || i.polyps || i.eczema ? '600 mg load, then 300 mg every 2 weeks (OCS-dependent or comorbid AD/CRSwNP)' : '400 mg load then 200 mg every 2 weeks, or 600 mg then 300 mg every 2 weeks')
    : i.weight >= 30 ? '200 mg every 2 weeks (6–11 y, ≥30 kg)' : i.weight >= 15 ? '300 mg every 4 weeks (6–11 y, 15 to <30 kg)' : 'No label dose under 15 kg';
  push({
    key: 'dupi', drug: 'Dupilumab (Dupixent)', target: 'IL-4 receptor α (IL-4 and IL-13)', labelAge: '≥6 y', route: 'SC',
    dose: dupiDose, minAge: 6,
    checks: [[dupiOK, dupiWhy], [i.age >= 12 || i.weight >= 15, i.age >= 12 || i.weight >= 15 ? 'Weight inside the label bands.' : 'Child under 15 kg: no asthma dose in the label.']],
    soft: [ex],
    extras: [
      'Transient blood eosinophilia in 4–13%; rare EGPA unmasked when OCS is tapered. Conjunctivitis/keratitis warning.',
      i.eczema ? 'Also treats atopic dermatitis (≥6 months).' : '', i.polyps ? 'Also FDA-approved for CRSwNP (≥12 y).' : '',
    ].filter(Boolean),
    src: ['sa-lbl-dupixent', 'sa-gina-severe'],
  });
  push({
    key: 'teze', drug: 'Tezepelumab (Tezspire)', target: 'TSLP', labelAge: '≥12 y', route: 'SC',
    dose: '210 mg every 4 weeks', minAge: 12,
    checks: [[true, 'No biomarker requirement in the label (severe asthma, any phenotype).']],
    soft: [ex, i.eos < 150 && i.feno < 20 ? 'Type 2-low: smaller expected benefit; GINA lists higher eos and FeNO as predictors of response.' : ''],
    extras: [i.polyps ? 'Also FDA-approved for CRSwNP (≥12 y).' : ''].filter(Boolean),
    src: ['sa-lbl-tezspire', 'sa-gina-severe'],
  });
  return rows;
}

/* ───────────── GINA 2026 attack severity (Summary Guide Figure 9, ≥6 years) */
export type Speech = 'sentences' | 'phrases' | 'unable';
export type Alert = 'normal' | 'agitated' | 'drowsy';
export interface AttackInput {
  speech: Speech; canLie: boolean; alert: Alert; cyanosis: boolean; silentChest: boolean;
  rr: number; spo2: number; pef: number | null; accessory: boolean;
}
export type Sev = 0 | 1 | 2 | 3; // mild, moderate, severe, acutely life-threatening
export const SEV_NAME = ['Mild', 'Moderate', 'Severe', 'Acutely life-threatening'] as const;
export function attackSeverity(i: AttackInput): { sev: Sev; fired: string[] } {
  const life: string[] = [];
  if (i.alert === 'drowsy') life.push('Drowsy or confused');
  if (i.cyanosis) life.push('Cyanosed');
  if (life.length) return { sev: 3, fired: life };
  const sev: string[] = [];
  if (i.speech === 'unable') sev.push('Unable to speak, drink or lie down');
  if (i.spo2 < 92) sev.push(`SpO₂ ${i.spo2}% < 92%`);
  if (i.rr > 30) sev.push(`RR ${i.rr}/min > 30`);
  if (i.silentChest) sev.push('Silent or quiet chest');
  if (i.pef != null && i.pef < 50) sev.push(`PEF ${i.pef}% < 50%`);
  if (sev.length) return { sev: 2, fired: sev };
  const mod: string[] = [];
  if (i.speech === 'phrases') mod.push('Talks in phrases');
  if (!i.canLie) mod.push('Prefers sitting to lying');
  if (i.alert === 'agitated') mod.push('Agitated (not part of the GINA 2026 moderate box; treat as a warning sign)');
  if (i.accessory) mod.push('Accessory muscle use');
  if (i.spo2 < 94) mod.push(`SpO₂ ${i.spo2}% (92–93%)`);
  if (i.pef != null && i.pef <= 70) mod.push(`PEF ${i.pef}% (50–70%)`);
  if (mod.length) return { sev: 1, fired: mod };
  return { sev: 0, fired: ['Talks in sentences, can lie down, SpO₂ ≥94%' + (i.pef != null ? `, PEF ${i.pef}% > 70%` : '')] };
}

/* ───────────── PRAM (Chalut 2000; Ducharme 2008; item values as reproduced by CPS 2021) */
export interface PramInput { suprasternal: 0 | 2; scalene: 0 | 2; airEntry: 0 | 1 | 2 | 3; wheeze: 0 | 1 | 2 | 3; spo2: 0 | 1 | 2 }
export function pramTotal(p: PramInput) { return p.suprasternal + p.scalene + p.airEntry + p.wheeze + p.spo2; }
export function pramBand(total: number): { band: 'Mild' | 'Moderate' | 'Severe'; lifeThreat: boolean } {
  const t = Math.max(0, Math.min(12, total));
  return { band: t <= 3 ? 'Mild' : t <= 7 ? 'Moderate' : 'Severe', lifeThreat: t >= 11 };
}
export function pramSpo2Points(spo2: number): 0 | 1 | 2 { return spo2 >= 95 ? 0 : spo2 >= 92 ? 1 : 2; }

/* ───────────── Acute doses */
export interface Dose { drug: string; dose: string; detail: string; src: string[] }
const r1 = (x: number) => Math.round(x * 10) / 10;
export const pedPred = (kg: number) => ({ low: Math.min(40, r1(kg * 1)), high: Math.min(40, r1(kg * 2)) });
export const pedDex = (kg: number) => Math.min(16, r1(kg * 0.6));
export const pedDexSingle = (kg: number) => Math.min(12, r1(kg * 0.3));
export const pedMg = (kg: number) => Math.min(2000, Math.round(kg * 40));

export function acuteDoses(kg: number, age: number, severe: boolean): Dose[] {
  const w = Math.max(3, Math.min(150, kg || 0));
  const adultish = age >= 12;
  const d: Dose[] = [];
  if (adultish) {
    d.push({ drug: 'Salbutamol pMDI + spacer', dose: severe ? '6–10 puffs (100 mcg)' : '4–6 puffs (100 mcg)', detail: severe ? 'Repeat every 20–30 min if needed. Shake before each puff; 1 puff at a time.' : 'Up to 3 times, 20–30 min apart. Mild: 4 puffs once, reassess at 30–60 min.', src: ['sa-gina-sum2026'] });
    d.push({ drug: 'Salbutamol nebulized', dose: severe ? '5 mg' : '2.5 mg', detail: 'Oxygen-driven in severe attacks. Continuous 5–10 mg/h if poor response (BTS).', src: ['sa-gina-sum2026', 'sa-bts2019'] });
    d.push({ drug: 'Ipratropium', dose: '4 puffs (20 mcg each) with each salbutamol dose, up to 3 times', detail: 'Or 0.5 mg nebulized (BTS). Severe attacks, or moderate with poor response.', src: ['sa-gina-sum2026', 'sa-bts2019'] });
    d.push({ drug: 'Prednisolone (oral)', dose: '40–50 mg once each morning', detail: '5–7 days. IV hydrocortisone 100 mg 6-hourly if unable to swallow (BTS).', src: ['sa-gina-sum2026', 'sa-bts2019'] });
  } else {
    const big = w >= 20;
    d.push({ drug: 'Salbutamol pMDI + spacer', dose: big ? '10 puffs (1000 mcg)' : '5 puffs (500 mcg)', detail: 'CPS: <20 kg 5 puffs, ≥20 kg 10 puffs; repeat every 20–30 min in the first hour if needed.', src: ['sa-cps2021'] });
    d.push({ drug: 'Salbutamol nebulized', dose: big ? '5 mg' : '2.5 mg', detail: 'CPS: <20 kg 2.5 mg, ≥20 kg 5 mg.', src: ['sa-cps2021'] });
    d.push({ drug: 'Ipratropium', dose: w >= 30 ? '4–8 puffs (20 mcg) ×3 doses' : '4 puffs (20 mcg) ×3 doses', detail: `Or ${w >= 30 ? '500' : '250'} mcg nebulized ×3 in the first hour (CPS). Moderate–severe attacks.`, src: ['sa-cps2021', 'sa-gina-sum2026'] });
    const p = pedPred(w);
    d.push({ drug: 'Prednisolone (oral)', dose: `${p.low}–${p.high} mg once daily`, detail: '1–2 mg/kg/day, max 40 mg (GINA), 3–5 days.', src: ['sa-gina-sum2026'] });
    d.push({ drug: 'Dexamethasone (oral)', dose: `${pedDex(w)} mg daily ×1–2 days`, detail: `0.6 mg/kg (max 16 mg) once or twice; a single 0.3 mg/kg dose (${pedDexSingle(w)} mg) was non-inferior to 3 days of prednisolone.`, src: ['sa-keeney2014', 'sa-cronin2016', 'sa-cps2021'] });
  }
  if (age >= 18) d.push({ drug: 'Magnesium sulfate IV', dose: '2 g over 20 min (range 1.2–2 g)', detail: 'Single dose if severe and not responding to initial inhaled therapy.', src: ['sa-bts2019', 'sa-cochrane-mg-adult'] });
  else d.push({ drug: 'Magnesium sulfate IV', dose: `${pedMg(w)} mg over 20 min`, detail: '40 mg/kg, max 2 g (BTS, NHS GGC); trials used 25–75 mg/kg; CPS allows 40–75 mg/kg up to 2.5 g.', src: ['sa-bts2019', 'sa-ggc', 'sa-cochrane-mg-child', 'sa-cps2021'] });
  return d;
}

/* ───────────── Discharge readiness (GINA 2026 Summary Guide) */
export interface DcInput { mildFor1to2h: boolean; spo2: number; pef: number | null; pefMeasurable: boolean }
export function dischargeReady(i: DcInput): { ready: boolean; unmet: string[] } {
  const unmet: string[] = [];
  if (!i.mildFor1to2h) unmet.push('Symptoms must meet "mild" criteria for at least 1–2 h after the last salbutamol dose.');
  if (i.spo2 < 92) unmet.push(`SpO₂ ${i.spo2}% on room air: needs ≥92%.`);
  if (i.pefMeasurable && (i.pef == null || i.pef <= 70)) unmet.push(`PEF ${i.pef ?? '?'}%: needs > 70% of personal best or predicted.`);
  return { ready: unmet.length === 0, unmet };
}

export const TESTS: SelfTest[] = [
  ['PRAM all maximal = 12', pramTotal({ suprasternal: 2, scalene: 2, airEntry: 3, wheeze: 3, spo2: 2 }), 12, 0],
  ['PRAM 2+0+1+1+1 = 5 (moderate)', pramTotal({ suprasternal: 2, scalene: 0, airEntry: 1, wheeze: 1, spo2: 1 }), 5, 0],
  ['PRAM SpO2 93% scores 1', pramSpo2Points(93), 1, 0],
  ['Child prednisolone 30 kg at 2 mg/kg capped at 40 mg', pedPred(30).high, 40, 0],
  ['Child dexamethasone 30 kg: 0.6 mg/kg = 18 capped at 16 mg', pedDex(30), 16, 0],
  ['Child IV magnesium 25 kg: 40 mg/kg = 1000 mg', pedMg(25), 1000, 0],
  ['Child IV magnesium 60 kg capped at 2000 mg', pedMg(60), 2000, 0],
  ['Omalizumab formula 70 kg, IgE 200: 0.016*70*200 = 224 mg/4 wk', omalizumabDose(200, 70, 30).formulaMgPer4w, 224, 0],
  ['Omalizumab label cell IgE 250, 80 kg = 225 mg', omalizumabDose(250, 80, 30).label?.mg ?? -1, 225, 0],
  ['GINA 2026: SpO2 90% alone = severe (2)', attackSeverity({ speech: 'sentences', canLie: true, alert: 'normal', cyanosis: false, silentChest: false, rr: 22, spo2: 90, pef: 75, accessory: false }).sev, 2, 0],
  ['GINA 2026: PEF 60% = moderate (1)', attackSeverity({ speech: 'sentences', canLie: true, alert: 'normal', cyanosis: false, silentChest: false, rr: 22, spo2: 95, pef: 60, accessory: false }).sev, 1, 0],
];
