/* eslint-disable react-refresh/only-export-components -- this module exports a tool registry object, as the shared brief requires */
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Frame, Stat } from './Frame';
import { Sorter, Tree, type TreeNode } from './Kit';
import { Slider, Toggle, Segmented, Verdict } from '@/components/ui/Controls';
import { Button } from '@/components/ui/Button';
import { Cite } from '@/components/ui/Cite';
import { Plot } from '@/components/ui/Plot';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  bsi, BSI_BANDS, type BsiInput,
  obesityVolumes, LEAN,
  nmSummary, type NmInput,
  classifyRestriction,
  rankDifferential, type DxInput, type Spiro, type Loop, type Dlco, type Ct, type Eos, type Hx,
  loopShape, type LoopMode,
} from '@/lib/clinical/diff';

/* ─────────────────────────────── small shared pieces */

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="block min-w-0 text-sm">
      <span className="font-medium">{label}</span>
      <select
        className="mt-1 w-full min-w-0 rounded-lg border bg-background px-2 py-1.5 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        aria-label={label}
      >
        {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
}

function Presets<T>({ items, onPick }: { items: { label: string; value: T }[]; onPick: (v: T) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-1.5" aria-label="Example patients">
      {items.map((p) => (
        <button key={p.label} type="button" onClick={() => onPick(p.value)} className="rounded-full border px-2.5 py-1 text-xs font-medium transition hover:border-primary hover:bg-primary/5">
          {p.label}
        </button>
      ))}
    </div>
  );
}

