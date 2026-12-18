/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState, type ReactElement } from 'react';
import { CheckCircle2, Minus, Plus, Printer, RotateCcw, XCircle } from 'lucide-react';
import { Frame, Stat } from './Frame';
import { Tree, type TreeNode } from './Kit';
import { Segmented, Slider, Toggle, Verdict } from '@/components/ui/Controls';
import { Plot } from '@/components/ui/Plot';
import { Button } from '@/components/ui/Button';
import { Cite } from '@/components/ui/Cite';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  FENO_CUT, ICS_PRESCHOOL, ICS_TABLE, MART_SEEK_CARE, PEF_VAR_THRESHOLD, fenoBand, fenoChangeSignificant, formoterolMcg,
  ginaControl, icsBand, pctOf, pefDiary, type AgeGroup, type DoseBand, type PefDay,
} from '@/lib/clinical/asthma';

const hsl = (h: number, a = 1) => `hsl(${h} 70% 50% / ${a})`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (s: string) => { const v = Number(s); return Number.isFinite(v) ? v : 0; };

/* ════════════════════════ 1. GINA diagnostic pathway */

const DX_NODES: Record<string, TreeNode> = {
  start: {
    q: 'Who are you assessing?',
    help: 'GINA 2026 uses one flowchart for adults, adolescents and children 6–11 years, a separate path for people already on ICS, and three clinical criteria for children ≤5 years.',
    options: [
      { label: 'Age ≥6 years, not yet on ICS-containing treatment', next: 'typical' },
      { label: 'Age ≥6 years, already taking ICS-containing treatment', next: 'onIcs' },
      { label: 'Child 5 years or younger', next: 'u5a' },
    ],
  },
  typical: {
    q: 'Are the symptoms, history and examination typical of asthma?',
    help: 'Typical: more than one of wheeze, breathlessness, chest tightness, cough; worse at night or on waking; varying in time and intensity; triggered by viral infections, exercise, allergens, laughter or cold air.',
    options: [
      { label: 'Yes, typical pattern', next: 'spiro' },
      {
        label: 'No: chronic sputum, dizziness or tingling, chest pain, noisy inspiration on exercise, or localized wheeze',
        result: {
          tone: 'stop', title: 'Symptoms atypical: look for another diagnosis first',
          body: <>These features make asthma less likely (GINA 2026). Consider, by age: upper airway cough syndrome, inhaled foreign body (sudden onset, unilateral wheeze), bronchiectasis or protracted bacterial bronchitis, cystic fibrosis, congenital heart disease, primary ciliary dyskinesia (children 6–11); inducible laryngeal obstruction, hyperventilation/dysfunctional breathing, cough hypersensitivity, GERD, COPD, heart failure, parenchymal lung disease, pulmonary embolism, central airway obstruction (adults). See the mimics topic for depth.</>,
          src: ['as-gina26'],
        },
      },
    ],
  },
  spiro: {
    q: 'Can you test for variable expiratory airflow (spirometry, or PEF if no spirometry)?',
    help: 'Spirometry before and 10–15 min after 200–400 mcg salbutamol is preferred. PEF is less reliable but better than no measurement: same meter each time, highest of 3 readings.',
    options: [
      { label: 'Yes, test done', next: 'result' },
      { label: 'No lung function available', next: 'bio' },
    ],
  },
  result: {
    q: 'What did the test show?',
    help: 'Adults: FEV1 or FVC rise ≥12% AND ≥200 mL (≥15% and ≥400 mL = more confident), or PEF rise ≥20%. Children 6–11: FEV1 rise ≥12% of predicted, or PEF rise ≥15%.',
    options: [
      {
        label: 'Positive bronchodilator response (or other variability criterion met)',
        result: {
          tone: 'ok', title: 'Asthma confirmed: document the evidence and start ICS-containing treatment',
          body: <>Record the test and values in the chart; confirming before ICS matters because ICS reduces symptoms and variability and makes later confirmation harder. Adults/adolescents: GINA Track 1 (as-needed low-dose ICS-formoterol, or MART). Children 6–11: ICS-containing treatment at every step; SABA alone is not recommended.</>,
          src: ['as-gina26', 'as-gina26es'],
        },
      },
      { label: 'Negative, but tested when well or soon after a bronchodilator', next: 'repeat' },
      { label: 'Negative even when repeated during symptoms, bronchodilators withheld', next: 'bio' },
    ],
  },
  repeat: {
    q: 'Repeat or extend testing. Result?',
    help: 'Withhold before testing: SABA >4 h; twice-daily ICS-LABA >24 h; once-daily ICS-LABA >36 h; LAMA 36–48 h. Other criteria: average diurnal PEF variability over 2 weeks >10% (adults) or >13% (children); FEV1 rise after 4 weeks of ICS (adult ≥12% and ≥200 mL; child ≥12% predicted); exercise fall >10% and >200 mL (adult) or >12% predicted (child); methacholine fall ≥20%; visit-to-visit FEV1 variation ≥12% and ≥200 mL (adult) or ≥12% (child).',
    options: [
      { label: 'A criterion is now met', result: { tone: 'ok', title: 'Asthma confirmed on repeat testing', body: <>Normal lung function on one occasion does not exclude asthma; testing during symptoms or after withholding bronchodilators raises the yield. Start ICS-containing treatment and document the result.</>, src: ['as-gina26es', 'as-gina26sg'] } },
      { label: 'Still no variable airflow', next: 'bio' },
    ],
  },
  bio: {
    q: 'Are Type 2 biomarkers raised?',
    help: 'GINA 2026: FeNO >50 ppb (adults/adolescents) or >35 ppb (children), or blood eosinophils above the local reference range, can support a diagnosis of Type 2 asthma when the presentation is typical but lung function is normal or unavailable.',
    options: [
      {
        label: 'Yes: FeNO or eosinophils raised',
        result: {
          tone: 'warn', title: 'Supports Type 2 asthma, but is not proof',
          body: <>Biomarkers are not asthma-specific: they rise in allergic rhinitis, chronic rhinosinusitis, eosinophilic bronchitis, atopic dermatitis, parasitic infection and myeloproliferative disease. Start ICS-containing treatment, review response in 1–3 months, and confirm variable airflow when you can.</>,
          src: ['as-gina26es'],
        },
      },
      { label: 'No, or not available', next: 'alt' },
    ],
  },
  alt: {
    q: 'Is another diagnosis likely?',
    options: [
      { label: 'Yes', result: { tone: 'stop', title: 'Investigate the alternative diagnosis or refer', body: <>Low FeNO or eosinophils do not rule out asthma, so keep asthma on the list, but work up the alternative (see the mimics and overlap topics). Imaging is not routine for asthma but helps when an alternative or comorbid condition is suspected.</>, src: ['as-gina26es'] } },
      { label: 'No', result: { tone: 'warn', title: 'Empiric ICS-containing treatment with a planned review', body: <>Treat as asthma with ICS-containing treatment, record that the diagnosis is not yet confirmed, and review in 1–3 months. If symptoms have not improved, investigate alternative diagnoses or refer for higher-level advice.</>, src: ['as-gina26sg'] } },
    ],
  },
  onIcs: {
    q: 'On ICS-containing treatment: what do symptoms and lung function look like now?',
    help: 'GINA gives separate strategies because ICS lowers both symptoms and airflow variability.',
    options: [
      { label: 'Variable symptoms and variable airflow documented', result: { tone: 'ok', title: 'Diagnosis confirmed', body: <>Variable airflow is documented despite treatment. Assess control and risk, check technique and adherence, and adjust treatment.</>, src: ['as-gina26sg'] } },
      { label: 'Variable symptoms, airflow not variable', result: { tone: 'info', title: 'Repeat the bronchodilator test during symptoms or after withholding bronchodilators', body: <>Withhold SABA &gt;4 h, twice-daily ICS-LABA &gt;24 h, once-daily ICS-LABA &gt;36 h. If still negative, use the lung-function branches: FEV1 &gt;70% predicted → step down and retest in 2–4 weeks; FEV1 &lt;70% predicted → step up and retest in 1–2 months.</>, src: ['as-gina26sg'] } },
      { label: 'Few symptoms, FEV1 >70% predicted, no variable airflow', result: { tone: 'info', title: 'Step-down protocol', body: <>Reduce the ICS dose by 25–50% (or stop other maintenance medication), give a written action plan, and re-measure lung function in 2–4 weeks. If symptoms or variable airflow appear, asthma is confirmed: return to the lowest effective treatment. Do not step down during pregnancy.</>, src: ['as-gina26', 'as-gina26sg'] } },
      { label: 'Frequent symptoms, FEV1 <70% predicted', result: { tone: 'warn', title: 'Step up for a trial, then re-measure', body: <>Increase treatment by one step and re-measure lung function 1–2 months later. Improvement in symptoms and lung function confirms asthma; no improvement → return to the previous step and refer.</>, src: ['as-gina26sg'] } },
      { label: 'Persistent breathlessness with persistent airflow limitation', result: { tone: 'stop', title: 'Consider asthma+COPD and refer', body: <>Persistent airflow limitation with a history of asthma or features of both: always treat with ICS together with any long-acting bronchodilator, never a long-acting bronchodilator alone, and refer for assessment.</>, src: ['as-gina26es'] } },
    ],
  },
  u5a: {
    q: 'Criterion 1: recurrent acute wheezing episodes, or at least one clinician-confirmed acute wheezing episode plus interval asthma-like symptoms?',
    help: 'Verify the wheeze: parents and caregivers may use "wheeze" for other respiratory noises.',
    options: [
      { label: 'Yes', next: 'u5b' },
      { label: 'No', result: { tone: 'info', title: 'GINA criteria for asthma at ≤5 years not met', body: <>Watch, review at the next episode, and consider other causes of noisy breathing or cough. The wheezing preschool child topic covers phenotypes and work-up.</>, src: ['as-gina26es'] } },
    ],
  },
  u5b: {
    q: 'Criterion 2: is another cause likely?',
    help: 'Red flags: neonatal onset, failure to thrive, vomiting with feeds, sudden onset or unilateral signs, persistent wet cough, continuous symptoms, heart murmur.',
    options: [
      { label: 'Yes, an alternative is likely', result: { tone: 'stop', title: 'Investigate the alternative first', body: <>Consider inhaled foreign body, protracted bacterial bronchitis, cystic fibrosis, primary ciliary dyskinesia, congenital heart disease, aspiration, airway malformation, bronchopulmonary dysplasia and inborn errors of immunity.</>, src: ['as-gina26'] } },
      { label: 'No other likely cause', next: 'u5c' },
    ],
  },
  u5c: {
    q: 'Criterion 3: timely clinical response to bronchodilator or ICS?',
    options: [
      { label: 'Yes, response documented', result: { tone: 'ok', title: 'Meets the GINA criteria for asthma in a child ≤5 years', body: <>All three criteria (first published in GINA 2025) are met, so asthma can be diagnosed and treated without waiting for lung function testing. Start maintenance ICS plus as-needed SABA if ≥1 clinician-confirmed wheezing episode needed acute care in the past 12 months, or interval symptoms occur more than twice a week.</>, src: ['as-gina26es'] } },
      { label: 'Not tried yet', result: { tone: 'info', title: 'Therapeutic trial', body: <>Give daily low-dose ICS with as-needed SABA by pMDI + spacer (with face mask in young children) and review after 2–3 months. Clear improvement during the trial and worsening after stopping support asthma. Check technique and adherence before calling it a non-response.</>, src: ['as-wao16', 'as-gina26es'] } },
      { label: 'No response despite good technique', result: { tone: 'stop', title: 'Reconsider the diagnosis and refer', body: <>A child who does not respond to ICS delivered correctly needs re-evaluation for alternative diagnoses; consider one alternative controller before stepping up, and refer if symptoms persist on medium-dose ICS.</>, src: ['as-gina26es'] } },
    ],
  },
};

