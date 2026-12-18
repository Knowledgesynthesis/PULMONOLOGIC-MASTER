/* eslint-disable react-refresh/only-export-components -- tool registry: the file must export TOOLS_LOOPS alongside its components */
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Frame, Stat } from './Frame';
import { Slider, Toggle, Segmented, Verdict } from '@/components/ui/Controls';
import { Plot, type Scale } from '@/components/ui/Plot';
import { Button } from '@/components/ui/Button';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  makeLoop, uaoFlags, volumeTime, drillCase, PATTERN_LABEL, DRILL_PATTERNS, UAO,
  type Loop, type LoopPattern,
  pbAtAltitude, aaGradient, PH2O,
  sevSat, p50Of, satShifted, coHbCurve, o2Content, P50_STD,
  simulateHypox, isoShunt, type Mechanism, type HypoxInput,
  interpretAbg, hco3From, phFrom, type AbgIn,
  DEVICE_INFO, deviceFiO2, cannulaFiO2, type Device,
} from '@/lib/clinical/loops';

const hsl = (h: number, a = 1) => `hsl(${h} 70% 50% / ${a})`;
const EX = 245;
const IN = 25;
const pill = (on: boolean) => cn('rounded-full border px-3 py-1 text-xs hover:bg-muted', on && 'border-primary bg-primary/10 font-semibold');
const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '–');

/* ─────────────────────────── shared loop drawing */

function loopPts(l: Loop): [number, number][] {
  return [...l.ex.map((q) => [q.v, q.f] as [number, number]), ...l.insp.map((q) => [q.v, q.f] as [number, number])];
}

function LoopPlot({ loop, ghost, title, marks = true, highlight, w = 360, h = 260, vMax = 8 }: {
  loop: Loop; ghost?: Loop; title: string; marks?: boolean; highlight?: 'ex' | 'in'; w?: number; h?: number; vMax?: number;
}) {
  const yMax = Math.max(10, Math.ceil(Math.max(loop.pef, ghost?.pef ?? 0) + 1));
  const yMin = -Math.max(8, Math.ceil(Math.max(loop.pif, ghost?.pif ?? 0) + 1));
  const ticksX = Array.from({ length: Math.floor(vMax) + 1 }, (_, i) => i).filter((v) => v % 2 === 0);
  const ticksY = Array.from(new Set([yMin, Math.round(yMin / 2), 0, Math.round(yMax / 2), yMax]));
  const iPef = loop.ex.reduce((b, q, i, a) => (q.f > a[b].f ? i : b), 0);
  const p = loop.ex[iPef];
  const v50 = loop.tlc - loop.fvc / 2;
  return (
    <Plot w={w} h={h} x={[vMax, 0]} y={[yMin, yMax]} xLabel="Lung volume (L): TLC left, RV right" yLabel="Flow (L/s)" xTicks={ticksX} yTicks={ticksY} title={title}>
      {(sx: Scale, sy: Scale) => (
        <g>
          <line x1={sx(vMax)} x2={sx(0)} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeOpacity={0.5} />
          {ghost && <path d={pathOf(loopPts(ghost), sx, sy) + ' Z'} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeDasharray="4 3" strokeWidth={1.5} />}
          <path d={pathOf(loop.ex.map((q) => [q.v, q.f]), sx, sy)} fill="none" stroke={hsl(EX)} strokeWidth={highlight === 'ex' ? 3.5 : 2.5} />
          <path d={pathOf(loop.insp.map((q) => [q.v, q.f]), sx, sy)} fill="none" stroke={hsl(IN)} strokeWidth={highlight === 'in' ? 3.5 : 2.5} />
          {marks && (
            <g fontSize={9} fill="currentColor">
              <circle cx={sx(p.v)} cy={sy(p.f)} r={3.5} fill={hsl(EX)} />
              <text x={sx(p.v) + 5} y={sy(p.f) - 4}>PEF</text>
              <circle cx={sx(v50)} cy={sy(loop.fef50)} r={3} fill={hsl(EX)} />
              <text x={sx(v50) + 5} y={sy(loop.fef50) - 4}>FEF50</text>
              <circle cx={sx(v50)} cy={sy(-loop.fif50)} r={3} fill={hsl(IN)} />
              <text x={sx(v50) + 5} y={sy(-loop.fif50) + 12}>FIF50</text>
              <text x={sx(loop.tlc)} y={sy(yMin) - 3} textAnchor="middle">TLC</text>
              <text x={sx(loop.rv)} y={sy(yMin) - 3} textAnchor="middle">RV</text>
            </g>
          )}
          <text x={sx(vMax) + 4} y={sy(yMax) + 10} fontSize={9} fill={hsl(EX)}>Expiration ↑</text>
          <text x={sx(vMax) + 4} y={sy(yMin) - 4} fontSize={9} fill={hsl(IN)}>Inspiration ↓</text>
        </g>
      )}
    </Plot>
  );
}

function VolumeTime({ loop, ghost }: { loop: Loop; ghost?: Loop }) {
  const vt = volumeTime(loop).filter(([t]) => t <= 6);
  const gv = ghost ? volumeTime(ghost).filter(([t]) => t <= 6) : null;
  const yMax = Math.max(3, Math.ceil(Math.max(loop.fvc, ghost?.fvc ?? 0) + 0.5));
  return (
    <Plot w={360} h={170} x={[0, 6]} y={[0, yMax]} xLabel="Time (s)" yLabel="Volume (L)" xTicks={[0, 1, 2, 3, 4, 5, 6]} yTicks={Array.from(new Set([0, Math.round(yMax / 2), yMax]))} title="Volume-time curve">
      {(sx, sy) => (
        <g>
          {gv && <path d={pathOf(gv, sx, sy)} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeDasharray="4 3" />}
          <path d={pathOf(vt, sx, sy)} fill="none" stroke={hsl(EX)} strokeWidth={2.5} />
          <line x1={sx(1)} x2={sx(1)} y1={sy(0)} y2={sy(loop.fev1)} stroke={hsl(EX, 0.6)} strokeDasharray="2 2" />
          <circle cx={sx(1)} cy={sy(loop.fev1)} r={3} fill={hsl(EX)} />
          <text x={sx(1) + 5} y={sy(loop.fev1) + 12} fontSize={9} fill="currentColor">FEV1 {loop.fev1.toFixed(2)} L</text>
        </g>
      )}
    </Plot>
  );
}