/** Horizontal gauge with a threshold mark; red when the threshold is met. */
function Gauge({ label, value, unit, min, max, mark, met, note, src }: { label: string; value: number; unit: string; min: number; max: number; mark: number; met: boolean; note: string; src: string }) {
  const span = max - min || 1;
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / span) * 100))}%`;
  return (
    <div className={cn('rounded-xl border p-2.5', met ? 'border-rose-500/50 bg-rose-500/10' : 'border-emerald-500/30 bg-emerald-500/5')}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums font-semibold">{Number.isFinite(value) ? (Math.round(value * 10) / 10) : '-'} {unit}</span>
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-muted">
        <div className={cn('absolute left-0 top-0 h-2.5 rounded-full', met ? 'bg-rose-500' : 'bg-emerald-500')} style={{ width: pos(value) }} />
        <div className="absolute -top-1 w-0.5 bg-foreground" style={{ left: pos(mark), height: 18 }} aria-hidden />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
        <span>{met ? 'Threshold met' : 'Not met'}: {note}</span>
        <Cite ids={[src]} />
      </div>
    </div>
  );
}

/* ─────────────────────────────── 1. overlap-sorter */

function OverlapSorter() {
  return (
    <Sorter
      id="overlap-sorter"
      title="Asthma, COPD, or either?"
      sub="Sort each feature by what it favors. Several of them separate nothing."
      src={['df-gina2026sg', 'df-gold2023es', 'df-feno']}
      buckets={[
        { id: 'asthma', label: 'Favors asthma', hue: 225 },
        { id: 'copd', label: 'Favors COPD', hue: 150 },
        { id: 'either', label: 'Either / does not separate', hue: 40 },
      ]}
      items={[
        { text: 'Symptoms began in childhood with eczema and allergic rhinitis', bucket: 'asthma', why: 'Early-life onset with atopy is the typical allergic asthma story.' },
        { text: '45 pack-years, breathlessness began after age 50', bucket: 'copd', why: 'Heavy smoking with later onset is the typical COPD story; asthma+COPD is also more common in smokers and older adults.' },
        { text: 'FEV1 rises 15% and 260 mL after salbutamol', bucket: 'either', why: 'GOLD: reversibility varies over time and has not been shown to differentiate COPD from asthma. A positive response does not rule out COPD.' },
        { text: 'Post-bronchodilator FEV1/FVC 0.62 on three visits', bucket: 'either', why: 'Persistent airflow limitation defines COPD but also occurs in long-standing asthma. It does not exclude asthma.' },
        { text: 'FeNO 62 ppb in a non-smoker', bucket: 'asthma', why: 'FeNO > 50 ppb in adults implies eosinophilic airway inflammation likely to respond to ICS. Smoking lowers FeNO, so a low value in a smoker means less.' },
        { text: 'DLCO 52% predicted with low KCO', bucket: 'copd', why: 'Loss of alveolar-capillary surface (emphysema) lowers DLCO and KCO; asthma usually has normal or high DLCO. AATD emphysema can still show a normal DLCO.' },
        { text: 'Centrilobular emphysema on CT', bucket: 'copd', why: 'Emphysema is a COPD feature. GOLD 2027 suggests chest CT at least once in COPD.' },
        { text: 'Blood eosinophils 350 cells/µL', bucket: 'either', why: 'In asthma this signals type 2 inflammation; in COPD, ≥ 300 cells/µL identifies strong likelihood of ICS benefit. It points to ICS, not to a diagnosis.' },
        { text: 'Spirometry normal between symptomatic spells', bucket: 'asthma', why: 'Variable airflow limitation with normal results between episodes fits asthma; COPD obstruction persists.' },
        { text: 'Daily cough and sputum for years before breathlessness', bucket: 'copd', why: 'Chronic bronchitis symptoms preceding dyspnea fit COPD in a smoker. Exclude bronchiectasis if sputum is daily and purulent.' },
        { text: 'Hyperinflation on chest X-ray', bucket: 'either', why: 'Air trapping occurs in severe asthma and in COPD.' },
        { text: 'Symptoms vary through the day with allergen and exercise triggers', bucket: 'asthma', why: 'Variability and triggers are asthma features; COPD symptoms are persistent and progressive.' },
      ]}
    />
  );
}

/* ─────────────────────────────── 2. overlap-walker */

const neverLaba = (
  <span className="mt-2 block rounded-lg border border-rose-500/50 bg-rose-500/10 p-2 text-sm"><b>Never:</b> LABA, LAMA or LABA-LAMA without ICS when asthma is present or likely. Bronchodilator-only treatment raises the risk of hospitalization and death in asthma+COPD.</span>
);
const WALK: Record<string, TreeNode> = {
  start: {
    q: 'Adult with chronic cough, wheeze or breathlessness. Is chronic airways disease likely?',
    help: 'GINA and GOLD use a syndromic approach: collect features first, then confirm with spirometry.',
    options: [
      { label: 'Yes: chronic airway symptoms', next: 'spiro' },
      { label: 'No: features point elsewhere (heart, larynx, ILD)', result: { tone: 'info', title: 'Work up the mimics first', body: 'Laryngeal obstruction, heart failure, bronchiectasis, central airway obstruction and ILD can all wheeze or breathe hard. See the mimics and restriction topics.', src: ['df-gina2026'] } },
    ],
  },
  spiro: {
    q: 'What does spirometry show?',
    options: [
      { label: 'Obstruction (pre- or post-bronchodilator)', next: 'features' },
      { label: 'Normal ratio, no variability documented', result: { tone: 'warn', title: 'Neither confirmed yet', body: 'Repeat testing when symptomatic, measure PEF variability or do bronchial challenge for asthma. Treat a likely asthma diagnosis with ICS-containing therapy while confirming; do not start bronchodilator monotherapy.', src: ['df-gina2026sg'] } },
    ],
  },
  features: {
    q: 'Which features dominate?',
    help: 'Asthma: onset young, atopy, variability, triggers, FeNO > 50 ppb, normal DLCO. COPD: onset > 40 y, heavy smoking, persistent symptoms, emphysema, low DLCO.',
    options: [
      { label: 'Mostly asthma features', result: { tone: 'ok', title: 'Treat as asthma', body: <>Prescribe <b>ICS-containing therapy</b> by the GINA track (as-needed or maintenance-and-reliever ICS-formoterol, or ICS-LABA). Confirm variable airflow limitation.{neverLaba}</>, src: ['df-gina2026sg'] } },
      { label: 'Similar numbers of both features', result: { tone: 'warn', title: 'Asthma+COPD: treat the asthma first', body: <>Prescribe <b>ICS-containing therapy</b> (ICS-LABA, adding LAMA as needed for symptoms). Add the COPD measures: smoking cessation, rehabilitation, vaccines, comorbidity care. Refer for specialist review if the diagnosis is uncertain.{neverLaba}</>, src: ['df-gina2026sg', 'df-gold2023es', 'df-aah'] } },
      { label: 'Mostly COPD features', next: 'asthmaHx' },
    ],
  },
  asthmaHx: {
    q: 'Any history of asthma, or a strong type 2 signal with variability?',
    help: 'A past asthma diagnosis counts. So does a large variable response with high FeNO in a non-smoker.',
    options: [
      { label: 'Yes', result: { tone: 'warn', title: 'COPD with concomitant asthma: treat as asthma', body: <>GOLD: patients with COPD and concomitant asthma should be treated as if they have asthma. Prescribe <b>ICS-containing therapy</b>; add LAMA for persistent symptoms.{neverLaba}</>, src: ['df-gold2023es', 'df-gina2026sg'] } },
      { label: 'No', result: { tone: 'ok', title: 'Treat as COPD (GOLD)', body: <>Start long-acting bronchodilation by GOLD group (GOLD 2027 changed group A initial therapy to a LAMA). Add ICS only for exacerbations with blood eosinophils ≥ 300 cells/µL (little or no effect below 100); details on the COPD treatment topic. If asthma features appear later, switch to the asthma rule.</>, src: ['df-gold2027', 'df-gold2023es'] } },
    ],
  },
};

function OverlapWalker() {
  return <Tree id="overlap-walker" title="Asthma, COPD or both: the joint pathway" sub="From symptoms to the one safety rule that matters" src={['df-gina2026sg', 'df-gold2023es']} start="start" nodes={WALK} />;
}

/* ─────────────────────────────── 3. dyspnea-engine */

const DX_DEFAULT: DxInput = { spiro: 'normal', loop: 'flatInsp', dlco: 'normal', ct: 'normal', eos: 'normal', hx: 'exertThroat' };
const DX_PRESETS: { label: string; value: DxInput }[] = [
  { label: 'Teen athlete, noisy breath in', value: DX_DEFAULT },
  { label: 'Ex-smoker, 68 y', value: { spiro: 'obstructive', loop: 'concave', dlco: 'lowLowK', ct: 'emphysema', eos: 'normal', hx: 'smoker' } },
  { label: 'After stem-cell transplant', value: { spiro: 'obstructive', loop: 'concave', dlco: 'normal', ct: 'mosaic', eos: 'normal', hx: 'transplant' } },
  { label: 'Polyps, neuropathy', value: { spiro: 'obstructive', loop: 'concave', dlco: 'normal', ct: 'notdone', eos: 'high', hx: 'polypsNeuro' } },
  { label: 'Velcro crackles', value: { spiro: 'lowfvc', loop: 'normal', dlco: 'lowLowK', ct: 'uip', eos: 'normal', hx: 'smoker' } },
  { label: 'Weak, orthopneic', value: { spiro: 'lowfvc', loop: 'normal', dlco: 'lowHighK', ct: 'smallVol', eos: 'normal', hx: 'weakness' } },
];

function DyspneaEngine() {
  const [x, setX] = useState<DxInput>(DX_DEFAULT);
  const set = <K extends keyof DxInput>(k: K) => (v: DxInput[K]) => setX((s) => ({ ...s, [k]: v }));
  const res = useMemo(() => rankDifferential(x), [x]);
  const top = res[0]?.score || 1;
  return (
    <Frame id="dyspnea-engine" title="Dyspnea and wheeze differential engine" sub="Pick the findings; the rule table ranks causes and says why and what to test next" src={['df-barkous', 'df-aliberti', 'df-isham', 'df-egpa', 'df-fretz', 'df-ipf2022']}>
      <Presets items={DX_PRESETS} onPick={setX} />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <Select<Spiro> label="Spirometry" value={x.spiro} onChange={set('spiro')} options={[
          { v: 'normal', l: 'Normal' }, { v: 'obstructive', l: 'Obstructive (low ratio)' }, { v: 'lowfvc', l: 'Low FVC, normal ratio' }, { v: 'mixed', l: 'Mixed' }]} />
        <Select<Loop> label="Flow-volume loop" value={x.loop} onChange={set('loop')} options={[
          { v: 'normal', l: 'Normal shape' }, { v: 'concave', l: 'Scooped expiratory limb' }, { v: 'flatInsp', l: 'Flat inspiratory limb' }, { v: 'flatExp', l: 'Flat expiratory limb' }, { v: 'flatBoth', l: 'Both limbs flat' }]} />
        <Select<Dlco> label="DLCO / KCO" value={x.dlco} onChange={set('dlco')} options={[
          { v: 'notdone', l: 'Not done' }, { v: 'normal', l: 'Normal' }, { v: 'high', l: 'High' }, { v: 'lowLowK', l: 'Low DLCO, low or normal KCO' }, { v: 'lowHighK', l: 'Low DLCO, high KCO' }]} />
        <Select<Ct> label="CT clue" value={x.ct} onChange={set('ct')} options={[
          { v: 'notdone', l: 'Not done' }, { v: 'normal', l: 'Normal' }, { v: 'emphysema', l: 'Emphysema' }, { v: 'bronchiectasis', l: 'Bronchiectasis' }, { v: 'ham', l: 'High-attenuation mucus' },
          { v: 'uip', l: 'Basal subpleural reticulation' }, { v: 'mosaic', l: 'Mosaic attenuation, air trapping' }, { v: 'hpNodules', l: 'Ground glass, centrilobular nodules' },
          { v: 'perilymph', l: 'Perilymphatic nodules, hilar nodes' }, { v: 'airway', l: 'Tracheal / bronchial lesion' }, { v: 'smallVol', l: 'Small volumes, high diaphragm' }]} />
        <Select<Eos> label="Blood eosinophils" value={x.eos} onChange={set('eos')} options={[
          { v: 'unknown', l: 'Unknown' }, { v: 'normal', l: '< 300 /µL' }, { v: 'mid', l: '300-999 /µL' }, { v: 'high', l: '≥ 1000 /µL' }]} />
        <Select<Hx> label="History clue" value={x.hx} onChange={set('hx')} options={[
          { v: 'none', l: 'None' }, { v: 'smoker', l: 'Heavy smoker, onset > 40 y' }, { v: 'atopy', l: 'Childhood onset, atopy' }, { v: 'youngFixed', l: 'Young, little smoking, fixed obstruction' },
          { v: 'exertThroat', l: 'Throat tightness, noisy breath in on exertion' }, { v: 'orthopnea', l: 'Orthopnea, PND, edema' }, { v: 'sputum', l: 'Daily sputum, recurrent infections' },
          { v: 'transplant', l: 'After HSCT or lung transplant' }, { v: 'exposure', l: 'Birds, mold, other antigen exposure' }, { v: 'polypsNeuro', l: 'Nasal polyps, neuropathy' },
          { v: 'weakness', l: 'Progressive muscle weakness' }, { v: 'obesity', l: 'Obesity' }, { v: 'sighing', l: 'Sighing, tingling, tests normal' }, { v: 'intubation', l: 'Prior intubation or tracheostomy' }]} />
      </div>
      <ol className="mt-4 space-y-2" aria-live="polite">
        {res.length === 0 && <li className="rounded-xl bg-muted/60 p-3 text-sm">No rule fires. Add a history clue or a test result.</li>}
        {res.map((r, i) => (
          <li key={r.id} className="rounded-xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{i + 1}. {r.name}</span>
              <span className="text-xs tabular-nums text-muted-foreground">score {r.score}</span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-muted"><div className="h-2 rounded-full" style={{ width: `${Math.max(6, (r.score / top) * 100)}%`, background: `hsl(${80 + i * 40} 65% 48%)` }} /></div>
            <div className="mt-1.5 text-sm"><span className="text-muted-foreground">Why: </span>{r.reasons.join('; ')}.</div>
            {r.against.length > 0 && <div className="text-sm"><span className="text-muted-foreground">Against: </span>{r.against.join('; ')}.</div>}
            <div className="text-sm"><span className="text-muted-foreground">Next test: </span><b>{r.next}</b></div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-muted-foreground">A teaching rule table, weighted by hand from the cited criteria. It ranks; it does not diagnose. Loop physics and DLCO patterns in depth are on the flow-volume and lung-function topics.</p>
    </Frame>
  );
}

/* ─────────────────────────────── 4. bronchiectasis-bsi */

const BSI_DEFAULT: BsiInput = { age: 67, bmi: 22, fev1Pct: 58, admitted: false, exacerbations: 3, mrc: 3, pseudomonas: true, otherPpm: false, radiology: true };
const BSI_PRESETS: { label: string; value: BsiInput }[] = [
  { label: 'Default: 67 y, Pseudomonas', value: BSI_DEFAULT },
  { label: '42 y, mild', value: { age: 42, bmi: 24, fev1Pct: 88, admitted: false, exacerbations: 1, mrc: 2, pseudomonas: false, otherPpm: false, radiology: false } },
  { label: '81 y, frail', value: { age: 81, bmi: 17.5, fev1Pct: 28, admitted: true, exacerbations: 4, mrc: 5, pseudomonas: true, otherPpm: false, radiology: true } },
];

function BronchiectasisBsi() {
  const [x, setX] = useState<BsiInput>(BSI_DEFAULT);
  const set = <K extends keyof BsiInput>(k: K) => (v: BsiInput[K]) => setX((s) => ({ ...s, [k]: v }));
  const r = bsi(x);
  const b = BSI_BANDS[r.band];
  const tone = r.band === 'high' ? 'stop' : r.band === 'intermediate' ? 'warn' : 'ok';
  const px = (v: number) => (v / r.max) * 100;
  return (
    <Frame id="bronchiectasis-bsi" title="Bronchiectasis Severity Index" sub="Nine items, 0-26 points; predicts hospitalization and death over 1 and 4 years" src={['df-bsi', 'df-bsiweb']}>
      <Presets items={BSI_PRESETS} onPick={setX} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-3">
          <Slider label="Age" value={x.age} min={18} max={95} unit=" y" onChange={set('age')} />
          <Slider label="BMI" value={x.bmi} min={14} max={45} step={0.5} unit=" kg/m²" onChange={set('bmi')} />
          <Slider label="FEV1" value={x.fev1Pct} min={10} max={130} unit="% pred" onChange={set('fev1Pct')} />
          <Segmented label="Exacerbations, prior 12 months" value={x.exacerbations >= 3 ? '3' : x.exacerbations >= 1 ? '1' : '0'} onChange={(v) => set('exacerbations')(Number(v))}
            options={[{ v: '0', l: '0' }, { v: '1', l: '1-2' }, { v: '3', l: '≥ 3' }]} />
          <Segmented label="MRC dyspnoea grade" value={String(x.mrc) as '1' | '2' | '3' | '4' | '5'} onChange={(v) => set('mrc')(Number(v) as BsiInput['mrc'])}
            options={[{ v: '1', l: '1' }, { v: '2', l: '2' }, { v: '3', l: '3' }, { v: '4', l: '4' }, { v: '5', l: '5' }]} />
        </div>
        <div className="space-y-2">
          <Toggle label="Hospital admission in prior 2 years" on={x.admitted} onChange={set('admitted')} />
          <Toggle label="Chronic P. aeruginosa colonisation" hint="≥ 2 positive cultures ≥ 3 months apart in 1 year" on={x.pseudomonas} onChange={set('pseudomonas')} />
          <Toggle label="Chronic colonisation, other organisms" on={x.otherPpm} onChange={set('otherPpm')} />
          <Toggle label="≥ 3 lobes involved or cystic bronchiectasis" on={x.radiology} onChange={set('radiology')} />
        </div>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[320px] text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Item</th><th className="py-1 pr-2">Your value (scoring)</th><th className="py-1 text-right">Points</th></tr></thead>
          <tbody>
            {r.items.map((i) => (
              <tr key={i.key} className="border-b border-border/50">
                <td className="py-1 pr-2 font-medium">{i.label}</td>
                <td className="py-1 pr-2 text-muted-foreground">{i.detail}</td>
                <td className={cn('py-1 text-right font-semibold tabular-nums', i.points > 0 && 'text-primary')}>{i.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <svg viewBox="0 0 360 56" className="mt-3 h-auto w-full" role="img" aria-label={`BSI total ${r.total} of 26`}>
        <rect x="10" y="18" width={340 * px(4.5) / 100} height="14" fill="hsl(150 60% 45% / .35)" />
        <rect x={10 + 340 * px(4.5) / 100} y="18" width={340 * (px(8.5) - px(4.5)) / 100} height="14" fill="hsl(40 80% 50% / .35)" />
        <rect x={10 + 340 * px(8.5) / 100} y="18" width={340 * (100 - px(8.5)) / 100} height="14" fill="hsl(0 70% 50% / .3)" />
        <text x="12" y="13" fontSize="10" fill="currentColor" className="text-muted-foreground">0-4 mild</text>
        <text x={10 + 340 * px(5) / 100} y="13" fontSize="10" fill="currentColor" className="text-muted-foreground">5-8 moderate</text>
        <text x={10 + 340 * px(9) / 100} y="13" fontSize="10" fill="currentColor" className="text-muted-foreground">≥ 9 severe</text>
        <line x1={10 + 3.4 * px(r.total)} x2={10 + 3.4 * px(r.total)} y1="14" y2="38" stroke="hsl(var(--foreground))" strokeWidth="3" />
        <text x={Math.min(330, Math.max(14, 10 + 3.4 * px(r.total)))} y="52" fontSize="11" textAnchor="middle" fill="currentColor" fontWeight="bold">{r.total}</text>
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="1-y mortality" value={b.mort1} />
        <Stat label="1-y hospitalization" value={b.hosp1} />
        <Stat label="4-y mortality" value={b.mort4} />
        <Stat label="4-y hospitalization" value={b.hosp4} />
      </div>
      <div className="mt-3">
        <Verdict tone={tone} title={`BSI ${r.total}: ${b.label}`}>
          Ranges span the derivation and four validation cohorts. {r.band === 'high' ? 'High risk: review airway clearance, treat chronic Pseudomonas with long-term inhaled antibiotics if exacerbating, and consider a long-term macrolide or brensocatib for frequent exacerbations.' : r.band === 'intermediate' ? 'Intermediate risk: optimise airway clearance and rehabilitation; an exacerbation history of ≥ 2 per year (ERS 2025) is the trigger for preventive therapy.' : 'Low risk: airway clearance and treatment of the underlying cause; monitor sputum microbiology.'}
          <Cite ids={['df-ers2025', 'df-brinsupri']} className="ml-1" />
        </Verdict>
      </div>
    </Frame>
  );
}

/* ─────────────────────────────── 5. ilo-vs-asthma */

function Glottis({ mode }: { mode: LoopMode }) {
  const closed = mode === 'ilo' || mode === 'both';
  // vocal folds drawn as two lines meeting at the anterior commissure (top)
  const gap = closed ? 3 : 26;
  return (
    <svg viewBox="0 0 120 110" className="mx-auto h-auto w-32" role="img" aria-label={closed ? 'Vocal folds adducted during inspiration' : 'Vocal folds abducted during inspiration'}>
      <ellipse cx="60" cy="58" rx="50" ry="46" fill="hsl(350 60% 55% / .18)" stroke="hsl(350 50% 50% / .5)" />
      <path d={`M60 18 L${60 - gap} 92 L${60 + gap} 92 Z`} fill="hsl(var(--foreground) / .85)" />
      <line x1="60" y1="18" x2={60 - gap - 6} y2="94" stroke="hsl(0 0% 96%)" strokeWidth="6" strokeLinecap="round" />
      <line x1="60" y1="18" x2={60 + gap + 6} y2="94" stroke="hsl(0 0% 96%)" strokeWidth="6" strokeLinecap="round" />
      <text x="60" y="108" textAnchor="middle" fontSize="9" fill="currentColor">{closed ? 'adducted on inspiration' : 'open on inspiration'}</text>
    </svg>
  );
}

const ILO_ROWS: { k: string; ilo: string; asthma: string }[] = [
  { k: 'Phase of noise', ilo: 'Inspiratory stridor or "wheeze" heard over the larynx', asthma: 'Expiratory, polyphonic wheeze over the chest' },
  { k: 'Onset and offset', ilo: 'Peaks during exercise, resolves within minutes of stopping', asthma: 'Typically worst after exercise ends; slower to settle, eased by SABA' },
  { k: 'Where it is felt', ilo: 'Throat tightness, choking, voice change', asthma: 'Chest tightness' },
  { k: 'Spirometry at rest', ilo: 'Usually normal', asthma: 'Obstruction or variability' },
  { k: 'Loop', ilo: 'Flattened inspiratory limb, only during an attack', asthma: 'Scooped (concave) expiratory limb' },
  { k: 'Diagnosis', ilo: 'Laryngoscopy during provocation (CLE test)', asthma: 'Variable airflow limitation, challenge testing' },
  { k: 'Response', ilo: 'No response to SABA or ICS; breathing techniques with speech therapy', asthma: 'Responds to SABA and ICS-containing therapy' },
];

function IloVsAsthma() {
  const [mode, setMode] = useState<LoopMode>('ilo');
  const L = useMemo(() => loopShape(mode), [mode]);
  const N = useMemo(() => loopShape('normal'), []);
  const text: Record<LoopMode, { tone: 'ok' | 'warn' | 'stop' | 'info'; title: string; body: string }> = {
    normal: { tone: 'info', title: 'Normal loop', body: 'Triangular expiratory limb, semicircular inspiratory limb.' },
    ilo: { tone: 'warn', title: 'ILO during an attack', body: 'The larynx narrows on inspiration, so the inspiratory limb plateaus while expiration stays normal. Between attacks the loop is usually normal: a normal loop does not exclude ILO.' },
    asthma: { tone: 'warn', title: 'Asthma', body: 'Intrathoracic small-airway obstruction scoops the expiratory limb and lowers PEF; inspiration is preserved.' },
    both: { tone: 'stop', title: 'Asthma and ILO together', body: 'Both limbs are abnormal. In one series 56% of laryngoscopy-confirmed VCD patients also had asthma. Escalating asthma drugs will not fix the laryngeal part; treat both.' },
  };
  const t = text[mode];
  return (
    <Frame id="ilo-vs-asthma" title="ILO or asthma, or both?" sub="Same complaint, different airway: compare the loop, the larynx and the response" src={['df-fretz', 'df-ilo']}>
      <Segmented<LoopMode> label="Show" value={mode} onChange={setMode} options={[{ v: 'normal', l: 'Normal' }, { v: 'ilo', l: 'ILO' }, { v: 'asthma', l: 'Asthma' }, { v: 'both', l: 'Both' }]} />
      <div className="mt-3 grid items-center gap-3 sm:grid-cols-[1fr_auto]">
        <Plot w={360} h={250} x={[0, 5]} y={[-6, 9]} xLabel="Volume (L), from TLC" yLabel="Flow (L/s)" xTicks={[0, 1, 2, 3, 4, 5]} yTicks={[-6, -3, 0, 3, 6, 9]} title="Flow-volume loop">
          {(sx, sy) => (
            <g>
              <line x1={sx(0)} x2={sx(5)} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeOpacity={0.5} className="text-muted-foreground" />
              {mode !== 'normal' && (
                <g opacity={0.35}>
                  <path d={pathOf(N.exp, sx, sy)} fill="none" stroke="currentColor" strokeDasharray="4 3" className="text-muted-foreground" />
                  <path d={pathOf(N.insp, sx, sy)} fill="none" stroke="currentColor" strokeDasharray="4 3" className="text-muted-foreground" />
                </g>
              )}
              <path d={pathOf(L.exp, sx, sy)} fill="none" stroke="hsl(225 70% 55%)" strokeWidth={2.5} />
              <path d={pathOf(L.insp, sx, sy)} fill="none" stroke="hsl(20 80% 52%)" strokeWidth={2.5} />
              <text x={sx(2.6)} y={sy(7.2)} fontSize={10} fill="hsl(225 70% 55%)">expiration</text>
              <text x={sx(2.6)} y={sy(-4.6)} fontSize={10} fill="hsl(20 80% 52%)">inspiration</text>
            </g>
          )}
        </Plot>
        <div className="text-center text-xs text-muted-foreground">
          Laryngoscopy, inspiration
          <Glottis mode={mode} />
        </div>
      </div>
      <div className="mt-2"><Verdict tone={t.tone} title={t.title}>{t.body}</Verdict></div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[340px] text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Clue</th><th className={cn('py-1 pr-2', (mode === 'ilo' || mode === 'both') && 'text-primary')}>ILO</th><th className={cn('py-1', (mode === 'asthma' || mode === 'both') && 'text-primary')}>Asthma</th></tr></thead>
          <tbody>
            {ILO_ROWS.map((r) => (
              <tr key={r.k} className="border-b border-border/50 align-top">
                <td className="py-1 pr-2 font-medium">{r.k}</td>
                <td className={cn('py-1 pr-2', mode === 'asthma' && 'opacity-50')}>{r.ilo}</td>
                <td className={cn('py-1', mode === 'ilo' && 'opacity-50')}>{r.asthma}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Schematic loops. Fixed and variable central-airway patterns in depth: flow-volume loops topic.</p>
    </Frame>
  );
}

/* ─────────────────────────────── 6. restriction-walker */

type Kco = 'high' | 'normal' | 'low';
type Muscle = 'weak' | 'normal';
type CtPat = 'uip' | 'nsip' | 'hp' | 'sarc' | 'drug';
type Wall = 'obesity' | 'chestwall' | 'pleural';

const NODES: Record<string, { x: number; y: number; l1: string; l2: string }> = {
  n0: { x: 210, y: 20, l1: 'Low FVC,', l2: 'normal FEV1/FVC' },
  n1: { x: 210, y: 62, l1: 'Measure TLC', l2: '(plethysmography)' },
  n2: { x: 80, y: 106, l1: 'TLC ≥ LLN:', l2: 'not restriction' },
  n3: { x: 300, y: 106, l1: 'TLC < LLN:', l2: 'restriction' },
  n4: { x: 300, y: 150, l1: 'DLCO with', l2: 'KCO and VA' },
  n5: { x: 200, y: 196, l1: 'KCO normal/low:', l2: 'intrinsic' },
  n6: { x: 350, y: 196, l1: 'KCO high:', l2: 'extrinsic' },
  n7: { x: 110, y: 242, l1: 'HRCT, serology,', l2: 'MDT review' },
  n8: { x: 330, y: 242, l1: 'MIP, MEP, SNIP,', l2: 'supine VC' },
  n9: { x: 90, y: 290, l1: 'ILD', l2: 'pattern' },
  n10: { x: 240, y: 290, l1: 'Weak:', l2: 'neuromuscular' },
  n11: { x: 360, y: 290, l1: 'Normal: chest', l2: 'wall/obesity/pleura' },
};
const EDGES: [string, string][] = [['n0', 'n1'], ['n1', 'n2'], ['n1', 'n3'], ['n3', 'n4'], ['n4', 'n5'], ['n4', 'n6'], ['n5', 'n7'], ['n6', 'n8'], ['n7', 'n9'], ['n8', 'n10'], ['n8', 'n11']];

const CT_TEXT: Record<CtPat, string> = {
  uip: 'UIP pattern (subpleural, basal honeycombing ± traction bronchiectasis): IPF if no cause found. Antifibrotics: nintedanib 150 mg twice daily, pirfenidone 801 mg three times daily, or nerandomilast 18 mg twice daily (FDA 2025).',
  nsip: 'NSIP pattern (ground glass, reticulation, subpleural sparing): look hard for connective tissue disease and drugs.',
  hp: 'HP features (mosaic attenuation, air trapping, centrilobular nodules): take the exposure history; BAL lymphocytes. Fibrotic HP can progress.',
  sarc: 'Perilymphatic nodules and symmetric hilar nodes: sarcoidosis. Biopsy the most accessible site; screen heart, eyes, calcium.',
  drug: 'Drug-induced pneumonitis: stop the suspected drug and check its known lung toxicity.',
};
const WALL_TEXT: Record<Wall, string> = {
  obesity: 'Obesity: ERV and FRC fall first; TLC falls below LLN mainly in severe obesity (BMI ≥ 40). A low TLC at lower BMI needs another cause.',
  chestwall: 'Chest wall: kyphoscoliosis, thoracoplasty, ankylosing spondylitis. Watch for nocturnal hypoventilation.',
  pleural: 'Pleural: large effusion, fibrothorax, trapped lung, pneumonectomy. KCO is high because the remaining lung is normal.',
};

function RestrictionWalker() {
  const [tlc, setTlc] = useState<'low' | 'normal' | null>(null);
  const [kco, setKco] = useState<Kco | null>(null);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [ct, setCt] = useState<CtPat | null>(null);
  const [wall, setWall] = useState<Wall | null>(null);
  const reset = () => { setTlc(null); setKco(null); setMuscle(null); setCt(null); setWall(null); };
  const cls = tlc ? classifyRestriction(tlc === 'low', kco ?? 'unknown') : null;

  const active = new Set<string>(['n0', 'n1']);
  if (tlc === 'normal') active.add('n2');
  if (tlc === 'low') { active.add('n3'); active.add('n4'); }
  if (cls === 1) { active.add('n5'); active.add('n7'); if (ct) active.add('n9'); }
  if (cls === 2) { active.add('n6'); active.add('n8'); if (muscle === 'weak') active.add('n10'); if (muscle === 'normal') active.add('n11'); }

  let q: { text: string; opts: { label: string; on: () => void }[] } | null = null;
  let result: { tone: 'ok' | 'warn' | 'stop' | 'info'; title: string; body: ReactNode } | null = null;
  if (!tlc) q = { text: 'Spirometry shows low FVC with a normal ratio. Spirometry cannot confirm restriction. What is the TLC?', opts: [{ label: 'TLC below LLN (z < -1.645)', on: () => setTlc('low') }, { label: 'TLC at or above LLN', on: () => setTlc('normal') }] };
  else if (tlc === 'normal') result = { tone: 'info', title: 'Not restriction', body: 'A low FVC with normal TLC is a non-specific pattern (or PRISm when FEV1 is also low): consider air trapping, poor effort, early obstruction or obesity. Repeat testing; do not label restriction.' };
  else if (!kco) q = { text: 'TLC is low. What do DLCO and KCO show (with VA near TLC)?', opts: [{ label: 'KCO supra-normal', on: () => setKco('high') }, { label: 'KCO normal', on: () => setKco('normal') }, { label: 'KCO low', on: () => setKco('low') }] };
  else if (cls === 1 && !ct) q = { text: 'Intrinsic (parenchymal) restriction. What does the HRCT show?', opts: [
    { label: 'UIP pattern', on: () => setCt('uip') }, { label: 'NSIP pattern', on: () => setCt('nsip') }, { label: 'Mosaic, centrilobular nodules', on: () => setCt('hp') },
    { label: 'Perilymphatic nodules, hilar nodes', on: () => setCt('sarc') }, { label: 'New infiltrates on a culprit drug', on: () => setCt('drug') }] };
  else if (cls === 1 && ct) result = { tone: 'warn', title: 'Intrinsic restriction: interstitial lung disease', body: <>{CT_TEXT[ct]} Track FVC and DLCO: an absolute fall of ≥ 5% predicted in FVC or ≥ 10% predicted in DLCO within a year is physiological progression (PPF criteria). <Cite ids={['df-ipf2022', 'df-jascayd', 'df-ofev', 'df-esbriet']} /></> };
  else if (cls === 2 && !muscle) q = { text: 'Extrinsic (extraparenchymal) restriction: the lung is normal, the pump or its box is not. Respiratory muscle tests?', opts: [{ label: 'Low MIP/MEP/SNIP or supine VC fall ≥ 15%', on: () => setMuscle('weak') }, { label: 'Muscle tests normal', on: () => setMuscle('normal') }] };
  else if (cls === 2 && muscle === 'weak') result = { tone: 'stop', title: 'Neuromuscular restriction', body: <>Supine VC fall ≥ 15% points to bilateral diaphragm weakness; severe bilateral weakness can drop VC by 30% or more supine. Follow FVC, MIP and MEP serially; use the neuromuscular monitor for intubation and NIV thresholds. <Cite ids={['df-laveneziana', 'df-brault', 'df-chestnmd']} /></> };
  else if (cls === 2 && muscle === 'normal' && !wall) q = { text: 'What is the extrinsic cause?', opts: [{ label: 'Obesity', on: () => setWall('obesity') }, { label: 'Chest wall deformity', on: () => setWall('chestwall') }, { label: 'Pleural disease or resection', on: () => setWall('pleural') }] };
  else if (cls === 2 && wall) result = { tone: 'info', title: 'Chest wall, obesity or pleural restriction', body: <>{WALL_TEXT[wall]} <Cite ids={['df-barkous', 'df-dixon']} /></> };

  return (
    <Frame id="restriction-walker" title="Restrictive physiology: the stepwise algorithm" sub="TLC confirms restriction; KCO splits intrinsic from extrinsic; muscle tests split the pump from the box" src={['df-barkous', 'df-stanojevic']}>
      <svg viewBox="0 0 420 312" className="h-auto w-full" role="img" aria-label="Restrictive algorithm with your path highlighted">
        {EDGES.map(([a, b]) => {
          const A = NODES[a]; const B = NODES[b]; const on = active.has(a) && active.has(b);
          return <line key={a + b} x1={A.x} y1={A.y + 15} x2={B.x} y2={B.y - 15} stroke={on ? 'hsl(160 70% 40%)' : 'currentColor'} strokeOpacity={on ? 1 : 0.25} strokeWidth={on ? 2.5 : 1} className="text-muted-foreground" />;
        })}
        {Object.entries(NODES).map(([k, n]) => {
          const on = active.has(k);
          return (
            <g key={k}>
              <rect x={n.x - 58} y={n.y - 16} width={116} height={32} rx={8} fill={on ? 'hsl(160 70% 42% / .2)' : 'hsl(var(--muted))'} stroke={on ? 'hsl(160 70% 40%)' : 'currentColor'} strokeOpacity={on ? 1 : 0.25} strokeWidth={on ? 2 : 1} className="text-muted-foreground" />
              <text x={n.x} y={n.y - 3} textAnchor="middle" fontSize={10} fill="currentColor" fontWeight={on ? 700 : 400}>{n.l1}</text>
              <text x={n.x} y={n.y + 10} textAnchor="middle" fontSize={10} fill="currentColor" fontWeight={on ? 700 : 400}>{n.l2}</text>
            </g>
          );
        })}
      </svg>
      <div className="mt-3" aria-live="polite">
        {q && (
          <div className="fade-in">
            <div className="font-medium">{q.text}</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {q.opts.map((o) => <button key={o.label} type="button" onClick={o.on} className="rounded-xl border p-2.5 text-left text-sm transition hover:border-primary hover:bg-primary/5">{o.label}</button>)}
            </div>
          </div>
        )}
        {result && <Verdict tone={result.tone} title={result.title}>{result.body}</Verdict>}
      </div>
      <div className="mt-3"><Button variant="outline" onClick={reset}><RotateCcw className="h-4 w-4" /> Start over</Button></div>
    </Frame>
  );
}

/* ─────────────────────────────── 7. nm-monitor */

const NM_DEFAULT: NmInput = { weightKg: 75, fvcMl: 1600, fvcPct: 38, mip: 28, mep: 35, uprightL: 1.6, supineL: 1.25, symptoms: true, paco2: 42 };
const NM_PRESETS: { label: string; value: NmInput }[] = [
  { label: 'GBS day 3, worsening', value: NM_DEFAULT },
  { label: 'Myasthenic crisis, early', value: { weightKg: 62, fvcMl: 1700, fvcPct: 48, mip: 38, mep: 45, uprightL: 1.7, supineL: 1.5, symptoms: true, paco2: 40 } },
  { label: 'ALS clinic', value: { weightKg: 70, fvcMl: 2300, fvcPct: 62, mip: 52, mep: 60, uprightL: 2.3, supineL: 1.8, symptoms: true, paco2: 44 } },
  { label: 'Duchenne, 15 y', value: { weightKg: 48, fvcMl: 1400, fvcPct: 41, mip: 40, mep: 32, uprightL: 1.4, supineL: 1.25, symptoms: false, paco2: 47 } },
];

function NmMonitor() {
  const [x, setX] = useState<NmInput>(NM_DEFAULT);
  const set = <K extends keyof NmInput>(k: K) => (v: NmInput[K]) => setX((s) => ({ ...s, [k]: v }));
  const s = nmSummary(x);
  const c = Object.fromEntries(s.checks.map((k) => [k.key, k]));
  const gbsTone = s.gbsCount >= 2 ? 'stop' : s.gbsCount === 1 ? 'warn' : 'ok';
  const nivTone = s.nivCount >= 1 ? 'warn' : 'ok';
  const supinePct = x.uprightL > 0 ? Math.max(0, ((x.uprightL - x.supineL) / x.uprightL) * 100) : 0;
  return (
    <Frame id="nm-monitor" title="Neuromuscular respiratory monitor" sub="GBS, myasthenic crisis, ALS and muscular dystrophy: bedside numbers against published thresholds" src={['df-lawn', 'df-chestnmd', 'df-laveneziana', 'df-egris']}>
      <Presets items={NM_PRESETS} onPick={setX} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Slider label="Weight" value={x.weightKg} min={20} max={150} unit=" kg" onChange={set('weightKg')} />
        <Slider label="FVC" value={x.fvcMl} min={200} max={6000} step={50} unit=" mL" onChange={set('fvcMl')} />
        <Slider label="FVC % predicted" value={x.fvcPct} min={5} max={130} unit="%" onChange={set('fvcPct')} />
        <Slider label="MIP (magnitude)" value={x.mip} min={0} max={150} unit=" cmH₂O" onChange={set('mip')} hint="Reported as a negative pressure; enter its size" />
        <Slider label="MEP" value={x.mep} min={0} max={200} unit=" cmH₂O" onChange={set('mep')} />
        <Slider label="Awake PaCO₂" value={x.paco2} min={30} max={80} unit=" mmHg" onChange={set('paco2')} />
        <Slider label="VC upright" value={x.uprightL} min={0.3} max={6} step={0.05} unit=" L" onChange={set('uprightL')} />
        <Slider label="VC supine" value={Math.min(x.supineL, x.uprightL)} min={0.2} max={6} step={0.05} unit=" L" onChange={(v) => set('supineL')(Math.min(v, x.uprightL))} />
      </div>
      <div className="mt-2"><Toggle label="Symptoms of hypoventilation" hint="Orthopnea, morning headache, poor sleep, fatigue" on={x.symptoms} onChange={set('symptoms')} /></div>
      <h4 className="mb-2 mt-4 text-sm font-semibold">Intubation risk in GBS (the 20/30/40 rule) <Cite ids={['df-lawn']} /></h4>
      <div className="grid gap-2 sm:grid-cols-3">
        <Gauge label="FVC" value={x.weightKg > 0 ? x.fvcMl / x.weightKg : 0} unit="mL/kg" min={0} max={70} mark={20} met={c.fvckg.met} note="< 20 mL/kg" src="df-lawn" />
        <Gauge label="MIP" value={x.mip} unit="cmH₂O" min={0} max={120} mark={30} met={c.mip30.met} note="weaker than 30" src="df-lawn" />
        <Gauge label="MEP" value={x.mep} unit="cmH₂O" min={0} max={150} mark={40} met={c.mep40.met} note="< 40" src="df-lawn" />
      </div>
      <div className="mt-2"><Verdict tone={gbsTone} title={`${s.gbsCount} of 3 GBS thresholds met`}>
        {s.gbsCount >= 2 ? 'High risk of respiratory failure: ICU, prepare elective intubation before gas exchange fails. A fall of > 30% in VC, MIP or MEP also predicts ventilation.' : s.gbsCount === 1 ? 'Rising risk: measure every few hours; bulbar or bilateral facial weakness, rapid progression or dysautonomia add risk.' : 'Below the thresholds now. Keep serial measurements; the course is unpredictable. EGRIS at admission (0-7) gives a 1-91% chance of ventilation in week 1.'}
        {' '}In myasthenic crisis the same numbers are used by extension; they were derived in GBS.
      </Verdict></div>
      <h4 className="mb-2 mt-4 text-sm font-semibold">Chronic NIV criteria (CHEST 2023) and diaphragm <Cite ids={['df-chestnmd', 'df-laveneziana']} /></h4>
      <div className="grid gap-2 sm:grid-cols-2">
        <Gauge label="FVC % predicted" value={x.fvcPct} unit="%" min={0} max={120} mark={x.symptoms ? 80 : 50} met={c.fvc50.met} note={x.symptoms ? '< 80% with symptoms' : '< 50%'} src="df-chestnmd" />
        <Gauge label="MIP" value={x.mip} unit="cmH₂O" min={0} max={120} mark={60} met={c.mip60.met} note="weaker than 60" src="df-chestnmd" />
        <Gauge label="Awake PaCO₂" value={x.paco2} unit="mmHg" min={30} max={80} mark={45} met={c.co2.met} note="> 45 mmHg" src="df-chestnmd" />
        <Gauge label="Supine VC fall" value={supinePct} unit="%" min={0} max={50} mark={15} met={c.supine15.met} note="≥ 15%" src="df-laveneziana" />
      </div>
      <div className="mt-2"><Verdict tone={nivTone} title={s.nivCount ? `${s.nivCount} NIV criterion${s.nivCount > 1 ? 'a' : ''} met` : 'No NIV criterion met'}>
        {s.nivCount ? 'Supports starting NIV (CHEST 2023). Polysomnography is not required in adults; PFT criteria alone may be adequate. CMS coverage in the US: PaCO₂ ≥ 45 mmHg or FVC < 50%.' : 'Repeat PFT about every 6 months, sooner with symptoms. Consider supine testing: VC can fall below thresholds only when lying down.'}
        <Cite ids={['df-mda']} className="ml-1" />
      </Verdict></div>
    </Frame>
  );
}

/* ─────────────────────────────── 8. obesity-pft */

function ObesityPft() {
  const [bmi, setBmi] = useState(35);
  const [child, setChild] = useState(false);
  const v = obesityVolumes(bmi);
  const lean = obesityVolumes(20);
  const scale = (l: number) => (l / 6.5) * 200; // px for litres
  const Col = ({ x, d, label }: { x: number; d: typeof v; label: string }) => {
    const base = 230;
    const rvH = scale(d.rv); const ervH = scale(d.erv); const icH = scale(Math.max(0, d.ic));
    return (
      <g>
        <rect x={x} y={base - rvH} width={70} height={rvH} fill="hsl(220 15% 55% / .55)" />
        <rect x={x} y={base - rvH - ervH} width={70} height={ervH} fill="hsl(30 85% 55% / .75)" />
        <rect x={x} y={base - rvH - ervH - icH} width={70} height={icH} fill="hsl(200 75% 50% / .55)" />
        <line x1={x - 6} x2={x + 76} y1={base - rvH - ervH} y2={base - rvH - ervH} stroke="hsl(var(--foreground))" strokeWidth={2} strokeDasharray="5 3" />
        <text x={x + 35} y={base - rvH / 2 + 4} textAnchor="middle" fontSize={10} fill="currentColor">RV {d.rv.toFixed(1)}</text>
        {ervH > 12 && <text x={x + 35} y={base - rvH - ervH / 2 + 4} textAnchor="middle" fontSize={10} fill="currentColor">ERV {d.erv.toFixed(2)}</text>}
        <text x={x + 35} y={base - rvH - ervH - icH / 2 + 4} textAnchor="middle" fontSize={10} fill="currentColor">IC {d.ic.toFixed(1)}</text>
        <text x={x + 35} y={base - rvH - ervH - icH - 6} textAnchor="middle" fontSize={10} fill="currentColor" fontWeight="bold">TLC {d.tlc.toFixed(2)} L</text>
        <text x={x + 35} y={base + 16} textAnchor="middle" fontSize={11} fill="currentColor">{label}</text>
      </g>
    );
  };
  return (
    <Frame id="obesity-pft" title="Obesity and lung volumes" sub="ERV and FRC fall first and fastest; TLC holds until obesity is severe" src={['df-jones', 'df-dixon', 'df-barkous']}>
      <Slider label="BMI" value={bmi} min={18} max={60} unit=" kg/m²" onChange={setBmi} hint="Model anchored to Jones & Nzekwu: at BMI 30, ERV is 47% and FRC 75% of the BMI-20 value" />
      <div className="mt-2"><Toggle label="Child or adolescent" on={child} onChange={setChild} /></div>
      <div className="mt-3 grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <svg viewBox="0 0 260 250" className="h-auto w-full" role="img" aria-label={`Lung volume boxes, lean versus BMI ${bmi}`}>
          <Col x={30} d={lean} label="BMI 20" />
          <Col x={160} d={v} label={`BMI ${bmi}`} />
          <text x={130} y={244} textAnchor="middle" fontSize={9} fill="currentColor" className="text-muted-foreground">dashed line = FRC (end-expiratory level)</text>
        </svg>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="ERV vs BMI 20" value={`${Math.round(v.ervRatio * 100)}%`} tone={v.ervRatio < 0.5 ? 'hsl(0 70% 50%)' : undefined} />
          <Stat label="FRC vs BMI 20" value={`${Math.round(v.frcRatio * 100)}%`} />
          <Stat label="TLC vs BMI 20" value={`${Math.round(v.tlcRatio * 100)}%`} />
          <Stat label="RV" value="≈ unchanged" />
          <Stat label="FEV1/FVC" value={child ? 'often lower' : bmi > 62 ? 'may fall' : 'unchanged'} />
          <Stat label="DLCO" value="variable" />
        </div>
      </div>
      <div className="mt-3" aria-live="polite">
        <Verdict tone={bmi >= 40 ? 'warn' : 'info'} title={bmi >= 40 ? 'Severe obesity: TLC may fall below LLN' : bmi >= 30 ? 'Obesity: low ERV and FRC, TLC preserved' : bmi >= 25 ? 'Overweight: the steepest fall in ERV happens here' : 'Lean range'}>
          {bmi >= 40 ? 'TLC falls below LLN mainly in severe obesity (BMI ≥ 40). ' : 'A TLC below LLN at this BMI needs another explanation (ILD, muscle, pleura). '}
          Breathing near RV closes small airways at the lung bases and can cause wheeze and dyspnea without asthma. {child ? 'In children, obesity is linked to supra-normal FEV1 and FVC with a lower FEV1/FVC ratio (dysanapsis), which can mimic obstruction.' : 'In adults FEV1 and FVC fall slightly and the ratio is usually unaffected unless BMI exceeds 62. DLCO findings conflict: normal, low, or high in severe obesity.'}
        </Verdict>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Illustrative model: lean volumes RV {LEAN.rv} L, ERV {LEAN.erv} L, IC {LEAN.ic} L; ERV falls exponentially, RV fixed, TLC falls 0.5% per BMI unit above 20. Only the BMI-30 anchors come from the paper.</p>
    </Frame>
  );
}

export const TOOLS_DIFF: Record<string, () => ReactElement> = {
  'overlap-sorter': () => <OverlapSorter />,
  'overlap-walker': () => <OverlapWalker />,
  'dyspnea-engine': () => <DyspneaEngine />,
  'bronchiectasis-bsi': () => <BronchiectasisBsi />,
  'ilo-vs-asthma': () => <IloVsAsthma />,
  'restriction-walker': () => <RestrictionWalker />,
  'nm-monitor': () => <NmMonitor />,
  'obesity-pft': () => <ObesityPft />,
};