function DxWalker() {
  return <Tree id="asthma-dx-walker" title="GINA diagnostic pathway" sub="Walk the 2026 flowchart: typical symptoms → variable airflow → confirmed, repeat or alternative; plus the on-ICS and ≤5-year branches." src={['as-gina26', 'as-gina26es']} start="start" nodes={DX_NODES} />;
}

/* ════════════════════════ 2. PEF diary and diurnal variability */

type Diary = { am: string; pm: string }[];
const mk = (am: number[], pm: number[]): Diary => am.map((a, i) => ({ am: String(a), pm: String(pm[i]) }));
const PEF_PRESETS: Record<string, { label: string; group: AgeGroup; d: Diary }> = {
  asthma: { label: 'Adult, untreated asthma', group: 'adult', d: mk([370, 390, 350, 380, 400, 360, 340, 385, 395, 365, 375, 350, 390, 380], [440, 445, 430, 450, 455, 440, 435, 450, 445, 440, 450, 430, 455, 450]) },
  normal: { label: 'Adult, normal', group: 'adult', d: mk([505, 510, 500, 515, 508, 512, 503, 506, 511, 509, 504, 513, 507, 510], [520, 525, 518, 530, 522, 527, 519, 521, 526, 524, 520, 528, 523, 525]) },
  child: { label: 'Child 9 y, asthma', group: 'child', d: mk([200, 215, 190, 220, 205, 195, 210, 200, 225, 205, 195, 215, 210, 200], [245, 250, 240, 255, 250, 245, 250, 245, 255, 250, 240, 250, 255, 245]) },
};

