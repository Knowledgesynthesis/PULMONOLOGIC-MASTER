/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState, type PointerEvent, type ReactElement } from 'react';
import { RotateCcw, Plus } from 'lucide-react';
import { Frame, Stat } from './Frame';
import { Sorter } from './Kit';
import { Slider, Toggle, Segmented, Verdict, type Tone } from '@/components/ui/Controls';
import { Plot } from '@/components/ui/Plot';
import { Button } from '@/components/ui/Button';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import * as T from '@/lib/clinical/tests';

/* ───────────────────────── shared bits */

const f2 = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const SEV_TONE: Record<T.Severity, Tone> = { normal: 'ok', mild: 'warn', moderate: 'warn', severe: 'stop' };
const SEV_HUE: Record<T.Severity, number> = { normal: 150, mild: 45, moderate: 25, severe: 0 };

function Chips<V extends string>({ items, onPick, label }: { items: { v: V; l: string }[]; onPick: (v: V) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      <span className="text-xs text-muted-foreground">{label}:</span>
      {items.map((p) => (
        <button key={p.v} type="button" onClick={() => onPick(p.v)} className="rounded-full border px-2.5 py-1 text-xs font-medium transition hover:border-primary hover:bg-primary/5">{p.l}</button>
      ))}
    </div>
  );
}

/** Horizontal z-score line with LLN and the ERS/ATS 2022 severity bands. */
function ZLine({ z, label, extra }: { z: number; label: string; extra?: { z: number; label: string } }) {
  const W = 340, x0 = 10, x1 = 330, zmin = -6, zmax = 3;
  const sx = (v: number) => x0 + ((Math.max(zmin, Math.min(zmax, v)) - zmin) / (zmax - zmin)) * (x1 - x0);
  const bands: [number, number, number, string][] = [[-6, -4, 0, 'severe'], [-4, -2.5, 25, 'moderate'], [-2.5, -1.645, 45, 'mild'], [-1.645, 1.645, 150, 'normal'], [1.645, 3, 200, '']];
  const ok = Number.isFinite(z);
  return (
    <svg viewBox={`0 0 ${W} 54`} className="h-auto w-full" role="img" aria-label={`${label}: z-score ${ok ? z.toFixed(2) : 'not available'}`}>
      {bands.map(([a, b, h, n]) => (
        <g key={a}>
          <rect x={sx(a)} y={18} width={sx(b) - sx(a)} height={12} fill={`hsl(${h} 70% 50% / .28)`} />
          {n && <text x={(sx(a) + sx(b)) / 2} y={14} fontSize={8} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{n}</text>}
        </g>
      ))}
      {[-6, -4, -2.5, -1.645, 0, 1.645, 3].map((v) => (
        <text key={v} x={sx(v)} y={42} fontSize={8} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{v === -1.645 ? 'LLN' : v}</text>
      ))}
      <line x1={sx(-1.645)} x2={sx(-1.645)} y1={16} y2={32} stroke="hsl(var(--foreground))" strokeWidth={1.2} strokeDasharray="2 2" />
      {extra && Number.isFinite(extra.z) && (
        <g>
          <line x1={sx(extra.z)} x2={sx(extra.z)} y1={16} y2={32} stroke="hsl(280 70% 55%)" strokeWidth={1.5} />
          <text x={sx(extra.z)} y={52} fontSize={8} textAnchor="middle" fill="hsl(280 70% 55%)">{extra.label}</text>
        </g>
      )}
      {ok && (
        <g>
          <circle cx={sx(z)} cy={24} r={6} fill="hsl(var(--foreground))" />
          <circle cx={sx(z)} cy={24} r={3.5} fill={`hsl(${SEV_HUE[T.severityOf(z)]} 70% 50%)`} />
          {(z < zmin || z > zmax) && <text x={sx(z)} y={9} fontSize={8} textAnchor="middle" fill="currentColor">{z < zmin ? '◀' : '▶'}</text>}
        </g>
      )}
    </svg>
  );
}

/* ───────────────────────── 1. GLI Global calculator */

type GliPreset = 'man' | 'woman72' | 'boy8' | 'woman22';
const GLI_PRESETS: Record<GliPreset, { l: string; sex: T.Sex; age: number; h: number; fev1: number; fvc: number }> = {
  man: { l: 'Man 45 y', sex: 'M', age: 45, h: 178, fev1: 3.1, fvc: 4.6 },
  woman72: { l: 'Woman 72 y', sex: 'F', age: 72, h: 160, fev1: 1.65, fvc: 2.4 },
  boy8: { l: 'Boy 8 y', sex: 'M', age: 8, h: 128, fev1: 1.3, fvc: 1.72 },
  woman22: { l: 'Woman 22 y', sex: 'F', age: 22, h: 165, fev1: 2.85, fvc: 3.8 },
};

function GliCalc() {
  const [sex, setSex] = useState<T.Sex>('M');
  const [age, setAge] = useState(45);
  const [h, setH] = useState(178);
  const [fev1, setFev1] = useState(3.1);
  const [fvc, setFvc] = useState(4.6);
  const rows = useMemo(() => T.gliSpirometry(sex, age, h, fev1, fvc), [sex, age, h, fev1, fvc]);
  const pick = (k: GliPreset) => { const p = GLI_PRESETS[k]; setSex(p.sex); setAge(p.age); setH(p.h); setFev1(p.fev1); setFvc(p.fvc); };
  const bad = fev1 > fvc;
  const ratio = rows?.[2];
  const z70 = ratio ? T.zOf(ratio.lms, 0.7) : NaN;
  const names: Record<T.GliParam, string> = { FEV1: 'FEV1 (L)', FVC: 'FVC (L)', RATIO: 'FEV1/FVC' };
  return (
    <Frame id="gli-calc" title="GLI Global (race-neutral) calculator" sub="Predicted, LLN, z-score and % predicted from the official GLI Global 2022 lookup tables (ages 3–95 y)." src={['ts-bowerman2023', 'ts-bhakta2023', 'ts-stanojevic2022']}>
      <Chips label="Presets" items={(Object.keys(GLI_PRESETS) as GliPreset[]).map((k) => ({ v: k, l: GLI_PRESETS[k].l }))} onPick={pick} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Segmented label="Sex at birth" value={sex} onChange={setSex} options={[{ v: 'M', l: 'Male' }, { v: 'F', l: 'Female' }]} />
        <Slider label="Age" value={age} min={3} max={95} step={0.5} unit=" y" onChange={setAge} />
        <Slider label="Height" value={h} min={90} max={210} step={1} unit=" cm" onChange={setH} />
        <Slider label="Measured FEV1" value={fev1} min={0.3} max={7} step={0.05} unit=" L" onChange={setFev1} />
        <Slider label="Measured FVC" value={fvc} min={0.3} max={8} step={0.05} unit=" L" onChange={setFvc} />
      </div>
      {!rows ? (
        <div className="mt-3"><Verdict tone="stop" title="Outside the GLI Global range">The equations cover ages 3 to 95 years.</Verdict></div>
      ) : bad ? (
        <div className="mt-3"><Verdict tone="stop" title="FEV1 cannot exceed FVC">Lower FEV1 or raise FVC.</Verdict></div>
      ) : (
        <div className="mt-3 space-y-3" aria-live="polite">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-sm tabular-nums">
              <thead className="text-xs text-muted-foreground"><tr><th className="py-1 text-left">Index</th><th>Measured</th><th>Predicted</th><th>LLN</th><th>z</th><th>% pred</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.param} className="border-t text-center">
                    <td className="py-1 text-left font-medium">{names[r.param]}</td>
                    <td>{f2(r.measured)}</td><td>{f2(r.pred)}</td><td>{f2(r.lln)}</td>
                    <td className="font-semibold" style={{ color: `hsl(${SEV_HUE[T.severityOf(r.z)]} 70% 42%)` }}>{f2(r.z)}</td>
                    <td>{f2(r.pct, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.map((r) => (
            <div key={r.param}>
              <div className="text-xs font-medium">{names[r.param]}: z {f2(r.z)} ({T.severityOf(r.z)})</div>
              <ZLine z={r.z} label={names[r.param]} extra={r.param === 'RATIO' ? { z: z70, label: '0.70' } : undefined} />
            </div>
          ))}
          {ratio && (
            <Verdict tone={ratio.z < T.Z_LLN ? 'warn' : 'ok'} title={ratio.z < T.Z_LLN ? 'FEV1/FVC below the LLN: obstruction' : 'FEV1/FVC at or above the LLN'}>
              Ratio {f2(ratio.measured)} against an LLN of {f2(ratio.lln)}. For this person the fixed 0.70 cut-off sits at z {f2(z70)}
              {z70 < T.Z_LLN ? ', below the LLN, so 0.70 would miss mild obstruction.' : ', above the LLN, so 0.70 would label some healthy people as obstructed.'}
              {' '}The purple tick marks 0.70 on the ratio line.
            </Verdict>
          )}
          <p className="text-xs text-muted-foreground">M, S and L come from the GLI Global spline tables, interpolated linearly between 0.25-year age bounds. z = ((measured/M)^L − 1)/(L·S); LLN = M·(1 − 1.645·L·S)^(1/L).</p>
        </div>
      )}
    </Frame>
  );
}

