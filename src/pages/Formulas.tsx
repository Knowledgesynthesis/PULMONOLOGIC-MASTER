import { useEffect } from 'react';
import { Cite } from '@/components/ui/Cite';
import { TOOLS } from '@/components/tools';
import { useProgress } from '@/store/progress';

interface F { name: string; formula: string; example: string; note?: string }
const GROUPS: { title: string; src: string[]; items: F[] }[] = [
  {
    title: 'Reading spirometry against reference values', src: ['ts-stanojevic2022', 'ts-bowerman2023'],
    items: [
      { name: 'z-score (LMS)', formula: 'z = ((measured / M)^L − 1) / (L × S)', example: 'GLI Global, man 40 y, 183 cm: FEV1 M 4.28 L, L 1.227, S 0.138. Measured 3.00 L gives z −2.09 (70% predicted).', note: 'L, M and S come from the GLI tables for sex, age and height. The app reads them from the official GLI lookup tables.' },
      { name: 'Lower limit of normal', formula: 'LLN = M × (1 − 1.645 × L × S)^(1/L)', example: 'Same man: FEV1 LLN 3.28 L, FEV1/FVC LLN 0.703.', note: 'z −1.645 is the 5th centile. ERS/ATS 2022 grades severity by z: −1.65 to −2.5 mild, −2.5 to −4 moderate, below −4 severe.' },
      { name: '% predicted', formula: '% predicted = 100 × measured / M', example: '3.00 / 4.28 = 70%.', note: 'A fixed 80% cut-off misclassifies the young and the old; use the LLN.' },
    ],
  },
  {
    title: 'Bronchodilator response', src: ['ts-stanojevic2022', 'as-gina26'],
    items: [
      { name: 'ERS/ATS 2022', formula: 'BDR = (post − pre) / predicted × 100, positive if > 10% for FEV1 or FVC', example: 'Pre 3.00 L, post 3.45 L, predicted 4.28 L: 0.45 / 4.28 = 10.5%, positive.' },
      { name: 'GINA 2026 (diagnosis)', formula: 'Adults: rise ≥ 12% and ≥ 200 mL from baseline', example: 'Pre 3.00 L, post 3.45 L: +15% and +450 mL, positive. Child 6–11 y: a rise of 12% of predicted FEV1, with no volume rule.' },
    ],
  },
  {
    title: 'PEF variability', src: ['as-gina26'],
    items: [
      { name: 'Diurnal variability', formula: '(day’s highest − day’s lowest) / mean of the two × 100, averaged over 2 weeks', example: 'Morning 360, evening 440 L/min: 80 / 400 = 20% for that day.', note: 'Average above 10% in adults or 13% in children supports asthma.' },
    ],
  },
  {
    title: 'Upper airway obstruction', src: ['lp-empey', 'lp-rotman'],
    items: [
      { name: 'Empey index', formula: 'FEV1 (mL) / PEF (L/min); 10 or more suggests upper airway obstruction', example: 'FEV1 3000 mL, PEF 250 L/min: 12, look at the loop.', note: 'A weak, slow start also lowers PEF, so check effort first.' },
    ],
  },
  {
    title: 'Diffusing capacity', src: ['ts-msdhb'],
    items: [
      { name: 'Hb-adjusted predicted DLCO', formula: 'predicted × 1.7 × Hb / (k + Hb); k = 10.22 males ≥ 15 y, 9.38 females and children < 15 y', example: 'Man, Hb 10 g/dL: factor 17 / 20.22 = 0.84, so the predicted DLCO falls by 16%.' },
      { name: 'Units', formula: 'mL/min/mmHg × 0.3348 = mmol/min/kPa', example: '25 mL/min/mmHg = 8.4 mmol/min/kPa.' },
    ],
  },
  {
    title: 'Gas exchange', src: ['lp-merck-aa', 'lp-mellem', 'lp-berlin'],
    items: [
      { name: 'Alveolar gas equation', formula: 'PAO2 = FiO2 × (PB − 47) − PaCO2 / 0.8', example: 'Room air at sea level, PaCO2 40: 0.21 × 713 − 50 = 99.7 mmHg.' },
      { name: 'A-a gradient', formula: 'A-a = PAO2 − PaO2; on air, mean 2.5 + 0.21 × age, bedside upper limit age / 4 + 4', example: 'PAO2 99.7, PaO2 85: gradient 15 mmHg. Upper limit at 40 y is 14, so it is just raised.' },
      { name: 'O2 content', formula: 'CaO2 = 1.34 × Hb × SaO2 + 0.003 × PaO2', example: 'Hb 15, SaO2 0.98, PaO2 95: 19.7 + 0.3 = 20.0 mL/dL.', note: 'Dissolved O2 is about 1.5% of the total; Hb carries the rest.' },
      { name: 'P/F ratio', formula: 'PaO2 / FiO2', example: 'PaO2 90 on FiO2 0.6: 150 (Berlin moderate ARDS range 100–200).' },
    ],
  },
  {
    title: 'Acid-base', src: ['lp-winters'],
    items: [
      { name: 'Winter formula', formula: 'Expected PaCO2 = 1.5 × HCO3 + 8 ± 2 (metabolic acidosis)', example: 'HCO3 15.5: expected 31 ± 2; a PaCO2 of 22 means an added respiratory alkalosis.' },
    ],
  },
  {
    title: 'Ventilator mechanics', src: ['vt-ardsnet', 'vt-walter2018', 'vt-marini2011'],
    items: [
      { name: 'Predicted body weight', formula: 'Male 50 + 0.91 × (height cm − 152.4); female 45.5 + 0.91 × (height cm − 152.4)', example: 'Man, 175 cm: 70.6 kg, so 6 mL/kg = 424 mL.' },
      { name: 'Time constant', formula: 'τ = R × C; about 95% of the breath is out after 3τ', example: 'R 10 cmH2O/L/s, C 0.05 L/cmH2O: τ 0.5 s, so exhalation needs about 1.5 s.', note: 'High resistance (asthma, COPD) lengthens τ; too short an expiratory time traps gas and builds auto-PEEP.' },
      { name: 'Resistance and compliance', formula: 'Resistance = (Ppeak − Pplat) / flow; static compliance = Vt / (Pplat − PEEP)', example: 'Ppeak 40, Pplat 20, flow 1 L/s: R 20. Vt 0.45 L, PEEP 5: C 30 mL/cmH2O.' },
    ],
  },
];

const CALCS = ['gli-calc', 'bdr-calc', 'aa-gradient', 'pbw-vt'];

export default function Formulas() {
  const visit = useProgress((s) => s.visit);
  useEffect(() => visit('formulas'), [visit]);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Formulas</h1>
        <p className="mt-1 text-muted-foreground">The bedside formulas, each with a worked example. Calculators sit at the bottom.</p>
      </div>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{g.title}</h2><Cite ids={g.src} /></div>
          <div className="overflow-hidden rounded-2xl border">
            {g.items.map((f) => (
              <div key={f.name} className="grid gap-1 border-b p-3 last:border-b-0 sm:grid-cols-[11rem_1fr]">
                <div className="text-sm font-semibold">{f.name}</div>
                <div className="space-y-0.5 text-sm">
                  <code className="block rounded bg-muted px-2 py-1 font-mono text-[13px]">{f.formula}</code>
                  <div className="text-muted-foreground">e.g. {f.example}</div>
                  {f.note && <div className="text-xs text-muted-foreground">{f.note}</div>}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Calculators</h2>
        {CALCS.map((k) => <div key={k}>{TOOLS[k]?.()}</div>)}
      </section>
    </div>
  );
}
