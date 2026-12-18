/* eslint-disable react-refresh/only-export-components -- this module exports a tool registry object, as the shared brief requires */
import { useMemo, useState, type ReactElement } from 'react';
import { Check, ChevronRight, RotateCcw } from 'lucide-react';
import { Frame, Stat } from './Frame';
import { Segmented, Slider, Toggle, Verdict, type Tone } from '@/components/ui/Controls';
import { Button } from '@/components/ui/Button';
import { Cite } from '@/components/ui/Cite';
import { cn } from '@/lib/utils';
import {
  acuteDoses, attackSeverity, biologics, dischargeReady, omalizumabDose, pramBand, pramSpo2Points, pramTotal,
  SEV_NAME, t2Status, type Alert, type BioStatus, type PramInput, type Sev, type Speech,
} from '@/lib/clinical/asthma2';

const sevTone: Tone[] = ['ok', 'warn', 'stop', 'stop'];
const sevHue = [145, 40, 15, 340];

/* ═════════════ 1. GINA difficult-to-treat & severe asthma decision tree */
interface Stage { id: string; n: string; title: string; who: 'pc' | 'spec'; items: string[]; action: string }
const STAGES: Stage[] = [
  { id: 's1', n: '1', title: 'Confirm the diagnosis', who: 'pc', items: ['Spirometry with bronchodilator responsiveness, or variable PEF, documented', 'Differential considered: COPD, inducible laryngeal obstruction, dysfunctional breathing, heart failure, bronchiectasis', 'Step down treatment to confirm if the diagnosis is shaky (specialist)'], action: 'If the diagnosis is not asthma, treat the real condition.' },
  { id: 's2', n: '2', title: 'Look for contributing factors', who: 'pc', items: ['Watch the inhaler technique (wrong in up to 80%)', 'Ask about adherence empathically; check refill records', 'Comorbidities: obesity, GERD, chronic rhinosinusitis, OSA, anxiety/depression, ILO, COPD', 'Exposures: smoking, vaping, allergens if sensitized, molds, pollution, work', 'Drugs: β-blockers (including eye drops), NSAIDs in aspirin-exacerbated disease'], action: 'Fix each one; most "severe" asthma is difficult-to-treat, not severe.' },
  { id: 's3', n: '3', title: 'Review and optimize management', who: 'pc', items: ['Education and a written action plan', 'Switch to ICS-formoterol MART if available', 'Add LAMA or LTRA to medium-dose ICS-LABA (note montelukast neuropsychiatric warning)', 'Consider a 3–6 month trial of high-dose ICS-LABA', 'Non-drug: smoking cessation, exercise, weight loss, vaccines'], action: 'Optimize, then reassess.' },
  { id: 's4', n: '4', title: 'Review response after ~3–6 months', who: 'pc', items: ['Symptom control (ACT/ACQ) re-measured', 'Exacerbations and OCS courses counted', 'Still uncontrolled on high-dose ICS-LABA, or worsens when stepped down?'], action: 'Controlled: step down. Still uncontrolled: this is likely severe asthma; refer.' },
  { id: 's5', n: '5', title: 'Investigate further, support the patient', who: 'spec', items: ['CXR or HRCT: mucus plugs, bronchiectasis, emphysema', 'Skin prick or specific IgE', 'Eos ≥300/µL: exclude parasites; Strongyloides serology before OCS or biologic', 'Eos ≥1500/µL: consider EGPA or another hypereosinophilic cause', 'Screen ABPA; bone density, glucose, eyes if frequent OCS'], action: 'Severe asthma clinic: confirm, phenotype, minimize OCS.' },
  { id: 's6', n: '6', title: 'Assess the severe asthma phenotype', who: 'spec', items: ['Blood eosinophils ≥150/µL', 'FeNO ≥20 ppb', 'Sputum eosinophils ≥2%', 'Clinically allergen-driven', 'Test before OCS, ≥1–2 weeks after a course, or on the lowest OCS dose; repeat up to 3 times'], action: 'Any one positive = Type 2 inflammation (or possible if on maintenance OCS).' },
  { id: 's7', n: '7', title: 'Non-biologic options; is a biologic available?', who: 'spec', items: ['No Type 2 (7.1): optimize, consider azithromycin (adults), LAMA, avoid OCS where possible; bronchial thermoplasty only in a registry', 'Type 2 present (7.2): check adherence with high-dose ICS, consider LAMA, azithromycin, allergen immunotherapy once controlled', '7.3: is a Type 2-targeted biologic available and affordable?'], action: 'If no biologic: high-dose ICS-LABA ± LAMA ± azithromycin; lowest OCS dose.' },
  { id: 's8', n: '8', title: 'Add a Type 2-targeted biologic', who: 'spec', items: ['Match eligibility: payer criteria, exacerbations, biomarkers', 'Weigh predictors: eos, FeNO, age at onset, nasal polyps, eczema', 'Weigh route, interval, cost and patient preference', 'Trial ≥4 months (6 months for depemokimab)'], action: 'Use the biologic picker below.' },
  { id: 's9', n: '9', title: 'Review the response', who: 'spec', items: ['Exacerbations, symptom control, lung function', 'OCS dose and side effects; patient satisfaction', 'Good: reduce OCS first (check adrenal function), then add-on inhalers, then ICS-LABA dose after 3–6 months; never stop ICS', 'Unclear: extend to 6–12 months. No response: switch biologic'], action: 'Withdraw a biologic only after ≥12 months well controlled on medium-dose ICS.' },
  { id: 's10', n: '10', title: 'Continue collaborative care', who: 'spec', items: ['Review every 3–6 months', 'Shared care between specialist and primary care', 'Bone health, vaccines, mental health'], action: 'Severe asthma is a chronic, multidisciplinary condition.' },
];
function SevereWalker() {
  const [cur, setCur] = useState(0);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [t2, setT2] = useState<'yes' | 'no'>('yes');
  const st = STAGES[cur];
  const key = (s: number, k: number) => `${STAGES[s].id}-${k}`;
  const countDone = (s: number) => STAGES[s].items.filter((_, k) => done[key(s, k)]).length;
  const total = STAGES.reduce((a, s) => a + s.items.length, 0);
  const all = Object.values(done).filter(Boolean).length;
  return (
    <Frame id="severe-walker" title="GINA difficult-to-treat & severe asthma decision tree" sub="Ten stages: tap a stage, tick what is done, read what to do next." src={['sa-gina-severe']}>
      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <ol className="space-y-1" aria-label="Stages">
          {STAGES.map((s, i) => {
            const c = countDone(i);
            const full = c === s.items.length;
            const skip = s.id === 's8' && t2 === 'no';
            return (
              <li key={s.id}>
                <button type="button" onClick={() => setCur(i)} aria-current={i === cur}
                  className={cn('flex w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left text-sm transition', i === cur ? 'border-primary bg-primary/10' : 'hover:bg-muted', skip && 'opacity-50')}>
                  <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white', full ? 'bg-emerald-600' : s.who === 'pc' ? 'bg-sky-600' : 'bg-violet-600')}>
                    {full ? <Check className="h-3.5 w-3.5" /> : s.n}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{c}/{s.items.length}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-sky-600/15 px-2 py-0.5 text-sky-700 dark:text-sky-300">Stages 1–4: primary care or specialist</span>
            <span className="rounded-full bg-violet-600/15 px-2 py-0.5 text-violet-700 dark:text-violet-300">Stages 5–10: specialist / severe asthma clinic</span>
          </div>
          <h4 className="font-semibold">Stage {st.n}: {st.title}</h4>
          <ul className="mt-2 space-y-1.5">
            {st.items.map((it, k) => (
              <li key={it}>
                <label className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-sm hover:bg-muted">
                  <input type="checkbox" className="mt-0.5" checked={!!done[key(cur, k)]} onChange={(e) => setDone({ ...done, [key(cur, k)]: e.target.checked })} />
                  <span>{it}</span>
                </label>
              </li>
            ))}
          </ul>
          {st.id === 's6' && (
            <div className="mt-2">
              <Segmented label="Evidence of Type 2 inflammation?" value={t2} onChange={setT2} options={[{ v: 'yes', l: 'Yes (any marker)' }, { v: 'no', l: 'No' }]} />
            </div>
          )}
          <div className="mt-3">
            <Verdict tone={st.id === 's7' && t2 === 'no' ? 'warn' : 'info'} title="What to do here">
              {st.id === 's7' ? (t2 === 'no' ? 'Stage 7.1 (no Type 2): no biologic targets this; tezepelumab is the only biologic with no biomarker requirement. Consider azithromycin (adults; check sputum for atypical mycobacteria and QTc first), LAMA, and minimizing OCS.' : 'Stage 7.2–7.3 (Type 2 present): check high-dose ICS adherence, consider LAMA, azithromycin or allergen immunotherapy, then ask whether a biologic is available and affordable.') : st.action}
            </Verdict>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground" aria-live="polite">{all} of {total} checklist items ticked</span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setDone({}); setCur(0); }}><RotateCcw className="h-4 w-4" /> Reset</Button>
              <Button disabled={cur === STAGES.length - 1} onClick={() => setCur(Math.min(STAGES.length - 1, cur + 1))}>Next stage <ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/* ═════════════ 2. Biologic picker */
const statusUi: Record<BioStatus, { l: string; cls: string }> = {
  eligible: { l: 'Eligible', cls: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' },
  check: { l: 'Label fits: check payer', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200' },
  no: { l: 'Not eligible', cls: 'bg-rose-500/15 text-rose-800 dark:text-rose-200' },
  age: { l: 'Not FDA-approved at this age', cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300' },
};
const BIO_PRESETS = [
  { l: 'Allergic teen', v: { age: 15, eos: 220, feno: 32, ige: 180, weight: 58, sensitized: true, maintOCS: false, polyps: false, eczema: true, exacerbations: 2 } },
  { l: 'Adult-onset + polyps', v: { age: 52, eos: 640, feno: 48, ige: 60, weight: 82, sensitized: false, maintOCS: false, polyps: true, eczema: false, exacerbations: 3 } },
  { l: 'OCS-dependent', v: { age: 45, eos: 90, feno: 18, ige: 40, weight: 90, sensitized: false, maintOCS: true, polyps: false, eczema: false, exacerbations: 2 } },
  { l: 'Child 8 y', v: { age: 8, eos: 400, feno: 40, ige: 600, weight: 26, sensitized: true, maintOCS: false, polyps: false, eczema: false, exacerbations: 2 } },
];
function BiologicPicker() {
  const [v, setV] = useState(BIO_PRESETS[0].v);
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV({ ...v, [k]: x });
  const rows = useMemo(() => biologics(v), [v]);
  const oma = omalizumabDose(v.ige, v.weight, v.age);
  return (
    <Frame id="biologic-picker" title="Biologic picker" sub="Each biologic checked against its FDA label age and the GINA 2026 eligibility examples." src={['sa-gina-severe', 'sa-ersats2020']}>
      <div className="mb-3 flex flex-wrap gap-2">
        {BIO_PRESETS.map((p) => <Button key={p.l} variant="soft" className="px-3 py-1 text-xs" onClick={() => setV(p.v)}>{p.l}</Button>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Slider label="Age" value={v.age} min={1} max={90} unit=" y" onChange={(x) => set('age', x)} />
        <Slider label="Weight" value={v.weight} min={10} max={160} unit=" kg" onChange={(x) => set('weight', x)} />
        <Slider label="Blood eosinophils" value={v.eos} min={0} max={2000} step={10} unit="/µL" onChange={(x) => set('eos', x)} hint="Lines that matter: 150, 300, 1500" />
        <Slider label="FeNO" value={v.feno} min={0} max={150} unit=" ppb" onChange={(x) => set('feno', x)} hint="GINA Type 2: ≥20; dupilumab example: ≥25" />
        <Slider label="Total IgE" value={v.ige} min={0} max={2000} step={10} unit=" IU/mL" onChange={(x) => set('ige', x)} hint="Omalizumab tables: 30–700 (≥12 y), 30–1300 (6–11 y)" />
        <Slider label="Severe exacerbations, past 12 months" value={v.exacerbations} min={0} max={8} onChange={(x) => set('exacerbations', x)} />
        <Toggle label="Sensitized to a perennial aeroallergen" on={v.sensitized} onChange={(x) => set('sensitized', x)} />
        <Toggle label="Maintenance oral corticosteroids" on={v.maintOCS} onChange={(x) => set('maintOCS', x)} />
        <Toggle label="Nasal polyps (CRSwNP)" on={v.polyps} onChange={(x) => set('polyps', x)} />
        <Toggle label="Atopic dermatitis" on={v.eczema} onChange={(x) => set('eczema', x)} />
      </div>
      <div className="mt-4 overflow-x-auto" aria-live="polite">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr><th className="p-2">Biologic (target)</th><th className="p-2">Status and why</th><th className="p-2">Dose, route, interval</th><th className="p-2">Label age</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t align-top">
                <td className="p-2"><div className="font-medium">{r.drug}</div><div className="text-xs text-muted-foreground">{r.target}</div><Cite ids={r.src} className="mt-1" /></td>
                <td className="p-2">
                  <span className={cn('inline-block rounded-full px-2 py-0.5 text-xs font-semibold', statusUi[r.status].cls)}>{statusUi[r.status].l}</span>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">{r.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
                  {r.extras.length > 0 && <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{r.extras.map((x) => <li key={x}>• {x}</li>)}</ul>}
                </td>
                <td className="p-2 text-xs">{r.dose}<div className="text-muted-foreground">{r.route}</div></td>
                <td className="p-2 text-xs">{r.labelAge}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 rounded-xl bg-muted/60 p-3 text-sm">
        <div className="font-semibold">Omalizumab dose lookup</div>
        {oma.label ? (
          <p className="mt-1">Label Table 1: <b>{oma.label.mg} mg SC every {oma.label.everyWeeks} weeks</b> ({Math.ceil(oma.label.mg / 150)} injection{oma.label.mg > 150 ? 's' : ''}, ≤150 mg per site).</p>
        ) : <p className="mt-1">{oma.note}</p>}
        <p className="mt-1 text-xs text-muted-foreground">Trial dosing rule (label section 14): at least 0.016 mg/kg per IU/mL every 4 weeks = 0.016 × {v.weight} × {v.ige} ≈ {oma.formulaMgPer4w} mg per 4 weeks. IgE is measured once before starting; it rises on treatment, so never re-dose from a new IgE. Re-dose only for a significant weight change.</p>
        <Cite ids={['sa-lbl-xolair']} className="mt-1" />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">ERS/ATS 2020 suggests eos ≥150/µL to start anti-IL-5 in adults and eos ≥260/µL or FeNO ≥19.5 ppb to predict anti-IgE response. Payer criteria vary.</p>
    </Frame>
  );
}

/* ═════════════ 3. Type 2 gauge */
function Gauge({ label, value, max, unit, marks, hue }: { label: string; value: number; max: number; unit: string; marks: { v: number; l: string }[]; hue: number }) {
  const W = 320; const x = (v: number) => 10 + (Math.min(max, Math.max(0, v)) / max) * (W - 20);
  const hit = marks.length > 0 && value >= marks[0].v;
  return (
    <div>
      <div className="flex justify-between text-sm"><span className="font-medium">{label}</span><span className="tabular-nums font-semibold" style={{ color: hit ? `hsl(${hue} 70% 45%)` : undefined }}>{value}{unit}</span></div>
      <svg viewBox={`0 0 ${W} 44`} className="h-auto w-full" role="img" aria-label={`${label} ${value}${unit}; thresholds ${marks.map((m) => m.l).join(', ')}`}>
        <rect x={10} y={14} width={W - 20} height={10} rx={5} fill="currentColor" className="text-muted-foreground" fillOpacity={0.18} />
        <rect x={10} y={14} width={Math.max(0, x(value) - 10)} height={10} rx={5} fill={`hsl(${hue} 70% 50%)`} fillOpacity={hit ? 0.9 : 0.45} />
        {marks.map((m) => (
          <g key={m.l}>
            <line x1={x(m.v)} x2={x(m.v)} y1={9} y2={29} stroke="currentColor" className="text-foreground" strokeWidth={1.5} />
            <text x={x(m.v)} y={40} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{m.l}</text>
          </g>
        ))}
        <circle cx={x(value)} cy={19} r={6} fill={`hsl(${hue} 70% 45%)`} stroke="white" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
function T2Gauge() {
  const [eos, setEos] = useState(260);
  const [feno, setFeno] = useState(18);
  const [useSputum, setUseSputum] = useState(false);
  const [sputum, setSputum] = useState(1);
  const [allergen, setAllergen] = useState(false);
  const [ocs, setOcs] = useState(false);
  const r = t2Status({ eos, feno, sputum: useSputum ? sputum : null, allergen, maintOCS: ocs });
  return (
    <Frame id="t2-gauge" title="Type 2 inflammation gauge" sub="Any one marker over its GINA 2026 line means Type 2 airway inflammation." src={['sa-gina-severe']}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Slider label="Blood eosinophils" value={eos} min={0} max={1600} step={10} unit="/µL" onChange={setEos} />
          <Slider label="FeNO" value={feno} min={0} max={120} unit=" ppb" onChange={setFeno} />
          <Toggle label="Sputum eosinophils measured" on={useSputum} onChange={setUseSputum} />
          {useSputum && <Slider label="Sputum eosinophils" value={sputum} min={0} max={20} step={0.5} unit="%" onChange={setSputum} />}
          <Toggle label="Clinically allergen-driven" hint="Symptoms with exposure + sensitization" on={allergen} onChange={setAllergen} />
          <Toggle label="On maintenance OCS" hint="Suppresses eos and FeNO" on={ocs} onChange={setOcs} />
        </div>
        <div className="space-y-3">
          <Gauge label="Blood eosinophils" value={eos} max={1600} unit="/µL" hue={285} marks={[{ v: 150, l: '150' }, { v: 300, l: '300' }, { v: 1500, l: '1500' }]} />
          <Gauge label="FeNO" value={feno} max={120} unit=" ppb" hue={200} marks={[{ v: 20, l: '20' }, { v: 25, l: '25' }, { v: 50, l: '50' }]} />
          {useSputum && <Gauge label="Sputum eosinophils" value={sputum} max={20} unit="%" hue={30} marks={[{ v: 2, l: '2%' }]} />}
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Allergen-driven" value={allergen ? 'Yes' : 'No'} />
            <Stat label="Maintenance OCS" value={ocs ? 'Yes' : 'No'} />
          </div>
        </div>
      </div>
      <div className="mt-3">
        <Verdict tone={r.high ? 'info' : ocs ? 'warn' : 'ok'} title={r.high ? 'Type 2-high' : ocs ? 'Type 2 status uncertain (on OCS)' : 'No Type 2 marker now'}>
          {r.fired.length > 0 && <ul className="list-disc pl-4">{r.fired.map((f) => <li key={f}>{f}</li>)}</ul>}
          {r.caution.map((c) => <p key={c} className="mt-1">{c}</p>)}
          {eos >= 1500 && <p className="mt-1 font-semibold">Eos ≥1500/µL: look for EGPA, parasites or another hypereosinophilic cause; dupilumab not advised.</p>}
          {eos >= 300 && eos < 1500 && <p className="mt-1">Eos ≥300/µL: exclude parasites (Strongyloides) before OCS or a biologic.</p>}
          <p className="mt-1 text-xs opacity-80">FeNO 25 is the dupilumab eligibility example; 50 ppb is the ATS "high FeNO" line, not a GINA severe-asthma threshold.</p>
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ 4. Attack severity (GINA 2026) */
type AgeGrp = 'adult' | 'child' | 'u5';
function AttackSeverity() {
  const [grp, setGrp] = useState<AgeGrp>('adult');
  const [speech, setSpeech] = useState<Speech>('phrases');
  const [canLie, setCanLie] = useState(false);
  const [alert, setAlert] = useState<Alert>('normal');
  const [cyan, setCyan] = useState(false);
  const [silent, setSilent] = useState(false);
  const [acc, setAcc] = useState(true);
  const [rr, setRr] = useState(26);
  const [hr, setHr] = useState(112);
  const [spo2, setSpo2] = useState(93);
  const [hasPef, setHasPef] = useState(true);
  const [pef, setPef] = useState(55);
  const usePef = hasPef && grp !== 'u5';
  const r = attackSeverity({ speech, canLie, alert, cyanosis: cyan, silentChest: silent, rr, spo2, pef: usePef ? pef : null, accessory: acc });
  const actions: Record<Sev, string> = {
    0: 'Salbutamol 4 puffs by pMDI + spacer, or budesonide-formoterol 160/4.5 mcg 2 puffs (≥12 y); reassess once at 30–60 min. No oxygen needed (SpO₂ ≥92%).',
    1: 'Salbutamol 4–6 puffs (or 2.5 mg nebulized) up to 3 times 20–30 min apart; add ipratropium if poor response; start oral corticosteroid; review at 1 hour or earlier.',
    2: 'Transfer to acute care. Salbutamol 6–10 puffs (or 5 mg nebulized) every 20–30 min + ipratropium 4 puffs with each dose (up to 3) + oxygen to 92–95% + systemic corticosteroid now. Consider IV magnesium.',
    3: 'Immediate transfer; involve ICU. Treat as severe (continuous bronchodilator, oxygen, corticosteroid, IV magnesium) and prepare for ventilatory support. A normal or rising PaCO₂ is a danger sign.',
  };
  return (
    <Frame id="attack-severity" title="Attack severity (GINA 2026)" sub="The worst single feature sets the class." src={['sa-gina-sum2026', 'sa-gina2026']}>
      <Segmented label="Age group" value={grp} onChange={setGrp} options={[{ v: 'adult', l: 'Adult/adolescent' }, { v: 'child', l: '6–11 y' }, { v: 'u5', l: '≤5 y' }]} />
      {grp !== 'adult' && <p className="mt-2 rounded-lg bg-sky-500/10 p-2 text-xs">GINA 2026 strongly recommends a validated score (PRAM) for everyone under 18: PRAM 1–3 mild, 4–7 moderate, 8–12 severe, 11–12 acutely life-threatening. Use the PRAM tool alongside. {grp === 'u5' ? 'Spirometry/PEF is not required under 6 years; oxygen target if given is ≥92%.' : ''}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Segmented label="Speech" value={speech} onChange={setSpeech} options={[{ v: 'sentences', l: 'Sentences' }, { v: 'phrases', l: 'Phrases' }, { v: 'unable', l: grp === 'u5' ? "Can't speak/drink" : 'Unable' }]} />
        <Segmented label="Alertness" value={alert} onChange={setAlert} options={[{ v: 'normal', l: 'Normal' }, { v: 'agitated', l: 'Agitated' }, { v: 'drowsy', l: 'Drowsy/confused' }]} />
        <Slider label="Respiratory rate" value={rr} min={10} max={70} unit="/min" onChange={setRr} />
        <Slider label="SpO₂ (room air)" value={spo2} min={75} max={100} unit="%" onChange={setSpo2} />
        <Slider label="Heart rate" value={hr} min={50} max={200} unit="/min" onChange={setHr} hint="Not a GINA 2026 criterion; BTS adult acute severe: ≥110" />
        {grp !== 'u5' && (hasPef ? <Slider label="PEF (% personal best or predicted)" value={pef} min={10} max={110} unit="%" onChange={setPef} /> : <div className="text-xs text-muted-foreground">PEF not measured</div>)}
        {grp !== 'u5' && <Toggle label="PEF measured" on={hasPef} onChange={setHasPef} />}
        <Toggle label="Can lie down" on={canLie} onChange={setCanLie} />
        <Toggle label="Accessory muscle use" on={acc} onChange={setAcc} />
        <Toggle label="Silent or quiet chest" on={silent} onChange={setSilent} />
        <Toggle label="Cyanosis" on={cyan} onChange={setCyan} />
      </div>
      <div className="mt-4 flex gap-1" aria-hidden>
        {SEV_NAME.map((n, i) => (
          <div key={n} className={cn('flex-1 rounded-lg px-1 py-1.5 text-center text-[11px] font-semibold transition', i === r.sev ? 'text-white shadow' : 'opacity-40')} style={{ background: `hsl(${sevHue[i]} 70% ${i === r.sev ? 45 : 60}%)` }}>{n}</div>
        ))}
      </div>
      <div className="mt-3">
        <Verdict tone={sevTone[r.sev]} title={`${SEV_NAME[r.sev]} attack`}>
          <div>Criteria that fired: {r.fired.join('; ')}.</div>
          <div className="mt-1"><b>Next:</b> {actions[r.sev]}</div>
          {grp === 'adult' && hr >= 110 && r.sev < 2 && <div className="mt-1 text-xs">HR {hr}/min meets the BTS adult "acute severe" pulse criterion (≥110): look again for other severe features.</div>}
          {silent && <div className="mt-1 text-xs">Silent chest: transfer to intensive care (GINA).</div>}
        </Verdict>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Change from GINA ≤2025: four classes instead of three, and the SpO₂ line moved from &lt;90% to &lt;92%; pulse rate is no longer listed.</p>
    </Frame>
  );
}

/* ═════════════ 5. PRAM score */
const PRAM_ITEMS: { k: keyof PramInput; label: string; opts: { p: number; l: string }[] }[] = [
  { k: 'suprasternal', label: 'Suprasternal retractions', opts: [{ p: 0, l: 'Absent' }, { p: 2, l: 'Present' }] },
  { k: 'scalene', label: 'Scalene muscle contraction', opts: [{ p: 0, l: 'Absent' }, { p: 2, l: 'Present' }] },
  { k: 'airEntry', label: 'Air entry', opts: [{ p: 0, l: 'Normal' }, { p: 1, l: '↓ at bases' }, { p: 2, l: '↓ apex + bases' }, { p: 3, l: 'Minimal/absent' }] },
  { k: 'wheeze', label: 'Wheezing', opts: [{ p: 0, l: 'Absent' }, { p: 1, l: 'Expiratory only' }, { p: 2, l: 'Inspiratory ± exp.' }, { p: 3, l: 'Audible / silent chest' }] },
  { k: 'spo2', label: 'SpO₂ (room air)', opts: [{ p: 0, l: '≥95%' }, { p: 1, l: '92–94%' }, { p: 2, l: '<92%' }] },
];
const PRAM_PRESETS: { l: string; v: PramInput }[] = [
  { l: 'Mild', v: { suprasternal: 0, scalene: 0, airEntry: 1, wheeze: 1, spo2: 0 } },
  { l: 'Moderate', v: { suprasternal: 2, scalene: 0, airEntry: 1, wheeze: 2, spo2: 1 } },
  { l: 'Severe', v: { suprasternal: 2, scalene: 2, airEntry: 2, wheeze: 2, spo2: 2 } },
];
function PramScore() {
  const [p, setP] = useState<PramInput>(PRAM_PRESETS[1].v);
  const [spo2, setSpo2] = useState(93);
  const total = pramTotal(p);
  const b = pramBand(total);
  const tone: Tone = b.band === 'Mild' ? 'ok' : b.band === 'Moderate' ? 'warn' : 'stop';
  const W = 330; const x = (v: number) => 12 + (v / 12) * (W - 24);
  return (
    <Frame id="pram-score" title="PRAM score (Pediatric Respiratory Assessment Measure)" sub="Five signs, 0–12 points. Validated from 2 to 17 years; a change of 3 is clinically important." src={['sa-chalut2000', 'sa-ducharme2008', 'sa-cps2021']}>
      <div className="mb-3 flex flex-wrap gap-2">{PRAM_PRESETS.map((x0) => <Button key={x0.l} variant="soft" className="px-3 py-1 text-xs" onClick={() => setP(x0.v)}>{x0.l} example</Button>)}</div>
      <div className="space-y-3">
        {PRAM_ITEMS.map((it) => (
          <div key={it.k}>
            <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{it.label}</span><span className="tabular-nums text-muted-foreground">{p[it.k]} pt</span></div>
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={it.label}>
              {it.opts.map((o) => (
                <button key={o.l} type="button" role="radio" aria-checked={p[it.k] === o.p} onClick={() => setP({ ...p, [it.k]: o.p } as PramInput)}
                  className={cn('flex-1 rounded-lg border px-2 py-1.5 text-xs transition', p[it.k] === o.p ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted')}>
                  {o.l} <span className="text-muted-foreground">({o.p})</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <Slider label="Or set SpO₂ to score it" value={spo2} min={80} max={100} unit="%" onChange={(v) => { setSpo2(v); setP({ ...p, spo2: pramSpo2Points(v) }); }} />
      </div>
      <svg viewBox={`0 0 ${W} 56`} className="mt-3 h-auto w-full" role="img" aria-label={`PRAM ${total} of 12, ${b.band}`}>
        {[[0, 3.5, 145], [3.5, 7.5, 40], [7.5, 12, 10]].map(([a, z, h]) => <rect key={a} x={x(a)} y={14} width={x(z) - x(a)} height={14} fill={`hsl(${h} 70% 50%)`} fillOpacity={0.35} />)}
        <rect x={x(10.5)} y={14} width={x(12) - x(10.5)} height={14} fill="hsl(340 75% 45%)" fillOpacity={0.55} />
        {[0, 3, 4, 7, 8, 11, 12].map((t) => <text key={t} x={x(t)} y={42} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{t}</text>)}
        <text x={x(1.75)} y={10} fontSize={9} textAnchor="middle" fill="currentColor">Mild</text>
        <text x={x(5.5)} y={10} fontSize={9} textAnchor="middle" fill="currentColor">Moderate</text>
        <text x={x(9)} y={10} fontSize={9} textAnchor="middle" fill="currentColor">Severe</text>
        <text x={x(11.25)} y={54} fontSize={8} textAnchor="middle" fill="currentColor" className="text-muted-foreground">life-threat.</text>
        <circle cx={x(total)} cy={21} r={7} fill="currentColor" className="text-foreground" />
        <text x={x(total)} y={24} fontSize={9} textAnchor="middle" fill="hsl(var(--background))" fontWeight={700}>{total}</text>
      </svg>
      <div className="mt-2">
        <Verdict tone={tone} title={`PRAM ${total}/12: ${b.band}${b.lifeThreat ? ', acutely life-threatening band (GINA 2026)' : ''}`}>
          {b.band === 'Mild' && 'Salbutamol by pMDI + spacer; reassess; discharge when stable with an ICS-containing plan.'}
          {b.band === 'Moderate' && 'Salbutamol every 20–30 min in the first hour, oral corticosteroid, add ipratropium if response is poor; reassess PRAM after each round.'}
          {b.band === 'Severe' && 'Salbutamol + ipratropium back-to-back, oxygen if SpO₂ <92% (target 92–95%; ≤5 y ≥92%), systemic corticosteroid now, consider IV magnesium; call for senior/PICU help if no improvement.'}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ 6. ED pathway walker */
type Resp = 'good' | 'partial' | 'poor';
function EdAsthma() {
  const [age, setAge] = useState(9);
  const [kg, setKg] = useState(30);
  const [sev, setSev] = useState<'moderate' | 'severe' | 'life'>('severe');
  const [resp, setResp] = useState<Resp>('partial');
  const [spo2, setSpo2] = useState(90);
  const severe = sev !== 'moderate';
  const doses = acuteDoses(kg, age, severe);
  const get = (name: string) => doses.find((d) => d.drug.startsWith(name))?.dose ?? '';
  const ster = age >= 12 ? get('Prednisolone') : `${get('Prednisolone')} (or dexamethasone ${get('Dexamethasone')})`;
  const events: { t: number; l: string; hue: number; row: number }[] = [
    { t: 0, l: 'Assess', hue: 220, row: 0 },
    ...(spo2 < 92 || severe ? [{ t: 0, l: 'O₂ 92–95%', hue: 190, row: 1 }] : []),
    { t: 2, l: 'SABA', hue: 145, row: 2 }, { t: 22, l: 'SABA', hue: 145, row: 2 }, { t: 42, l: 'SABA', hue: 145, row: 2 },
    ...(severe ? [{ t: 2, l: 'Ipra', hue: 270, row: 3 }, { t: 22, l: 'Ipra', hue: 270, row: 3 }, { t: 42, l: 'Ipra', hue: 270, row: 3 }] : []),
    { t: 10, l: 'Steroid', hue: 30, row: 4 },
    ...(sev === 'life' ? [{ t: 20, l: 'IV Mg', hue: 330, row: 5 }] : []),
    { t: 60, l: 'Reassess', hue: 220, row: 0 },
  ];
  const W = 360; const H = 150; const x = (t: number) => 50 + (t / 65) * (W - 60); const y = (r: number) => 18 + r * 20;
  const rows = ['Assess', 'Oxygen', 'SABA', 'Ipratropium', 'Steroid', 'Magnesium'];
  const disp: { tone: Tone; title: string; body: string } =
    sev === 'life' ? { tone: 'stop', title: 'ICU now', body: 'Drowsy, confused, cyanosed or silent chest: ICU team at the bedside, prepare for ventilation (see the ventilation topic). Blood gas: a normal or rising PaCO₂ means tiring.' }
      : resp === 'good' ? { tone: 'ok', title: 'Discharge pathway', body: 'Discharge if mild criteria hold for 1–2 h after the last salbutamol, SpO₂ ≥92% on room air and PEF >70%. Use the discharge checklist.' }
        : resp === 'partial' ? { tone: 'warn', title: 'Continue treatment and observe', body: `Repeat salbutamol every 20–30 min; ${severe ? 'consider IV magnesium ' + get('Magnesium') + ';' : 'add ipratropium;'} reassess at least hourly; admit if discharge criteria are not met or any severe feature persists.` }
          : { tone: 'stop', title: 'Admit; escalate', body: `Poor response: IV magnesium ${get('Magnesium')}, continuous nebulized salbutamol, senior review; ICU if worsening hypoxia, rising PaCO₂, exhaustion or drowsiness.` };
  return (
    <Frame id="ed-asthma" title="ED pathway: the first hour" sub="Doses follow the weight and age you set; the timeline shows what happens when." src={['sa-gina-sum2026', 'sa-bts2019', 'sa-cps2021']}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Slider label="Age" value={age} min={1} max={90} unit=" y" onChange={setAge} />
        <Slider label="Weight" value={kg} min={8} max={140} unit=" kg" onChange={setKg} />
        <Segmented label="Severity on arrival" value={sev} onChange={setSev} options={[{ v: 'moderate', l: 'Moderate' }, { v: 'severe', l: 'Severe' }, { v: 'life', l: 'Life-threatening' }]} />
        <Slider label="SpO₂ on arrival" value={spo2} min={80} max={100} unit="%" onChange={setSpo2} />
        <Segmented label="Response at 1 hour" value={resp} onChange={setResp} options={[{ v: 'good', l: 'Good' }, { v: 'partial', l: 'Partial' }, { v: 'poor', l: 'Poor' }]} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full" role="img" aria-label="First-hour timeline">
        {[0, 20, 40, 60].map((t) => (
          <g key={t} className="text-muted-foreground">
            <line x1={x(t)} x2={x(t)} y1={8} y2={H - 16} stroke="currentColor" strokeOpacity={0.2} />
            <text x={x(t)} y={H - 4} fontSize={9} textAnchor="middle" fill="currentColor">{t} min</text>
          </g>
        ))}
        {rows.map((r, i) => <text key={r} x={4} y={y(i) + 3} fontSize={8.5} fill="currentColor" className="text-muted-foreground">{r}</text>)}
        {events.map((e, i) => (
          <g key={i}>
            <rect x={x(e.t)} y={y(e.row) - 7} width={e.l.length * 5 + 10} height={14} rx={7} fill={`hsl(${e.hue} 70% 50%)`} fillOpacity={0.85} />
            <text x={x(e.t) + 5} y={y(e.row) + 3} fontSize={8.5} fill="white" fontWeight={600}>{e.l}</text>
          </g>
        ))}
      </svg>
      <ol className="mt-3 space-y-1.5 text-sm">
        <li><b>0 min.</b> Check for anaphylaxis (give IM epinephrine first if present). Severity by GINA criteria or PRAM (&lt;18 y). Oxygen only if SpO₂ &lt;92%; target 92–95% (≤5 y: ≥92%).</li>
        <li><b>0–60 min.</b> Salbutamol {get('Salbutamol pMDI')} by pMDI + spacer (or {get('Salbutamol neb')} nebulized), up to 3 rounds 20–30 min apart; review after the first dose. {severe && <>Ipratropium {get('Ipratropium')} with each round.</>}</li>
        <li><b>Within 1 h.</b> Systemic corticosteroid: {ster}.</li>
        {severe && <li><b>If not responding.</b> IV magnesium sulfate {get('Magnesium')}.</li>}
        <li><b>60 min.</b> Reassess symptoms, SpO₂, RR, accessory muscles, air entry and PEF/FEV₁ (≥6 y).</li>
      </ol>
      <div className="mt-3"><Verdict tone={disp.tone} title={disp.title}>{disp.body}</Verdict></div>
      <p className="mt-2 text-xs text-muted-foreground">Do not give sedatives. Do not routinely order a chest X-ray, blood gas or antibiotics. Heliox and IV aminophylline are not routine (BTS: heliox only in trials; aminophylline only after senior review).</p>
    </Frame>
  );
}

/* ═════════════ 7. Dose calculator */
function AttackDoses() {
  const [age, setAge] = useState(6);
  const [kg, setKg] = useState(20);
  const [severe, setSevere] = useState(true);
  const d = acuteDoses(kg, age, severe);
  return (
    <Frame id="attack-doses" title="Acute asthma dose calculator" sub="Adult/adolescent (≥12 y) doses from GINA 2026 and BTS; children from GINA, CPS and trial data. Every row shows its source." src={['sa-gina-sum2026', 'sa-cps2021', 'sa-bts2019']}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Slider label="Age" value={age} min={1} max={90} unit=" y" onChange={setAge} />
        <Slider label="Weight" value={kg} min={8} max={140} unit=" kg" onChange={setKg} />
        <Toggle label="Severe attack" on={severe} onChange={setSevere} />
      </div>
      <div className="mt-3 overflow-x-auto" aria-live="polite">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th className="p-2">Drug</th><th className="p-2">Dose</th><th className="p-2">How, max, source</th></tr></thead>
          <tbody>
            {d.map((r) => (
              <tr key={r.drug} className="border-t align-top">
                <td className="p-2 font-medium">{r.drug}</td>
                <td className="p-2 font-semibold tabular-nums">{r.dose}</td>
                <td className="p-2 text-xs">{r.detail}<Cite ids={r.src} className="ml-1" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">US inhalers deliver 90 mcg albuterol base per puff (108 mcg sulfate); GINA and CPS puff counts assume 100 mcg salbutamol puffs. Shake the inhaler before every puff.<Cite ids={['sa-lbl-albuterol']} className="ml-1" /></p>
    </Frame>
  );
}

/* ═════════════ 8. Discharge checklist and bundle */
const BUNDLE = [
  { k: 'ics', l: 'Start or step up ICS-containing controller', d: 'Preferably ICS-formoterol MART if ≥12 y.' },
  { k: 'reliever', l: 'Reliever as needed, not routinely', d: 'Seek care if needing many inhalations in 24 h.' },
  { k: 'ocs', l: 'Finish the oral corticosteroid course', d: 'Adults 5–7 days; children 3–5 days.' },
  { k: 'tech', l: 'Inhaler technique checked and taught', d: 'pMDI + spacer; shake before each puff.' },
  { k: 'plan', l: 'Written asthma action plan given', d: 'Including when to return.' },
  { k: 'fu', l: 'Follow-up booked', d: 'Adults within 2–7 days; children within 2–5 days; routine review in 2–3 months.' },
  { k: 'refer', l: 'Refer if >1 OCS course in the past year', d: 'A single urgent visit is already a red flag to review treatment.' },
];
function DischargeCheck() {
  const [child, setChild] = useState(false);
  const [mild, setMild] = useState(true);
  const [spo2, setSpo2] = useState(95);
  const [pefOk, setPefOk] = useState(true);
  const [pef, setPef] = useState(78);
  const [b, setB] = useState<Record<string, boolean>>({ ics: true, reliever: true, ocs: true });
  const r = dischargeReady({ mildFor1to2h: mild, spo2, pef: pefOk ? pef : null, pefMeasurable: pefOk });
  const missing = BUNDLE.filter((x) => !b[x.k]);
  return (
    <Frame id="discharge-check" title="Discharge readiness and bundle" sub="GINA 2026 discharge criteria, then build the bundle." src={['sa-gina-sum2026']}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Toggle label="Child (<12 y)" on={child} onChange={setChild} />
        <Toggle label="Meets mild criteria ≥1–2 h after last salbutamol" on={mild} onChange={setMild} />
        <Slider label="SpO₂ on room air" value={spo2} min={85} max={100} unit="%" onChange={setSpo2} />
        <Toggle label="PEF/FEV₁ measurable (≥6 y)" hint="Not required in preschool children" on={pefOk} onChange={setPefOk} />
        {pefOk && <Slider label="PEF (% best or predicted)" value={pef} min={20} max={110} unit="%" onChange={setPef} />}
      </div>
      <div className="mt-3">
        <Verdict tone={r.ready ? 'ok' : 'stop'} title={r.ready ? 'Meets discharge criteria' : 'Not ready to go home'}>
          {r.ready ? 'Symptoms mild and stable, SpO₂ ≥92%, PEF >70% (or not measurable).' : <ul className="list-disc pl-4">{r.unmet.map((u) => <li key={u}>{u}</li>)}</ul>}
        </Verdict>
      </div>
      <h4 className="mt-4 text-sm font-semibold">Discharge bundle</h4>
      <ul className="mt-1 space-y-1">
        {BUNDLE.map((x) => (
          <li key={x.k}>
            <label className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-sm hover:bg-muted">
              <input type="checkbox" className="mt-0.5" checked={!!b[x.k]} onChange={(e) => setB({ ...b, [x.k]: e.target.checked })} />
              <span><b>{x.l}.</b> <span className="text-muted-foreground">{x.k === 'fu' ? (child ? 'Children within 2–5 days; routine review in 2–3 months.' : 'Adults within 2–7 days; routine review in 2–3 months.') : x.k === 'ocs' ? (child ? 'Children: 3–5 days.' : 'Adults: 5–7 days.') : x.d}</span></span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-2 text-sm" aria-live="polite">{missing.length === 0 ? <span className="font-semibold text-emerald-600 dark:text-emerald-400">Bundle complete.</span> : <span>Still to do: {missing.map((m) => m.l).join('; ')}.</span>}</div>
    </Frame>
  );
}

export const TOOLS_ASTHMA2: Record<string, () => ReactElement> = {
  'severe-walker': () => <SevereWalker />,
  'biologic-picker': () => <BiologicPicker />,
  't2-gauge': () => <T2Gauge />,
  'attack-severity': () => <AttackSeverity />,
  'pram-score': () => <PramScore />,
  'ed-asthma': () => <EdAsthma />,
  'attack-doses': () => <AttackDoses />,
  'discharge-check': () => <DischargeCheck />,
};