/* ───────────────────────── 2. Lung volumes and capacities */

const VOL_DEF: Record<string, { name: string; def: string }> = {
  irv: { name: 'IRV, inspiratory reserve volume', def: 'Extra volume that can be inspired above a normal tidal inspiration.' },
  tv: { name: 'VT, tidal volume', def: 'Volume inspired or expired with each quiet breath (about 0.5 L in an adult, 6–8 mL/kg).' },
  erv: { name: 'ERV, expiratory reserve volume', def: 'The volume of gas that can be maximally exhaled from FRC. Falls early in obesity.' },
  rv: { name: 'RV, residual volume', def: 'The volume of gas remaining in the lung after maximal exhalation. Spirometry cannot measure it; it needs plethysmography, gas dilution or washout.' },
  tlc: { name: 'TLC, total lung capacity', def: 'The total volume of the lung at maximal inspiration: RV + ERV + VT + IRV. TLC below the LLN defines restriction.' },
  vc: { name: 'VC, vital capacity', def: 'The volume change at the mouth between full inspiration (TLC) and full expiration (RV). FVC is the forced version.' },
  ic: { name: 'IC, inspiratory capacity', def: 'The maximum volume of gas that can be inspired from FRC to TLC. Falls when FRC rises (hyperinflation).' },
  frc: { name: 'FRC, functional residual capacity', def: 'The volume of gas in the lung at passive end-expiration during tidal breathing: ERV + RV. The balance point of lung recoil and chest wall recoil.' },
};
const VOL_NOTE: Record<T.VolPattern, string> = {
  normal: 'Healthy adult, illustrative values. RV/TLC about 25% in young adults; it rises with age.',
  obstructive: 'Emphysema or severe asthma: RV and FRC rise (air trapping, hyperinflation), IC falls, TLC is often above the ULN. Raised FRC/TLC and RV/TLC = hyperinflation; raised RV/TLC alone = gas trapping.',
  restrictive: 'Interstitial lung disease: every volume shrinks and TLC falls below the LLN; RV/TLC stays near normal.',
  obesity: 'Obesity: ERV and FRC fall once BMI exceeds 30 kg/m²; TLC usually stays normal until BMI exceeds 40 kg/m². IC rises because FRC sits lower.',
};