const PATTERN_NOTE: Record<LoopPattern, string> = {
  normal: 'Fast rise to PEF early in the blow, then a near-straight fall to RV. The descending limb is effort-independent: once pleural pressure passes the equal pressure point, more effort compresses the airways and flow does not rise.',
  child: 'Small volumes and flows. Children have large airways relative to lung volume and may empty in under 1 s, so ATS/ERS 2019 lets children aged 6 years or younger report FEV0.75.',
  obstruction: 'Concave (scooped) descending limb: flow falls early because small airways narrow and compress at higher lung volumes. FEV1/FVC is low; PEF can be near normal in mild disease, especially in children.',
  severe: 'Deep scooping with a low PEF and a loop shifted toward higher absolute lung volumes (raised RV from air trapping, larger TLC). Absolute volumes need body plethysmography; spirometry alone shows only the FVC width.',
  restriction: 'Narrow loop: small FVC with flows that are normal or high for the volume (FEV1/FVC normal or high) because elastic recoil is high. A narrow loop alone does not prove restriction: TLC must be measured.',
  fixed: 'Flat plateaus on both limbs at similar flow: a rigid narrowing limits flow in both directions (stenosis, goitre). FEF50/FIF50 near 1 (Miller and Hyatt mean 0.85); Empey index above 10.',
  vex: 'Inspiratory limb flattened, expiratory limb near normal: on inspiration the pressure inside the extrathoracic airway falls below atmospheric and the floppy lesion is sucked in (vocal cord paralysis, inducible laryngeal obstruction). FEF50/FIF50 above 1 (Miller and Hyatt mean 2.20).',
  vin: 'Expiratory plateau, inspiratory limb near normal: on forced expiration pleural pressure exceeds intraluminal pressure and squeezes the intrathoracic lesion (tracheomalacia, tumour). FEF50/FIF50 below 0.3 (Miller and Hyatt mean 0.32).',
  mainstem: 'Biphasic expiratory limb: the unobstructed lung empties first, then a slow tail from the obstructed lung. In Ko 2015 the biphasic pattern appeared once stenosis exceeded about 25% and mostly vanished with near-complete occlusion.',
  effort: 'Slow, rounded rise and a low, late PEF; inspiration stops short of TLC. Poor effort can push the Empey index above 10 and mimic upper airway obstruction, so check effort before calling UAO.',
  cough: 'A sharp notch and spike in the first second. ATS/ERS 2019: a cough in the first second makes that blow\'s FEV1 neither acceptable nor usable; repeat the manoeuvre.',
  sawtooth: 'Regular oscillations on the curve. Seen with redundant upper airway tissue in sleep apnoea (Sanders 1981: 11 of 13 patients) and with 4-8 Hz glottic and supraglottic movements in Parkinson disease and other extrapyramidal disorders (Vincken 1984).',
};

const GEN_PRESETS: LoopPattern[] = ['normal', 'child', 'obstruction', 'severe', 'restriction', 'fixed', 'vex', 'vin', 'mainstem', 'effort', 'cough', 'sawtooth'];

function IndexRow({ name, value, rule, flag }: { name: string; value: string; rule: string; flag: boolean }) {
  return (
    <tr className="border-t border-border/60 align-top">
      <td className="py-1 pr-2 font-medium">{name}</td>
      <td className={cn('whitespace-nowrap py-1 pr-2 tabular-nums', flag && 'font-semibold text-red-600 dark:text-red-400')}>{value}{flag ? ' (flag)' : ''}</td>
      <td className="py-1 text-xs text-muted-foreground">{rule}</td>
    </tr>
  );
}

