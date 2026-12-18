/* eslint-disable react-refresh/only-export-components -- this module exports a tool registry object, as the shared brief requires */
import { useRef, useState, type ReactElement, type PointerEvent as RPointerEvent, type KeyboardEvent as RKeyboardEvent } from 'react';
import { Frame, Stat } from './Frame';
import { Tree, type TreeNode } from './Kit';
import { Slider, Toggle, Segmented, Verdict } from '@/components/ui/Controls';
import { Plot } from '@/components/ui/Plot';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  ltotAssess, bode, BODE_SURVIVAL, romeSeverity, phFromHH, nivZone, lvrSelect, EAGLES_CAR,
  type Distribution,
} from '@/lib/clinical/copd2';

const hsl = (h: number, a = 1) => `hsl(${h} 70% 50% / ${a})`;
const clampN = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

function Presets<T>({ items, onPick }: { items: { l: string; v: T }[]; onPick: (v: T) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-2" aria-label="Example patients">
      {items.map((p) => (
        <button key={p.l} type="button" onClick={() => onPick(p.v)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{p.l}</button>
      ))}
    </div>
  );
}

/* ═════════════ ltot-engine */
interface LtotState { measure: 'pao2' | 'spo2'; value: number; strain: boolean; nadir: number; weeks: number }
function LtotEngine() {
  const [s, setS] = useState<LtotState>({ measure: 'pao2', value: 54, strain: false, nadir: 84, weeks: 10 });
  const set = (p: Partial<LtotState>) => setS((o) => ({ ...o, ...p }));
  const r = ltotAssess({ measure: s.measure, value: s.value, rightHeartStrain: s.strain, exertionNadir: s.nadir, weeksSinceExac: s.weeks });
  const isP = s.measure === 'pao2';
  const lo = isP ? 40 : 80, hi = isP ? 80 : 100;
  const W = 360;
  const x = (v: number) => 16 + ((clampN(v, lo, hi) - lo) / (hi - lo)) * (W - 32);
  const bands: { a: number; b: number; h: number; l: string }[] = isP
    ? [{ a: 40, b: 55.5, h: 0, l: 'LTOT' }, { a: 55.5, b: 59.5, h: 35, l: '56-59' }, { a: 59.5, b: 69.5, h: 50, l: 'moderate' }, { a: 69.5, b: 80, h: 145, l: 'no' }]
    : [{ a: 80, b: 88.5, h: 0, l: 'LTOT' }, { a: 88.5, b: 89.5, h: 35, l: '89' }, { a: 89.5, b: 93.5, h: 50, l: '90-93' }, { a: 93.5, b: 100, h: 145, l: 'no' }];
  const tone = r.verdict === 'qualifies' ? 'ok' : r.verdict === 'recheck' ? 'warn' : 'info';
  return (
    <Frame id="ltot-engine" title="Long-term oxygen: does this patient qualify?" sub="Resting room-air value measured in the stable state, plus signs of right-heart strain and exertional desaturation." src={['cx-ats-o2', 'cx-nott', 'cx-mrc', 'cx-lott']}>
      <Presets<LtotState> onPick={setS} items={[
        { l: 'PaO2 54, stable', v: { measure: 'pao2', value: 54, strain: false, nadir: 84, weeks: 10 } },
        { l: 'PaO2 57 + edema', v: { measure: 'pao2', value: 57, strain: true, nadir: 85, weeks: 12 } },
        { l: 'SpO2 91% (LOTT)', v: { measure: 'spo2', value: 91, strain: false, nadir: 86, weeks: 20 } },
        { l: 'Day 7 after admission', v: { measure: 'spo2', value: 87, strain: false, nadir: 83, weeks: 1 } },
      ]} />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Segmented<'pao2' | 'spo2'> label="Measurement" value={s.measure} onChange={(m) => set({ measure: m, value: m === 'pao2' ? 56 : 89 })} options={[{ v: 'pao2', l: 'PaO2 (ABG)' }, { v: 'spo2', l: 'SpO2 (oximetry)' }]} />
        <Slider label={isP ? 'Resting PaO2 on room air' : 'Resting SpO2 on room air'} value={s.value} min={lo} max={hi} unit={isP ? ' mmHg' : '%'} onChange={(v) => set({ value: v })} />
        <Toggle label="Edema, hematocrit >= 55% or P pulmonale" on={s.strain} onChange={(v) => set({ strain: v })} hint="Counts only in the PaO2 56-59 mmHg or SpO2 89% band" />
        <Slider label="Lowest SpO2 on exertion" value={s.nadir} min={75} max={98} unit="%" onChange={(v) => set({ nadir: v })} hint="6-minute walk or exercise oximetry" />
        <Slider label="Weeks since last exacerbation" value={s.weeks} min={0} max={26} onChange={(v) => set({ weeks: v })} />
      </div>
      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${W} 70`} className="h-auto w-full min-w-[300px]" role="img" aria-label={`Number line of ${isP ? 'PaO2' : 'SpO2'} with the LTOT thresholds; current value ${s.value}`}>
          {bands.map((b) => (
            <g key={b.l}>
              <rect x={x(b.a)} y={18} width={Math.max(0, x(b.b) - x(b.a))} height={18} fill={hsl(b.h, 0.35)} />
              <text x={(x(b.a) + x(b.b)) / 2} y={14} fontSize={9} textAnchor="middle" fill="currentColor">{b.l}</text>
            </g>
          ))}
          {(isP ? [40, 50, 55, 60, 70, 80] : [80, 85, 88, 90, 93, 100]).map((t) => (
            <text key={t} x={x(t)} y={50} fontSize={9} textAnchor="middle" className="text-muted-foreground" fill="currentColor">{t}</text>
          ))}
          <line x1={x(s.value)} x2={x(s.value)} y1={12} y2={40} stroke="currentColor" strokeWidth={2.5} />
          <text x={x(s.value)} y={64} fontSize={10} textAnchor="middle" fontWeight={700} fill="currentColor">{s.value}{isP ? ' mmHg' : '%'}</text>
        </svg>
      </div>
      <div className="mt-2 space-y-2">
        <Verdict tone={tone} title={r.title}>
          <ul className="list-disc space-y-1 pl-4">{r.why.map((w) => <li key={w}>{w}</li>)}</ul>
        </Verdict>
        <Verdict tone={r.ambulatory === 'severe-exertional' ? 'warn' : 'info'} title={
          r.ambulatory === 'severe-exertional' ? `Exertional nadir ${s.nadir}%: severe exertional hypoxemia` :
          r.ambulatory === 'moderate-exertional' ? `Exertional nadir ${s.nadir}%: mild exertional desaturation` : `Exertional nadir ${s.nadir}%: no exertional hypoxemia`}>
          {r.ambulatory === 'severe-exertional'
            ? 'ATS 2020: conditional recommendation for ambulatory oxygen when SpO2 falls to 88% or lower on exertion. Prescribe portable liquid oxygen if the patient needs more than 3 L/min on exertion and is mobile outside the home.'
            : r.ambulatory === 'moderate-exertional'
              ? 'LOTT also enrolled exercise-only desaturation (below 90% for at least 10 seconds) and found no benefit; ambulatory oxygen is not indicated at this level.'
              : 'No ambulatory oxygen indication from exercise oximetry.'}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ bode-index */
interface BodeState { bmi: number; fev1: number; mmrc: number; walk: number }
function BodeIndex() {
  const [s, setS] = useState<BodeState>({ bmi: 20, fev1: 40, mmrc: 3, walk: 230 });
  const set = (p: Partial<BodeState>) => setS((o) => ({ ...o, ...p }));
  const r = bode(s.bmi, s.fev1, s.mmrc, s.walk);
  const rows: [string, string, number, string][] = [
    ['B', `BMI ${s.bmi} kg/m²`, r.b, '<= 21 scores 1'],
    ['O', `FEV1 ${s.fev1}% pred`, r.o, '>= 65: 0, 50-64: 1, 36-49: 2, <= 35: 3'],
    ['D', `mMRC ${s.mmrc}`, r.d, '0-1: 0, 2: 1, 3: 2, 4: 3'],
    ['E', `6MWD ${s.walk} m`, r.e, '>= 350: 0, 250-349: 1, 150-249: 2, <= 149: 3'],
  ];
  const W = 360;
  const bx = (k: number) => 40 + k * 76;
  return (
    <Frame id="bode-index" title="BODE index" sub="Body mass, airflow Obstruction, Dyspnea and Exercise capacity: 0 to 10 points. Each point raised the hazard of death by 34%." src={['cx-bode', 'cx-msd-bode', 'cx-ishlt']}>
      <Presets<BodeState> onPick={setS} items={[
        { l: 'Mild, active', v: { bmi: 26, fev1: 72, mmrc: 1, walk: 420 } },
        { l: 'Moderate', v: { bmi: 24, fev1: 48, mmrc: 2, walk: 330 } },
        { l: 'Thin, breathless', v: { bmi: 20, fev1: 40, mmrc: 3, walk: 230 } },
        { l: 'Transplant work-up', v: { bmi: 19, fev1: 22, mmrc: 4, walk: 140 } },
      ]} />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Slider label="BMI" value={s.bmi} min={14} max={40} unit=" kg/m²" onChange={(v) => set({ bmi: v })} />
        <Slider label="FEV1 (post-bronchodilator)" value={s.fev1} min={10} max={100} unit="% pred" onChange={(v) => set({ fev1: v })} />
        <Segmented<string> label="mMRC dyspnea grade" value={String(s.mmrc)} onChange={(v) => set({ mmrc: Number(v) })} options={[0, 1, 2, 3, 4].map((n) => ({ v: String(n), l: String(n) }))} />
        <Slider label="6-minute walk distance" value={s.walk} min={50} max={600} step={10} unit=" m" onChange={(v) => set({ walk: v })} />
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[300px] text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Item</th><th>Value</th><th>Cut-offs</th><th className="text-right">Points</th></tr></thead>
          <tbody>
            {rows.map(([k, v, p, c]) => (
              <tr key={k} className="border-t"><td className="py-1 font-semibold">{k}</td><td>{v}</td><td className="text-xs text-muted-foreground">{c}</td><td className="text-right font-bold tabular-nums">{p}</td></tr>
            ))}
            <tr className="border-t-2"><td className="py-1 font-semibold" colSpan={3}>Total</td><td className="text-right text-lg font-bold tabular-nums">{r.total}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${W} 130`} className="h-auto w-full min-w-[300px]" role="img" aria-label={`Approximate 4-year survival by BODE band; this patient is in band ${BODE_SURVIVAL[r.quartile - 1][0]} with about ${r.survival4y}%`}>
          {BODE_SURVIVAL.map(([band, pct], k) => {
            const on = k === r.quartile - 1;
            const h = pct * 0.9;
            return (
              <g key={band}>
                <rect x={bx(k)} y={100 - h} width={56} height={h} rx={4} fill={hsl(on ? 0 : 210, on ? 0.75 : 0.3)} />
                <text x={bx(k) + 28} y={96 - h} fontSize={11} textAnchor="middle" fontWeight={on ? 700 : 400} fill="currentColor">{pct}%</text>
                <text x={bx(k) + 28} y={114} fontSize={10} textAnchor="middle" fill="currentColor">{band}</text>
              </g>
            );
          })}
          <text x={8} y={126} fontSize={9} className="text-muted-foreground" fill="currentColor">BODE band (approximate 4-year survival)</text>
        </svg>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Stat label="BODE" value={`${r.total}/10`} />
        <Stat label="Band" value={BODE_SURVIVAL[r.quartile - 1][0]} />
        <Stat label="~4-yr survival" value={`${r.survival4y}%`} />
      </div>
      <div className="mt-2">
        <Verdict tone={r.total >= 7 ? 'stop' : r.total >= 5 ? 'warn' : 'info'} title={r.total >= 7 ? 'BODE >= 7: an ISHLT 2021 listing criterion' : r.total >= 5 ? 'BODE 5-6: ISHLT 2021 transplant referral range' : 'Below the transplant referral range'}>
          {r.total >= 5 ? 'Refer to a transplant center if the patient is otherwise a candidate; check lung volume reduction options at the same time.' : 'Reassess after rehabilitation: 6MWD and dyspnea respond to it, so the score can fall.'}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ cessation */
function Cessation() {
  const [seizure, setSeizure] = useState(false);
  const [eating, setEating] = useState(false);
  const [maoi, setMaoi] = useState(false);
  const [renal, setRenal] = useState(false);
  const [psych, setPsych] = useState(false);
  const [preg, setPreg] = useState(false);
  const [unready, setUnready] = useState(false);
  const noBup = seizure || eating || maoi;
  const W = 360, H = 170;
  const bw = 26;
  const gx = (k: number) => 50 + k * 78;
  const y = (v: number) => 140 - v * 3;
  return (
    <Frame id="cessation" title="Choose smoking-cessation drug treatment" sub="Drug plus counseling. Tick what applies; the options re-rank and the EAGLES chart shows the cohort that matches." src={['cx-ats-tob', 'cx-eagles', 'cx-chantix', 'cx-bupropion', 'cx-uspstf']}>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <Toggle label="Seizure disorder" on={seizure} onChange={setSeizure} />
        <Toggle label="Bulimia or anorexia nervosa" on={eating} onChange={setEating} />
        <Toggle label="MAOI within 14 days" on={maoi} onChange={setMaoi} />
        <Toggle label="CrCl < 30 mL/min" on={renal} onChange={setRenal} />
        <Toggle label="Psychiatric illness" on={psych} onChange={setPsych} hint="Depression, bipolar, anxiety, psychosis" />
        <Toggle label="Pregnant" on={preg} onChange={setPreg} />
        <Toggle label="Not ready to set a quit date" on={unready} onChange={setUnready} />
      </div>
      <div className="mt-3 space-y-2">
        {preg ? (
          <Verdict tone="warn" title="Pregnancy: behavioral counseling first">
            USPSTF 2021 found the evidence insufficient (I statement) to weigh benefits and harms of drug treatment in pregnancy, and recommends behavioral interventions. Weigh any drug against continued smoking with the patient.
          </Verdict>
        ) : (
          <>
            <Verdict tone="ok" title={`1. Varenicline${renal ? ' (renal dose)' : ''}`}>
              {renal
                ? 'CrCl < 30 mL/min: 0.5 mg once daily, maximum 0.5 mg twice daily.'
                : 'Days 1-3: 0.5 mg once daily. Days 4-7: 0.5 mg twice daily. Day 8 on: 1 mg twice daily.'}{' '}
              {unready ? 'ATS 2020 strongly recommends starting varenicline even before the patient is ready to quit; a flexible quit date between days 8 and 35 is in the label.' : 'Start 1 week before the quit date.'}{' '}
              12 weeks, with 12 more if abstinent (ATS 2020 favors treatment beyond 12 weeks). {psych ? 'ATS 2020 strongly favors varenicline over the patch in psychiatric illness: EAGLES found no significant rise in neuropsychiatric events versus placebo.' : ''} Nausea in 25% in EAGLES.
            </Verdict>
            <Verdict tone="info" title="2. Add a nicotine patch to varenicline">
              ATS 2020 conditional recommendation: varenicline plus patch over varenicline alone.
            </Verdict>
            <Verdict tone="info" title="3. Nicotine replacement">
              The patch beat placebo in EAGLES (OR 2.15). ATS 2020 strongly favors varenicline over the patch.
            </Verdict>
            <Verdict tone={noBup ? 'stop' : 'info'} title={noBup ? '4. Bupropion: contraindicated' : '4. Bupropion SR'}>
              {noBup
                ? `Contraindicated here: ${[seizure && 'seizure disorder', eating && 'bulimia or anorexia', maoi && 'MAOI within 14 days'].filter(Boolean).join(', ')}.`
                : 'EAGLES dose 150 mg twice daily for 12 weeks (OR 2.07 vs placebo). ATS 2020 strongly favors varenicline over bupropion. Contraindicated with seizure disorder, eating disorder, MAOI within 14 days or abrupt alcohol or sedative withdrawal.'}
            </Verdict>
            <p className="text-xs text-muted-foreground">E-cigarettes: USPSTF 2021 found the evidence insufficient; ATS 2020 favors varenicline over e-cigarettes.</p>
          </>
        )}
      </div>
      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[300px]" role="img" aria-label={`EAGLES continuous abstinence weeks 9 to 12 in the ${psych ? 'psychiatric' : 'non-psychiatric'} cohort, highlighted`}>
          {[0, 10, 20, 30, 40].map((t) => (
            <g key={t} className="text-muted-foreground">
              <line x1={36} x2={W - 8} y1={y(t)} y2={y(t)} stroke="currentColor" strokeOpacity={0.15} />
              <text x={32} y={y(t) + 3} fontSize={9} textAnchor="end" fill="currentColor">{t}%</text>
            </g>
          ))}
          {EAGLES_CAR.map((a, k) => (
            <g key={a.arm}>
              <rect x={gx(k)} y={y(a.nonPsych)} width={bw} height={140 - y(a.nonPsych)} fill={hsl(210, psych ? 0.3 : 0.8)} />
              <rect x={gx(k) + bw + 2} y={y(a.psych)} width={bw} height={140 - y(a.psych)} fill={hsl(280, psych ? 0.8 : 0.3)} />
              <text x={gx(k) + bw / 2} y={y(a.nonPsych) - 3} fontSize={9} textAnchor="middle" fill="currentColor">{a.nonPsych}</text>
              <text x={gx(k) + bw * 1.5 + 2} y={y(a.psych) - 3} fontSize={9} textAnchor="middle" fill="currentColor">{a.psych}</text>
              <text x={gx(k) + bw + 1} y={154} fontSize={9} textAnchor="middle" fill="currentColor">{a.arm.replace(' SR', '').replace('Nicotine ', '')}</text>
            </g>
          ))}
          <rect x={40} y={160} width={8} height={8} fill={hsl(210, 0.8)} /><text x={52} y={167} fontSize={9} fill="currentColor">non-psychiatric</text>
          <rect x={140} y={160} width={8} height={8} fill={hsl(280, 0.8)} /><text x={152} y={167} fontSize={9} fill="currentColor">psychiatric cohort (% abstinent wk 9-12)</text>
        </svg>
      </div>
    </Frame>
  );
}

/* ═════════════ copd-vaccines */
function CopdVaccines() {
  const [age, setAge] = useState(62);
  const [immuno, setImmuno] = useState(false);
  const [rsvDone, setRsvDone] = useState(false);
  const [pcvDone, setPcvDone] = useState(false);
  const [tdapDone, setTdapDone] = useState(false);
  const a = Math.round(clampN(age, 19, 95));
  const items: { name: string; tone: 'ok' | 'info' | 'warn'; text: string; src: string }[] = [
    { name: 'Influenza', tone: 'ok', text: 'Every season, any vaccine appropriate for age and health status.', src: 'cx-cdc-adult' },
    { name: 'COVID-19', tone: 'info', text: 'Since October 2025 CDC uses individual-based decision-making; COPD is an increased-risk condition, so the balance favors vaccination for most patients under 65 with COPD too.', src: 'cx-cdc-covid' },
    a >= 50
      ? rsvDone
        ? { name: 'RSV', tone: 'info', text: 'Already received one dose: no further dose. RSV vaccine is not annual.', src: 'cx-cdc-rsv' }
        : { name: 'RSV', tone: 'ok', text: `${a >= 75 ? 'Age 75 or older' : 'Age 50-74 with chronic lung disease'}: one dose of Arexvy, Abrysvo or mResvia (no preference), ideally late summer or early fall.`, src: 'cx-cdc-rsv' }
      : { name: 'RSV', tone: 'warn', text: 'Under 50: CDC adult RSV recommendations start at age 50 (50-74 at increased risk). Not routinely given.', src: 'cx-cdc-rsv' },
    pcvDone
      ? { name: 'Pneumococcal', tone: 'info', text: 'PCV20 or PCV21 already given: the series is complete.', src: 'cx-cdc-pneumo' }
      : { name: 'Pneumococcal', tone: 'ok', text: `${a >= 50 ? 'All adults 50 or older' : 'Age 19-49 with chronic lung disease'}: one dose of PCV20 or PCV21, or PCV15 followed by PPSV23 ${immuno ? '8 weeks later (immunocompromised)' : '1 year later'}. Prior PCV13 or PPSV23 changes the plan: check the CDC schedule.`, src: 'cx-cdc-pneumo' },
    a >= 50 || immuno
      ? { name: 'Zoster (RZV)', tone: 'ok', text: `${a >= 50 ? 'Age 50 or older' : 'Immunocompromised, age 19 or older'}: 2 doses of recombinant zoster vaccine, 2-6 months apart.`, src: 'cx-cdc-adult' }
      : { name: 'Zoster (RZV)', tone: 'info', text: 'Not yet: routine from age 50, or from 19 if immunocompromised.', src: 'cx-cdc-adult' },
    tdapDone
      ? { name: 'Tdap / Td', tone: 'info', text: 'Tdap already given as adult or adolescent: Td or Tdap booster every 10 years.', src: 'cx-cdc-adult' }
      : { name: 'Tdap / Td', tone: 'ok', text: 'One dose of Tdap now (pertussis protection), then Td or Tdap every 10 years.', src: 'cx-cdc-adult' },
  ];
  return (
    <Frame id="copd-vaccines" title="Vaccines for an adult with COPD" sub="CDC adult guidance as posted by December 2026 (the latest adult schedule found is the October 2025 revision)." src={['cx-cdc-adult', 'cx-cdc-rsv', 'cx-cdc-pneumo', 'cx-cdc-covid', 'cx-gold2023es']}>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Slider label="Age" value={a} min={19} max={95} unit=" y" onChange={setAge} />
        <Toggle label="Immunocompromised" on={immuno} onChange={setImmuno} />
        <Toggle label="Already had an RSV vaccine" on={rsvDone} onChange={setRsvDone} />
        <Toggle label="Already had PCV20 or PCV21" on={pcvDone} onChange={setPcvDone} />
        <Toggle label="Tdap already given" on={tdapDone} onChange={setTdapDone} />
      </div>
      <ul className="mt-3 space-y-2" aria-live="polite">
        {items.map((it) => (
          <li key={it.name} className={cn('rounded-xl border p-2.5 text-sm', it.tone === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10' : it.tone === 'warn' ? 'border-amber-500/40 bg-amber-500/10' : 'border-sky-500/40 bg-sky-500/10')}>
            <span className="font-semibold">{it.name}: </span>{it.text}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">Recent changes: pneumococcal vaccination for everyone 50 and older (2024); RSV extended to age 50-59 at increased risk (ACIP June 2025); COVID-19 moved to individual-based decision-making (October 2025).</p>
    </Frame>
  );
}

/* ═════════════ lvr-select */
interface LvrState { dist: Distribution; fev1: number; dlco: number; rv: number; tlc: number; walk: number; cv: 'negative' | 'positive' | 'unknown'; quit: boolean; paco2: number; low: boolean; bode: number }
function LvrSelect() {
  const [s, setS] = useState<LvrState>({ dist: 'upper', fev1: 28, dlco: 32, rv: 210, tlc: 125, walk: 300, cv: 'negative', quit: true, paco2: 44, low: true, bode: 5 });
  const set = (p: Partial<LvrState>) => setS((o) => ({ ...o, ...p }));
  const r = lvrSelect({ dist: s.dist, fev1: s.fev1, dlco: s.dlco, rv: s.rv, tlc: s.tlc, walk: s.walk, cv: s.cv, quit4mo: s.quit, paco2: s.paco2, lowExercise: s.low, bode: s.bode });
  return (
    <Frame id="lvr-select" title="Lung volume reduction or transplant?" sub="NETT for surgery, LIBERATE for Zephyr valves, ISHLT 2021 for transplant referral. All after pulmonary rehabilitation." src={['cx-nett2003', 'cx-nett2001', 'cx-cms-nett', 'cx-liberate', 'cx-ishlt']}>
      <Presets<LvrState> onPick={setS} items={[
        { l: 'Ideal LVRS', v: { dist: 'upper', fev1: 28, dlco: 32, rv: 210, tlc: 125, walk: 300, cv: 'negative', quit: true, paco2: 44, low: true, bode: 5 } },
        { l: 'NETT high-risk', v: { dist: 'homogeneous', fev1: 18, dlco: 19, rv: 240, tlc: 130, walk: 200, cv: 'negative', quit: true, paco2: 48, low: true, bode: 7 } },
        { l: 'Fissure incomplete', v: { dist: 'heterogeneous', fev1: 30, dlco: 35, rv: 200, tlc: 120, walk: 320, cv: 'positive', quit: true, paco2: 42, low: false, bode: 4 } },
        { l: 'Still smoking', v: { dist: 'upper', fev1: 35, dlco: 40, rv: 190, tlc: 118, walk: 360, cv: 'unknown', quit: false, paco2: 40, low: true, bode: 3 } },
      ]} />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Segmented<Distribution> label="Emphysema distribution on CT" value={s.dist} onChange={(v) => set({ dist: v })} options={[{ v: 'upper', l: 'Upper-lobe' }, { v: 'heterogeneous', l: 'Other heterog.' }, { v: 'homogeneous', l: 'Homogeneous' }]} />
        <Segmented<LvrState['cv']> label="Collateral ventilation (target lobe)" value={s.cv} onChange={(v) => set({ cv: v })} options={[{ v: 'negative', l: 'Absent' }, { v: 'positive', l: 'Present' }, { v: 'unknown', l: 'Not assessed' }]} />
        <Slider label="FEV1" value={s.fev1} min={10} max={70} unit="% pred" onChange={(v) => set({ fev1: v })} />
        <Slider label="DLCO" value={s.dlco} min={10} max={80} unit="% pred" onChange={(v) => set({ dlco: v })} />
        <Slider label="RV" value={s.rv} min={100} max={300} step={5} unit="% pred" onChange={(v) => set({ rv: v })} />
        <Slider label="TLC" value={s.tlc} min={80} max={160} unit="% pred" onChange={(v) => set({ tlc: v })} />
        <Slider label="6MWD after rehab" value={s.walk} min={50} max={600} step={10} unit=" m" onChange={(v) => set({ walk: v })} />
        <Slider label="PaCO2" value={s.paco2} min={30} max={75} unit=" mmHg" onChange={(v) => set({ paco2: v })} />
        <Slider label="BODE index" value={s.bode} min={0} max={10} onChange={(v) => set({ bode: v })} />
        <Toggle label="Low exercise capacity" on={s.low} onChange={(v) => set({ low: v })} hint="NETT: max cycle work <= 25 W (women) or <= 40 W (men)" />
        <Toggle label="Not smoked for at least 4 months" on={s.quit} onChange={(v) => set({ quit: v })} />
      </div>
      <div className="mt-3 space-y-2">
        {r.lines.map((l) => (
          <Verdict key={l.option + l.text} tone={l.tone} title={l.option}>{l.text}</Verdict>
        ))}
      </div>
    </Frame>
  );
}

/* ═════════════ ecopd-severity */
interface RomeState { vas: number; rr: number; hr: number; sao2: number; drop: number; crp: number; abgOn: boolean; pao2: number; paco2: number; ph: number }
function EcopdSeverity() {
  const [s, setS] = useState<RomeState>({ vas: 6, rr: 25, hr: 98, sao2: 93, drop: 2, crp: 8, abgOn: false, pao2: 64, paco2: 44, ph: 7.39 });
  const set = (p: Partial<RomeState>) => setS((o) => ({ ...o, ...p }));
  const r = romeSeverity({ vas: s.vas, rr: s.rr, hr: s.hr, sao2: s.sao2, sao2Drop: s.drop, crp: s.crp, abg: s.abgOn ? { pao2: s.pao2, paco2: s.paco2, ph: s.ph } : null });
  const tone = r.code === 3 ? 'stop' : r.code === 2 ? 'warn' : 'ok';
  return (
    <Frame id="ecopd-severity" title="Rome severity of a COPD exacerbation" sub="Five bedside variables, then the blood gas. Three of five makes it at least moderate; hypercapnic acidosis makes it severe." src={['cx-rome', 'cx-zeng', 'cx-lee', 'cx-gold2023es']}>
      <Presets<RomeState> onPick={setS} items={[
        { l: 'Mild', v: { vas: 4, rr: 20, hr: 88, sao2: 94, drop: 1, crp: 6, abgOn: false, pao2: 70, paco2: 40, ph: 7.41 } },
        { l: 'Moderate (3/5)', v: { vas: 6, rr: 25, hr: 98, sao2: 93, drop: 2, crp: 8, abgOn: false, pao2: 64, paco2: 44, ph: 7.39 } },
        { l: 'Hypercapnic, pH normal', v: { vas: 7, rr: 22, hr: 90, sao2: 90, drop: 3, crp: 5, abgOn: true, pao2: 58, paco2: 52, ph: 7.37 } },
        { l: 'Severe', v: { vas: 8, rr: 30, hr: 112, sao2: 86, drop: 6, crp: 40, abgOn: true, pao2: 52, paco2: 66, ph: 7.28 } },
      ]} />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Slider label="Dyspnea VAS" value={s.vas} min={0} max={10} onChange={(v) => set({ vas: v })} />
        <Slider label="Respiratory rate" value={s.rr} min={10} max={40} unit="/min" onChange={(v) => set({ rr: v })} />
        <Slider label="Heart rate" value={s.hr} min={50} max={150} unit="/min" onChange={(v) => set({ hr: v })} />
        <Slider label="Resting SaO2 (usual air or usual O2)" value={s.sao2} min={75} max={100} unit="%" onChange={(v) => set({ sao2: v })} />
        <Slider label="Fall from known baseline SaO2" value={s.drop} min={0} max={15} unit=" points" onChange={(v) => set({ drop: v })} />
        <Slider label="CRP" value={s.crp} min={0} max={100} unit=" mg/L" onChange={(v) => set({ crp: v })} />
        <Toggle label="Arterial blood gas available" on={s.abgOn} onChange={(v) => set({ abgOn: v })} />
        {s.abgOn && (
          <>
            <Slider label="PaO2" value={s.pao2} min={35} max={100} unit=" mmHg" onChange={(v) => set({ pao2: v })} />
            <Slider label="PaCO2" value={s.paco2} min={30} max={90} unit=" mmHg" onChange={(v) => set({ paco2: v })} />
            <Slider label="pH" value={s.ph} min={7.1} max={7.5} step={0.01} onChange={(v) => set({ ph: v })} />
          </>
        )}
      </div>
      <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
        {r.met.map((m) => (
          <li key={m.key} className={cn('flex items-center gap-2 rounded-lg px-2 py-1', m.on ? 'bg-amber-500/15 font-medium' : 'bg-muted/50 text-muted-foreground')}>
            <span aria-hidden className={cn('inline-block h-2.5 w-2.5 rounded-full', m.on ? 'bg-amber-500' : 'bg-muted-foreground/30')} />
            {m.label}<span className="sr-only">{m.on ? ': met' : ': not met'}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Stat label="Variables met" value={`${r.count}/5`} />
        <Stat label="Severity" value={r.severity} tone={hsl(r.code === 3 ? 0 : r.code === 2 ? 35 : 145)} />
      </div>
      <div className="mt-2">
        <Verdict tone={tone} title={`Rome: ${r.severity}`}>
          {r.why}{' '}
          {r.code === 3 ? 'Next: controlled oxygen to 88-92%, and NIV if the acidosis persists after initial treatment.' : r.code === 2 ? 'Next: get a blood gas if not done; it can move the grade to severe.' : 'Next: short-acting bronchodilators, usually at home.'}
          {' '}Lee 2023: severe Rome grade predicted ICU admission with AUROC 0.85; no mild patient needed ICU, NIV or intubation.
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ ecopd-walker */
const WALKER: Record<string, TreeNode> = {
  start: {
    q: 'Have dyspnea, cough or sputum worsened over 14 days or less?',
    help: 'GOLD defines an exacerbation by a worsening over up to 14 days.',
    options: [
      { label: 'Yes, over days', next: 'mimic' },
      { label: 'No, slow decline over months', result: { tone: 'info', title: 'Not an exacerbation by definition', body: 'Treat as stable COPD: review inhaler technique, adherence and the treatment step (see the COPD assessment topic), and look for another cause.', src: ['cx-gold2026'] } },
    ],
  },
  mimic: {
    q: 'Have you looked for a mimic or co-trigger?',
    help: 'Chest X-ray for pneumonia and pneumothorax; ECG and troponin; natriuretic peptide or echo for heart failure; D-dimer or CT pulmonary angiogram when PE is likely.',
    options: [
      { label: 'Pneumonia, PE, heart failure or pneumothorax found', result: { tone: 'warn', title: 'Treat the mimic first', body: 'These can coexist with an exacerbation. Treat the finding, then reassess whether exacerbation treatment is also needed.', src: ['cx-gold2023es'] } },
      { label: 'No mimic: exacerbation is the best fit', next: 'sev' },
    ],
  },
  sev: {
    q: 'What is the Rome severity?',
    help: 'Use the ecopd-severity tool: 3 of 5 bedside variables, or ABG hypoxemia or hypercapnia, is moderate; hypercapnia with pH < 7.35 is severe.',
    options: [
      { label: 'Mild', result: { tone: 'ok', title: 'Home: short-acting bronchodilators', body: 'SABA with or without SAMA. No routine steroid or antibiotic. Review within days, and escalate if the patient worsens.', src: ['cx-gold2026', 'cx-rome'] } },
      { label: 'Moderate', next: 'abx' },
      { label: 'Severe (or no ABG yet but very unwell)', next: 'abg' },
    ],
  },
  abx: {
    q: 'Is sputum purulent, with more dyspnea or more sputum volume?',
    help: 'Anthonisen: increased dyspnea, sputum volume and sputum purulence.',
    options: [
      { label: 'Yes', next: 'eosA' },
      { label: 'No purulence', next: 'eosB' },
    ],
  },
  eosA: {
    q: 'Blood eosinophil count?',
    options: [
      { label: '>= 0.3 × 10⁹/L, or not available', result: { tone: 'ok', title: 'Prednisone 40 mg daily for 5 days, antibiotic for 5 days, SABA ± SAMA', body: 'REDUCE: 5 days of prednisone 40 mg was non-inferior to 14 days. Antibiotic 5 days (GOLD 2026 pocket guide). Before discharge: inhaler technique, maintenance therapy step-up, rehabilitation referral, follow-up within 1 month.', src: ['cx-reduce', 'cx-anthonisen', 'cx-gold2026'] } },
      { label: '< 0.3 × 10⁹/L', result: { tone: 'ok', title: 'Antibiotic for 5 days; steroids are less effective at low eosinophils', body: 'CORTICO-COP gave prednisolone only on days with eosinophils >= 0.3 × 10⁹/L (after one 80 mg IV methylprednisolone dose) and was non-inferior with a median 2 rather than 5 days of steroid. Bronchodilators for all.', src: ['cx-cortico', 'cx-gold2023es'] } },
    ],
  },
  eosB: {
    q: 'Blood eosinophil count?',
    options: [
      { label: '>= 0.3 × 10⁹/L, or not available', result: { tone: 'ok', title: 'Prednisone 40 mg daily for 5 days, SABA ± SAMA, no antibiotic', body: 'Without purulence an antibiotic adds little. Before discharge: inhaler technique, maintenance step-up, rehabilitation, follow-up within 1 month.', src: ['cx-reduce', 'cx-anthonisen'] } },
      { label: '< 0.3 × 10⁹/L', result: { tone: 'info', title: 'Bronchodilators; consider skipping systemic steroid', body: 'GOLD notes steroids are less efficacious with low blood eosinophils. Reassess in 48-72 hours.', src: ['cx-gold2023es', 'cx-cortico'] } },
    ],
  },
  abg: {
    q: 'Controlled oxygen to SpO2 88-92%, then an arterial gas. What does it show?',
    help: 'Austin 2010: titrated oxygen cut prehospital mortality in confirmed COPD from 9% to 2%.',
    options: [
      { label: 'pH >= 7.35', result: { tone: 'warn', title: 'Admit; no NIV for hypercapnia without acidosis', body: 'Controlled oxygen to 88-92%, nebulized bronchodilators, prednisone 40 mg for 5 days, antibiotic if purulent. Repeat the gas after any oxygen change or clinical worsening.', src: ['cx-bts2016', 'cx-austin'] } },
      { label: 'pH 7.25-7.34 with PaCO2 > 45 mmHg', next: 'niv' },
      { label: 'pH < 7.25 with PaCO2 > 45 mmHg', next: 'icu' },
    ],
  },
  niv: {
    q: 'Does the acidosis persist after optimal medical treatment?',
    options: [
      { label: 'Yes', result: { tone: 'stop', title: 'Start NIV on a unit that can deliver it', body: 'BTS/ICS 2016: start NIV when pH < 7.35 and PaCO2 > 6.5 kPa persist despite optimal medical therapy. Cochrane: NIV cut mortality (RR 0.54) and intubation (RR 0.36). Agree the escalation plan now. Settings are in the ventilation topic.', src: ['cx-bts2016', 'cx-osadnik'] } },
      { label: 'No, pH corrected', result: { tone: 'ok', title: 'Continue controlled oxygen and treatment', body: 'Recheck the gas if the patient tires or oxygen needs change. Plan long-term NIV assessment 2-4 weeks after recovery if hypercapnia persists.', src: ['cx-bts2016', 'cx-ats-niv'] } },
    ],
  },
  icu: {
    q: 'Arrest or peri-arrest, unable to protect the airway, or NIV not tolerated?',
    options: [
      { label: 'Yes', result: { tone: 'stop', title: 'Intubate and ventilate', body: 'BTS/ICS 2016: intubate in arrest or peri-arrest, and when acidosis persists or worsens despite optimized NIV. NIV must not delay intubation.', src: ['cx-bts2016'] } },
      { label: 'No', result: { tone: 'warn', title: 'NIV trial in HDU or ICU with intubation immediately available', body: 'pH < 7.25 is the BTS threshold to consider invasive ventilation, but severe acidosis alone does not rule out an NIV trial where intubation is at hand. Reassess the gas within the first hours.', src: ['cx-bts2016'] } },
    ],
  },
};
function EcopdWalker() {
  return <Tree id="ecopd-walker" title="Walk an exacerbation from door to discharge" sub="Definition, mimics, severity, steroids, antibiotics, oxygen and ventilatory support." src={['cx-gold2026', 'cx-bts2016', 'cx-reduce']} start="start" nodes={WALKER} />;
}

/* ═════════════ niv-gauge */
function NivGauge() {
  const [paco2, setPaco2] = useState(68);
  const [ph, setPh] = useState(7.29);
  const [o2On, setO2On] = useState(false);
  const [rise, setRise] = useState(20);
  const svgWrap = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const W = 360, H = 240, pad = { l: 44, r: 12, t: 14, b: 36 };
  const X: [number, number] = [30, 100], Y: [number, number] = [7.05, 7.55];
  const hco3 = clampN(0.03 * paco2 * Math.pow(10, ph - 6.1), 5, 60);
  const p2 = clampN(paco2 + (o2On ? rise : 0), 30, 100);
  const ph2 = clampN(phFromHH(hco3, p2), 7.05, 7.55);
  const z = nivZone(ph, paco2);
  const z2 = nivZone(ph2, p2);
  const iso: [number, number][] = [];
  for (let c = 30; c <= 100; c += 2) { const v = phFromHH(hco3, c); if (v >= Y[0] && v <= Y[1]) iso.push([c, v]); }
  const fromPointer = (e: RPointerEvent<HTMLDivElement>) => {
    const el = svgWrap.current?.querySelector('svg');
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((e.clientX - rect.left) * W) / rect.width;
    const sy = ((e.clientY - rect.top) * H) / rect.height;
    const c = X[0] + ((sx - pad.l) / (W - pad.l - pad.r)) * (X[1] - X[0]);
    const p = Y[0] + ((H - pad.b - sy) / (H - pad.t - pad.b)) * (Y[1] - Y[0]);
    setPaco2(Math.round(clampN(c, 30, 100)));
    setPh(Math.round(clampN(p, 7.05, 7.55) * 100) / 100);
  };
  const onKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') setPaco2((v) => Math.min(100, v + 1));
    else if (e.key === 'ArrowLeft') setPaco2((v) => Math.max(30, v - 1));
    else if (e.key === 'ArrowUp') setPh((v) => Math.min(7.55, Math.round((v + 0.01) * 100) / 100));
    else if (e.key === 'ArrowDown') setPh((v) => Math.max(7.05, Math.round((v - 0.01) * 100) / 100));
    else return;
    e.preventDefault();
  };
  const zoneText: Record<string, { tone: 'ok' | 'info' | 'warn' | 'stop'; title: string; body: string }> = {
    none: { tone: 'ok', title: 'No hypercapnia', body: 'PaCO2 45 mmHg or less: no hypercapnic respiratory failure. NIV is not indicated for this gas.' },
    compensated: { tone: 'info', title: 'Hypercapnia without acidosis', body: 'pH 7.35 or higher: chronic, compensated CO2 retention. Not an indication for acute NIV. Keep SpO2 88-92%; if it persists 2-4 weeks after recovery, assess for home NIV.' },
    niv: { tone: 'warn', title: 'Acute hypercapnic acidosis: NIV zone', body: 'pH 7.25-7.34 with PaCO2 > 45 mmHg that persists after medical therapy: start NIV (Cochrane RR for death 0.54, for intubation 0.36).' },
    'niv-icu': { tone: 'stop', title: 'pH below 7.25: NIV only with intubation at hand', body: 'BTS/ICS: consider invasive ventilation. An NIV trial is still possible in HDU or ICU, but it must not delay intubation.' },
  };
  const zt = zoneText[z.zone];
  return (
    <Frame id="niv-gauge" title="NIV gauge: where does this blood gas sit?" sub="Drag the point (or use arrow keys) on the pH-PaCO2 map. The curve shows the path at the current bicarbonate if PaCO2 changes acutely." src={['cx-bts2016', 'cx-osadnik', 'cx-austin']}>
      <Presets<[number, number]> onPick={([c, p]) => { setPaco2(c); setPh(p); }} items={[
        { l: 'Normal 40 / 7.40', v: [40, 7.4] },
        { l: 'Chronic retainer 56 / 7.38', v: [56, 7.38] },
        { l: 'Acute-on-chronic 68 / 7.29', v: [68, 7.29] },
        { l: 'Severe 85 / 7.18', v: [85, 7.18] },
      ]} />
      <div
        ref={svgWrap}
        className="touch-none overflow-x-auto rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary"
        tabIndex={0}
        role="slider"
        aria-label="Blood gas point: left and right arrows change PaCO2, up and down change pH"
        aria-valuetext={`PaCO2 ${paco2} mmHg, pH ${ph.toFixed(2)}`}
        aria-valuenow={paco2}
        aria-valuemin={30}
        aria-valuemax={100}
        onKeyDown={onKey}
        onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }}
        onPointerMove={(e) => { if (dragging.current) fromPointer(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <div className="min-w-[300px]">
          <Plot w={W} h={H} x={X} y={Y} pad={pad} xLabel="PaCO2 (mmHg)" yLabel="pH" xTicks={[30, 45, 60, 75, 90]} yTicks={[7.1, 7.25, 7.35, 7.45, 7.55]} title="pH against PaCO2 with NIV zones">
            {(sx, sy) => (
              <g>
                <rect x={sx(30)} y={sy(7.55)} width={sx(45) - sx(30)} height={sy(7.05) - sy(7.55)} fill={hsl(145, 0.12)} />
                <rect x={sx(45)} y={sy(7.55)} width={sx(100) - sx(45)} height={sy(7.35) - sy(7.55)} fill={hsl(200, 0.14)} />
                <rect x={sx(45)} y={sy(7.35)} width={sx(100) - sx(45)} height={sy(7.25) - sy(7.35)} fill={hsl(35, 0.25)} />
                <rect x={sx(45)} y={sy(7.25)} width={sx(100) - sx(45)} height={sy(7.05) - sy(7.25)} fill={hsl(0, 0.22)} />
                <text x={sx(72)} y={sy(7.5)} fontSize={9} textAnchor="middle" fill="currentColor">compensated</text>
                <text x={sx(90)} y={sy(7.3) + 3} fontSize={9} textAnchor="middle" fill="currentColor">NIV</text>
                <text x={sx(88)} y={sy(7.12)} fontSize={9} textAnchor="middle" fill="currentColor">NIV / IMV</text>
                {iso.length > 1 && <path d={pathOf(iso, sx, sy)} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeDasharray="4 3" />}
                {o2On && (
                  <g>
                    <line x1={sx(paco2)} y1={sy(ph)} x2={sx(p2)} y2={sy(ph2)} stroke={hsl(0)} strokeWidth={2} />
                    <circle cx={sx(p2)} cy={sy(ph2)} r={6} fill={hsl(0)} />
                  </g>
                )}
                <circle cx={sx(paco2)} cy={sy(ph)} r={8} fill={hsl(220)} stroke="white" strokeWidth={2} />
              </g>
            )}
          </Plot>
        </div>
      </div>
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
        <Slider label="PaCO2" value={paco2} min={30} max={100} unit=" mmHg" onChange={setPaco2} />
        <Slider label="pH" value={ph} min={7.05} max={7.55} step={0.01} onChange={setPh} />
        <Toggle label="Simulate uncontrolled high-flow oxygen" on={o2On} onChange={setO2On} hint="Austin 2010: PaCO2 33.6 mmHg higher with high-flow than titrated oxygen" />
        {o2On && <Slider label="Illustrative PaCO2 rise" value={rise} min={0} max={35} unit=" mmHg" onChange={setRise} />}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Stat label="HCO3 (derived)" value={`${hco3.toFixed(0)} mmol/L`} />
        <Stat label="pH" value={ph.toFixed(2)} />
        <Stat label="PaCO2" value={`${paco2}`} />
      </div>
      <div className="mt-2 space-y-2">
        <Verdict tone={zt.tone} title={zt.title}>{zt.body}</Verdict>
        {o2On && (
          <Verdict tone={z2.code > z.code ? 'stop' : 'warn'} title={`After high-flow oxygen: PaCO2 ${p2.toFixed(0)} mmHg, pH ${ph2.toFixed(2)}`}>
            Holding bicarbonate at {hco3.toFixed(0)} mmol/L, a {rise} mmHg rise in PaCO2 drops pH by {(ph - ph2).toFixed(2)}.{' '}
            {z2.code > z.code ? `The gas moves into the ${zoneText[z2.zone].title.toLowerCase()} zone. ` : ''}
            In Austin 2010, titrated oxygen to 88-92% cut mortality from 9% to 2% in confirmed COPD, and pH was 0.12 higher. Buffering raises bicarbonate slightly, so this simple model overstates the fall a little.
          </Verdict>
        )}
      </div>
    </Frame>
  );
}

export const TOOLS_COPD2: Record<string, () => ReactElement> = {
  'ltot-engine': () => <LtotEngine />,
  'bode-index': () => <BodeIndex />,
  'cessation': () => <Cessation />,
  'copd-vaccines': () => <CopdVaccines />,
  'lvr-select': () => <LvrSelect />,
  'ecopd-severity': () => <EcopdSeverity />,
  'ecopd-walker': () => <EcopdWalker />,
  'niv-gauge': () => <NivGauge />,
};