function LungVolumes() {
  const [pat, setPat] = useState<T.VolPattern>('normal');
  const [sel, setSel] = useState('frc');
  const v = T.VOLUMES[pat];
  const c = T.capacities(v);
  const n = T.capacities(T.VOLUMES.normal);
  const W = 380, H = 260, base = 238, k = 26; // 1 L = 26 px
  const Y = (vol: number) => base - vol * k;
  // spirogram: tidal breaths, a maximal inspiration to TLC, a full expiration to RV, back to tidal
  const pts = useMemo(() => {
    const out: [number, number][] = [];
    const frc = c.frc, tv = v.tv;
    for (let x = 0; x <= 90; x += 2) out.push([x, frc + (tv / 2) * (1 - Math.cos((2 * Math.PI * x) / 30))]);
    for (let x = 92; x <= 120; x += 2) out.push([x, frc + (c.tlc - frc) * Math.sin(((x - 90) / 30) * (Math.PI / 2))]);
    for (let x = 122; x <= 170; x += 2) out.push([x, c.tlc - (c.tlc - v.rv) * Math.sin(((x - 120) / 50) * (Math.PI / 2))]);
    for (let x = 172; x <= 200; x += 2) out.push([x, v.rv + (frc - v.rv) * Math.sin(((x - 170) / 30) * (Math.PI / 2))]);
    for (let x = 202; x <= 236; x += 2) out.push([x, frc + (tv / 2) * (1 - Math.cos((2 * Math.PI * (x - 200)) / 30))]);
    return out;
  }, [c.frc, c.tlc, v.rv, v.tv]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(10 + x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
  const blocks: { id: string; lo: number; hi: number; hue: number; l: string }[] = [
    { id: 'rv', lo: 0, hi: v.rv, hue: 260, l: 'RV' },
    { id: 'erv', lo: v.rv, hi: c.frc, hue: 200, l: 'ERV' },
    { id: 'tv', lo: c.frc, hi: c.frc + v.tv, hue: 150, l: 'VT' },
    { id: 'irv', lo: c.frc + v.tv, hi: c.tlc, hue: 40, l: 'IRV' },
  ];
  const caps: { id: string; lo: number; hi: number; x: number; l: string }[] = [
    { id: 'ic', lo: c.frc, hi: c.tlc, x: 322, l: 'IC' },
    { id: 'frc', lo: 0, hi: c.frc, x: 322, l: 'FRC' },
    { id: 'vc', lo: v.rv, hi: c.tlc, x: 348, l: 'VC' },
    { id: 'tlc', lo: 0, hi: c.tlc, x: 372, l: 'TLC' },
  ];
  const arrow = (a: number, b: number) => (Math.abs(a - b) < 0.05 ? '=' : a > b ? '↑' : '↓');
  return (
    <Frame id="lung-volumes" title="Lung volumes and capacities" sub="The classic spirogram. Switch the pattern and tap any box or bracket for its definition." src={['ts-lungvol2023', 'ts-stanojevic2022']}>
      <Segmented label="Pattern" value={pat} onChange={setPat} options={[{ v: 'normal', l: 'Normal' }, { v: 'obstructive', l: 'Hyperinflation' }, { v: 'restrictive', l: 'Restrictive' }, { v: 'obesity', l: 'Obesity' }]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-auto w-full" role="img" aria-label={`Spirogram and lung volume boxes, ${pat} pattern. TLC ${c.tlc.toFixed(1)} L, FRC ${c.frc.toFixed(1)} L, RV ${v.rv.toFixed(1)} L.`}>
        <g className="text-muted-foreground" fontSize={9}>
          {[0, 2, 4, 6, 8].map((l) => (
            <g key={l}><line x1={8} x2={250} y1={Y(l)} y2={Y(l)} stroke="currentColor" strokeOpacity={0.12} /><text x={4} y={Y(l) - 2} fill="currentColor">{l} L</text></g>
          ))}
          <line x1={8} x2={250} y1={Y(n.tlc)} y2={Y(n.tlc)} stroke="currentColor" strokeDasharray="3 3" strokeOpacity={0.5} />
          <text x={248} y={Y(n.tlc) - 3} textAnchor="end" fill="currentColor">normal TLC</text>
        </g>
        <path d={d} fill="none" stroke="hsl(200 75% 50%)" strokeWidth={2.2} className="transition-all" />
        {blocks.map((b) => (
          <g key={b.id} role="button" tabIndex={0} aria-label={VOL_DEF[b.id].name} onClick={() => setSel(b.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSel(b.id); }} className="cursor-pointer">
            <rect x={262} y={Y(b.hi)} width={46} height={Math.max(1, (b.hi - b.lo) * k)} fill={`hsl(${b.hue} 70% 50% / ${sel === b.id ? 0.55 : 0.25})`} stroke={`hsl(${b.hue} 70% 40%)`} strokeWidth={sel === b.id ? 2 : 1} className="transition-all" />
            <text x={285} y={Y((b.lo + b.hi) / 2) + 3} textAnchor="middle" fontSize={9} fontWeight={600} fill="hsl(var(--foreground))">{b.l} {(b.hi - b.lo).toFixed(1)}</text>
          </g>
        ))}
        {caps.map((cp) => (
          <g key={cp.id} role="button" tabIndex={0} aria-label={VOL_DEF[cp.id].name} onClick={() => setSel(cp.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSel(cp.id); }} className="cursor-pointer">
            <rect x={cp.x - 9} y={Y(cp.hi)} width={18} height={Math.max(1, (cp.hi - cp.lo) * k)} fill="transparent" />
            <path d={`M${cp.x - 5},${Y(cp.hi) + 1} h5 V${Y(cp.lo) - 1} h-5`} fill="none" stroke={sel === cp.id ? 'hsl(var(--primary))' : 'currentColor'} strokeWidth={sel === cp.id ? 2.2 : 1.2} className="text-muted-foreground" />
            <text x={cp.x + 3} y={Y((cp.lo + cp.hi) / 2)} fontSize={8} fontWeight={600} fill="hsl(var(--foreground))" transform={`rotate(-90 ${cp.x + 3} ${Y((cp.lo + cp.hi) / 2)})`} textAnchor="middle">{cp.l}</text>
          </g>
        ))}
      </svg>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Stat label={`TLC ${arrow(c.tlc, n.tlc)}`} value={`${c.tlc.toFixed(1)} L`} />
        <Stat label={`FRC ${arrow(c.frc, n.frc)}`} value={`${c.frc.toFixed(1)} L`} />
        <Stat label={`RV ${arrow(v.rv, T.VOLUMES.normal.rv)}`} value={`${v.rv.toFixed(1)} L`} />
        <Stat label="RV/TLC" value={`${(c.rvTlc * 100).toFixed(0)}%`} />
        <Stat label={`IC ${arrow(c.ic, n.ic)}`} value={`${c.ic.toFixed(1)} L`} />
        <Stat label={`VC ${arrow(c.vc, n.vc)}`} value={`${c.vc.toFixed(1)} L`} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2" aria-live="polite">
        <Verdict tone="info" title={VOL_DEF[sel].name}>{VOL_DEF[sel].def}</Verdict>
        <Verdict tone={pat === 'normal' ? 'ok' : 'warn'} title="What changed">{VOL_NOTE[pat]}</Verdict>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Volumes are illustrative adult values chosen to show each pattern, not reference values. Capacities are sums of volumes: TLC = IC + FRC = RV + VC.</p>
    </Frame>
  );
}

/* ───────────────────────── 3. Forced manoeuvre simulator */

interface Trial { n: number; fev1: number; fvc: number; fev075: number; a: T.Assessed; pts: [number, number][] }
const DEFAULT_OPTS: T.ManeuverOpts = { effort: 1, slowStart: 0, earlyStop: false, cough: false, glottic: 'none', variable: false };

function SpiroManeuver() {
  const [pid, setPid] = useState('adult');
  const [o, setO] = useState<T.ManeuverOpts>(DEFAULT_OPTS);
  const [trials, setTrials] = useState<Trial[]>([]);
  const p = T.PATIENTS.find((x) => x.id === pid) ?? T.PATIENTS[0];
  const child = p.age <= 6;
  const m = useMemo(() => T.simulate(p, { ...o, trial: trials.length + 1 }), [p, o, trials.length]);
  const prior = trials.filter((t) => t.a.fvcUse).map((t) => t.fvc);
  const a = T.assess(m, o, p.age, prior);
  const tMax = p.id === 'copd' ? 15 : child ? 4 : 10;
  const vt = useMemo(() => {
    const out: [number, number][] = [];
    for (let i = 0; i < m.t.length; i += 3) if (m.t[i] <= tMax) out.push([m.t[i], m.v[i]]);
    return out;
  }, [m, tMax]);
  const fv = useMemo(() => {
    const out: [number, number][] = [];
    let last = 0;
    for (let i = 0; i < m.t.length; i++) if (m.f[i] > 0) last = i;
    for (let i = 0; i <= last + 1 && i < m.t.length; i++) out.push([m.v[i], m.f[i]]);
    return out;
  }, [m]);
  const set = <K extends keyof T.ManeuverOpts>(key: K, val: T.ManeuverOpts[K]) => setO((x) => ({ ...x, [key]: val }));
  const record = () => {
    if (trials.length >= 8) return;
    setTrials((ts) => [...ts, { n: ts.length + 1, fev1: m.fev1, fvc: m.fvc, fev075: m.fev075, a, pts: fv.filter((_, i) => i % 3 === 0) }]);
  };
  const switchPatient = (id: string) => { setPid(id); setTrials([]); setO(DEFAULT_OPTS); };
  const g1 = T.gradeOf(trials.filter((t) => t.a.fev1Acc).map((t) => t.fev1), trials.filter((t) => !t.a.fev1Acc && t.a.fev1Use).length, p.age);
  const gC = T.gradeOf(trials.filter((t) => t.a.fvcAcc).map((t) => t.fvc), trials.filter((t) => !t.a.fvcAcc && t.a.fvcUse).length, p.age);
  const tol = T.repTol(p.age, Math.max(0, ...trials.map((t) => t.fvc)));
  const vMax = Math.ceil((p.fvc + 0.3) * 2) / 2;
  const fMax = Math.max(2, Math.ceil(Math.max(m.pef, ...trials.map((t) => Math.max(...t.pts.map((q) => q[1])))) * 1.1));
  const gradeText = (g: { grade: T.Grade; diff: number | null }, nAcc: number) => {
    if (g.grade === 'F') return 'no acceptable or usable values';
    if (g.grade === 'U') return 'usable values only, none acceptable';
    if (g.diff === null) return `${nAcc} acceptable value`;
    return `${nAcc} acceptable; two largest differ by ${(g.diff * 1000).toFixed(0)} mL`;
  };
  const nAcc1 = trials.filter((t) => t.a.fev1Acc).length;
  const nAccC = trials.filter((t) => t.a.fvcAcc).length;
  const ok = (b: boolean) => (b ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
  return (
    <Frame id="spiro-maneuver" title="Forced manoeuvre simulator" sub="Shape a blow, watch both curves, record up to 8 blows and get the ATS/ERS 2019 session grade." src={['ts-graham2019']}>
      <Segmented label="Patient" value={pid} onChange={switchPatient} options={T.PATIENTS.map((x) => ({ v: x.id, l: x.label }))} />
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Slider label="Effort" value={o.effort} min={0.5} max={1} step={0.05} onChange={(v) => set('effort', v)} hint="Lower effort lowers PEF and FEV1" />
        <Slider label="Slow start (hesitation)" value={o.slowStart} min={0} max={1} step={0.05} onChange={(v) => set('slowStart', v)} hint="Raises the back-extrapolated volume" />
        <Toggle label="Early termination" on={o.earlyStop} onChange={(v) => set('earlyStop', v)} hint={`Stops blowing at ${child ? '1.2' : '2.5'} s`} />
        <Toggle label={`Cough in the first ${child ? '0.75 s' : 'second'}`} on={o.cough} onChange={(v) => set('cough', v)} />
        <Toggle label="Variable effort" on={o.variable} onChange={(v) => set('variable', v)} hint="Flow wavers after the peak" />
        <Segmented label="Glottic closure" value={o.glottic} onChange={(v) => set('glottic', v)} options={[{ v: 'none', l: 'None' }, { v: 'early', l: `In first ${child ? '0.75 s' : '1 s'}` }, { v: 'late', l: 'Later' }]} />
      </div>
      <div className="mt-3 grid min-w-0 gap-3 md:grid-cols-2">
        <Plot w={360} h={220} x={[0, tMax]} y={[0, vMax]} xLabel="Time (s)" yLabel="Volume (L)" xTicks={tMax === 15 ? [0, 3, 6, 9, 12, 15] : tMax === 4 ? [0, 1, 2, 3, 4] : [0, 2, 4, 6, 8, 10]} yTicks={Array.from({ length: Math.floor(vMax) + 1 }, (_, i) => i)} title="Volume–time curve">
          {(sx, sy) => (
            <g>
              <line x1={sx(m.t0 + 1)} x2={sx(m.t0 + 1)} y1={sy(0)} y2={sy(vMax)} stroke="hsl(150 60% 45%)" strokeDasharray="3 3" />
              <text x={sx(m.t0 + 1) + 3} y={sy(vMax) + 10} fontSize={9} fill="hsl(150 60% 40%)">{child ? 'Time 0 + 1 s' : 'FEV1 at 1 s'}</text>
              <line x1={sx(Math.max(0, m.t0))} x2={sx(Math.min(tMax, m.t0 + Math.min(vMax, m.fvc) / Math.max(0.1, m.pef)))} y1={sy(0)} y2={sy(Math.min(vMax, m.fvc))} stroke="hsl(0 70% 55%)" strokeWidth={1} strokeDasharray="4 2" />
              <circle cx={sx(Math.max(0, m.t0))} cy={sy(0)} r={3} fill="hsl(0 70% 55%)" />
              <text x={sx(Math.max(0, m.t0)) + 4} y={sy(0) - 6} fontSize={9} fill="hsl(0 70% 50%)">Time 0 · BEV {(m.bev * 1000).toFixed(0)} mL</text>
              <path d={pathOf(vt, sx, sy)} fill="none" stroke="hsl(200 75% 50%)" strokeWidth={2.2} />
            </g>
          )}
        </Plot>
        <Plot w={360} h={220} x={[0, vMax]} y={[0, fMax]} xLabel="Volume (L)" yLabel="Flow (L/s)" xTicks={Array.from({ length: Math.floor(vMax) + 1 }, (_, i) => i)} yTicks={Array.from({ length: Math.floor(fMax / (fMax > 8 ? 2 : 1)) + 1 }, (_, i) => i * (fMax > 8 ? 2 : 1))} title="Flow–volume curve">
          {(sx, sy) => (
            <g>
              {trials.map((t) => <path key={t.n} d={pathOf(t.pts, sx, sy)} fill="none" stroke="currentColor" className="text-muted-foreground" strokeOpacity={0.35} strokeWidth={1} />)}
              <path d={pathOf(fv, sx, sy)} fill="none" stroke="hsl(200 75% 50%)" strokeWidth={2.2} />
            </g>
          )}
        </Plot>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-live="polite">
        <Stat label="PEF" value={`${f2(m.pef, 1)} L/s`} />
        <Stat label={child ? 'FEV0.75' : 'FEV1'} value={`${f2(child ? m.fev075 : m.fev1)} L`} />
        <Stat label="FVC" value={`${f2(m.fvc)} L`} />
        <Stat label="BEV" value={`${(m.bev * 1000).toFixed(0)} mL`} />
        <Stat label="FET" value={`${f2(m.fet, 1)} s`} />
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {a.checks.map((c) => (
          <li key={c.id} className="flex gap-2">
            <span className={cn('font-bold', ok(c.pass))} aria-hidden>{c.pass ? '✓' : '✗'}</span>
            <span><span className="font-medium">{c.label}</span>{!c.pass && <span className="block text-xs text-muted-foreground">{c.affects}. {c.detail}</span>}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 text-sm">
        This blow: FEV1 <b className={ok(a.fev1Acc)}>{a.fev1Acc ? 'acceptable' : a.fev1Use ? 'usable' : 'not usable'}</b>, FVC <b className={ok(a.fvcAcc)}>{a.fvcAcc ? 'acceptable' : a.fvcUse ? 'usable' : 'not usable'}</b>.
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={record} disabled={trials.length >= 8}><Plus className="h-4 w-4" /> Record blow {trials.length + 1}</Button>
        <Button variant="outline" onClick={() => setTrials([])}><RotateCcw className="h-4 w-4" /> New session</Button>
      </div>
      {trials.length > 0 && (
        <div className="mt-3 space-y-2" aria-live="polite">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] text-sm tabular-nums">
              <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Blow</th><th>FEV1 (L)</th><th>FVC (L)</th></tr></thead>
              <tbody>
                {trials.map((t) => (
                  <tr key={t.n} className="border-t text-center">
                    <td className="py-1 text-left">{t.n}</td>
                    <td className={ok(t.a.fev1Acc)}>{f2(t.fev1)} {t.a.fev1Acc ? 'A' : t.a.fev1Use ? 'U' : '✗'}</td>
                    <td className={ok(t.a.fvcAcc)}>{f2(t.fvc)} {t.a.fvcAcc ? 'A' : t.a.fvcUse ? 'U' : '✗'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Verdict tone={'AB'.includes(g1.grade) ? 'ok' : 'CD'.includes(g1.grade) ? 'warn' : 'stop'} title={`FEV1 grade ${g1.grade}`}>{gradeText(g1, nAcc1)}.</Verdict>
            <Verdict tone={'AB'.includes(gC.grade) ? 'ok' : 'CD'.includes(gC.grade) ? 'warn' : 'stop'} title={`FVC grade ${gC.grade}`}>{gradeText(gC, nAccC)}.</Verdict>
          </div>
          <p className="text-xs text-muted-foreground">
            Grade A needs ≥3 acceptable values with the two largest within {child ? `${(tol * 1000).toFixed(0)} mL (0.100 L or 10% of the highest, age ≤6 y)` : '0.150 L'}; B: 2 acceptable within that; C ≤{child ? '0.150' : '0.200'} L; D ≤{child ? '0.200' : '0.250'} L; E: larger difference or one acceptable; U: usable only; F: none. FEV1 and FVC are graded separately and need not come from the same blow.
          </p>
        </div>
      )}
    </Frame>
  );
}

/* ───────────────────────── 4. ATS/ERS 2022 interpretation flow */

type PftPreset = 'normal' | 'asthma' | 'copd' | 'ild' | 'obesity' | 'nmd' | 'prism' | 'mixed' | 'pvd';
const PFT_PRESETS: Record<PftPreset, { l: string; v: { ratio: number; fvc: number; fev1: number; tlc: number | null; dlco: number | null; kco: number | null } }> = {
  normal: { l: 'Normal', v: { ratio: 0.2, fvc: 0.1, fev1: 0.2, tlc: 0, dlco: 0.1, kco: 0.1 } },
  asthma: { l: 'Asthma', v: { ratio: -2.4, fvc: -0.6, fev1: -2.0, tlc: 0.6, dlco: 0.9, kco: 1.2 } },
  copd: { l: 'COPD, emphysema', v: { ratio: -4.2, fvc: -1.8, fev1: -3.6, tlc: 2.1, dlco: -3.2, kco: -2.6 } },
  ild: { l: 'ILD', v: { ratio: 0.9, fvc: -3.0, fev1: -2.6, tlc: -2.8, dlco: -3.5, kco: -1.0 } },
  obesity: { l: 'Obesity', v: { ratio: 0.6, fvc: -1.9, fev1: -1.8, tlc: -1.0, dlco: 1.0, kco: 1.8 } },
  nmd: { l: 'Neuromuscular', v: { ratio: 0.8, fvc: -3.2, fev1: -2.9, tlc: -2.4, dlco: -1.9, kco: 2.0 } },
  prism: { l: 'PRISm', v: { ratio: 0.3, fvc: -1.8, fev1: -2.1, tlc: null, dlco: null, kco: null } },
  mixed: { l: 'Mixed', v: { ratio: -2.8, fvc: -3.4, fev1: -3.9, tlc: -2.3, dlco: -2.6, kco: -0.8 } },
  pvd: { l: 'Pulmonary vascular', v: { ratio: 0.2, fvc: -0.3, fev1: -0.2, tlc: -0.1, dlco: -2.9, kco: -2.7 } },
};
interface FNode { id: string; x: number; y: number; w: number; lines: string[]; hue: number }
const FNODES: FNode[] = [
  { id: 'ratio', x: 200, y: 8, w: 150, lines: ['FEV1/FVC < LLN?'], hue: 210 },
  { id: 'obs', x: 90, y: 60, w: 130, lines: ['Yes: obstruction'], hue: 25 },
  { id: 'fvc', x: 290, y: 60, w: 150, lines: ['No: FVC or FEV1 < LLN?'], hue: 210 },
  { id: 'tlcA', x: 90, y: 112, w: 130, lines: ['TLC < LLN?'], hue: 210 },
  { id: 'tlcB', x: 250, y: 112, w: 90, lines: ['Yes: TLC?'], hue: 210 },
  { id: 'normal', x: 350, y: 112, w: 90, lines: ['No: normal'], hue: 150 },
  { id: 'mixed', x: 45, y: 166, w: 80, lines: ['Yes:', 'mixed'], hue: 330 },
  { id: 'obsOnly', x: 135, y: 166, w: 84, lines: ['No / not done:', 'obstruction'], hue: 25 },
  { id: 'restr', x: 215, y: 166, w: 66, lines: ['Low:', 'restriction'], hue: 280 },
  { id: 'nonspec', x: 287, y: 166, w: 68, lines: ['Normal:', 'non-specific'], hue: 45 },
  { id: 'measureTlc', x: 358, y: 166, w: 66, lines: ['Not done:', 'PRISm'], hue: 45 },
  { id: 'dlco', x: 200, y: 226, w: 120, lines: ['DLCO (and KCO)'], hue: 200 },
  { id: 'dlcoLow', x: 80, y: 280, w: 130, lines: ['< LLN: check VA, KCO'], hue: 0 },
  { id: 'dlcoNormal', x: 200, y: 280, w: 90, lines: ['Normal'], hue: 150 },
  { id: 'dlcoHigh', x: 320, y: 280, w: 110, lines: ['> ULN: blood volume'], hue: 200 },
];
const FEDGES: [string, string][] = [['ratio', 'obs'], ['ratio', 'fvc'], ['obs', 'tlcA'], ['tlcA', 'mixed'], ['tlcA', 'obsOnly'], ['fvc', 'tlcB'], ['fvc', 'normal'], ['tlcB', 'restr'], ['tlcB', 'nonspec'], ['tlcB', 'measureTlc'], ['dlco', 'dlcoLow'], ['dlco', 'dlcoNormal'], ['dlco', 'dlcoHigh']];

function FlowDiagram({ path }: { path: string[] }) {
  const on = new Set(path);
  const N = Object.fromEntries(FNODES.map((n) => [n.id, n]));
  const nh = (n: FNode) => 14 + n.lines.length * 11;
  const terminal = ['mixed', 'obsOnly', 'restr', 'nonspec', 'measureTlc', 'normal'].find((id) => on.has(id));
  return (
    <svg viewBox="0 0 400 320" className="h-auto w-full" role="img" aria-label={`ERS/ATS 2022 interpretation flow, path: ${path.join(' → ')}`}>
      <defs>
        <marker id="ts-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker>
      </defs>
      {FEDGES.map(([a, b]) => {
        const A = N[a], B = N[b];
        const act = on.has(a) && on.has(b);
        return <line key={a + b} x1={A.x} y1={A.y + nh(A)} x2={B.x} y2={B.y - 1} stroke={act ? 'hsl(var(--primary))' : 'currentColor'} strokeOpacity={act ? 1 : 0.25} strokeWidth={act ? 2.2 : 1} markerEnd="url(#ts-arrow)" className={act ? 'text-primary' : 'text-muted-foreground'} />;
      })}
      {terminal && on.has('dlco') && (
        <line x1={N[terminal].x} y1={N[terminal].y + nh(N[terminal])} x2={200} y2={225} stroke="hsl(var(--primary))" strokeWidth={1.5} strokeDasharray="4 3" />
      )}
      {FNODES.map((n) => {
        const act = on.has(n.id);
        const hgt = nh(n);
        return (
          <g key={n.id}>
            <rect x={n.x - n.w / 2} y={n.y} width={n.w} height={hgt} rx={7} fill={act ? `hsl(${n.hue} 75% 50% / .22)` : 'hsl(var(--muted) / .5)'} stroke={act ? `hsl(${n.hue} 70% 45%)` : 'currentColor'} strokeOpacity={act ? 1 : 0.25} strokeWidth={act ? 2 : 1} className="text-muted-foreground transition-all" />
            {n.lines.map((l, i) => (
              <text key={i} x={n.x} y={n.y + 15 + i * 11} textAnchor="middle" fontSize={9.5} fontWeight={act ? 700 : 400} fill="hsl(var(--foreground))" opacity={act ? 1 : 0.55}>{l}</text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function PftInterpreter() {
  const [v, setV] = useState(PFT_PRESETS.copd.v);
  const [preset, setPreset] = useState<PftPreset>('copd');
  const tlcOn = v.tlc !== null, dlOn = v.dlco !== null;
  const r = T.interpretPft(v);
  const load = (k: PftPreset) => { setPreset(k); setV(PFT_PRESETS[k].v); };
  const upd = (k: keyof typeof v, val: number | null) => setV((x) => ({ ...x, [k]: val }));
  return (
    <Frame id="pft-interpreter" title="PFT interpreter: the ERS/ATS 2022 flow" sub="Enter z-scores or load a patient. The path through the algorithm lights up." src={['ts-stanojevic2022', 'ts-hughes2012']}>
      <Chips label="Patients" items={(Object.keys(PFT_PRESETS) as PftPreset[]).map((k) => ({ v: k, l: PFT_PRESETS[k].l }))} onPick={load} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Slider label="FEV1/FVC z" value={v.ratio} min={-6} max={3} step={0.1} onChange={(x) => upd('ratio', x)} />
        <Slider label="FVC z" value={v.fvc} min={-6} max={3} step={0.1} onChange={(x) => upd('fvc', x)} />
        <Slider label="FEV1 z" value={v.fev1} min={-6} max={3} step={0.1} onChange={(x) => upd('fev1', x)} />
        <div className="space-y-1">
          <Toggle label="TLC measured" on={tlcOn} onChange={(b) => upd('tlc', b ? 0 : null)} />
          {tlcOn && <Slider label="TLC z" value={v.tlc ?? 0} min={-6} max={4} step={0.1} onChange={(x) => upd('tlc', x)} />}
        </div>
        <div className="space-y-1">
          <Toggle label="DLCO measured" on={dlOn} onChange={(b) => setV((x) => ({ ...x, dlco: b ? 0 : null, kco: b ? 0 : null }))} />
          {dlOn && <Slider label="DLCO z" value={v.dlco ?? 0} min={-6} max={4} step={0.1} onChange={(x) => upd('dlco', x)} />}
        </div>
        {dlOn && <Slider label="KCO z" value={v.kco ?? 0} min={-6} max={4} step={0.1} onChange={(x) => upd('kco', x)} />}
      </div>
      <div className="mt-3"><FlowDiagram path={r.path} /></div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2" aria-live="polite">
        <Verdict tone={r.pattern === 'normal' ? (r.dlcoNote && r.path.includes('dlcoLow') ? 'warn' : 'ok') : SEV_TONE[r.severity === 'normal' ? 'mild' : r.severity]} title={`${r.name}${r.pattern !== 'normal' ? (r.severity === 'normal' ? `; ${r.severityBy} not below LLN` : `, ${r.severity}`) : ''}`}>
          <ul className="list-disc space-y-0.5 pl-4">{r.why.map((w) => <li key={w}>{w}</li>)}</ul>
          {r.pattern !== 'normal' && <div className="mt-1 text-xs">Severity graded on {r.severityBy}: mild −1.65 to −2.5, moderate −2.51 to −4, severe below −4.</div>}
        </Verdict>
        <Verdict tone="info" title="Next step">
          {r.next.length ? <ul className="list-disc space-y-0.5 pl-4">{r.next.map((w) => <li key={w}>{w}</li>)}</ul> : 'No further routine test needed from these numbers; correlate with symptoms.'}
          {preset === 'obesity' && <div className="mt-1 text-xs">Obesity: low ERV and FRC, TLC usually preserved until BMI &gt;40 kg/m², DLCO normal or high.</div>}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ───────────────────────── 5. Fixed 0.70 versus the age-dependent LLN */

function RatioAge() {
  const [sex, setSex] = useState<T.Sex>('M');
  const [h, setH] = useState(175);
  const [age, setAge] = useState(72);
  const [ratio, setRatio] = useState(0.67);
  const W = 360, H = 250, pad = { l: 44, r: 12, t: 14, b: 36 };
  const X: [number, number] = [0, 100], Yr: [number, number] = [0.5, 1.0];
  const htAt = (a: number) => (a >= 18 ? h : 95 + ((h - 95) * Math.max(0, a - 3)) / 15);
  const curve = useMemo(() => {
    const out: { a: number; lln: number; m: number }[] = [];
    for (let a = 3; a <= 95; a += 1) {
      const p = T.gliLMS('RATIO', sex, a, a >= 18 ? h : 95 + ((h - 95) * (a - 3)) / 15);
      if (p) out.push({ a, lln: T.lln(p), m: p.M });
    }
    return out;
  }, [sex, h]);
  const cross = curve.find((c, i) => i > 0 && curve[i - 1].lln >= 0.7 && c.lln < 0.7)?.a;
  const pAt = T.gliLMS('RATIO', sex, age, htAt(age));
  const llnAt = pAt ? T.lln(pAt) : NaN;
  const zAt = pAt ? T.zOf(pAt, ratio) : NaN;
  const fixedObs = ratio < 0.7, llnObs = ratio < llnAt;
  const verdict: { tone: Tone; title: string; body: string } = fixedObs && !llnObs
    ? { tone: 'warn', title: 'Over-diagnosis by the fixed ratio', body: `0.70 calls this obstruction, but the ratio is above the LLN of ${f2(llnAt)} (z ${f2(zAt)}). Typical of older adults.` }
    : !fixedObs && llnObs
      ? { tone: 'stop', title: 'Missed by the fixed ratio', body: `The ratio is above 0.70 but below the LLN of ${f2(llnAt)} (z ${f2(zAt)}). Typical of children and young adults.` }
      : fixedObs
        ? { tone: 'stop', title: 'Obstruction by both rules', body: `Ratio below both 0.70 and the LLN of ${f2(llnAt)} (z ${f2(zAt)}).` }
        : { tone: 'ok', title: 'Normal by both rules', body: `Ratio above both 0.70 and the LLN of ${f2(llnAt)} (z ${f2(zAt)}).` };
  const fromPointer = (e: PointerEvent<SVGRectElement>) => {
    if (e.type === 'pointermove' && e.buttons !== 1) return;
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const b = svg.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return;
    const px = ((e.clientX - b.left) / b.width) * W, py = ((e.clientY - b.top) / b.height) * H;
    const a = X[0] + ((px - pad.l) / (W - pad.l - pad.r)) * (X[1] - X[0]);
    const rr = Yr[0] + ((H - pad.b - py) / (H - pad.t - pad.b)) * (Yr[1] - Yr[0]);
    setAge(Math.round(Math.max(3, Math.min(95, a))));
    setRatio(Math.round(Math.max(0.5, Math.min(1, rr)) * 100) / 100);
  };
  return (
    <Frame id="ratio-age" title="Fixed 0.70 versus the LLN across the lifespan" sub="GLI Global LLN of FEV1/FVC by age. Drag on the chart or use the sliders to place a patient." src={['ts-bowerman2023', 'ts-stanojevic2022', 'ts-singh2025']}>
      <div className="grid gap-2 sm:grid-cols-2">
        <Segmented label="Sex" value={sex} onChange={setSex} options={[{ v: 'M', l: 'Male' }, { v: 'F', l: 'Female' }]} />
        <Slider label="Adult height" value={h} min={145} max={200} step={1} unit=" cm" onChange={setH} />
        <Slider label="Patient age" value={age} min={3} max={95} step={1} unit=" y" onChange={setAge} />
        <Slider label="Patient FEV1/FVC" value={ratio} min={0.5} max={1} step={0.01} onChange={setRatio} />
      </div>
      <div className="mt-3 touch-none">
        <Plot w={W} h={H} x={X} y={Yr} xLabel="Age (years)" yLabel="FEV1/FVC" xTicks={[0, 20, 40, 60, 80, 100]} yTicks={[0.5, 0.6, 0.7, 0.8, 0.9, 1.0]} title="FEV1/FVC lower limit of normal versus age" pad={pad}>
          {(sx, sy) => {
            const over = curve.filter((c) => c.lln < 0.7);
            const under = curve.filter((c) => c.lln > 0.7);
            const poly = (pts: typeof curve) => pts.length < 2 ? '' : `M${sx(pts[0].a)},${sy(0.7)} ` + pts.map((c) => `L${sx(c.a).toFixed(1)},${sy(c.lln).toFixed(1)}`).join(' ') + ` L${sx(pts[pts.length - 1].a)},${sy(0.7)} Z`;
            return (
              <g>
                <path d={poly(under)} fill="hsl(0 75% 55% / .22)" />
                <path d={poly(over)} fill="hsl(40 85% 55% / .3)" />
                <line x1={sx(0)} x2={sx(100)} y1={sy(0.7)} y2={sy(0.7)} stroke="hsl(var(--foreground))" strokeDasharray="5 3" strokeWidth={1.5} />
                <text x={sx(99)} y={sy(0.7) - 4} fontSize={9} textAnchor="end" fill="currentColor">fixed 0.70</text>
                <path d={pathOf(curve.map((c) => [c.a, c.m]), sx, sy)} fill="none" stroke="hsl(200 70% 50%)" strokeDasharray="2 3" strokeWidth={1.5} />
                <path d={pathOf(curve.map((c) => [c.a, c.lln]), sx, sy)} fill="none" stroke="hsl(200 80% 45%)" strokeWidth={2.4} />
                <text x={sx(8)} y={sy(0.97)} fontSize={9} fill="hsl(200 70% 45%)">predicted (dotted), LLN (solid)</text>
                {under.length > 2 && <text x={sx(under[Math.floor(under.length / 2)].a)} y={sy(0.735)} fontSize={8.5} textAnchor="middle" fill="hsl(0 70% 45%)">missed by 0.70</text>}
                {over.length > 2 && <text x={sx(over[Math.floor(over.length / 2)].a)} y={sy(0.675)} fontSize={8.5} textAnchor="middle" fill="hsl(30 80% 38%)">over-called by 0.70</text>}
                {cross && <line x1={sx(cross)} x2={sx(cross)} y1={sy(0.5)} y2={sy(0.7)} stroke="currentColor" strokeOpacity={0.4} className="text-muted-foreground" />}
                <circle cx={sx(age)} cy={sy(ratio)} r={7} fill={`hsl(${verdict.tone === 'ok' ? 150 : verdict.tone === 'warn' ? 40 : 0} 75% 50%)`} stroke="hsl(var(--background))" strokeWidth={2} />
                <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} fill="transparent" onPointerDown={fromPointer} onPointerMove={fromPointer} style={{ cursor: 'crosshair' }} />
              </g>
            );
          }}
        </Plot>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <Stat label={`LLN at ${age} y`} value={f2(llnAt)} />
        <Stat label="Patient z" value={f2(zAt)} />
        <Stat label="LLN crosses 0.70 at" value={cross ? `≈${cross} y` : '–'} />
      </div>
      <div className="mt-2"><Verdict tone={verdict.tone} title={verdict.title}>{verdict.body}</Verdict></div>
      <p className="mt-2 text-xs text-muted-foreground">Below age 18 the curve uses a straight-line growth path from 95 cm at 3 y to the adult height at 18 y, for illustration. ERS/ATS 2022 discourages the fixed ratio; GOLD still uses post-bronchodilator FEV1/FVC &lt;0.70 to confirm COPD.</p>
    </Frame>
  );
}

/* ───────────────────────── 6. Bronchodilator response, three rules */

type BdrPreset = 'tall' | 'small' | 'child' | 'copd';
const BDR_PRESETS: Record<BdrPreset, { l: string; sex: T.Sex; age: number; h: number; pre1: number; post1: number; preC: number; postC: number }> = {
  tall: { l: 'Tall man 30 y', sex: 'M', age: 30, h: 190, pre1: 2.8, post1: 3.15, preC: 4.9, postC: 5.0 },
  small: { l: 'Small woman 75 y', sex: 'F', age: 75, h: 150, pre1: 0.9, post1: 1.1, preC: 1.75, postC: 1.85 },
  child: { l: 'Girl 9 y', sex: 'F', age: 9, h: 132, pre1: 1.25, post1: 1.45, preC: 1.8, postC: 1.85 },
  copd: { l: 'COPD 66 y', sex: 'M', age: 66, h: 172, pre1: 1.4, post1: 1.55, preC: 3.0, postC: 3.35 },
};

function BdrCalc() {
  const [sex, setSex] = useState<T.Sex>('M');
  const [age, setAge] = useState(30);
  const [h, setH] = useState(190);
  const [pre1, setPre1] = useState(2.8);
  const [post1, setPost1] = useState(3.15);
  const [preC, setPreC] = useState(4.9);
  const [postC, setPostC] = useState(5.0);
  const p1 = T.gliLMS('FEV1', sex, age, h);
  const pC = T.gliLMS('FVC', sex, age, h);
  const pred1 = p1?.M ?? NaN, predC = pC?.M ?? NaN;
  const child = age >= 6 && age < 12;
  const r = T.bdr(pre1, post1, preC, postC, pred1, predC, child);
  const load = (k: BdrPreset) => { const p = BDR_PRESETS[k]; setSex(p.sex); setAge(p.age); setH(p.h); setPre1(p.pre1); setPost1(p.post1); setPreC(p.preC); setPostC(p.postC); };
  const reasons: string[] = [];
  if (r.ats2022.positive !== r.ats2005.positive) {
    if (r.ats2022.positive) reasons.push(`The change is large for this person's predicted value (${f2(r.ats2022.fev1, 1)}% of predicted FEV1, ${f2(r.ats2022.fvc, 1)}% of predicted FVC) but ${Math.max(r.dFev1, r.dFvc) <= 0.2 ? 'does not exceed 200 mL in absolute terms' : 'is under 12% of the baseline'}. Small or older people with low predicted volumes are missed by the old rule.`);
    else reasons.push(`The change passes 12% and 200 mL from a low baseline but is ≤10% of a large predicted value. Tall people and those with very low baseline values are over-called by the old rule.`);
  }
  if (child) reasons.push('GINA judges children 6–11 y on the FEV1 rise as a share of predicted (≥12%), a different threshold from ERS/ATS 2022 (>10%).');
  const fmax = Math.max(1, ...[pre1, post1, preC, postC, pred1, predC].filter(Number.isFinite)) * 1.1;
  const bars: { l: string; pre: number; post: number; pred: number; need22: number; need05: number }[] = [
    { l: 'FEV1', pre: pre1, post: post1, pred: pred1, need22: pre1 + 0.1 * pred1, need05: Math.max(pre1 * 1.12, pre1 + 0.2) },
    { l: 'FVC', pre: preC, post: postC, pred: predC, need22: preC + 0.1 * predC, need05: Math.max(preC * 1.12, preC + 0.2) },
  ];
  const tone = (b: boolean): Tone => (b ? 'ok' : 'info');
  return (
    <Frame id="bdr-calc" title="Bronchodilator response: three rules side by side" sub="ERS/ATS 2022 (change >10% of predicted) against the 2005 rule (≥12% and >200 mL) and GINA." src={['ts-stanojevic2022', 'ts-gina2026', 'ts-graham2019']}>
      <Chips label="Patients" items={(Object.keys(BDR_PRESETS) as BdrPreset[]).map((k) => ({ v: k, l: BDR_PRESETS[k].l }))} onPick={load} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Segmented label="Sex" value={sex} onChange={setSex} options={[{ v: 'M', l: 'Male' }, { v: 'F', l: 'Female' }]} />
        <Slider label="Age" value={age} min={6} max={90} step={1} unit=" y" onChange={setAge} />
        <Slider label="Height" value={h} min={110} max={205} step={1} unit=" cm" onChange={setH} />
        <Slider label="Pre FEV1" value={pre1} min={0.3} max={6} step={0.05} unit=" L" onChange={setPre1} />
        <Slider label="Post FEV1" value={post1} min={0.3} max={6.5} step={0.05} unit=" L" onChange={setPost1} />
        <div className="hidden sm:block" />
        <Slider label="Pre FVC" value={preC} min={0.4} max={7} step={0.05} unit=" L" onChange={setPreC} />
        <Slider label="Post FVC" value={postC} min={0.4} max={7.5} step={0.05} unit=" L" onChange={setPostC} />
      </div>
      <svg viewBox="0 0 360 170" className="mt-3 h-auto w-full" role="img" aria-label={`Pre and post bronchodilator bars. FEV1 ${f2(pre1)} to ${f2(post1)} L, FVC ${f2(preC)} to ${f2(postC)} L.`}>
        {bars.map((b, i) => {
          const x0 = 20 + i * 175, sy = (v: number) => 140 - (Math.max(0, v) / fmax) * 120;
          return (
            <g key={b.l}>
              <text x={x0 + 70} y={162} textAnchor="middle" fontSize={11} fontWeight={600} fill="hsl(var(--foreground))">{b.l} (pred {f2(b.pred)} L)</text>
              <rect x={x0 + 10} y={sy(b.pre)} width={50} height={140 - sy(b.pre)} rx={4} fill="hsl(210 15% 55% / .5)" />
              <rect x={x0 + 80} y={sy(b.post)} width={50} height={140 - sy(b.post)} rx={4} fill="hsl(200 75% 50% / .7)" />
              <text x={x0 + 35} y={sy(b.pre) - 3} textAnchor="middle" fontSize={9} fill="currentColor">pre {f2(b.pre)}</text>
              <text x={x0 + 105} y={sy(b.post) - 3} textAnchor="middle" fontSize={9} fill="currentColor">post {f2(b.post)}</text>
              {Number.isFinite(b.need22) && <><line x1={x0 + 74} x2={x0 + 136} y1={sy(b.need22)} y2={sy(b.need22)} stroke="hsl(150 70% 40%)" strokeWidth={2} /><text x={x0 + 138} y={sy(b.need22) + 3} fontSize={8} fill="hsl(150 70% 35%)">2022</text></>}
              <line x1={x0 + 74} x2={x0 + 136} y1={sy(b.need05)} y2={sy(b.need05)} stroke="hsl(30 85% 50%)" strokeWidth={2} strokeDasharray="4 2" />
              <text x={x0 + 138} y={sy(b.need05) + 11} fontSize={8} fill="hsl(30 85% 40%)">2005</text>
            </g>
          );
        })}
      </svg>
      <p className="text-xs text-muted-foreground">Lines on the post bars show the post-bronchodilator value each rule needs. Predicted values from GLI Global for the age, sex and height entered.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3" aria-live="polite">
        <Verdict tone={tone(r.ats2022.positive)} title={`ERS/ATS 2022: ${r.ats2022.positive ? 'positive' : 'negative'}`}>FEV1 change {f2(r.ats2022.fev1, 1)}% of predicted; FVC {f2(r.ats2022.fvc, 1)}%. Positive if either exceeds 10%.</Verdict>
        <Verdict tone={tone(r.ats2005.positive)} title={`2005 rule: ${r.ats2005.positive ? 'positive' : 'negative'}`}>FEV1 {r.dFev1 >= 0 ? '+' : ''}{(r.dFev1 * 1000).toFixed(0)} mL ({f2(r.relFev1, 1)}%); FVC {r.dFvc >= 0 ? '+' : ''}{(r.dFvc * 1000).toFixed(0)} mL ({f2(r.relFvc, 1)}%). Needs ≥12% and &gt;200 mL in either.</Verdict>
        <Verdict tone={tone(r.gina.positive)} title={`GINA 2026: ${r.gina.positive ? 'positive' : 'negative'}`}>{r.gina.rule}. Used as evidence of variable airflow limitation for asthma.</Verdict>
      </div>
      {reasons.length > 0 && <div className="mt-2"><Verdict tone="warn" title="Why the rules disagree">{reasons.join(' ')}</Verdict></div>}
    </Frame>
  );
}

/* ───────────────────────── 7. DLCO / VA / KCO pattern map */

type DlPreset = 'ild' | 'emph' | 'pah' | 'anaemia' | 'nmd' | 'pneum' | 'obese' | 'dah';
const DL_PRESETS: Record<DlPreset, { l: string; z: [number, number, number]; pct: [number, number, number] }> = {
  ild: { l: 'ILD', z: [-3.4, -2.6, -1.2], pct: [48, 68, 72] },
  emph: { l: 'Emphysema', z: [-3.1, -1.8, -2.8], pct: [45, 82, 55] },
  pah: { l: 'PAH', z: [-2.7, 0.1, -2.6], pct: [55, 98, 56] },
  anaemia: { l: 'Anaemia', z: [-2.0, 0.2, -1.9], pct: [66, 100, 66] },
  nmd: { l: 'Neuromuscular', z: [-1.9, -3.2, 2.1], pct: [70, 55, 128] },
  pneum: { l: 'Pneumonectomy', z: [-2.6, -3.6, 1.8], pct: [58, 50, 116] },
  obese: { l: 'Obesity', z: [0.4, -1.0, 1.9], pct: [104, 84, 124] },
  dah: { l: 'Alveolar haemorrhage', z: [2.2, -0.4, 2.6], pct: [138, 95, 145] },
};

function DlcoInterp() {
  const [mode, setMode] = useState<'z' | 'pct'>('z');
  const [dl, setDl] = useState(-3.4);
  const [va, setVa] = useState(-2.6);
  const [kco, setKco] = useState(-1.2);
  const load = (k: DlPreset, md = mode) => { const s = md === 'z' ? DL_PRESETS[k].z : DL_PRESETS[k].pct; setDl(s[0]); setVa(s[1]); setKco(s[2]); };
  const switchMode = (md: 'z' | 'pct') => { setMode(md); load('ild', md); };
  const res = T.dlcoPattern(T.classOf(dl, mode), T.classOf(va, mode), T.classOf(kco, mode));
  const zr = mode === 'z';
  const X: [number, number] = zr ? [-5, 3] : [30, 140], Y: [number, number] = zr ? [-5, 4] : [30, 170];
  const lo = zr ? T.Z_LLN : 80, hi = zr ? -T.Z_LLN : 120;
  const inconsistent = !zr && Math.abs(dl - (va * kco) / 100) > 15;
  const regions: { x: [number, number]; y: [number, number]; hue: number; l: string }[] = [
    { x: [X[0], lo], y: [Y[0], hi], hue: 330, l: 'Parenchymal loss' },
    { x: [X[0], lo], y: [hi, Y[1]], hue: 280, l: 'Small lung, healthy units' },
    { x: [lo, X[1]], y: [Y[0], lo], hue: 0, l: 'Vascular / anaemia' },
    { x: [lo, X[1]], y: [lo, hi], hue: 150, l: 'Normal' },
    { x: [lo, X[1]], y: [hi, Y[1]], hue: 200, l: 'High blood volume' },
  ];
  const cl = (v: number, r: [number, number]) => Math.max(r[0], Math.min(r[1], v));
  return (
    <Frame id="dlco-interp" title="DLCO, VA and KCO: pattern map" sub="DLCO = VA × KCO. The same DLCO can come from very different VA and KCO combinations." src={['ts-stanojevic2022', 'ts-hughes2012', 'ts-saydain2004']}>
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label="Units" value={mode} onChange={switchMode} options={[{ v: 'z', l: 'z-score' }, { v: 'pct', l: '% predicted' }]} />
        <Chips label="Patients" items={(Object.keys(DL_PRESETS) as DlPreset[]).map((k) => ({ v: k, l: DL_PRESETS[k].l }))} onPick={(k) => load(k)} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Slider label={`DLCO ${zr ? 'z' : '%'}`} value={dl} min={zr ? -6 : 20} max={zr ? 4 : 170} step={zr ? 0.1 : 1} onChange={setDl} />
        <Slider label={`VA ${zr ? 'z' : '%'}`} value={va} min={X[0]} max={X[1]} step={zr ? 0.1 : 1} onChange={setVa} />
        <Slider label={`KCO ${zr ? 'z' : '%'}`} value={kco} min={Y[0]} max={Y[1]} step={zr ? 0.1 : 1} onChange={setKco} />
      </div>
      <div className="mt-3">
        <Plot w={360} h={260} x={X} y={Y} xLabel={`VA (${zr ? 'z' : '% predicted'})`} yLabel={`KCO (${zr ? 'z' : '% predicted'})`} xTicks={zr ? [-5, -3, -1.645, 0, 1.645, 3] : [40, 60, 80, 100, 120, 140]} yTicks={zr ? [-4, -2, 0, 2, 4] : [40, 80, 120, 160]} title="VA against KCO">
          {(sx, sy) => (
            <g>
              {regions.map((g) => (
                <g key={g.l}>
                  <rect x={sx(g.x[0])} y={sy(g.y[1])} width={sx(g.x[1]) - sx(g.x[0])} height={sy(g.y[0]) - sy(g.y[1])} fill={`hsl(${g.hue} 70% 50% / .14)`} />
                  <text x={(sx(g.x[0]) + sx(g.x[1])) / 2} y={(sy(g.y[0]) + sy(g.y[1])) / 2} fontSize={8.5} textAnchor="middle" fill={`hsl(${g.hue} 60% 38%)`} className="dark:opacity-90">{g.l}</text>
                </g>
              ))}
              {!zr && <path d={pathOf(Array.from({ length: 50 }, (_, i) => { const x = 50 + i * 1.8; return [x, Math.min(Y[1], 8000 / x)] as [number, number]; }), sx, sy)} fill="none" stroke="hsl(var(--foreground))" strokeDasharray="4 3" strokeOpacity={0.6} />}
              {!zr && <text x={sx(52)} y={sy(158)} fontSize={8} fill="currentColor" className="text-muted-foreground">DLCO 80% line (VA × KCO)</text>}
              <circle cx={sx(cl(va, X))} cy={sy(cl(kco, Y))} r={7} fill="hsl(var(--foreground))" />
              <circle cx={sx(cl(va, X))} cy={sy(cl(kco, Y))} r={4} fill={`hsl(${res.pattern === 'normal' ? 150 : res.pattern === 'high' ? 200 : 0} 75% 55%)`} />
            </g>
          )}
        </Plot>
      </div>
      <div className="mt-2 space-y-2" aria-live="polite">
        <Verdict tone={res.pattern === 'normal' ? 'ok' : res.pattern === 'high' || res.pattern === 'normalLowVolume' ? 'info' : 'warn'} title={res.title}>
          {res.why}
          <ul className="mt-1 list-disc pl-4">{res.diseases.map((d) => <li key={d}>{d}</li>)}</ul>
        </Verdict>
        {inconsistent && <Verdict tone="warn" title="Numbers do not fit together">DLCO % should be close to VA % × KCO % / 100 ({f2((va * kco) / 100, 0)}%). Check the entries.</Verdict>}
        {!zr && <p className="text-xs text-muted-foreground">% predicted mode uses conventional 80% and 120% bands for teaching; the LLN in % predicted varies with age, so z-scores are preferred.</p>}
      </div>
    </Frame>
  );
}

/* ───────────────────────── 8. Haemoglobin adjustment */

type HbPreset = 'anaemia' | 'poly' | 'child';
const HB_PRESETS: Record<HbPreset, { l: string; sex: T.Sex; age: number; hb: number; meas: number; pred: number }> = {
  anaemia: { l: 'Woman, Hb 8.5', sex: 'F', age: 52, hb: 8.5, meas: 15.5, pred: 22 },
  poly: { l: 'Man, Hb 19', sex: 'M', age: 60, hb: 19, meas: 36, pred: 30 },
  child: { l: 'Boy 10 y, Hb 10.5', sex: 'M', age: 10, hb: 10.5, meas: 13, pred: 17 },
};

function DlcoHb() {
  const [sex, setSex] = useState<T.Sex>('F');
  const [age, setAge] = useState(52);
  const [hb, setHb] = useState(8.5);
  const [meas, setMeas] = useState(15.5);
  const [pred, setPred] = useState(22);
  const load = (k: HbPreset) => { const p = HB_PRESETS[k]; setSex(p.sex); setAge(p.age); setHb(p.hb); setMeas(p.meas); setPred(p.pred); };
  const fac = T.hbFactor(hb, sex, age);
  const adjPred = pred * fac;
  const raw = (100 * meas) / pred, adj = (100 * meas) / adjPred;
  const ref = T.hbRef(sex, age);
  const k = sex === 'M' && age >= 15 ? 10.22 : 9.38;
  const curve = (kk: number) => Array.from({ length: 61 }, (_, i) => { const x = 5 + i * 0.25; return [x, (1.7 * x) / (kk + x)] as [number, number]; });
  return (
    <Frame id="dlco-hb" title="Haemoglobin adjustment of DLCO" sub="ERS/ATS 2017: adjust the predicted value for the measured Hb, then compare." src={['ts-graham2017', 'ts-stanojevic2022']}>
      <Chips label="Patients" items={(Object.keys(HB_PRESETS) as HbPreset[]).map((x) => ({ v: x, l: HB_PRESETS[x].l }))} onPick={load} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Segmented label="Sex" value={sex} onChange={setSex} options={[{ v: 'M', l: 'Male' }, { v: 'F', l: 'Female' }]} />
        <Slider label="Age" value={age} min={5} max={90} step={1} unit=" y" onChange={setAge} />
        <Slider label="Haemoglobin" value={hb} min={5} max={20} step={0.1} unit=" g/dL" onChange={setHb} />
        <Slider label="Measured DLCO" value={meas} min={3} max={45} step={0.5} unit=" mL/min/mmHg" onChange={setMeas} />
        <Slider label="Predicted DLCO (Hb-unadjusted)" value={pred} min={5} max={45} step={0.5} unit=" mL/min/mmHg" onChange={setPred} />
      </div>
      <div className="mt-3 grid min-w-0 gap-3 md:grid-cols-2">
        <Plot w={340} h={210} x={[5, 20]} y={[0.5, 1.2]} xLabel="Hb (g/dL)" yLabel="Factor on predicted" xTicks={[5, 8, 11, 14, 17, 20]} yTicks={[0.6, 0.8, 1.0, 1.2]} title="Haemoglobin adjustment factor">
          {(sx, sy) => (
            <g>
              <line x1={sx(5)} x2={sx(20)} y1={sy(1)} y2={sy(1)} stroke="currentColor" strokeOpacity={0.4} className="text-muted-foreground" />
              <path d={pathOf(curve(10.22), sx, sy)} fill="none" stroke="hsl(210 75% 50%)" strokeWidth={k === 10.22 ? 2.6 : 1.2} strokeOpacity={k === 10.22 ? 1 : 0.5} />
              <path d={pathOf(curve(9.38), sx, sy)} fill="none" stroke="hsl(330 70% 55%)" strokeWidth={k === 9.38 ? 2.6 : 1.2} strokeOpacity={k === 9.38 ? 1 : 0.5} />
              <text x={sx(16.5)} y={sy(1.13)} fontSize={8.5} fill="hsl(210 75% 45%)">males ≥15 y (k 10.22)</text>
              <text x={sx(16.5)} y={sy(1.17) - 8} fontSize={8.5} fill="hsl(330 70% 50%)">females, children &lt;15 y (k 9.38)</text>
              <line x1={sx(ref)} x2={sx(ref)} y1={sy(0.5)} y2={sy(1)} stroke="currentColor" strokeDasharray="3 3" className="text-muted-foreground" />
              <text x={sx(ref) + 2} y={sy(0.55)} fontSize={8.5} fill="currentColor">ref {ref}</text>
              {Number.isFinite(fac) && <circle cx={sx(hb)} cy={sy(Math.max(0.5, Math.min(1.2, fac)))} r={6} fill="hsl(var(--foreground))" />}
            </g>
          )}
        </Plot>
        <div className="space-y-2" aria-live="polite">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Factor 1.7·Hb/(k+Hb)" value={f2(fac, 3)} />
            <Stat label="Adjusted predicted" value={f2(adjPred, 1)} />
            <Stat label="% pred, unadjusted" value={`${f2(raw, 0)}%`} />
            <Stat label="% pred, Hb-adjusted" value={`${f2(adj, 0)}%`} />
          </div>
          <Verdict tone={Math.abs(adj - raw) >= 5 ? 'warn' : 'info'} title={hb < ref ? 'Anaemia lowers the expected DLCO' : hb > ref ? 'High Hb raises the expected DLCO' : 'Hb at reference: no change'}>
            With Hb {f2(hb, 1)} g/dL the expected DLCO is {f2(fac * 100, 0)}% of the standard prediction, so the result moves from {f2(raw, 0)}% to {f2(adj, 0)}% predicted. Reference Hb for this person: {ref} g/dL ({sex === 'M' && age >= 15 ? 'males ≥15 y' : 'females and children <15 y'}).
          </Verdict>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">The 2017 standard adjusts the predicted value, not the measured one; the GLI 2017 TLCO equations are not Hb-corrected. 1 mL/min/mmHg = 0.335 mmol/min/kPa.</p>
    </Frame>
  );
}

/* ───────────────────────── 9. Sorter */

function PftSorter() {
  return (
    <Sorter
      id="pft-sorter"
      title="Sort the disease by its PFT pattern"
      sub="Classic, typical patterns. Real patients can straddle buckets."
      src={['ts-stanojevic2022', 'ts-hughes2012', 'ts-saydain2004']}
      buckets={[
        { id: 'obs', label: 'Obstruction', hue: 25, hint: 'FEV1/FVC < LLN' },
        { id: 'rint', label: 'Restriction, intrinsic', hue: 330, hint: 'TLC low, KCO low or normal' },
        { id: 'rext', label: 'Restriction, extrinsic', hue: 280, hint: 'TLC low, KCO high' },
        { id: 'dl', label: 'Isolated low DLCO', hue: 0, hint: 'Normal spirometry and volumes' },
        { id: 'norm', label: 'Normal', hue: 150, hint: 'Between episodes or no lung effect' },
      ]}
      items={[
        { text: 'COPD with emphysema', bucket: 'obs', why: 'Low FEV1/FVC, raised RV and TLC, low DLCO and KCO from lost alveolar-capillary surface.' },
        { text: 'Idiopathic pulmonary fibrosis', bucket: 'rint', why: 'TLC below the LLN with a normal or high ratio; DLCO falls early, VA low with low or normal KCO.' },
        { text: 'Amyotrophic lateral sclerosis', bucket: 'rext', why: 'Weak muscles cannot expand normal lungs: low TLC and VA, high KCO. Low MIP/MEP and a supine VC fall add weight.' },
        { text: 'Idiopathic pulmonary arterial hypertension', bucket: 'dl', why: 'Spirometry and volumes are often normal; DLCO and KCO fall with the lost capillary bed.' },
        { text: 'Cystic fibrosis', bucket: 'obs', why: 'Bronchiectatic airway disease: obstruction with air trapping (high RV/TLC).' },
        { text: 'Severe kyphoscoliosis', bucket: 'rext', why: 'Chest wall restriction: low TLC, preserved or high KCO.' },
        { text: 'Vocal cord dysfunction, between episodes', bucket: 'norm', why: 'Baseline spirometry is usually normal; a flattened inspiratory loop appears only during episodes.' },
        { text: 'Asbestosis', bucket: 'rint', why: 'Fibrosing parenchymal disease: low TLC and low DLCO.' },
        { text: 'Bronchiolitis obliterans after transplant', bucket: 'obs', why: 'Fixed small-airway obstruction: falling FEV1 with low FEV1/FVC.' },
        { text: 'Chronic thromboembolic pulmonary hypertension', bucket: 'dl', why: 'Vascular obstruction with normal mechanics: isolated low DLCO; V/Q scan is the screening test.' },
        { text: 'Severe obesity (BMI 45 kg/m²)', bucket: 'rext', why: 'TLC falls once BMI exceeds 40 kg/m²; ERV and FRC fall first; DLCO normal or high.' },
        { text: 'Iron deficiency anaemia (Hb 8 g/dL)', bucket: 'dl', why: 'Less haemoglobin to bind CO: DLCO falls with normal VA. Adjust the predicted DLCO for Hb.' },
        { text: 'Well-controlled asthma', bucket: 'norm', why: 'Spirometry can be normal between attacks; normal spirometry does not exclude asthma. DLCO is normal or high.' },
      ]}
    />
  );
}

export const TOOLS_TESTS: Record<string, () => ReactElement> = {
  'gli-calc': () => <GliCalc />,
  'lung-volumes': () => <LungVolumes />,
  'spiro-maneuver': () => <SpiroManeuver />,
  'pft-interpreter': () => <PftInterpreter />,
  'ratio-age': () => <RatioAge />,
  'bdr-calc': () => <BdrCalc />,
  'dlco-interp': () => <DlcoInterp />,
  'dlco-hb': () => <DlcoHb />,
  'pft-sorter': () => <PftSorter />,
};