function UaoTable({ loop }: { loop: Loop }) {
  const fl = uaoFlags(loop);
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-1">Index</th><th className="pb-1">Value</th><th className="pb-1">UAO threshold and meaning</th></tr></thead>
        <tbody>
          <IndexRow name="Empey index" value={`${f1(loop.empey)} mL/(L/min)`} rule={`FEV1 (mL) ÷ PEF (L/min) > ${UAO.empey} suggests UAO; normal mean 7.3 (Empey 1972)`} flag={fl.empey} />
          <IndexRow name="EDI" value={f1(loop.edi)} rule={`FEV1 (L) ÷ PEF (L/s) × 100 > ${UAO.edi}: 95.9% sensitive, 94.2% specific for airway stenosis (Nouraei 2013)`} flag={fl.edi} />
          <IndexRow name="FEV1/FEV0.5" value={f2(loop.fev1fev05)} rule={`≥ ${UAO.fev1fev05} suggests UAO (Rotman 1975)`} flag={fl.fev1fev05} />
          <IndexRow name="FIF50" value={`${f1(loop.fif50 * 60)} L/min`} rule={`≤ ${UAO.fif50Lmin} L/min suggests UAO (Rotman 1975)`} flag={fl.fif50} />
          <IndexRow name="FEF50/FIF50" value={f2(loop.ratio50)} rule="≥ 1 points to variable extrathoracic, < 0.3 to variable intrathoracic obstruction; low values are also common in COPD" flag={fl.ratioHigh || fl.ratioLow} />
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────── 1. Loop generator */

function LoopGenerator() {
  const [pattern, setPattern] = useState<LoopPattern>('fixed');
  const [sev, setSev] = useState(60);
  const [ghostOn, setGhostOn] = useState(true);
  const loop = useMemo(() => makeLoop({ pattern, severity: sev / 100 }), [pattern, sev]);
  const ghost = useMemo(() => makeLoop({ pattern: pattern === 'child' ? 'child' : 'normal', severity: 0 }), [pattern]);
  const noSev = pattern === 'normal' || pattern === 'child';
  return (
    <Frame id="loop-generator" title="Flow-volume loop generator" sub="Pick a pattern, change its severity and read every index off the curve." src={['lp-miller', 'lp-empey', 'lp-rotman', 'lp-ats2019']}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Loop pattern">
        {GEN_PRESETS.map((p) => (
          <button key={p} type="button" className={pill(p === pattern)} aria-pressed={p === pattern} onClick={() => setPattern(p)}>{PATTERN_LABEL[p]}</button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <LoopPlot loop={loop} ghost={ghostOn ? ghost : undefined} title={`Flow-volume loop: ${PATTERN_LABEL[pattern]}`} vMax={pattern === 'child' ? 4 : 8} />
          <VolumeTime loop={loop} ghost={ghostOn ? ghost : undefined} />
        </div>
        <div className="min-w-0 space-y-3">
          {!noSev && <Slider label="Severity" value={sev} min={0} max={100} step={5} unit="%" onChange={setSev} accent={hsl(EX)} />}
          <Toggle label="Show normal loop (dashed)" on={ghostOn} onChange={setGhostOn} />
          <div className="grid grid-cols-2 gap-2" aria-live="polite">
            <Stat label="PEF" value={`${f1(loop.pef)} L/s`} />
            <Stat label="FEV1" value={`${f2(loop.fev1)} L`} />
            <Stat label="FVC" value={`${f2(loop.fvc)} L`} />
            <Stat label="FEV1/FVC" value={f2(loop.fev1fvc)} tone={loop.fev1fvc < 0.7 ? hsl(0) : undefined} />
            <Stat label="FEF50" value={`${f1(loop.fef50)} L/s`} />
            <Stat label="FIF50" value={`${f1(loop.fif50)} L/s`} />
          </div>
          <Verdict tone="info" title={PATTERN_LABEL[pattern]}>{PATTERN_NOTE[pattern]}</Verdict>
        </div>
      </div>
      <div className="mt-4"><UaoTable loop={loop} /></div>
      <p className="mt-2 text-xs text-muted-foreground">Parametric teaching model: shapes follow the published patterns; the numbers are synthetic. The x-axis is absolute lung volume, so air trapping shows as a shift toward TLC.</p>
    </Frame>
  );
}

/* ─────────────────────────── 2. UAO lab */

type Site = 'fixed' | 'vex' | 'vin';
const SITE_LABEL: Record<Site, string> = { fixed: 'Fixed', vex: 'Variable extrathoracic', vin: 'Variable intrathoracic' };

function Airway({ site, phase, sev }: { site: Site; phase: 'insp' | 'exp'; sev: number }) {
  const base = 0.35 + 0.45 * sev;
  const squeezed = (site === 'vex' && phase === 'insp') || (site === 'vin' && phase === 'exp');
  const narrow = site === 'fixed' ? base : squeezed ? base + 0.15 : 0.12;
  const ly = site === 'vin' ? 170 : 70; // lesion above or below the thoracic inlet (y 120)
  const half = 16;
  const gap = half * (1 - Math.min(0.9, narrow));
  const insp = phase === 'insp';
  return (
    <svg viewBox="0 0 220 270" className="h-auto w-full" role="img" aria-label={`Airway diagram, ${SITE_LABEL[site]} lesion during ${insp ? 'forced inspiration' : 'forced expiration'}`}>
      <text x={110} y={14} textAnchor="middle" fontSize={11} fill="currentColor" fontWeight={600}>{insp ? 'Forced inspiration' : 'Forced expiration'}</text>
      <path d="M30 120 Q30 250 110 250 Q190 250 190 120 Z" fill={hsl(200, 0.08)} stroke="currentColor" strokeOpacity={0.4} />
      <line x1={20} x2={200} y1={120} y2={120} stroke="currentColor" strokeOpacity={0.5} strokeDasharray="4 3" />
      <text x={198} y={115} textAnchor="end" fontSize={9} fill="currentColor">thoracic inlet</text>
      <text x={40} y={236} fontSize={9} fill="currentColor">{insp ? 'Pleural pressure strongly −' : 'Pleural pressure strongly +'}</text>
      <text x={24} y={40} fontSize={9} fill="currentColor">Atmosphere 0</text>
      {[-1, 1].map((sgn) => {
        const x0 = 110 + sgn * half;
        const xl = 110 + sgn * gap;
        return (
          <g key={sgn}>
            <path d={`M${x0} ${ly - 18} Q${xl} ${ly} ${x0} ${ly + 18} Z`} fill={hsl(0, 0.45)} />
            <path d={`M${x0} 24 L${x0} ${ly - 18} Q${xl} ${ly} ${x0} ${ly + 18} L${x0} 200`} fill="none" stroke="currentColor" strokeWidth={2.5} />
          </g>
        );
      })}
      <path d="M94 200 L70 235 M126 200 L150 235" stroke="currentColor" strokeWidth={2.5} fill="none" />
      <g stroke={insp ? hsl(IN) : hsl(EX)} fill={insp ? hsl(IN) : hsl(EX)} strokeWidth={2}>
        <line x1={110} x2={110} y1={insp ? 30 : 190} y2={insp ? 190 : 30} />
        <path d={insp ? 'M104 182 L110 194 L116 182 Z' : 'M104 38 L110 26 L116 38 Z'} />
      </g>
      <text x={110 + half + 6} y={ly + 4} fontSize={9} fill="currentColor">lumen {insp ? '−' : '+'}</text>
      <text x={110} y={265} textAnchor="middle" fontSize={9} fill="currentColor">
        {site === 'fixed' ? 'Rigid lesion: same calibre in both phases' : squeezed ? 'Pressure outside > inside: lesion collapses' : 'Pressure inside > outside: lesion held open'}
      </text>
    </svg>
  );
}

function UaoLab() {
  const [site, setSite] = useState<Site>('vex');
  const [sev, setSev] = useState(70);
  const [phase, setPhase] = useState<'insp' | 'exp'>('insp');
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (!play) return;
    const t = setInterval(() => setPhase((p) => (p === 'insp' ? 'exp' : 'insp')), 1600);
    return () => clearInterval(t);
  }, [play]);
  const loop = useMemo(() => makeLoop({ pattern: site, severity: sev / 100 }), [site, sev]);
  const normal = useMemo(() => makeLoop({ pattern: 'normal', severity: 0 }), []);
  const trio = useMemo(() => (['fixed', 'vex', 'vin'] as Site[]).map((s) => ({ s, l: makeLoop({ pattern: s, severity: sev / 100 }) })), [sev]);
  return (
    <Frame id="uao-lab" title="Upper airway obstruction lab" sub="Where the lesion sits decides which limb flattens. Watch the transmural pressure." src={['lp-miller', 'lp-morris', 'lp-karkhanis']}>
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Lesion" value={site} options={(['fixed', 'vex', 'vin'] as Site[]).map((v) => ({ v, l: SITE_LABEL[v] }))} onChange={setSite} />
        <Segmented label="Phase" value={phase} options={[{ v: 'insp', l: 'Inspiration' }, { v: 'exp', l: 'Expiration' }]} onChange={(v) => { setPlay(false); setPhase(v); }} />
        <Button variant="outline" type="button" onClick={() => setPlay((x) => !x)} aria-pressed={play}>{play ? 'Pause' : 'Animate breathing'}</Button>
      </div>
      <div className="mt-3"><Slider label="Lesion severity" value={sev} min={10} max={100} step={5} unit="%" onChange={setSev} accent={hsl(0)} /></div>
      <div className="mt-3 grid gap-4 md:grid-cols-[1fr_1.4fr]">
        <div className="mx-auto w-full max-w-[280px]"><Airway site={site} phase={phase} sev={sev / 100} /></div>
        <div className="min-w-0">
          <LoopPlot loop={loop} ghost={normal} title={`${SITE_LABEL[site]} obstruction loop`} highlight={phase === 'insp' ? 'in' : 'ex'} />
          <p className="text-sm" aria-live="polite">FEF50/FIF50 <b className="tabular-nums">{f2(loop.ratio50)}</b> · Empey <b className="tabular-nums">{f1(loop.empey)}</b> · PEF <b className="tabular-nums">{f1(loop.pef)} L/s</b> · FIF50 <b className="tabular-nums">{f1(loop.fif50)} L/s</b></p>
        </div>
      </div>
      <h4 className="mt-4 text-sm font-semibold">The three classic loops (Miller and Hyatt 1973) at this severity</h4>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {trio.map(({ s, l }) => (
          <div key={s} className="min-w-0 rounded-xl border p-2">
            <div className="text-center text-xs font-medium">{SITE_LABEL[s]}</div>
            <LoopPlot loop={l} ghost={normal} title={`${SITE_LABEL[s]} loop`} marks={false} w={240} h={200} />
            <div className="text-center text-xs text-muted-foreground">FEF50/FIF50 {f2(l.ratio50)} (published mean {s === 'fixed' ? '0.85' : s === 'vex' ? '2.20' : '0.32'})</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Forced inspiration makes intraluminal pressure in the neck sub-atmospheric; forced expiration makes pleural pressure exceed intraluminal pressure inside the chest. A floppy lesion collapses only where the pressure outside it is higher.</p>
    </Frame>
  );
}

/* ─────────────────────────── 3. Loop drill */

const DECISIVE: Partial<Record<LoopPattern, string>> = {
  normal: 'Quick rise to a sharp PEF, straight descending limb, rounded inspiratory limb.',
  obstruction: 'Concave scooping of the descending expiratory limb with a normal-shaped inspiratory limb.',
  restriction: 'Narrow loop (small FVC) with preserved, steep flows for the volume.',
  fixed: 'Flat plateaus on BOTH limbs; FEF50/FIF50 close to 1.',
  vex: 'Flat INSPIRATORY limb with a near-normal expiratory limb; FEF50/FIF50 above 1.',
  vin: 'Flat EXPIRATORY plateau with a near-normal inspiratory limb; FEF50/FIF50 below 0.3.',
  mainstem: 'Biphasic expiratory limb: a fast early segment, then a slow late tail.',
  sawtooth: 'Regular oscillations riding on the curve (sleep apnoea tissue flutter or tremor).',
};

function LoopDrill() {
  const [seed, setSeed] = useState(7);
  const [pick, setPick] = useState<LoopPattern | null>(null);
  const [streak, setStreak] = useState(0);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const c = useMemo(() => drillCase(seed), [seed]);
  const loop = useMemo(() => makeLoop({ pattern: c.pattern, severity: c.severity }), [c]);
  const answer = (p: LoopPattern) => {
    if (pick) return;
    setPick(p);
    const ok = p === c.pattern;
    setStreak((s) => (ok ? s + 1 : 0));
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }));
  };
  const next = () => { setPick(null); setSeed(Math.floor(Math.random() * 1e9)); };
  return (
    <Frame id="loop-drill" title="Loop drill" sub="Name the pattern. Feedback names the one feature that decides it." src={['lp-miller', 'lp-ko', 'lp-sanders']}>
      <div className="mb-2 flex flex-wrap gap-3 text-sm">
        <span>Streak <b className="tabular-nums">{streak}</b></span>
        <span>Score <b className="tabular-nums">{score.right}/{score.total}</b></span>
      </div>
      <LoopPlot loop={loop} title="Unknown flow-volume loop" marks={false} />
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Choose the pattern">
        {DRILL_PATTERNS.map((p) => {
          const isRight = !!pick && p === c.pattern;
          const isWrong = pick === p && p !== c.pattern;
          return (
            <button key={p} type="button" onClick={() => answer(p)} disabled={!!pick}
              className={cn('rounded-xl border px-2 py-2 text-xs font-medium hover:bg-muted disabled:cursor-default', isRight && 'border-green-600 bg-green-600/15', isWrong && 'border-red-600 bg-red-600/15')}>
              {PATTERN_LABEL[p]}
            </button>
          );
        })}
      </div>
      <div className="mt-3" aria-live="polite">
        {pick && (
          <Verdict tone={pick === c.pattern ? 'ok' : 'stop'} title={pick === c.pattern ? `Correct: ${PATTERN_LABEL[c.pattern]}` : `It was ${PATTERN_LABEL[c.pattern]}`}>
            {DECISIVE[c.pattern]} {pick !== c.pattern && DECISIVE[pick] ? `${PATTERN_LABEL[pick]} would need: ${DECISIVE[pick]}` : ''}
          </Verdict>
        )}
      </div>
      <div className="mt-3"><Button type="button" onClick={next} disabled={!pick}>Next loop</Button></div>
    </Frame>
  );
}

/* ─────────────────────────── 4. ABG interpreter */

const ABG_PRESETS: { name: string; v: AbgIn }[] = [
  { name: 'Acute asthma, early', v: { ph: 7.48, paco2: 30, hco3: 22, na: 140, cl: 105, albumin: 4.2, fio2: 0.21, pao2: 68, age: 24, chronic: false } },
  { name: 'Acute asthma, tiring', v: { ph: 7.28, paco2: 52, hco3: 24, na: 140, cl: 104, albumin: 4.2, fio2: 0.4, pao2: 70, age: 24, chronic: false } },
  { name: 'COPD, chronic retainer', v: { ph: 7.37, paco2: 58, hco3: 32, na: 139, cl: 96, albumin: 3.8, fio2: 0.21, pao2: 56, age: 68, chronic: true } },
  { name: 'COPD, acute-on-chronic', v: { ph: 7.25, paco2: 80, hco3: 34, na: 138, cl: 94, albumin: 3.6, fio2: 0.28, pao2: 52, age: 68, chronic: true } },
  { name: 'Opioid overdose', v: { ph: 7.21, paco2: 70, hco3: 27, na: 140, cl: 104, albumin: 4, fio2: 0.21, pao2: 54, age: 30, chronic: false } },
  { name: 'Pulmonary embolism', v: { ph: 7.49, paco2: 29, hco3: 21, na: 140, cl: 106, albumin: 4, fio2: 0.21, pao2: 62, age: 45, chronic: false } },
  { name: 'Salicylate poisoning', v: { ph: 7.47, paco2: 22, hco3: 15.5, na: 140, cl: 104, albumin: 4, fio2: 0.21, pao2: 98, age: 35, chronic: false } },
];

const range = (a: number, b: number, n = 20) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function AcidBaseMap({ ph, paco2, hco3 }: { ph: number; paco2: number; hco3: number }) {
  const iso = [7.0, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7];
  const bandY = (f: (x: number) => number, xs: number[], tol: number): [number, number][] =>
    [...xs.map((x) => [x, f(x) + tol] as [number, number]), ...xs.map((x) => [x, f(x) - tol] as [number, number]).reverse()];
  const bandX = (f: (y: number) => number, ys: number[], tol: number): [number, number][] =>
    [...ys.map((y) => [f(y) + tol, y] as [number, number]), ...ys.map((y) => [f(y) - tol, y] as [number, number]).reverse()];
  const zones = [
    { name: 'Acute respiratory acidosis', pts: bandY((x) => 24 + 0.1 * (x - 40), range(40, 100), 2), h: 0 },
    { name: 'Chronic respiratory acidosis', pts: bandY((x) => 24 + 0.35 * (x - 40), range(40, 90), 2), h: 30 },
    { name: 'Acute respiratory alkalosis', pts: bandY((x) => 24 + 0.2 * (x - 40), range(15, 40), 2), h: 280 },
    { name: 'Chronic respiratory alkalosis', pts: bandY((x) => 24 + 0.4 * (x - 40), range(15, 40), 2), h: 200 },
    { name: 'Metabolic acidosis (Winter)', pts: bandX((y) => 1.5 * y + 8, range(4, 24), 2), h: 340 },
    { name: 'Metabolic alkalosis', pts: bandX((y) => 0.7 * y + 20, range(24, 45), 5), h: 140 },
  ];
  const px = Math.min(100, Math.max(10, paco2));
  const py = Math.min(50, Math.max(0, hco3));
  return (
    <Plot w={360} h={280} x={[10, 100]} y={[0, 50]} xLabel="PaCO2 (mmHg)" yLabel="HCO3 (mmol/L)" xTicks={[20, 40, 60, 80, 100]} yTicks={[0, 10, 20, 30, 40, 50]} title="Acid-base map with expected compensation bands">
      {(sx, sy) => (
        <g>
          {zones.map((z) => (
            <path key={z.name} d={pathOf(z.pts, sx, sy) + ' Z'} fill={hsl(z.h, 0.18)} stroke={hsl(z.h, 0.5)}><title>{z.name}</title></path>
          ))}
          {iso.map((p) => {
            const pts = range(10, 100, 30).map((x) => [x, hco3From(p, x)] as [number, number]).filter(([, y]) => y <= 50);
            const end = pts[pts.length - 1];
            return (
              <g key={p}>
                <path d={pathOf(pts, sx, sy)} fill="none" stroke="currentColor" strokeOpacity={0.3} />
                {end && <text x={sx(end[0]) - 2} y={sy(end[1]) - 3} fontSize={8} fill="currentColor" textAnchor="end">pH {p.toFixed(1)}</text>}
              </g>
            );
          })}
          <circle cx={sx(px)} cy={sy(py)} r={6} fill={hsl(0)} stroke="white" strokeWidth={1.5} />
          <text x={sx(Math.min(88, px)) + 8} y={sy(Math.min(47, Math.max(3, py))) + 4} fontSize={10} fontWeight={600} fill="currentColor">pH {ph.toFixed(2)}</text>
        </g>
      )}
    </Plot>
  );
}

function AbgInterp() {
  const [v, setV] = useState<AbgIn>(ABG_PRESETS[3].v);
  const [active, setActive] = useState(ABG_PRESETS[3].name);
  const set = <K extends keyof AbgIn>(k: K) => (x: AbgIn[K]) => { setActive(''); setV((o) => ({ ...o, [k]: x })); };
  const r = useMemo(() => interpretAbg(v), [v]);
  const hhPh = phFrom(v.hco3, v.paco2);
  return (
    <Frame id="abg-interp" title="ABG interpreter" sub="Step through pH, primary process, expected compensation, anion gap and oxygenation." src={['lp-merck-ab', 'lp-yee', 'lp-hamilton', 'lp-figge', 'lp-berlin']}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="ABG presets">
        {ABG_PRESETS.map((p) => <button key={p.name} type="button" className={pill(active === p.name)} aria-pressed={active === p.name} onClick={() => { setV(p.v); setActive(p.name); }}>{p.name}</button>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <Slider label="pH" value={v.ph} min={6.9} max={7.7} step={0.01} onChange={set('ph')} />
          <Slider label="PaCO2" value={v.paco2} min={15} max={120} step={1} unit=" mmHg" onChange={set('paco2')} />
          <Slider label="HCO3" value={v.hco3} min={4} max={50} step={0.5} unit=" mmol/L" onChange={set('hco3')} />
          <Slider label="Na" value={v.na} min={120} max={160} step={1} unit=" mmol/L" onChange={set('na')} />
          <Slider label="Cl" value={v.cl} min={80} max={125} step={1} unit=" mmol/L" onChange={set('cl')} />
          <Slider label="Albumin" value={v.albumin} min={1.5} max={5} step={0.1} unit=" g/dL" onChange={set('albumin')} />
          <Slider label="FiO2" value={v.fio2} min={0.21} max={1} step={0.01} onChange={set('fio2')} />
          <Slider label="PaO2" value={v.pao2} min={30} max={500} step={1} unit=" mmHg" onChange={set('pao2')} />
          <Slider label="Age" value={v.age} min={1} max={95} step={1} unit=" y" onChange={set('age')} />
          <Toggle label="Respiratory process is chronic (days)" on={v.chronic} onChange={set('chronic')} />
        </div>
        <div className="min-w-0">
          <AcidBaseMap ph={v.ph} paco2={v.paco2} hco3={v.hco3} />
          {Math.abs(hhPh - v.ph) > 0.03 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">Check the numbers: Henderson-Hasselbalch gives pH {hhPh.toFixed(2)} for this PaCO2 and HCO3.</p>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
        <Stat label="Primary" value={<span className="text-sm">{r.label}</span>} />
        <Stat label="Anion gap (albumin-corrected)" value={f1(r.agCorr)} tone={r.agHigh ? hsl(0) : undefined} />
        <Stat label="A-a gradient" value={`${r.aa.aa.toFixed(0)} mmHg`} tone={r.aa.high ? hsl(30) : undefined} />
        <Stat label="P/F ratio" value={r.pf.toFixed(0)} />
      </div>
      <div className="mt-3 space-y-2">
        {r.steps.map((s) => <Verdict key={s.title} tone={s.tone} title={s.title}>{s.text}</Verdict>)}
      </div>
    </Frame>
  );
}

/* ─────────────────────────── 5. A-a gradient */

type AaState = { name: string; alt: number; fio2: number; paco2: number; pao2: number; age: number };
const AA_PRESETS: AaState[] = [
  { name: 'Healthy 25 y', alt: 0, fio2: 0.21, paco2: 40, pao2: 95, age: 25 },
  { name: 'Healthy 75 y', alt: 0, fio2: 0.21, paco2: 40, pao2: 78, age: 75 },
  { name: 'Opioid hypoventilation', alt: 0, fio2: 0.21, paco2: 65, pao2: 62, age: 30 },
  { name: 'Pulmonary embolism', alt: 0, fio2: 0.21, paco2: 30, pao2: 65, age: 45 },
  { name: 'Hiker at 3000 m', alt: 3000, fio2: 0.21, paco2: 32, pao2: 60, age: 30 },
];

function AaGradient() {
  const [s, setS] = useState<AaState>(AA_PRESETS[3]);
  const set = (k: Exclude<keyof AaState, 'name'>) => (x: number) => setS((o) => ({ ...o, name: '', [k]: x }));
  const pb = pbAtAltitude(s.alt);
  const r = aaGradient({ fio2: s.fio2, paco2: s.paco2, pao2: s.pao2, age: s.age, pb });
  const pio2 = s.fio2 * (pb - PH2O);
  const bars = [
    { l: 'PIO2 (inspired, humidified)', v: pio2, h: 200 },
    { l: 'PAO2 (alveolar)', v: r.pAO2, h: 230 },
    { l: 'PaO2 (arterial)', v: s.pao2, h: 0 },
  ];
  const max = Math.max(160, ...bars.map((b) => b.v));
  return (
    <Frame id="aa-gradient" title="A-a gradient calculator" sub="Alveolar gas equation with altitude, then the age-expected gradient." src={['lp-sarkar', 'lp-west', 'lp-merck-aa', 'lp-mellem']}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="A-a presets">
        {AA_PRESETS.map((p) => <button key={p.name} type="button" className={pill(s.name === p.name)} aria-pressed={s.name === p.name} onClick={() => setS(p)}>{p.name}</button>)}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Slider label="Altitude" value={s.alt} min={0} max={5500} step={100} unit=" m" onChange={set('alt')} hint={`Barometric pressure ${pb.toFixed(0)} mmHg (West 1996 model atmosphere)`} />
          <Slider label="FiO2" value={s.fio2} min={0.21} max={1} step={0.01} onChange={set('fio2')} />
          <Slider label="PaCO2" value={s.paco2} min={20} max={100} step={1} unit=" mmHg" onChange={set('paco2')} />
          <Slider label="PaO2" value={s.pao2} min={30} max={600} step={1} unit=" mmHg" onChange={set('pao2')} />
          <Slider label="Age" value={s.age} min={1} max={95} step={1} unit=" y" onChange={set('age')} />
        </div>
        <div className="min-w-0">
          <svg viewBox="0 0 320 130" className="h-auto w-full" role="img" aria-label={`Oxygen cascade: PIO2 ${pio2.toFixed(0)}, PAO2 ${r.pAO2.toFixed(0)}, PaO2 ${s.pao2} mmHg`}>
            {bars.map((b, i) => (
              <g key={b.l}>
                <text x={0} y={18 + i * 40} fontSize={10} fill="currentColor">{b.l}</text>
                <rect x={0} y={22 + i * 40} width={Math.max(2, (b.v / max) * 260)} height={14} rx={3} fill={hsl(b.h, 0.7)} />
                <text x={Math.max(2, (b.v / max) * 260) + 4} y={33 + i * 40} fontSize={10} fill="currentColor" fontWeight={600}>{b.v.toFixed(0)}</text>
              </g>
            ))}
          </svg>
          <div className="mt-2 grid grid-cols-2 gap-2" aria-live="polite">
            <Stat label="PAO2" value={`${r.pAO2.toFixed(0)} mmHg`} />
            <Stat label="A-a gradient" value={`${r.aa.toFixed(0)} mmHg`} tone={r.high ? hsl(0) : hsl(140)} />
            <Stat label="Expected (mean / upper)" value={`${r.mean.toFixed(0)} / ${r.upper.toFixed(0)}`} />
            <Stat label="a/A ratio" value={r.aRatio.toFixed(2)} />
          </div>
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <Verdict tone="info" title="Worked example">
          PAO2 = FiO2 × (PB − 47) − PaCO2 / 0.8 = {s.fio2.toFixed(2)} × ({pb.toFixed(0)} − 47) − {s.paco2} / 0.8 = {pio2.toFixed(0)} − {(s.paco2 / 0.8).toFixed(0)} = {r.pAO2.toFixed(0)} mmHg. A-a = {r.pAO2.toFixed(0)} − {s.pao2} = {r.aa.toFixed(0)} mmHg.
        </Verdict>
        <Verdict tone={r.high ? 'warn' : 'ok'} title={r.high ? 'Gradient wider than expected for age' : 'Gradient within the expected range'}>
          Expected on room air: mean 2.5 + 0.21 × age = {r.mean.toFixed(1)} mmHg (Mellemgaard regression, via Merck); bedside upper limit age/4 + 4 = {r.upper.toFixed(0)} mmHg. {s.fio2 > 0.21 ? 'These norms are for air: the gradient widens on supplemental oxygen, so compare the a/A ratio (normal 0.75-1) instead. ' : ''}{r.high ? 'A wide gradient means V/Q mismatch, shunt or diffusion limitation.' : 'If PaO2 is low with a normal gradient, think hypoventilation or low inspired O2.'}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ─────────────────────────── 6. ODC curve */

const ODC_X = range(0, 120, 120);

function OdcCurve() {
  const [ph, setPh] = useState(7.4);
  const [temp, setTemp] = useState(37);
  const [pco2, setPco2] = useState(40);
  const [dpg, setDpg] = useState(4.65);
  const [fetal, setFetal] = useState(false);
  const [coOn, setCoOn] = useState(false);
  const [cohb, setCohb] = useState(25);
  const [hb, setHb] = useState(14);
  const [pao2, setPao2] = useState(60);
  const p50 = p50Of({ ph, pco2, dpg, temp, fetal });
  const co = coOn ? cohb / 100 : 0;
  const std = ODC_X.map((p) => [p, sevSat(p) * 100] as [number, number]);
  const cur = ODC_X.map((p) => [p, (co > 0 ? coHbCurve(p, p50, co).o2hb : satShifted(p, p50)) * 100] as [number, number]);
  const sat = co > 0 ? coHbCurve(pao2, p50, co).o2hb : satShifted(pao2, p50);
  const cao2 = o2Content(hb, sat, pao2);
  const spo2 = Math.min(100, (sat + co) * 100);
  const reset = () => { setPh(7.4); setTemp(37); setPco2(40); setDpg(4.65); setFetal(false); setCoOn(false); };
  return (
    <Frame id="odc-curve" title="Oxyhaemoglobin dissociation curve" sub="Severinghaus 1979 curve, shifted by pH, CO2, temperature and 2,3-DPG (Dash 2016)." src={['lp-sev', 'lp-dash', 'lp-vali', 'lp-rose', 'lp-barker87']}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Curve presets">
        <button type="button" className={pill(false)} onClick={reset}>Standard</button>
        <button type="button" className={pill(false)} onClick={() => { reset(); setPh(7.2); setPco2(60); setTemp(39); }}>Right shift (acidosis, fever)</button>
        <button type="button" className={pill(false)} onClick={() => { reset(); setPh(7.55); setPco2(25); setTemp(35); }}>Left shift (alkalosis, cold)</button>
        <button type="button" className={pill(false)} onClick={() => { reset(); setCoOn(true); setCohb(30); setPao2(100); }}>CO poisoning</button>
      </div>
      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0">
          <Plot w={360} h={260} x={[0, 120]} y={[0, 100]} xLabel="PO2 (mmHg)" yLabel="O2 saturation (%)" xTicks={[0, 20, 40, 60, 80, 100, 120]} yTicks={[0, 25, 50, 75, 90, 100]} title="Oxyhaemoglobin dissociation curve">
            {(sx, sy) => (
              <g>
                <path d={pathOf(std, sx, sy)} fill="none" stroke="currentColor" strokeOpacity={0.4} strokeDasharray="4 3" strokeWidth={1.5} />
                <path d={pathOf(cur, sx, sy)} fill="none" stroke={hsl(0)} strokeWidth={2.5} />
                <line x1={sx(0)} x2={sx(Math.min(120, p50))} y1={sy(50)} y2={sy(50)} stroke={hsl(0, 0.5)} strokeDasharray="2 2" />
                <line x1={sx(Math.min(120, p50))} x2={sx(Math.min(120, p50))} y1={sy(0)} y2={sy(50)} stroke={hsl(0, 0.5)} strokeDasharray="2 2" />
                <text x={sx(Math.min(110, p50)) + 3} y={sy(4)} fontSize={9} fill="currentColor">P50 {p50.toFixed(1)}</text>
                <circle cx={sx(pao2)} cy={sy(sat * 100)} r={4.5} fill={hsl(EX)} />
                <text x={sx(Math.min(105, pao2)) + 6} y={sy(sat * 100) + 12} fontSize={9} fill="currentColor">{(sat * 100).toFixed(0)}%</text>
                {co > 0 && <text x={sx(60)} y={sy(30)} fontSize={9} fill={hsl(0)}>O2Hb with {cohb}% COHb</text>}
              </g>
            )}
          </Plot>
          <p className="text-xs text-muted-foreground">Dashed: standard adult curve (P50 26.8 mmHg at pH 7.40, PCO2 40 mmHg, 37 °C).</p>
        </div>
        <div className="min-w-0 space-y-3">
          <Slider label="PaO2 marker" value={pao2} min={10} max={120} step={1} unit=" mmHg" onChange={setPao2} />
          <Slider label="pH" value={ph} min={7.0} max={7.7} step={0.01} onChange={setPh} />
          <Slider label="PCO2" value={pco2} min={20} max={80} step={1} unit=" mmHg" onChange={setPco2} />
          <Slider label="Temperature" value={temp} min={32} max={42} step={0.5} unit=" °C" onChange={setTemp} />
          <Slider label="2,3-DPG" value={dpg} min={2} max={8} step={0.05} unit=" mmol/L" onChange={setDpg} />
          <Slider label="Haemoglobin" value={hb} min={6} max={20} step={0.5} unit=" g/dL" onChange={setHb} />
          <Toggle label="Fetal haemoglobin (P50 about 19 mmHg)" on={fetal} onChange={setFetal} />
          <Toggle label="Carbon monoxide" on={coOn} onChange={setCoOn} />
          {coOn && <Slider label="COHb" value={cohb} min={5} max={60} step={1} unit="%" onChange={setCohb} accent={hsl(0)} />}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
        <Stat label="P50" value={`${p50.toFixed(1)} mmHg`} tone={p50 > P50_STD + 1 ? hsl(0) : p50 < P50_STD - 1 ? hsl(220) : undefined} />
        <Stat label={`SaO2 at ${pao2} mmHg`} value={`${(sat * 100).toFixed(1)}%`} />
        <Stat label="CaO2" value={`${cao2.toFixed(1)} mL/dL`} />
        <Stat label="SpO2 on a standard oximeter" value={`${spo2.toFixed(0)}%`} tone={co > 0 ? hsl(0) : undefined} />
      </div>
      <div className="mt-3">
        <Verdict tone={co > 0 ? 'stop' : 'info'} title={co > 0 ? 'The oximeter is fooled' : 'Content, not saturation, carries oxygen'}>
          {co > 0
            ? `Haemoglobin binds CO about 250 times more avidly than O2, and a conventional pulse oximeter counts COHb as oxyhaemoglobin. Here SpO2 reads about ${spo2.toFixed(0)}% while true O2Hb is ${(sat * 100).toFixed(0)}%, and the remaining haemoglobin holds its O2 more tightly (left shift). Measure COHb by CO-oximetry.`
            : `CaO2 = 1.34 × Hb × SaO2 + 0.003 × PaO2 = 1.34 × ${hb} × ${sat.toFixed(3)} + 0.003 × ${pao2} = ${cao2.toFixed(1)} mL/dL. Dissolved O2 adds little; haemoglobin and saturation dominate.`}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ─────────────────────────── 7. Hypoxaemia simulator */

const MECH_LABEL: Record<Mechanism, string> = { altitude: 'Low PIO2 (altitude)', hypovent: 'Hypoventilation', vq: 'V/Q mismatch', shunt: 'Shunt', diffusion: 'Diffusion limitation' };
const MECH_NOTE: Record<Mechanism, string> = {
  altitude: 'Inspired PO2 falls with barometric pressure. A-a gradient stays normal; supplemental O2 corrects it.',
  hypovent: 'Alveolar PO2 falls as PaCO2 rises (alveolar gas equation). A-a gradient stays normal; O2 corrects the hypoxaemia but not the CO2.',
  vq: 'Low-V/Q units return poorly oxygenated blood. A-a gradient widens; raising FiO2 eventually fills even poorly ventilated units, so PaO2 rises well.',
  shunt: 'Blood bypasses ventilated alveoli. A-a gradient widens and PaO2 rises little with O2 as the shunt grows; at 50% or more, raising FiO2 has minimal effect.',
  diffusion: 'A thickened membrane slows equilibration. Capillary transit is about 0.75 s at rest and equilibration is normally complete in about 0.25 s, so hypoxaemia appears mainly with exercise, when transit shortens.',
};

function HypoxemiaSim() {
  const [mech, setMech] = useState<Mechanism>('shunt');
  const [fio2, setFio2] = useState(0.21);
  const [alt, setAlt] = useState(4000);
  const [paco2, setPaco2] = useState(70);
  const [shunt, setShunt] = useState(30);
  const [vqFrac, setVqFrac] = useState(40);
  const [vqRatio, setVqRatio] = useState(0.1);
  const [diff, setDiff] = useState(75);
  const [exercise, setExercise] = useState(true);
  const params = useMemo(() => ({
    mech, pb: mech === 'altitude' ? pbAtAltitude(alt) : 760, paco2: mech === 'hypovent' ? paco2 : mech === 'altitude' ? 32 : 40,
    shunt: shunt / 100, vqFrac: vqFrac / 100, vqRatio, diff: diff / 100, exercise,
  }), [mech, alt, paco2, shunt, vqFrac, vqRatio, diff, exercise]);
  const out = simulateHypox({ ...params, fio2 } as HypoxInput);
  const curve = useMemo(() => range(0.21, 1, 16).map((f) => [f * 100, simulateHypox({ ...params, fio2: f })] as const).map(([x, o]) => [x, o.pao2] as [number, number]), [params]);
  const iso = useMemo(() => [0, 10, 20, 30, 40, 50].map((s) => ({ s, pts: range(0.21, 1, 16).map((f) => [f * 100, isoShunt(s / 100, f)] as [number, number]) })), []);
  return (
    <Frame id="hypoxemia-sim" title="Five causes of hypoxaemia" sub="Change the mechanism, then raise FiO2. The response to oxygen separates shunt from the rest." src={['lp-sarkar', 'lp-benatar', 'lp-west']}>
      <Segmented label="Mechanism" value={mech} options={(Object.keys(MECH_LABEL) as Mechanism[]).map((v) => ({ v, l: MECH_LABEL[v] }))} onChange={setMech} />
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Slider label="FiO2" value={fio2} min={0.21} max={1} step={0.01} onChange={setFio2} accent={hsl(200)} />
          {mech === 'altitude' && <Slider label="Altitude" value={alt} min={0} max={8800} step={100} unit=" m" onChange={setAlt} hint={`PB ${pbAtAltitude(alt).toFixed(0)} mmHg; PaCO2 set to 32 mmHg for hyperventilation`} />}
          {mech === 'hypovent' && <Slider label="PaCO2" value={paco2} min={40} max={100} step={1} unit=" mmHg" onChange={setPaco2} />}
          {mech === 'shunt' && <Slider label="Shunt fraction" value={shunt} min={0} max={50} step={1} unit="%" onChange={setShunt} />}
          {mech === 'vq' && (<>
            <Slider label="Blood flow to low-V/Q units" value={vqFrac} min={0} max={80} step={5} unit="%" onChange={setVqFrac} />
            <Slider label="V/Q of those units" value={vqRatio} min={0.02} max={0.8} step={0.02} onChange={setVqRatio} hint="Normal overall V/Q is about 0.8" />
          </>)}
          {mech === 'diffusion' && (<>
            <Slider label="Loss of diffusing capacity" value={diff} min={0} max={95} step={5} unit="%" onChange={setDiff} />
            <Toggle label="Exercise (transit 0.25 s instead of 0.75 s)" on={exercise} onChange={setExercise} />
          </>)}
          <div className="grid grid-cols-2 gap-2" aria-live="polite">
            <Stat label="PaO2" value={`${out.pao2.toFixed(0)} mmHg`} tone={out.pao2 < 60 ? hsl(0) : undefined} />
            <Stat label="SaO2" value={`${(out.sao2 * 100).toFixed(0)}%`} />
            <Stat label="PAO2" value={`${out.pAO2.toFixed(0)} mmHg`} />
            <Stat label="A-a gradient" value={`${out.aa.toFixed(0)} mmHg`} tone={out.aa > 20 ? hsl(30) : undefined} />
          </div>
          <Verdict tone="info" title={MECH_LABEL[mech]}>{MECH_NOTE[mech]}</Verdict>
        </div>
        <div className="min-w-0">
          <Plot w={360} h={260} x={[21, 100]} y={[0, 680]} xLabel="FiO2 (%)" yLabel="PaO2 (mmHg)" xTicks={[21, 40, 60, 80, 100]} yTicks={[0, 100, 200, 300, 400, 500, 600]} title="Iso-shunt diagram with this patient's response to oxygen">
            {(sx, sy) => (
              <g>
                {iso.map(({ s, pts }) => (
                  <g key={s}>
                    <path d={pathOf(pts, sx, sy)} fill="none" stroke="currentColor" strokeOpacity={0.3} />
                    <text x={sx(100) - 2} y={sy(pts[pts.length - 1][1]) - 3} fontSize={8} textAnchor="end" fill="currentColor">{s}%</text>
                  </g>
                ))}
                <path d={pathOf(curve, sx, sy)} fill="none" stroke={hsl(200)} strokeWidth={3} />
                <circle cx={sx(fio2 * 100)} cy={sy(Math.min(680, out.pao2))} r={5} fill={hsl(0)} stroke="white" strokeWidth={1.5} />
              </g>
            )}
          </Plot>
          <p className="text-xs text-muted-foreground">Grey: iso-shunt lines for 0-50% shunt (model assumptions: Hb 14 g/dL, PaCO2 40 mmHg, arterial-venous O2 content difference 5 mL/dL, sea level). Blue: this patient as FiO2 rises, with 2% normal venous admixture added.</p>
        </div>
      </div>
    </Frame>
  );
}

/* ─────────────────────────── 8. Oxygen devices */

type Patient = 'acute' | 'hypercapnic' | 'bronchiolitis' | 'picu';
const TARGETS: Record<Patient, { short: string; label: string; lo: number; hi: number; text: string }> = {
  acute: { short: 'Acutely ill adult', label: 'Acutely ill adult, no hypercapnia risk', lo: 94, hi: 98, text: 'BTS 2017: aim for 94-98%.' },
  hypercapnic: { short: 'Hypercapnia risk', label: 'At risk of hypercapnic failure (COPD, obesity, neuromuscular)', lo: 88, hi: 92, text: 'BTS 2017: aim for 88-92% pending blood gases; a 24% Venturi at 2-3 L/min or 28% at 4 L/min is a starting point.' },
  bronchiolitis: { short: 'Bronchiolitis', label: 'Infant with bronchiolitis', lo: 90, hi: 100, text: 'AAP 2014: clinicians may choose not to give oxygen when SpO2 exceeds 90% (weak recommendation).' },
  picu: { short: 'Ventilated child', label: 'Ventilated child in PICU', lo: 88, hi: 92, text: 'Oxy-PICU 2024: a conservative 88-92% target gave a small benefit over > 94% in 1872 ventilated children.' },
};

function O2Devices() {
  const [dev, setDev] = useState<Device>('nc');
  const [flow, setFlow] = useState(2);
  const [vent, setVent] = useState(28);
  const [setF, setSetF] = useState(0.5);
  const [vt, setVt] = useState(500);
  const [rr, setRr] = useState(14);
  const [pt, setPt] = useState<Patient>('hypercapnic');
  const info = DEVICE_INFO[dev];
  const fl = Math.min(info.flow[1], Math.max(info.flow[0], flow));
  const r = deviceFiO2(dev, fl, setF, vent);
  const t = TARGETS[pt];
  const flows = range(0, 6, 12);
  const curveA = flows.map((f) => [f, cannulaFiO2(f, vt, rr) * 100] as [number, number]);
  const curveB = flows.map((f) => [f, cannulaFiO2(f, Math.min(1500, vt * 1.2), 32) * 100] as [number, number]);
  const changeDev = (d: Device) => { setDev(d); setFlow(DEVICE_INFO[d].flow[0] + (d === 'nrb' ? 5 : d === 'hfnc' ? 30 : 1)); };
  return (
    <Frame id="o2-devices" title="Oxygen delivery devices" sub="Device and flow give an FiO2 range, not a number. Pick the target first." src={['lp-hardavella', 'lp-bts', 'lp-wettstein', 'lp-aap', 'lp-oxypicu']}>
      <Segmented label="Device" value={dev} options={(Object.keys(DEVICE_INFO) as Device[]).map((v) => ({ v, l: DEVICE_INFO[v].name }))} onChange={changeDev} />
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <Slider label="O2 flow" value={fl} min={info.flow[0]} max={info.flow[1]} step={dev === 'hfnc' ? 5 : 1} unit=" L/min" onChange={setFlow} />
          {dev === 'venturi' && (
            <div role="group" aria-label="Venturi valve" className="flex flex-wrap gap-2">
              {[24, 28, 31, 35, 40, 60].map((p) => <button key={p} type="button" className={pill(vent === p)} aria-pressed={vent === p} onClick={() => setVent(p)}>{p}%</button>)}
            </div>
          )}
          {dev === 'hfnc' && <Slider label="Blender FiO2" value={setF} min={0.21} max={1} step={0.01} onChange={setSetF} />}
          <div className="rounded-xl border p-3" aria-live="polite">
            <div className="text-xs text-muted-foreground">Approximate delivered FiO2</div>
            <div className="text-2xl font-bold tabular-nums">{r.lo === r.hi ? `${(r.mid * 100).toFixed(0)}%` : `${(r.lo * 100).toFixed(0)}-${(r.hi * 100).toFixed(0)}%`}</div>
            <svg viewBox="0 0 300 24" className="mt-1 h-auto w-full" aria-hidden="true">
              <rect x={0} y={10} width={300} height={8} rx={4} fill="currentColor" opacity={0.12} />
              <rect x={((r.lo - 0.21) / 0.79) * 300} y={10} width={Math.max(4, ((r.hi - r.lo) / 0.79) * 300)} height={8} rx={4} fill={hsl(200)} />
              <text x={0} y={7} fontSize={7} fill="currentColor">21%</text>
              <text x={300} y={7} fontSize={7} fill="currentColor" textAnchor="end">100%</text>
            </svg>
            <div className="mt-1 text-xs">{info.range}</div>
          </div>
          <Verdict tone="info" title={info.name}>{info.note}</Verdict>
        </div>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold">Why low-flow FiO2 varies: an illustrative cannula model</h4>
          <Plot w={360} h={220} x={[0, 6]} y={[20, 60]} xLabel="Cannula flow (L/min)" yLabel="FiO2 (%)" xTicks={[0, 1, 2, 3, 4, 5, 6]} yTicks={[20, 30, 40, 50, 60]} title="Cannula FiO2 against flow at two breathing patterns">
            {(sx, sy) => (
              <g>
                <path d={pathOf(curveA, sx, sy)} fill="none" stroke={hsl(200)} strokeWidth={2.5} />
                <path d={pathOf(curveB, sx, sy)} fill="none" stroke={hsl(20)} strokeWidth={2.5} strokeDasharray="5 3" />
                <text x={sx(6) - 2} y={sy(Math.min(58, curveA[12][1])) - 4} fontSize={9} textAnchor="end" fill={hsl(200)}>RR {rr}, VT {vt} mL</text>
                <text x={sx(6) - 2} y={sy(curveB[12][1]) + 12} fontSize={9} textAnchor="end" fill={hsl(20)}>RR 32, deeper breaths</text>
              </g>
            )}
          </Plot>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Slider label="Tidal volume" value={vt} min={250} max={900} step={25} unit=" mL" onChange={setVt} />
            <Slider label="Respiratory rate" value={rr} min={8} max={30} step={1} unit="/min" onChange={setRr} />
          </div>
          <p className="text-xs text-muted-foreground">The cannula adds a fixed O2 flow; whatever the patient inhales beyond it is room air, so faster, deeper breathing dilutes the oxygen. Measured pharyngeal FiO2 at 1-6 L/min ranged 0.26-0.54 at rest and 0.24-0.45 with rapid breathing (Wettstein 2005).</p>
        </div>
      </div>
      <div className="mt-4">
        <Segmented label="Target SpO2 for" value={pt} options={(Object.keys(TARGETS) as Patient[]).map((v) => ({ v, l: TARGETS[v].short }))} onChange={setPt} />
        <svg viewBox="0 0 320 44" className="mt-2 h-auto w-full" role="img" aria-label={`Target SpO2 ${t.lo} to ${t.hi} percent`}>
          <rect x={10} y={14} width={300} height={8} rx={4} fill="currentColor" opacity={0.12} />
          <rect x={((t.lo - 80) / 20) * 300 + 10} y={12} width={((t.hi - t.lo) / 20) * 300} height={12} rx={4} fill={hsl(140, 0.8)} />
          {[80, 85, 90, 95, 100].map((v) => (
            <g key={v}>
              <line x1={((v - 80) / 20) * 300 + 10} x2={((v - 80) / 20) * 300 + 10} y1={8} y2={28} stroke="currentColor" strokeOpacity={0.4} />
              <text x={((v - 80) / 20) * 300 + 10} y={40} fontSize={9} textAnchor="middle" fill="currentColor">{v}%</text>
            </g>
          ))}
        </svg>
        <p className="text-sm" aria-live="polite"><b>{t.label}:</b> {t.text}</p>
      </div>
    </Frame>
  );
}

export const TOOLS_LOOPS: Record<string, () => ReactElement> = {
  'loop-generator': () => <LoopGenerator />,
  'uao-lab': () => <UaoLab />,
  'loop-drill': () => <LoopDrill />,
  'abg-interp': () => <AbgInterp />,
  'aa-gradient': () => <AaGradient />,
  'odc-curve': () => <OdcCurve />,
  'hypoxemia-sim': () => <HypoxemiaSim />,
  'o2-devices': () => <O2Devices />,
};