function PefVariability() {
  const [group, setGroup] = useState<AgeGroup>('adult');
  const [rows, setRows] = useState<Diary>(PEF_PRESETS.asthma.d);
  const [pbIn, setPbIn] = useState('');
  const days: PefDay[] = rows.map((r) => ({ am: num(r.am), pm: num(r.pm) }));
  const res = pefDiary(days);
  const thr = PEF_VAR_THRESHOLD[group];
  const pb = num(pbIn) > 0 ? num(pbIn) : res.best;
  const positive = res.n >= 7 && res.mean > thr;
  const all = days.flatMap((d) => [d.am, d.pm]).filter((v) => v > 0);
  const yMax = Math.ceil((Math.max(pb, ...all, 100) * 1.05) / 50) * 50;
  const yMin = Math.max(0, Math.floor((Math.min(pb * 0.45, ...all, yMax) * 0.95) / 50) * 50);
  const n = rows.length;
  const xT = Array.from({ length: n }, (_, i) => i + 1).filter((d) => n <= 10 || d % 2 === 1);
  const setCell = (i: number, k: 'am' | 'pm', v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const vMax = Math.max(20, ...res.daily.filter(Number.isFinite).map((v) => Math.ceil(v / 5) * 5 + 5));
  return (
    <Frame id="pef-variability" title="PEF diary: diurnal variability" sub="Twice-daily PEF for 1–2 weeks. Daily variability = (day's highest − day's lowest) ÷ mean of the two; GINA averages it over 2 weeks." src={['as-gina26']}>
      <div className="mb-3 flex flex-wrap gap-2">
        {Object.entries(PEF_PRESETS).map(([k, p]) => (
          <Button key={k} variant="soft" className="px-3 py-1 text-xs" onClick={() => { setRows(p.d); setGroup(p.group); setPbIn(''); }}>{p.label}</Button>
        ))}
      </div>
      <Segmented label="Age group (sets the threshold)" value={group} onChange={setGroup} options={[{ v: 'adult', l: 'Adult/adolescent: >10%' }, { v: 'child', l: 'Child 6–11: >13%' }]} />
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Stat label={`Mean variability (${res.n} complete days)`} value={`${res.mean.toFixed(1)}%`} tone={positive ? hsl(0) : hsl(150)} />
        <Stat label="GINA threshold" value={`>${thr}%`} />
        <Stat label="Personal best used" value={`${Math.round(pb)} L/min`} />
      </div>
      <div className="mt-3">
        <Verdict tone={res.n < 7 ? 'info' : positive ? 'warn' : 'ok'} title={res.n < 7 ? 'Enter at least 7 complete days' : positive ? `Excess variability: ${res.mean.toFixed(1)}% > ${thr}%` : `Not excessive: ${res.mean.toFixed(1)}% ≤ ${thr}%`}>
          {res.n < 7 ? 'GINA bases the criterion on twice-daily readings averaged over two weeks; one week is the bare minimum for a teaching example.' : positive ? 'This meets the GINA criterion for variable expiratory airflow, which supports asthma when symptoms are typical. Record it as diagnostic evidence before starting ICS.' : 'Normal variability does not exclude asthma: test again during symptoms, or use spirometry with a bronchodilator or a challenge test.'}
        </Verdict>
      </div>
      <div className="mt-3 rounded-xl border p-2">
        <Plot w={360} h={220} x={[0.5, n + 0.5]} y={[yMin, yMax]} xTicks={xT} yTicks={[yMin, Math.round((yMin + yMax) / 2), yMax]} xLabel="Day" yLabel="PEF (L/min)" title="PEF diary with personal-best zones">
          {(sx, sy) => {
            const z = (p: number) => clamp(sy(clamp(pb * p, yMin, yMax)), sy(yMax), sy(yMin));
            const pts = days.map((d, i) => ({ x: i + 1, d })).filter((p) => p.d.am > 0 && p.d.pm > 0);
            const band = pts.length ? [...pts.map((p) => [p.x, Math.max(p.d.am, p.d.pm)] as [number, number]), ...[...pts].reverse().map((p) => [p.x, Math.min(p.d.am, p.d.pm)] as [number, number])] : [];
            return (
              <g>
                <rect x={sx(0.5)} width={sx(n + 0.5) - sx(0.5)} y={sy(yMax)} height={Math.max(0, z(0.8) - sy(yMax))} fill={hsl(150, 0.1)} />
                <rect x={sx(0.5)} width={sx(n + 0.5) - sx(0.5)} y={z(0.8)} height={Math.max(0, z(0.5) - z(0.8))} fill={hsl(45, 0.14)} />
                <rect x={sx(0.5)} width={sx(n + 0.5) - sx(0.5)} y={z(0.5)} height={Math.max(0, sy(yMin) - z(0.5))} fill={hsl(0, 0.1)} />
                {band.length > 2 && <path d={pathOf(band, sx, sy) + ' Z'} fill={hsl(270, 0.15)} />}
                <path d={pathOf(pts.map((p) => [p.x, p.d.am]), sx, sy)} fill="none" stroke={hsl(210)} strokeWidth={2} />
                <path d={pathOf(pts.map((p) => [p.x, p.d.pm]), sx, sy)} fill="none" stroke={hsl(25)} strokeWidth={2} />
                {pts.map((p) => <circle key={`a${p.x}`} cx={sx(p.x)} cy={sy(p.d.am)} r={2.5} fill={hsl(210)} />)}
                {pts.map((p) => <circle key={`p${p.x}`} cx={sx(p.x)} cy={sy(p.d.pm)} r={2.5} fill={hsl(25)} />)}
                <text x={sx(n + 0.5) - 2} y={z(0.8) - 3} textAnchor="end" fontSize={9} fill="currentColor" className="text-muted-foreground">80% best</text>
                <text x={sx(n + 0.5) - 2} y={z(0.5) - 3} textAnchor="end" fontSize={9} fill="currentColor" className="text-muted-foreground">50% best</text>
              </g>
            );
          }}
        </Plot>
        <div className="flex flex-wrap gap-3 px-2 text-xs text-muted-foreground">
          <span><span className="mr-1 inline-block h-2 w-3 rounded" style={{ background: hsl(210) }} />Morning</span>
          <span><span className="mr-1 inline-block h-2 w-3 rounded" style={{ background: hsl(25) }} />Evening</span>
          <span><span className="mr-1 inline-block h-2 w-3 rounded" style={{ background: hsl(270, 0.3) }} />Daily swing</span>
          <span>Zones: green ≥80%, yellow 50–79%, red &lt;50% of personal best (NHLBI)</span>
        </div>
      </div>
      <div className="mt-3 rounded-xl border p-2">
        <Plot w={360} h={150} x={[0.5, n + 0.5]} y={[0, vMax]} xTicks={xT} yTicks={[0, thr, vMax]} xLabel="Day" yLabel="Variability %" title="Daily diurnal variability against the GINA threshold" pad={{ l: 44, r: 12, t: 10, b: 34 }}>
          {(sx, sy) => (
            <g>
              {res.daily.map((v, i) => Number.isFinite(v) && (
                <rect key={i} x={sx(i + 1) - 7} width={14} y={sy(Math.min(v, vMax))} height={Math.max(0, sy(0) - sy(Math.min(v, vMax)))} rx={2} fill={v > thr ? hsl(0, 0.7) : hsl(150, 0.7)} />
              ))}
              <line x1={sx(0.5)} x2={sx(n + 0.5)} y1={sy(thr)} y2={sy(thr)} stroke={hsl(0)} strokeDasharray="4 3" />
              <line x1={sx(0.5)} x2={sx(n + 0.5)} y1={sy(Math.min(res.mean, vMax))} y2={sy(Math.min(res.mean, vMax))} stroke={hsl(270)} strokeWidth={1.5} />
              <text x={sx(0.5) + 3} y={sy(Math.min(res.mean, vMax)) - 3} fontSize={9} fill={hsl(270)}>mean {res.mean.toFixed(1)}%</text>
            </g>
          )}
        </Plot>
      </div>
      <details className="mt-3 rounded-xl border p-2">
        <summary className="cursor-pointer text-sm font-medium">Edit the diary ({n} days) and personal best</summary>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="text-sm">Personal best (L/min, blank = diary best)
            <input type="number" inputMode="numeric" min={50} max={900} value={pbIn} onChange={(e) => setPbIn(e.target.value)} className="mt-1 block w-32 rounded-lg border bg-background px-2 py-1" aria-label="Personal best PEF" />
          </label>
          <Button variant="outline" className="px-3 py-1 text-xs" disabled={n <= 7} onClick={() => setRows(rows.slice(0, -1))}><Minus className="h-3 w-3" /> Day</Button>
          <Button variant="outline" className="px-3 py-1 text-xs" disabled={n >= 14} onClick={() => setRows([...rows, rows[rows.length - 1] ?? { am: '', pm: '' }])}><Plus className="h-3 w-3" /> Day</Button>
        </div>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Day</th><th>AM</th><th>PM</th><th>Var %</th><th>Lowest % best</th></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const v = res.daily[i];
                const lo = Math.min(num(r.am) || Infinity, num(r.pm) || Infinity);
                const pc = Number.isFinite(lo) ? pctOf(lo, pb) : NaN;
                return (
                  <tr key={i} className="border-t">
                    <td className="py-1">{i + 1}</td>
                    <td><input type="number" inputMode="numeric" min={0} max={900} value={r.am} onChange={(e) => setCell(i, 'am', e.target.value)} className="w-20 rounded border bg-background px-1" aria-label={`Day ${i + 1} morning PEF`} /></td>
                    <td><input type="number" inputMode="numeric" min={0} max={900} value={r.pm} onChange={(e) => setCell(i, 'pm', e.target.value)} className="w-20 rounded border bg-background px-1" aria-label={`Day ${i + 1} evening PEF`} /></td>
                    <td className="text-center tabular-nums" style={{ color: Number.isFinite(v) && v > thr ? hsl(0) : undefined }}>{Number.isFinite(v) ? v.toFixed(1) : '—'}</td>
                    <td className="text-center tabular-nums">{Number.isFinite(pc) ? `${Math.round(pc)}%` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </Frame>
  );
}

/* ════════════════════════ 3. FeNO interpreter */

function Gauge({ value, cut, max = 150 }: { value: number; cut: { low: number; high: number }; max?: number }) {
  const cx = 160, cy = 140, r = 110;
  const ang = (v: number) => Math.PI * (1 - clamp(v, 0, max) / max);
  const pt = (v: number, rr = r) => [cx + rr * Math.cos(ang(v)), cy - rr * Math.sin(ang(v))];
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a); const [x2, y2] = pt(b); return `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`; };
  const [nx, ny] = pt(value, r - 18);
  return (
    <svg viewBox="0 0 320 170" className="h-auto w-full" role="img" aria-label={`FeNO gauge at ${value} ppb`}>
      <path d={arc(0, cut.low)} stroke={hsl(150)} strokeWidth={22} fill="none" />
      <path d={arc(cut.low, cut.high)} stroke={hsl(45)} strokeWidth={22} fill="none" />
      <path d={arc(cut.high, max)} stroke={hsl(0)} strokeWidth={22} fill="none" />
      {[0, cut.low, cut.high, 100, max].map((t) => { const [x, y] = pt(t, r + 20); return <text key={t} x={x} y={y + 3} fontSize={10} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{t}</text>; })}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="hsl(var(--foreground))" strokeWidth={3} strokeLinecap="round" />
      <circle cx={cx} cy={cy} r={6} fill="hsl(var(--foreground))" />
      <text x={cx} y={cy + 24} textAnchor="middle" fontSize={16} fontWeight={700} fill="currentColor">{value >= max ? `≥${max}` : value} ppb</text>
    </svg>
  );
}

function FenoInterp() {
  const [ppb, setPpb] = useState(62);
  const [group, setGroup] = useState<AgeGroup>('adult');
  const [onIcs, setOnIcs] = useState(false);
  const [smoker, setSmoker] = useState(false);
  const [cmp, setCmp] = useState(false);
  const [prev, setPrev] = useState(40);
  const cut = FENO_CUT[group];
  const band = fenoBand(ppb, group);
  const sig = fenoChangeSignificant(prev, ppb);
  const ginaCut = group === 'adult' ? 50 : 35;
  const presets = [
    { l: 'Adult, new cough + wheeze, 62 ppb', f: () => { setGroup('adult'); setPpb(62); setOnIcs(false); setSmoker(false); } },
    { l: 'Child 8 y on ICS, 45 ppb', f: () => { setGroup('child'); setPpb(45); setOnIcs(true); setSmoker(false); } },
    { l: 'Adult smoker, 14 ppb', f: () => { setGroup('adult'); setPpb(14); setOnIcs(false); setSmoker(true); } },
  ];
  const text: Record<typeof band, { tone: 'ok' | 'warn' | 'stop'; title: string; body: string }> = {
    low: { tone: 'ok', title: `Low (<${cut.low} ppb)`, body: onIcs ? 'Eosinophilic inflammation is unlikely now; on ICS this fits adequate dosing and adherence. If symptoms persist, look beyond eosinophilic inflammation: technique, comorbidities, dysfunctional breathing, alternative diagnoses.' : 'Eosinophilic inflammation and corticosteroid responsiveness are less likely. A low FeNO does not rule out asthma (non-Type 2 asthma exists, and levels fluctuate); consider alternative diagnoses if lung function is also normal.' },
    intermediate: { tone: 'warn', title: `Intermediate (${cut.low}–${cut.high} ppb)`, body: 'Interpret cautiously and with reference to the clinical context (ATS). Repeat at a later visit, and weigh symptoms, lung function and exposures.' },
    high: { tone: 'stop', title: `High (>${cut.high} ppb)`, body: onIcs ? 'Eosinophilic inflammation persists despite ICS. Check adherence and inhaler technique first (a FeNO fall after supervised ICS suggests non-adherence); persistently high FeNO after that suggests a more severe Type 2 phenotype.' : `Eosinophilic inflammation is likely and, in a symptomatic patient, corticosteroid responsiveness is likely. GINA 2026: FeNO >${ginaCut} ppb supports a diagnosis of Type 2 asthma when lung function is normal or unavailable.` },
  };
  const t = text[band];
  return (
    <Frame id="feno-interp" title="FeNO interpreter" sub="ATS 2011 cut-points at 50 mL/s, with the GINA 2026 diagnostic threshold." src={['as-ats-feno', 'as-gina26es']}>
      <div className="mb-3 flex flex-wrap gap-2">{presets.map((p) => <Button key={p.l} variant="soft" className="px-3 py-1 text-xs" onClick={p.f}>{p.l}</Button>)}</div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Slider label="FeNO" unit=" ppb" min={5} max={150} value={ppb} onChange={setPpb} />
          <Segmented label="Age group" value={group} onChange={setGroup} options={[{ v: 'adult', l: 'Adult/adolescent (≥12 y)' }, { v: 'child', l: 'Child (<12 y)' }]} />
          <Toggle label="Taking ICS" on={onIcs} onChange={setOnIcs} hint="ICS lowers FeNO; a low value on ICS can be falsely reassuring for diagnosis." />
          <Toggle label="Current smoker" on={smoker} onChange={setSmoker} hint="Smoking lowers FeNO." />
          <Toggle label="Compare with previous visit" on={cmp} onChange={setCmp} />
          {cmp && <Slider label="Previous FeNO" unit=" ppb" min={5} max={150} value={prev} onChange={setPrev} />}
        </div>
        <div className="min-w-0">
          <Gauge value={ppb} cut={cut} />
          <Verdict tone={t.tone} title={t.title}>{t.body}</Verdict>
          {smoker && band !== 'high' && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">Current smoking lowers FeNO, so a low or intermediate value underestimates airway eosinophilia.</p>}
          {cmp && (
            <div className="mt-2" aria-live="polite">
              <Verdict tone={sig ? 'warn' : 'info'} title={`${ppb - prev >= 0 ? '+' : ''}${ppb - prev} ppb: ${sig ? 'significant change' : 'within expected variation'}`}>
                ATS: a change is significant if &gt;20% when the earlier value is over 50 ppb ({prev > 50 ? `here >${Math.round(prev * 0.2)} ppb` : 'not the case here'}), or &gt;10 ppb when it is under 50 ppb.
              </Verdict>
            </div>
          )}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">FeNO is not asthma-specific (allergic rhinitis, eosinophilic bronchitis and atopy raise it) and NAEPP 2020 advises against using it alone to assess control, predict exacerbations or grade severity. Account for age in children &lt;12 years.</p>
      <Cite ids={['as-naepp20']} className="mt-1" />
    </Frame>
  );
}

/* ════════════════════════ 4. GINA symptom control + risk factors */

const CTRL_ITEMS: Record<'6' | '5', string[]> = {
  '6': ['Daytime asthma symptoms more than twice a week?', 'Any night waking due to asthma?', 'SABA reliever needed more than twice a week? (not counting reliever before exercise, or as-needed ICS-formoterol)', 'Any activity limitation due to asthma?'],
  '5': ['Daytime symptoms for more than a few minutes, more than once a week?', 'Any activity limitation due to asthma (runs or plays less than other children, tires easily)?', 'Reliever needed more than once a week?', 'Any night waking or night coughing due to asthma?'],
};
const RISKS: Record<'6' | '5', string[]> = {
  '6': ['Uncontrolled symptoms', 'SABA over-use (≥3 × 200-dose canisters a year)', 'Inadequate ICS: none, poor adherence or incorrect technique', 'FEV1 low, especially <60% predicted', '≥1 severe exacerbation in the past year', 'Ever intubated or in ICU for asthma', 'Smoking, vaping, allergen exposure if sensitized, air pollution', 'Obesity, chronic rhinosinusitis, GERD, confirmed food allergy', 'Pregnancy', 'Major psychological or socioeconomic problems', 'High blood eosinophils or FeNO despite ICS'],
  '5': ['Uncontrolled symptoms', '≥1 wheezing episode needing acute care in the past 12 months', 'No ICS, poor adherence or incorrect spacer/mask technique', 'Tobacco smoke, pollution or allergen exposure', 'Major psychological or socioeconomic problems in the family'],
};

function GinaControl() {
  const [age, setAge] = useState<'6' | '5'>('6');
  const [items, setItems] = useState([true, false, true, false]);
  const [risk, setRisk] = useState<boolean[]>(Array(11).fill(false));
  const ctrl = ginaControl(items);
  const n = items.filter(Boolean).length;
  const nr = risk.slice(0, RISKS[age].length).filter(Boolean).length;
  const meta = { well: { h: 150, t: 'Well controlled' }, partly: { h: 45, t: 'Partly controlled' }, uncontrolled: { h: 0, t: 'Uncontrolled' } }[ctrl];
  const switchAge = (a: '6' | '5') => { setAge(a); setItems([false, false, false, false]); setRisk(Array(11).fill(false)); };
  const action = ctrl === 'well'
    ? nr === 0
      ? `Continue. Once good control has lasted ${age === '6' ? '2–3 months (adults/adolescents) or ≥3 months (children)' : '2–3 months on ICS'}, consider stepping down: reduce the ICS dose by 25–50% and review. Never stop ICS completely in adults or adolescents.`
      : 'Symptoms are controlled, but risk factors remain: good symptom control does not mean low risk. Treat the modifiable ones, make sure treatment contains ICS, give a written action plan, and review sooner.'
    : `Before stepping up, check the basics: inhaler technique, adherence, whether symptoms are from asthma or a comorbidity, and exposures. Then step up${age === '6' ? ' (adults/adolescents: preferably within GINA Track 1, ICS-formoterol MART)' : ' (≤5 years: daily low-dose ICS, then double the low dose, then refer)'} and review in 2–3 months.`;
  return (
    <Frame id="gina-control" title="GINA symptom control and exacerbation risk" sub="Four questions about the past 4 weeks, then the risk factors that predict exacerbations independently of symptoms." src={['as-gina26sg', 'as-gina26es']}>
      <Segmented label="Version" value={age} onChange={switchAge} options={[{ v: '6', l: 'Adults, adolescents, children 6–11' }, { v: '5', l: 'Children ≤5 years' }]} />
      <div className="mt-3 grid gap-2">
        {CTRL_ITEMS[age].map((q, i) => (
          <Toggle key={q} label={q} on={items[i]} onChange={(v) => setItems(items.map((x, j) => (j === i ? v : x)))} hint={items[i] ? 'Yes: 1 point' : 'No: 0 points'} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3" aria-live="polite">
        <svg viewBox="0 0 200 40" className="h-10 w-48" aria-hidden>
          {[0, 1, 2, 3].map((i) => <rect key={i} x={4 + i * 48} y={6} width={42} height={28} rx={6} fill={i < n ? hsl(meta.h, 0.85) : 'currentColor'} fillOpacity={i < n ? 1 : 0.12} />)}
        </svg>
        <span className="text-lg font-bold" style={{ color: hsl(meta.h) }}>{meta.t}</span>
        <span className="text-sm text-muted-foreground">{n} of 4 (0 = well, 1–2 = partly, 3–4 = uncontrolled)</span>
      </div>
      <details className="mt-3 rounded-xl border p-2" open>
        <summary className="cursor-pointer text-sm font-medium">Risk factors for exacerbations ({nr} ticked)</summary>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {RISKS[age].map((r, i) => (
            <label key={r} className="flex items-start gap-2 rounded-lg p-1 text-sm hover:bg-muted">
              <input type="checkbox" className="mt-1" checked={risk[i]} onChange={(e) => setRisk(risk.map((x, j) => (j === i ? e.target.checked : x)))} />
              <span>{r}</span>
            </label>
          ))}
        </div>
      </details>
      <div className="mt-3">
        <Verdict tone={ctrl === 'well' && nr === 0 ? 'ok' : ctrl === 'uncontrolled' ? 'stop' : 'warn'} title="Suggested action">{action}</Verdict>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Severity is judged afterwards from the treatment needed to achieve control; it is not the same as the symptom level at one visit. Patients with infrequent symptoms still have fatal and near-fatal attacks.</p>
    </Frame>
  );
}

/* ════════════════════════ 5. GINA treatment staircase */

type TAge = 'adult' | 'child' | 'u5';
type Step = { short: string; controller: string; reliever: string; other?: string };
const STEPS: Record<'t1' | 't2' | 'child' | 'u5', Step[]> = {
  t1: [
    { short: 'AIR-only', controller: 'No maintenance. As-needed low-dose ICS-formoterol (AIR-only).', reliever: 'Low-dose ICS-formoterol, 1 inhalation as needed' },
    { short: 'AIR-only', controller: 'No maintenance. As-needed low-dose ICS-formoterol (AIR-only).', reliever: 'Low-dose ICS-formoterol, 1 inhalation as needed', other: 'Daily low-dose ICS is the Track 2 option at this step.' },
    { short: 'Low MART', controller: 'Low-dose ICS-formoterol MART: 1 inhalation twice (or once) daily.', reliever: 'Same inhaler, 1 inhalation as needed', other: 'Alternatives: medium-dose ICS, or low-dose ICS + LTRA (less effective; boxed warning), HDM SLIT if sensitized with rhinitis and FEV1 >70% predicted.' },
    { short: 'Med MART', controller: 'Medium-dose ICS-formoterol MART: 2 inhalations twice daily.', reliever: 'Same inhaler, 1 inhalation as needed', other: 'Add-on LAMA can start here or at Step 5; with exacerbations, try at least medium-dose ICS-LABA first.' },
    { short: '+LAMA, refer', controller: 'Medium-dose MART + add-on LAMA; refer for phenotyping and add-on therapy (biologics: anti-IgE, anti-IL5/5R, anti-IL4Rα, anti-TSLP).', reliever: 'Low-dose ICS-formoterol as needed', other: 'Consider a trial of high-dose ICS-formoterol. Maintenance OCS only as last resort. See the severe-asthma topic.' },
  ],
  t2: [
    { short: 'ICS-SABA prn', controller: 'No maintenance. As-needed ICS-SABA (new in 2026); if only SABA is available, take ICS every time SABA is taken.', reliever: 'ICS-SABA as needed (e.g. budesonide-albuterol 80/90 mcg × 2; FDA-approved ≥18 y)' },
    { short: 'Low ICS', controller: 'Daily low-dose ICS.', reliever: 'As-needed ICS-SABA, or SABA', other: 'LTRA is less effective than ICS. HDM SLIT for sensitized adults with rhinitis.' },
    { short: 'Low ICS-LABA', controller: 'Daily low-dose ICS-LABA.', reliever: 'As-needed ICS-SABA, or SABA', other: 'Two inhalers: check technique with both.' },
    { short: 'Med ICS-LABA', controller: 'Daily medium-dose ICS-LABA.', reliever: 'As-needed ICS-SABA, or SABA', other: 'Add-on LAMA (separate inhaler or triple combination).' },
    { short: '+LAMA, refer', controller: 'Add-on LAMA; refer for phenotyping and add-on therapy; consider high-dose ICS-LABA.', reliever: 'As-needed ICS-SABA, or SABA', other: 'Maintenance OCS only as last resort.' },
  ],
  child: [
    { short: 'AIR', controller: 'As-needed low-dose ICS-formoterol (new in 2026), or ICS taken whenever SABA is taken.', reliever: 'Budesonide-formoterol 80/4.5 (100/6 metered), 1 inhalation as needed' },
    { short: 'Low ICS / AIR', controller: 'Daily low-dose ICS with as-needed SABA, or as-needed low-dose ICS-formoterol (AIR-only).', reliever: 'SABA (or ICS-formoterol if on AIR)', other: 'LTRA is an alternative with less evidence; warn about neuropsychiatric effects.' },
    { short: 'Low MART', controller: 'Low-dose MART: budesonide-formoterol 80/4.5 (100/6), 1 inhalation once daily; or medium-dose ICS; or low-dose ICS-LABA.', reliever: 'ICS-formoterol (MART) or SABA', other: 'A child stepping up from AIR moves to low-dose MART. Try another Step 3 option before Step 4.' },
    { short: 'MART ×2', controller: 'MART 1 inhalation twice daily (still a low daily dose), or medium-dose ICS-LABA; refer for expert advice.', reliever: 'ICS-formoterol (MART) or SABA', other: 'Tiotropium (soft-mist) can be added from 6 years.' },
    { short: 'Refer', controller: 'Refer for phenotypic assessment ± higher-dose ICS-LABA or add-on therapy (tiotropium, anti-IgE, anti-IL4Rα, anti-IL5). MART is not recommended at Step 5.', reliever: 'SABA or ICS-SABA', other: 'See the severe-asthma topic.' },
  ],
  u5: [
    { short: 'SABA ± ICS', controller: 'As-needed SABA for all; intermittent ICS may be considered for occasional viral wheeze.', reliever: 'SABA by pMDI + spacer' },
    { short: 'Low ICS', controller: 'Daily low-dose ICS (if ≥1 clinician-confirmed wheezing episode needing acute care in 12 months, or symptoms >2×/week).', reliever: 'SABA as needed', other: 'Alternatives: daily LTRA, or intermittent ICS at onset of viral illness.' },
    { short: 'Double low', controller: 'Double the low ICS dose (medium dose).', reliever: 'SABA as needed', other: 'Or low-dose ICS + LTRA. Try another controller before stepping up.' },
    { short: 'Refer', controller: 'Continue controller and refer for expert advice (symptoms or exacerbations persist on medium-dose ICS).', reliever: 'SABA as needed' },
  ],
};
const NAEPP: Record<TAge, string[]> = {
  adult: ['PRN SABA', 'Daily low-dose ICS + PRN SABA, or PRN concomitant ICS + SABA', 'Daily + PRN low-dose ICS-formoterol (SMART)', 'Daily + PRN medium-dose ICS-formoterol (SMART)', 'Medium–high ICS-LABA + LAMA, PRN SABA; consider biologic', 'High-dose ICS-LABA + OCS, PRN SABA; consider biologic'],
  child: ['PRN SABA', 'Daily low-dose ICS + PRN SABA', 'Daily + PRN low-dose ICS-formoterol (SMART)', 'Daily + PRN medium-dose ICS-formoterol (SMART)', 'High-dose ICS-LABA + PRN SABA', 'High-dose ICS-LABA + OCS + PRN SABA'],
  u5: ['PRN SABA; with viral wheeze, consider a short course of daily ICS at the onset of the infection', 'Daily low-dose ICS + PRN SABA', 'Daily medium-dose ICS + PRN SABA', 'Daily medium-dose ICS-LABA + PRN SABA', 'Daily high-dose ICS-LABA + PRN SABA', 'Daily high-dose ICS-LABA + OCS + PRN SABA'],
};
type Ctl = 'well3' | 'well' | 'partly' | 'uncontrolled' | 'exac';

function Staircase({ steps, cur, target, hue }: { steps: Step[]; cur: number; target: number; hue: number }) {
  const n = steps.length, W = 360, H = 150, bw = (W - 20) / n;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Treatment staircase, current step ${cur + 1}, suggested step ${target + 1}`}>
      {steps.map((s, i) => {
        const h = 40 + (i * (H - 70)) / Math.max(1, n - 1);
        const x = 10 + i * bw, y = H - 10 - h;
        const isCur = i === cur, isT = i === target;
        return (
          <g key={i}>
            <rect x={x + 2} y={y} width={bw - 4} height={h} rx={6} fill={hsl(hue, isT ? 0.85 : isCur ? 0.45 : 0.15)} stroke={isCur ? 'hsl(var(--foreground))' : 'none'} strokeWidth={isCur ? 2 : 0} strokeDasharray={isCur && !isT ? '4 3' : undefined} />
            <text x={x + bw / 2} y={y + 15} textAnchor="middle" fontSize={11} fontWeight={700} fill={isT ? 'white' : 'currentColor'}>Step {i + 1}</text>
            <text x={x + bw / 2} y={y + 29} textAnchor="middle" fontSize={8.5} fill={isT ? 'white' : 'currentColor'}>{s.short}</text>
          </g>
        );
      })}
      {target !== cur && (() => {
        const x1 = 10 + cur * bw + bw / 2, x2 = 10 + target * bw + bw / 2;
        return <path d={`M${x1},${H - 4} L${x2},${H - 4}`} stroke={hsl(target > cur ? 0 : 150)} strokeWidth={2.5} markerEnd="url(#as-arr)" />;
      })()}
      <defs><marker id="as-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker></defs>
    </svg>
  );
}

function GinaTracks() {
  const [age, setAge] = useState<TAge>('adult');
  const [track, setTrack] = useState<'t1' | 't2'>('t1');
  const [step, setStep] = useState(2);
  const [ctl, setCtl] = useState<Ctl>('partly');
  const [naepp, setNaepp] = useState(false);
  const key = age === 'adult' ? track : age;
  const steps = STEPS[key];
  const cur = clamp(step, 0, steps.length - 1);
  let target = cur;
  if (ctl === 'well3') target = clamp(cur - 1, 0, steps.length - 1);
  if (ctl === 'partly' || ctl === 'uncontrolled') target = clamp(cur + 1, 0, steps.length - 1);
  if (ctl === 'exac' && age === 'adult' && track === 't1') target = Math.max(cur, 3);
  if (ctl === 'exac' && !(age === 'adult' && track === 't1')) target = clamp(cur + 1, 0, steps.length - 1);
  const s = steps[target];
  const why: Record<Ctl, string> = {
    well3: cur === 0 ? 'Already at the lowest step. Keep ICS-containing treatment; SABA-only is not recommended (except a small group of children ≤5).' : 'Good control maintained ≥3 months (2–3 months adults): step down to find the minimum effective treatment. Reduce maintenance ICS by 25–50%, wait 2–3 months before the next step-down, never stop ICS completely in adults/adolescents, and avoid stepping down in pregnancy.',
    well: 'Controlled, but not yet for 2–3 months: continue the current step and review.',
    partly: 'Not well controlled. First check inhaler technique, adherence, comorbidities, exposures and whether the symptoms are asthma. Then step up one step and review in 2–3 months.',
    uncontrolled: 'Uncontrolled. Check the basics (technique, adherence, diagnosis, comorbidities, exposures), then step up. Refer if there is diagnostic doubt, frequent OCS or features of severe asthma.',
    exac: age === 'adult' && track === 't1' ? 'Any exacerbation needing OCS or urgent care is a red flag to review treatment. GINA 2026: after an acute exacerbation, adults/adolescents usually start MART at Step 4 (medium dose); arrange review within 2–7 days.' : 'Any exacerbation needing OCS or urgent care is a red flag to review treatment: optimize ICS-containing treatment, check technique and adherence, update the action plan, and review within 2–5 days (children) or 2–7 days (adults).',
  };
  const naeppAge: TAge = age;
  const naeppIdx = clamp(target, 0, 5);
  return (
    <Frame id="gina-tracks" title="GINA 2026 treatment staircase" sub="Choose age, current step and control: the suggested step lights up with its preferred controller and reliever." src={['as-gina26es', 'as-gina26sg']}>
      <div className="grid gap-3 md:grid-cols-2">
        <Segmented label="Age group" value={age} onChange={(v) => { setAge(v); setStep(Math.min(step, v === 'u5' ? 3 : 4)); }} options={[{ v: 'adult', l: 'Adults & ≥12 y' }, { v: 'child', l: '6–11 y' }, { v: 'u5', l: '≤5 y' }]} />
        {age === 'adult' ? (
          <Segmented label="Track (chosen by the reliever)" value={track} onChange={setTrack} options={[{ v: 't1', l: 'Track 1: ICS-formoterol (preferred)' }, { v: 't2', l: 'Track 2: ICS-SABA or SABA' }]} />
        ) : <div className="text-sm text-muted-foreground">{age === 'child' ? 'One staircase for 6–11 y; AIR with low-dose budesonide-formoterol is new at Steps 1–2 in 2026.' : 'Children ≤5 y: SABA reliever; ICS-formoterol is not used at this age.'}</div>}
      </div>
      <div className="mt-3">
        <div className="mb-1 text-sm font-medium">Current step</div>
        <div className="flex flex-wrap gap-1">
          {steps.map((_, i) => (
            <button key={i} type="button" onClick={() => setStep(i)} aria-pressed={cur === i} className={cn('rounded-lg border px-3 py-1 text-sm', cur === i && 'border-primary bg-primary/10 font-semibold')}>Step {i + 1}</button>
          ))}
        </div>
      </div>
      <div className="mt-3">
        <Segmented label="Since last review" value={ctl} onChange={setCtl} options={[{ v: 'well3', l: 'Well ≥3 mo' }, { v: 'well', l: 'Well <3 mo' }, { v: 'partly', l: 'Partly' }, { v: 'uncontrolled', l: 'Uncontrolled' }, { v: 'exac', l: 'Exacerbation' }]} />
      </div>
      <div className="mt-3 rounded-xl border p-2">
        <Staircase steps={steps} cur={cur} target={target} hue={age === 'adult' ? (track === 't1' ? 300 : 200) : age === 'child' ? 330 : 30} />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-2" aria-live="polite">
        <div className="rounded-xl border p-3">
          <div className="text-xs uppercase text-muted-foreground">Step {target + 1}{target !== cur ? (target > cur ? ' (step up)' : ' (step down)') : ' (stay)'}</div>
          <div className="mt-1 text-sm"><b>Controller:</b> {s.controller}</div>
          <div className="mt-1 text-sm"><b>Reliever:</b> {s.reliever}</div>
          {s.other && <div className="mt-1 text-sm text-muted-foreground"><b>Other options:</b> {s.other}</div>}
        </div>
        <Verdict tone={ctl === 'well3' || ctl === 'well' ? 'ok' : ctl === 'partly' ? 'warn' : 'stop'} title={target > cur ? 'Why step up' : target < cur ? 'Why step down' : 'Why stay'}>{why[ctl]}</Verdict>
      </div>
      {age === 'adult' && track === 't1' && (
        <p className="mt-2 text-xs text-muted-foreground">Track 1 uses one inhaler at one low dose across steps (e.g. budesonide-formoterol 160/4.5 [200/6 metered] or beclometasone-formoterol 100/6). Seek medical care if &gt;{MART_SEEK_CARE.adult} total inhalations in 24 h ({formoterolMcg(MART_SEEK_CARE.adult)} mcg metered / {formoterolMcg(MART_SEEK_CARE.adult, 4.5)} mcg delivered formoterol). No more than 6 inhalations on one occasion.</p>
      )}
      {age === 'child' && (
        <p className="mt-2 text-xs text-muted-foreground">Children 6–11: seek medical care if &gt;{MART_SEEK_CARE.child} total inhalations of budesonide-formoterol 80/4.5 in 24 h ({formoterolMcg(MART_SEEK_CARE.child, 4.5)} mcg delivered formoterol).</p>
      )}
      <div className="mt-3"><Toggle label="Show NAEPP 2020 (US) equivalent" on={naepp} onChange={setNaepp} hint="NAEPP has 6 steps and three age bands (0–4, 5–11, ≥12 y); steps do not map one-to-one." /></div>
      {naepp && (
        <div className="mt-2 rounded-xl border border-dashed p-3 text-sm">
          <div className="font-semibold">NAEPP {naeppAge === 'adult' ? '≥12 y' : naeppAge === 'child' ? '5–11 y' : '0–4 y'}, Step {naeppIdx + 1}: {NAEPP[naeppAge][naeppIdx]}</div>
          <ol className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
            {NAEPP[naeppAge].map((t, i) => <li key={i} className={cn(i === naeppIdx && 'font-semibold text-foreground')}>Step {i + 1}: {t}</li>)}
          </ol>
          <p className="mt-2 text-xs">Key differences: NAEPP still allows PRN SABA alone at Step 1; SMART is preferred at Steps 3–4 from age 4 (max 8 puffs/day ages 4–11, 12 puffs ≥12 y); intermittent ICS with SABA is a Step 2 option ≥12 y; LAMA was reviewed only for ≥12 y; NAEPP recommends against SLIT for asthma.</p>
          <Cite ids={['as-naepp20']} className="mt-1" />
        </div>
      )}
    </Frame>
  );
}

/* ════════════════════════ 6. ICS dose bands */

const BAND_META: Record<DoseBand, { t: string; h: number }> = {
  below: { t: 'Below the low-dose range', h: 210 }, low: { t: 'Low dose', h: 150 }, medium: { t: 'Medium dose', h: 45 }, high: { t: 'High dose', h: 0 }, between: { t: 'Between the listed low and high doses (no medium band given)', h: 45 },
};

function IcsDose() {
  const [age, setAge] = useState<'adult' | 'child' | 'preschool'>('adult');
  const [drug, setDrug] = useState('bud-dpi');
  const [strength, setStrength] = useState(200);
  const [puffs, setPuffs] = useState(1);
  const [times, setTimes] = useState(2);
  const rows = age === 'preschool' ? [] : ICS_TABLE[age];
  const row = rows.find((r) => r.key === drug) ?? rows[0];
  const daily = strength * puffs * times;
  const band = row ? icsBand(row, daily) : 'below';
  const pre = ICS_PRESCHOOL.find((r) => r.key === drug) ?? ICS_PRESCHOOL[0];
  const max = row ? Math.max(row.high ?? row.low[1] * 2, row.mediumMax ?? 0, row.low[1]) * 1.6 : 1;
  return (
    <Frame id="ics-dose" title="ICS dose: low, medium or high?" sub="Total daily metered dose bands (GINA Box 3-6). Bands are clinical comparability groups, not exact equivalences." src={['as-bcbs', 'as-icsdose-adult', 'as-icsdose-u5']}>
      <Segmented label="Age group" value={age} onChange={(v) => { setAge(v); setDrug(v === 'preschool' ? 'bdp-std' : 'bud-dpi'); }} options={[{ v: 'adult', l: 'Adults & ≥12 y' }, { v: 'child', l: '6–11 y' }, { v: 'preschool', l: '≤5 y (low dose only)' }]} />
      <div className="mt-3 overflow-x-auto">
        {age !== 'preschool' ? (
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">ICS (device)</th><th style={{ color: hsl(150) }}>Low</th><th style={{ color: hsl(45) }}>Medium</th><th style={{ color: hsl(0) }}>High</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} onClick={() => setDrug(r.key)} className={cn('cursor-pointer border-t hover:bg-muted/60', r.key === drug && 'bg-primary/10')}>
                  <td className="py-1 pr-2"><span className="font-medium">{r.drug}</span> <span className="text-xs text-muted-foreground">({r.device})</span></td>
                  {r.show.map((c, i) => <td key={i} className="tabular-nums">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[360px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">ICS (device)</th><th>Low total daily dose (mcg)</th></tr></thead>
            <tbody>{ICS_PRESCHOOL.map((r) => <tr key={r.key} className="border-t"><td className="py-1"><b>{r.drug}</b> <span className="text-xs text-muted-foreground">({r.device})</span></td><td className="tabular-nums">{r.low}</td></tr>)}</tbody>
          </table>
        )}
      </div>
      {age === 'preschool' ? (
        <p className="mt-3 text-sm text-muted-foreground">For children ≤5 years GINA defines only a low daily dose (the dose without proven safety concerns). Step 3 doubles it. {pre.drug} {pre.device}: low = {pre.low} mcg/day, so double low = {pre.low * 2} mcg/day.</p>
      ) : row && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-sm font-medium">ICS and device
              <select value={row.key} onChange={(e) => setDrug(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-2 py-1.5">
                {rows.map((r) => <option key={r.key} value={r.key}>{r.drug}: {r.device}</option>)}
              </select>
            </label>
            <Slider label="Strength per actuation" unit=" mcg" min={25} max={500} step={5} value={strength} onChange={setStrength} />
            <Slider label="Actuations per dose" min={1} max={4} value={puffs} onChange={setPuffs} />
            <Slider label="Doses per day" min={1} max={2} value={times} onChange={setTimes} />
          </div>
          <div className="min-w-0" aria-live="polite">
            <Stat label="Total daily dose" value={`${daily} mcg`} tone={hsl(BAND_META[band].h)} />
            <svg viewBox="0 0 320 54" className="mt-3 h-auto w-full" role="img" aria-label={`${daily} mcg on the dose scale`}>
              {(() => {
                const sx = (v: number) => 10 + (clamp(v, 0, max) / max) * 300;
                const lo = row.low[1], md = row.mediumMax ?? row.high ?? lo;
                return (
                  <g>
                    <rect x={sx(0)} y={14} width={sx(lo) - sx(0)} height={16} fill={hsl(150, 0.7)} rx={3} />
                    <rect x={sx(lo)} y={14} width={Math.max(0, sx(md) - sx(lo))} height={16} fill={hsl(45, 0.7)} />
                    <rect x={sx(md)} y={14} width={Math.max(0, sx(max) - sx(md))} height={16} fill={hsl(0, 0.6)} rx={3} />
                    {[...new Set([lo, md])].map((t) => <text key={t} x={sx(t)} y={44} fontSize={10} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{t}</text>)}
                    <path d={`M${sx(daily)},12 l-6,-9 h12 z`} fill="hsl(var(--foreground))" />
                  </g>
                );
              })()}
            </svg>
            <Verdict tone={band === 'high' ? 'stop' : band === 'medium' || band === 'between' ? 'warn' : 'ok'} title={BAND_META[band].t}>
              {band === 'high' ? 'High dose: more systemic risk (adrenal suppression, bone, cataract, glaucoma); usually reserved for Step 5 or short trials, with referral.' : band === 'low' ? 'Most of the ICS benefit is obtained at low doses.' : band === 'below' ? 'Below the lowest listed band for this product.' : 'Check the product label for this device; GINA gives no medium band for some once-daily products.'}
            </Verdict>
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Doses are metered doses. Dose bands come from GINA Box 3-6 (2020 edition) as reproduced by secondary sources; the 2026 table could not be read in full text, so check the current GINA report before relying on a single cell.</p>
    </Frame>
  );
}

/* ════════════════════════ 7. Inhaler technique */

type Dev = 'pmdi' | 'spacer' | 'mask' | 'dpi' | 'smi';
const DEVICES: Record<Dev, { name: string; steps: { label: string; detail: string }[]; errors: string[] }> = {
  pmdi: {
    name: 'pMDI alone',
    steps: [
      { label: 'Remove cap, check mouthpiece', detail: 'Look for debris; prime if new or unused, per the label.' },
      { label: 'Shake immediately before the puff', detail: 'GINA 2026: a delay of 30–60 s after shaking a suspension (e.g. salbutamol) can deliver 3–4 times the labelled dose.' },
      { label: 'Breathe out fully, away from the inhaler', detail: 'Empties the lungs to make room for a full, slow inhalation.' },
      { label: 'Seal lips around the mouthpiece', detail: 'Upright, head slightly tilted back.' },
      { label: 'Start a slow inhalation, press once', detail: 'Actuate just after starting to breathe in: coordination is the hardest step.' },
      { label: 'Keep breathing in slowly to full', detail: 'Slow and deep, to full inspiration.' },
      { label: 'Hold breath, then breathe out', detail: 'Hold as long as is comfortable. Wait, then shake again before any second puff.' },
    ],
    errors: ['Not shaking, or long delay between shaking and firing', 'Firing before or after inhaling (poor coordination)', 'Inhaling too fast', 'No breath-hold', 'Not exhaling before inhaling'],
  },
  spacer: {
    name: 'pMDI + spacer (single breath)',
    steps: [
      { label: 'Check spacer, remove inhaler cap', detail: 'Valved holding chamber; fits the inhaler.' },
      { label: 'Shake the inhaler immediately before the puff', detail: 'Every actuation, not once per session.' },
      { label: 'Insert inhaler into the spacer', detail: 'Mouthpiece end into the back of the chamber.' },
      { label: 'Breathe out fully', detail: 'Away from the spacer.' },
      { label: 'Seal lips on the spacer mouthpiece', detail: 'No gaps.' },
      { label: 'Press one puff into the spacer', detail: 'One puff at a time: several puffs at once reduces delivery.' },
      { label: 'Inhale slowly and deeply, hold breath', detail: 'Single breath with breath-hold is preferred for non-acute use (GINA 2026). Use tidal breathing when acutely breathless.' },
      { label: 'Repeat from shaking for the next puff', detail: 'Rinse mouth and spit after ICS maintenance doses.' },
    ],
    errors: ['Several puffs fired into the spacer at once', 'Delay between firing and inhaling', 'Inhaling too fast (whistle on some spacers)', 'Not shaking between puffs', 'Dirty spacer or poor seal'],
  },
  mask: {
    name: 'pMDI + spacer + face mask (young child)',
    steps: [
      { label: 'Shake the inhaler immediately before the puff', detail: 'Every actuation.' },
      { label: 'Attach inhaler to the spacer with mask', detail: 'Correct mask size for the child.' },
      { label: 'Hold child upright, mask sealed over nose and mouth', detail: 'A leak or a crying child sharply reduces lung delivery.' },
      { label: 'Press one puff', detail: 'One puff per cycle.' },
      { label: 'Keep the seal for several tidal breaths', detail: 'Tidal breathing is recommended for young children (GINA 2026); watch the valve move.' },
      { label: 'Remove mask, repeat for each puff', detail: 'Re-shake before each puff.' },
      { label: 'Wipe face, rinse mouth or give a drink after ICS', detail: 'Protects skin and eyes from ICS deposition.' },
    ],
    errors: ['Mask not sealed or wrong size', 'Too few breaths per puff', 'Child crying (less drug reaches lungs)', 'Several puffs at once', 'Not shaking between puffs'],
  },
  dpi: {
    name: 'Dry powder inhaler',
    steps: [
      { label: 'Open and load one dose', detail: 'Hold as the device requires (e.g. upright when loading); do not shake unless the label says so.' },
      { label: 'Breathe out fully, away from the device', detail: 'Never exhale into a DPI: moisture clumps the powder.' },
      { label: 'Seal lips around the mouthpiece', detail: 'Do not block air inlets.' },
      { label: 'Inhale fast and deep', detail: 'Forceful inspiratory effort is needed to de-aggregate the powder; DPIs suit patients who can generate enough flow.' },
      { label: 'Hold breath, breathe out away from device', detail: 'Hold as long as is comfortable.' },
      { label: 'Close the device; rinse and spit after ICS', detail: 'Reduces oral candidiasis and dysphonia.' },
    ],
    errors: ['Exhaling into the device', 'Inhalation too slow or too weak', 'Dose not loaded (or loaded tilted)', 'No breath-hold', 'Shaking or tipping after loading'],
  },
  smi: {
    name: 'Soft-mist inhaler',
    steps: [
      { label: 'Cap closed, turn the base half a turn', detail: 'Until it clicks: this loads the dose.' },
      { label: 'Open the cap', detail: 'Fully.' },
      { label: 'Breathe out fully, away from the device', detail: 'Empty the lungs.' },
      { label: 'Seal lips, keep air vents clear', detail: 'Vents on the side must stay uncovered.' },
      { label: 'Start a slow breath, press the release button', detail: 'The mist leaves slowly, so coordination is easier than with a pMDI.' },
      { label: 'Keep inhaling slowly, then hold breath', detail: 'Hold as long as is comfortable.' },
      { label: 'Close the cap; repeat for the second puff', detail: 'Follow the label for the number of puffs per dose.' },
    ],
    errors: ['Not turning the base before opening', 'Covering the air vents', 'Inhaling too fast', 'No breath-hold'],
  },
};

function InhalerTech() {
  const [dev, setDev] = useState<Dev>('pmdi');
  const d = DEVICES[dev];
  const order = useMemo(() => {
    const idx = d.steps.map((_, k) => k);
    let s = dev.length * 13 + 7;
    for (let i = idx.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx;
  }, [d, dev]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [miss, setMiss] = useState<number | null>(null);
  const [errs, setErrs] = useState(0);
  const pick = (v: Dev) => { setDev(v); setPlaced([]); setMiss(null); setErrs(0); };
  const tap = (k: number) => { if (k === placed.length) { setPlaced([...placed, k]); setMiss(null); } else { setMiss(k); setErrs((e) => e + 1); } };
  const done = placed.length === d.steps.length;
  return (
    <Frame id="inhaler-tech" title="Inhaler technique trainer" sub="Put the steps in order for each device, then review the errors that cost the most drug delivery." src={['as-gina26es', 'as-usmani', 'as-sina21']}>
      <Segmented label="Device" value={dev} onChange={pick} options={[{ v: 'pmdi', l: 'pMDI' }, { v: 'spacer', l: '+ spacer' }, { v: 'mask', l: '+ mask' }, { v: 'dpi', l: 'DPI' }, { v: 'smi', l: 'Soft mist' }]} />
      <div className="mt-3 text-sm font-semibold">{d.name}</div>
      <ol className="mt-2 space-y-1.5">
        {placed.map((k) => (
          <li key={k} className="fade-in flex gap-2 rounded-xl bg-emerald-500/10 p-2 text-sm">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">{k + 1}</span>
            <span><b>{d.steps[k].label}.</b> <span className="text-muted-foreground">{d.steps[k].detail}</span></span>
          </li>
        ))}
      </ol>
      {!done ? (
        <>
          <div className="mb-2 mt-3 text-sm text-muted-foreground" aria-live="polite">{miss !== null ? `Not yet: "${d.steps[miss].label}" comes later. ` : ''}Tap step {placed.length + 1}:</div>
          <div className="flex flex-wrap gap-2">
            {order.filter((k) => !placed.includes(k)).map((k) => (
              <button key={k} type="button" onClick={() => tap(k)} className={cn('rounded-xl border px-3 py-1.5 text-left text-sm transition hover:border-primary', miss === k && 'border-rose-500 bg-rose-500/10')}>{d.steps[k].label}</button>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm" aria-live="polite">
          <span className="flex items-center gap-1 font-semibold">{errs === 0 ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <XCircle className="h-4 w-4 text-amber-500" />} Done with {errs} wrong tap{errs === 1 ? '' : 's'}.</span>
          <Button variant="outline" onClick={() => pick(dev)}><RotateCcw className="h-4 w-4" /> Again</Button>
        </div>
      )}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border p-3">
          <div className="text-sm font-semibold">Classic errors with this device</div>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">{d.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="mt-2 text-xs text-muted-foreground">Critical errors are linked to more exacerbations. Check technique at every visit: demonstrate, watch, correct, and recheck 2–3 times.</p>
        </div>
        <div className="min-w-0 overflow-x-auto rounded-xl border p-3">
          <div className="text-sm font-semibold">Device by age</div>
          <table className="mt-1 w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th>Age</th><th>Preferred</th><th>Alternative</th></tr></thead>
            <tbody>
              <tr className="border-t"><td className="py-1">&lt;4 y</td><td>pMDI + spacer + face mask</td><td>Nebulizer + mask</td></tr>
              <tr className="border-t"><td className="py-1">4–6 y</td><td>pMDI + spacer, mouthpiece</td><td>Nebulizer + mouthpiece</td></tr>
              <tr className="border-t"><td className="py-1">&gt;6 y</td><td>DPI, breath-actuated pMDI, or pMDI + spacer</td><td>Nebulizer</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted-foreground">Nebulizers are not better than pMDI + spacer, acute or chronic. Move from mask to mouthpiece as soon as the child can use one. With a pMDI, a spacer is recommended for ICS-formoterol.</p>
        </div>
      </div>
    </Frame>
  );
}

/* ════════════════════════ 8. Written action plan */

type Plan = 'mart-adult' | 'mart-child' | 'ics-saba' | 'saba';

function ActionPlan() {
  const [plan, setPlan] = useState<Plan>('mart-adult');
  const [name, setName] = useState('Sam (synthetic patient)');
  const [pb, setPb] = useState(450);
  const [wt, setWt] = useState(28);
  const [step4, setStep4] = useState(false);
  const child = plan === 'mart-child';
  const z80 = Math.round(pb * 0.8), z60 = Math.round(pb * 0.6), z50 = Math.round(pb * 0.5);
  const pred = Math.min(40, Math.round(wt * 1)), predHi = Math.min(40, Math.round(wt * 2));
  const green: Record<Plan, string> = {
    'mart-adult': `Budesonide-formoterol 160/4.5 (200/6): ${step4 ? '2 inhalations morning and evening' : '1 inhalation morning and evening'} + 1 inhalation whenever needed for symptoms. Can use 1 inhalation before exercise or allergen exposure.`,
    'mart-child': `Budesonide-formoterol 80/4.5 (100/6): ${step4 ? '1 inhalation morning and evening' : '1 inhalation once daily'} + 1 inhalation whenever needed. Use a spacer with a pMDI.`,
    'ics-saba': 'Maintenance ICS or ICS-LABA as prescribed every day. Reliever: budesonide-albuterol 80/90 mcg, 2 inhalations as needed (FDA-approved ≥18 y).',
    saba: 'Maintenance ICS or ICS-LABA as prescribed every day. Reliever: salbutamol (albuterol) as needed. Never use SABA without ICS-containing treatment.',
  };
  const yellow: Record<Plan, string> = {
    'mart-adult': 'Keep taking the usual maintenance doses. Take 1 extra inhalation for symptoms, wait a few minutes, repeat if needed; no more than 6 inhalations on one occasion.',
    'mart-child': 'Keep taking the usual maintenance dose. Take 1 extra inhalation for symptoms, wait a few minutes, repeat if needed.',
    'ics-saba': 'Take extra ICS-SABA doses for relief and continue usual maintenance treatment.',
    saba: 'Use SABA for relief and increase ICS-containing maintenance treatment for at least 1–2 weeks (adults: consider 4 times the usual ICS dose for 1–2 weeks).',
  };
  const seek: Record<Plan, string> = {
    'mart-adult': `more than ${MART_SEEK_CARE.adult} total inhalations of ICS-formoterol in 24 h`,
    'mart-child': `more than ${MART_SEEK_CARE.child} total inhalations of ICS-formoterol in 24 h`,
    'ics-saba': 'ICS-SABA more than 6 times in any day (label maximum 6 doses = 12 inhalations in 24 h)',
    saba: 'SABA again within 3 hours',
  };
  return (
    <Frame id="action-plan" title="Written asthma action plan builder" sub="AIR-based plans (Track 1 MART, ICS-SABA) add anti-inflammatory treatment the moment symptoms worsen; SABA-based plans need a maintenance increase." src={['as-gina26sg', 'as-gina26es', 'as-nhlbi-pef']}>
      <div className="grid gap-3 md:grid-cols-2 print:hidden">
        <Segmented label="Regimen" value={plan} onChange={setPlan} options={[{ v: 'mart-adult', l: 'MART ≥12 y' }, { v: 'mart-child', l: 'MART 6–11 y' }, { v: 'ics-saba', l: 'ICS-SABA reliever' }, { v: 'saba', l: 'SABA reliever' }]} />
        <label className="block text-sm font-medium">Name on the plan
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="mt-1 block w-full rounded-lg border bg-background px-2 py-1.5" />
        </label>
        <Slider label="Personal best PEF" unit=" L/min" min={100} max={800} step={10} value={pb} onChange={setPb} />
        {child ? <Slider label="Weight (for prednisolone)" unit=" kg" min={15} max={60} value={wt} onChange={setWt} /> : <div />}
        {(plan === 'mart-adult' || plan === 'mart-child') && <Toggle label={plan === 'mart-adult' ? 'Step 4 MART (2 inhalations twice daily)' : 'Step 4 MART (1 inhalation twice daily)'} on={step4} onChange={setStep4} />}
      </div>
      <div className="mt-4 overflow-hidden rounded-2xl border-2 bg-card" aria-live="polite">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <div><div className="text-xs uppercase text-muted-foreground">Asthma action plan</div><div className="font-bold">{name.trim() || 'Patient'}</div></div>
          <div className="text-right text-xs text-muted-foreground">Personal best {pb} L/min</div>
        </div>
        {[
          { h: 150, t: 'Every day: asthma well', when: `Few or no symptoms; PEF ≥${z80} L/min (≥80% best)`, what: green[plan] },
          { h: 45, t: 'Asthma getting worse', when: `More symptoms or reliever use, waking at night, or PEF ${z50}–${z80 - 1} L/min`, what: yellow[plan] },
          { h: 25, t: 'Start oral steroids and contact your doctor', when: `Symptoms worse over 2–3 days despite more reliever, or PEF <${z60} L/min (<60% best), or rapid worsening`, what: child ? `Prednisolone 1–2 mg/kg/day = ${pred}–${predHi} mg (maximum 40 mg) each morning for 3–5 days.` : 'Prednisolone 40–50 mg each morning for 5–7 days.' },
          { h: 0, t: 'Emergency: call for help now', when: `Very short of breath, cannot speak in sentences, drowsy or confused, lips blue, reliever not helping, PEF <${z50} L/min (<50% best), or ${seek[plan]}`, what: 'Call emergency services or go to the emergency department. Keep using your reliever while waiting, as your clinician has instructed.' },
        ].map((z) => (
          <div key={z.t} className="flex gap-3 border-b p-3 last:border-0" style={{ background: hsl(z.h, 0.1) }}>
            <span className="mt-1 h-4 w-4 shrink-0 rounded-full" style={{ background: hsl(z.h) }} aria-hidden />
            <div className="min-w-0">
              <div className="font-semibold">{z.t}</div>
              <div className="text-sm"><b>When:</b> {z.when}</div>
              <div className="text-sm"><b>Do:</b> {z.what}</div>
            </div>
          </div>
        ))}
        <div className="px-4 py-2 text-xs text-muted-foreground">Seek medical care if you need {seek[plan]}. Review this plan after any exacerbation and at every visit.</div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-xs text-muted-foreground">PEF bands: 80% and 50% from NHLBI zones; the &lt;60% oral-steroid trigger is GINA&apos;s. GINA bases plans on symptoms and/or PEF (PEF mainly in adults).</p>
        <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
      </div>
    </Frame>
  );
}

export const TOOLS_ASTHMA: Record<string, () => ReactElement> = {
  'asthma-dx-walker': () => <DxWalker />,
  'pef-variability': () => <PefVariability />,
  'feno-interp': () => <FenoInterp />,
  'gina-control': () => <GinaControl />,
  'gina-tracks': () => <GinaTracks />,
  'ics-dose': () => <IcsDose />,
  'inhaler-tech': () => <InhalerTech />,
  'action-plan': () => <ActionPlan />,
};
