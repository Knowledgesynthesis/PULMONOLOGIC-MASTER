/* eslint-disable react-refresh/only-export-components -- this module exports a tool registry object, as the shared brief requires */
import { useMemo, useState, type ReactElement } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { Plot } from '@/components/ui/Plot';
import { Slider, Segmented, Toggle, Verdict, type Tone } from '@/components/ui/Controls';
import { Button } from '@/components/ui/Button';
import { Cite } from '@/components/ui/Cite';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  simulateVent, flowForTi, peakPlat, autoPeepCalc, rankFixes, pbw, westley, croupDoses, mapi, postTest,
  type VentSettings, type FlowPattern, type Sex, type WestleyItems,
} from '@/lib/clinical/vent';
import { Frame, Stat } from './Frame';
import { Sorter } from './Kit';

const P_COL = 'hsl(40 85% 48%)';
const Q_COL = 'hsl(200 75% 48%)';
const V_COL = 'hsl(150 60% 40%)';
const RED = 'hsl(0 75% 52%)';
const f1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const f0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toString() : '–');
const niceMax = (v: number, step: number) => Math.max(step, Math.ceil((v + 1e-9) / step) * step);
const ticks = (lo: number, hi: number, step: number) => { const out: number[] = []; for (let v = lo; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100); return out; };

/* ═════════════ 1. Ventilator waveform simulator */
const PRESETS: { id: string; label: string; s: VentSettings; note: string }[] = [
  { id: 'normal', label: 'Normal lungs', s: { rr: 14, vt: 500, flow: 60, peep: 5, r: 10, c: 60, pattern: 'square' }, note: 'R 10 cmH2O/L/s, C 60 mL/cmH2O, τ 0.6 s. Expiratory flow reaches zero long before the next breath.' },
  { id: 'asthma-bad', label: 'Asthma: bad settings', s: { rr: 24, vt: 700, flow: 40, peep: 5, r: 35, c: 50, pattern: 'square' }, note: 'Normocapnia chased with RR 24, Vt 700 mL and slow flow. τ 1.75 s, Te only 1.45 s: the lung never empties, breaths stack, plateau near 30.' },
  { id: 'asthma-good', label: 'Asthma: good settings', s: { rr: 10, vt: 450, flow: 70, peep: 5, r: 35, c: 50, pattern: 'square' }, note: 'Controlled hypoventilation: RR 10, Vt 6-7 mL/kg PBW, fast flow. Te 5.6 s ≈ 3.2 τ. Peak stays high (flow × resistance) but plateau and auto-PEEP fall.' },
  { id: 'copd', label: 'COPD', s: { rr: 18, vt: 500, flow: 50, peep: 5, r: 25, c: 80, pattern: 'square' }, note: 'High compliance plus high resistance gives a long τ (2 s). Real COPD exhalation slows further at low volume, so this model underestimates trapping.' },
  { id: 'ards', label: 'ARDS (contrast)', s: { rr: 28, vt: 420, flow: 60, peep: 12, r: 12, c: 25, pattern: 'square' }, note: 'Stiff lung, short τ (0.3 s): exhalation is quick despite RR 28. The problem is plateau and driving pressure, not trapping.' },
];

function VentWaveforms() {
  const [s, setS] = useState<VentSettings>(PRESETS[1].s);
  const [preset, setPreset] = useState('asthma-bad');
  const [setBy, setSetBy] = useState<'flow' | 'ti'>('flow');
  const [tiSet, setTiSet] = useState(1.0);
  const [view, setView] = useState<'steady' | 'build'>('steady');
  const [holdI, setHoldI] = useState(false);
  const [holdE, setHoldE] = useState(false);
  const upd = (k: keyof VentSettings, v: number | FlowPattern) => { setS((o) => ({ ...o, [k]: v })); setPreset(''); };
  const effFlow = setBy === 'ti' ? flowForTi(s.vt, tiSet, s.pattern) : s.flow;
  const res = useMemo(() => simulateVent({ ...s, flow: effFlow }, { view, holdInsp: holdI, holdExp: holdE, firstBreaths: 6 }), [s, effFlow, view, holdI, holdE]);
  const pts = res.pts;
  const tMax = pts.length ? pts[pts.length - 1].t : 1;
  const xStep = tMax > 12 ? 2 : 1;
  const xT = ticks(0, Math.floor(tMax), xStep);
  const pMax = niceMax(Math.max(...pts.map((p) => p.p), res.peak) + 3, 10);
  const qAbs = niceMax(Math.max(...pts.map((p) => Math.abs(p.q)), 20), 20);
  const vMax = niceMax(Math.max(...pts.map((p) => p.v)) * 1.08, 200);
  const W = 360;
  const H = 130;
  const pad = { l: 44, r: 12, t: 10, b: 26 };
  // where expiratory flow is still below zero when the next breath starts
  const stacks: { t: number; q: number }[] = [];
  for (let i = 1; i < pts.length; i++) if (pts[i - 1].q < -2 && pts[i].q > 0) stacks.push({ t: pts[i - 1].t, q: pts[i - 1].q });
  const tone: Tone = res.plateau > 30 ? 'stop' : res.tooShortTe ? 'warn' : 'ok';
  const pr = PRESETS.find((p) => p.id === preset);
  const holdEnd = pts.length ? pts[pts.length - 1] : null;
  const pressureSeries = pts.map((p) => [p.t, p.p] as [number, number]);
  const flowSeries = pts.map((p) => [p.t, p.q] as [number, number]);
  const volSeries = pts.map((p) => [p.t, p.v] as [number, number]);
  const stairsMax = niceMax(Math.max(...res.stairs, 1) * 1.1, 2);
  return (
    <Frame id="vent-waveforms" title="Ventilator waveform simulator" sub="Volume control, passive single-compartment lung. Paw = PEEP + V/C + R × flow; exhalation empties exponentially with τ = R × C." src={['vt-walter2018', 'vt-depta2025', 'vt-tuxen1987', 'vt-williams1992']}>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Preset patients">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => { setS(p.s); setPreset(p.id); setSetBy('flow'); setHoldI(false); setHoldE(false); }}
            className={cn('rounded-full border px-3 py-1 text-xs font-medium transition', preset === p.id ? 'border-primary bg-primary/10' : 'hover:bg-muted')} aria-pressed={preset === p.id}>{p.label}</button>
        ))}
      </div>
      {pr && <p className="mb-2 text-xs text-muted-foreground">{pr.note}</p>}
      <div className="grid min-w-0 gap-1">
        <Plot w={W} h={H} x={[0, tMax]} y={[0, pMax]} yTicks={ticks(0, pMax, pMax > 40 ? 20 : 10)} xTicks={xT} yLabel="Paw cmH2O" pad={pad} title="Airway pressure against time">
          {(sx, sy) => (
            <g>
              <line x1={sx(0)} x2={sx(tMax)} y1={sy(res.plateau)} y2={sy(res.plateau)} stroke={P_COL} strokeDasharray="4 3" strokeOpacity={0.7} />
              <text x={sx(tMax) - 2} y={sy(res.plateau) - 3} textAnchor="end" fontSize={9} fill={P_COL}>Pplat {f1(res.plateau)}</text>
              <line x1={sx(0)} x2={sx(tMax)} y1={sy(s.peep)} y2={sy(s.peep)} stroke="currentColor" className="text-muted-foreground" strokeDasharray="2 3" />
              <text x={sx(0) + 3} y={sy(s.peep) - 3} fontSize={9} fill="currentColor" className="text-muted-foreground">set PEEP {s.peep}</text>
              {res.autoPeep > 0.5 && (
                <g>
                  <line x1={sx(0)} x2={sx(tMax)} y1={sy(res.totalPeep)} y2={sy(res.totalPeep)} stroke={RED} strokeDasharray="4 3" strokeOpacity={0.8} />
                  <text x={sx(tMax * 0.5)} y={sy(res.totalPeep) - 3} fontSize={9} fill={RED} textAnchor="middle">total PEEP {f1(res.totalPeep)} (auto-PEEP {f1(res.autoPeep)})</text>
                </g>
              )}
              <path d={pathOf(pressureSeries, sx, sy)} fill="none" stroke={P_COL} strokeWidth={1.8} />
              <text x={sx(res.ti) + 3} y={sy(Math.min(pMax, res.peak)) + 3} fontSize={9} fill={P_COL}>Ppeak {f1(res.peak)}</text>
              {holdE && holdEnd && <circle cx={sx(holdEnd.t)} cy={sy(holdEnd.p)} r={3} fill={RED} />}
            </g>
          )}
        </Plot>
        <Plot w={W} h={H} x={[0, tMax]} y={[-qAbs, qAbs]} yTicks={[-qAbs, -qAbs / 2, 0, qAbs / 2, qAbs]} xTicks={xT} yLabel="Flow L/min" pad={pad} title="Flow against time">
          {(sx, sy) => (
            <g>
              <line x1={sx(0)} x2={sx(tMax)} y1={sy(0)} y2={sy(0)} stroke="currentColor" className="text-muted-foreground" strokeOpacity={0.8} />
              <path d={pathOf(flowSeries, sx, sy)} fill="none" stroke={Q_COL} strokeWidth={1.8} />
              {stacks.map((k, i) => (
                <g key={i}>
                  <line x1={sx(k.t)} x2={sx(k.t)} y1={sy(k.q)} y2={sy(0)} stroke={RED} strokeWidth={2} />
                  <circle cx={sx(k.t)} cy={sy(k.q)} r={3} fill={RED} />
                </g>
              ))}
              {stacks.length > 0 && <text x={sx(stacks[0].t) + 4} y={sy(stacks[0].q) + 12} fontSize={9} fill={RED}>flow not back to 0 → next breath stacks</text>}
            </g>
          )}
        </Plot>
        <Plot w={W} h={H} x={[0, tMax]} y={[0, vMax]} yTicks={ticks(0, vMax, vMax > 1000 ? 500 : 200)} xTicks={xT} xLabel="Time (s)" yLabel="Volume mL" pad={pad} title="Lung volume above the relaxed volume at set PEEP">
          {(sx, sy) => (
            <g>
              {res.vtrap > 10 && view === 'steady' && (
                <g>
                  <rect x={sx(0)} y={sy(res.vtrap)} width={sx(tMax) - sx(0)} height={sy(0) - sy(res.vtrap)} fill={RED} fillOpacity={0.1} />
                  <text x={sx(tMax) - 2} y={sy(res.vtrap) + 10} fontSize={9} textAnchor="end" fill={RED}>trapped {f0(res.vtrap)} mL</text>
                </g>
              )}
              <path d={pathOf(volSeries, sx, sy)} fill="none" stroke={V_COL} strokeWidth={1.8} />
            </g>
          )}
        </Plot>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant={holdI ? 'primary' : 'outline'} aria-pressed={holdI} onClick={() => setHoldI(!holdI)}>End-inspiratory hold</Button>
        <Button variant={holdE ? 'primary' : 'outline'} aria-pressed={holdE} onClick={() => setHoldE(!holdE)}>End-expiratory hold</Button>
        <Segmented value={view} onChange={setView} options={[{ v: 'steady', l: 'Steady state' }, { v: 'build', l: 'From connection' }]} label="" />
      </div>
      {(holdI || holdE) && (
        <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
          {holdI && <>Inspiratory hold (last breath): flow stops, the resistive part vanishes and Paw falls from {f1(res.peak)} to Pplat {f1(res.plateau)} cmH2O. </>}
          {holdE && <>Expiratory hold: the circuit closes at end-expiration and Paw rises from set PEEP {s.peep} to total PEEP {f1(res.totalPeep)}: auto-PEEP = {f1(res.autoPeep)} cmH2O. Valid only with no patient effort.</>}
        </p>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
        <Stat label="Ppeak" value={`${f1(res.peak)}`} tone={P_COL} />
        <Stat label="Pplat" value={`${f1(res.plateau)}`} tone={res.plateau > 30 ? RED : undefined} />
        <Stat label="Auto-PEEP" value={`${f1(res.autoPeep)}`} tone={res.autoPeep >= 1 ? RED : undefined} />
        <Stat label="Te / τ" value={`${f1(res.teOverTau)}`} tone={res.tooShortTe ? RED : undefined} />
        <Stat label="Ti / Te (s)" value={`${res.ti.toFixed(2)} / ${res.te.toFixed(2)}`} />
        <Stat label="I:E" value={`1:${f1(res.ieE)}`} />
        <Stat label="τ = R × C" value={`${res.tau.toFixed(2)} s`} />
        <Stat label="Vei (Vt + trapped)" value={`${f0(res.vei)} mL`} tone={res.vei >= 1400 ? RED : undefined} />
      </div>

      <div className="mt-3">
        <Verdict tone={tone} title={res.plateau > 30 ? `Plateau ${f1(res.plateau)} cmH2O: above 30, dangerous hyperinflation` : res.tooShortTe ? `Te is only ${f1(res.teOverTau)} τ: exhalation incomplete, auto-PEEP ${f1(res.autoPeep)} cmH2O` : `Te is ${f1(res.teOverTau)} τ: the lung empties (≥95% of Vt leaves by 3 τ)`}>
          <ul className="list-disc space-y-0.5 pl-4">
            {res.tooShortTe && <li>Trapped volume {f0(res.vtrap)} mL sits in the lung at end-expiration and raises every pressure by {f1(res.autoPeep)} cmH2O. Fix by lengthening Te: lower RR first, then lower Vt, then faster inspiratory flow.</li>}
            {res.peak - res.plateau > 15 && <li>Peak − plateau = {f1(res.peak - res.plateau)} cmH2O = flow × resistance. A high peak with a plateau under 30 reflects airway resistance and inspiratory flow, not lung volume (Tuxen and Lane): accept it.</li>}
            {res.vei >= 1400 && <li>Vei {f0(res.vei)} mL ≥ 1.4 L: in Williams 1992, 11 of 17 asthmatics above this had hypotension or barotrauma vs 0 of 5 below.</li>}
            {res.plateau <= 30 && !res.tooShortTe && <li>Driving pressure (Pplat − total PEEP) {f1(res.drivingP)} cmH2O.</li>}
            <li>Minute ventilation {f1(res.minuteVent)} L/min. Inspiratory flow {f0(res.flowUsed)} L/min {s.pattern === 'decel' ? '(decelerating: peak flow at start, ramp to zero, longer Ti for the same Vt)' : '(square)'}.</li>
          </ul>
        </Verdict>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Slider label="Rate" value={s.rr} min={6} max={35} unit="/min" onChange={(v) => upd('rr', v)} />
        <Slider label="Tidal volume" value={s.vt} min={250} max={900} step={10} unit=" mL" onChange={(v) => upd('vt', v)} />
        <div className="sm:col-span-2 grid gap-2 sm:grid-cols-2">
          <Segmented label="Flow pattern" value={s.pattern} onChange={(v) => upd('pattern', v)} options={[{ v: 'square', l: 'Square' }, { v: 'decel', l: 'Decelerating' }]} />
          <Segmented label="Set inspiration by" value={setBy} onChange={(v) => { setSetBy(v); if (v === 'ti') setTiSet(Math.round(res.ti * 20) / 20); }} options={[{ v: 'flow', l: 'Peak flow' }, { v: 'ti', l: 'Ti' }]} />
        </div>
        {setBy === 'flow'
          ? <Slider label="Peak inspiratory flow" value={s.flow} min={20} max={120} step={5} unit=" L/min" onChange={(v) => upd('flow', v)} hint={res.flowUsed < s.flow - 0.5 ? 'Flow raised by the simulator: Ti capped at 80% of the cycle' : undefined} />
          : <Slider label="Inspiratory time" value={tiSet} min={0.3} max={2} step={0.05} unit=" s" onChange={(v) => { setTiSet(v); setPreset(''); }} hint={`Needs peak flow ${f0(res.flowUsed)} L/min`} />}
        <Slider label="Set PEEP" value={s.peep} min={0} max={15} unit=" cmH2O" onChange={(v) => upd('peep', v)} />
        <Slider label="Resistance R" value={s.r} min={5} max={50} unit=" cmH2O/L/s" onChange={(v) => upd('r', v)} hint="Normal < 15 with a normal tube" />
        <Slider label="Compliance C" value={s.c} min={15} max={100} step={5} unit=" mL/cmH2O" onChange={(v) => upd('c', v)} hint="Normal 60-80 when ventilated" />
      </div>

      <div className="mt-4">
        <div className="mb-1 text-sm font-medium">Breath stacking from connection: auto-PEEP at the end of each breath</div>
        <Plot w={W} h={120} x={[0, 20]} y={[0, stairsMax]} xTicks={[0, 5, 10, 15, 20]} yTicks={ticks(0, stairsMax, stairsMax > 10 ? 5 : 2)} xLabel="Breath number" yLabel="auto-PEEP" pad={{ l: 44, r: 12, t: 8, b: 30 }} title="Auto-PEEP rising breath by breath to a steady state">
          {(sx, sy) => {
            const st: [number, number][] = [];
            res.stairs.slice(0, 21).forEach((v, i) => { st.push([i, v]); if (i < 20) st.push([i + 1, v]); });
            return <path d={pathOf(st, sx, sy)} fill="none" stroke={RED} strokeWidth={1.8} />;
          }}
        </Plot>
        <p className="text-xs text-muted-foreground">Each breath leaves a fraction e^(−Te/τ) of end-inspiratory volume behind, so trapped volume climbs until the higher recoil pressure pushes out one full Vt per breath. Model limits: one compartment, linear R and C, no patient effort; it cannot show expiratory flow limitation, so extrinsic PEEP here only adds pressure.</p>
      </div>
    </Frame>
  );
}

/* ═════════════ 2. Peak vs plateau → resistance or compliance */
const PP_SCEN: { id: string; label: string; peak: number; plat: number; peep: number; tpeep: number; story: string }[] = [
  { id: 'bronchospasm', label: 'Bronchospasm', peak: 40, plat: 12, peep: 5, tpeep: 5, story: 'Wheeze, prolonged expiration, expiratory flow slow to return to zero.' },
  { id: 'kink', label: 'Bitten or kinked tube', peak: 45, plat: 13, peep: 5, tpeep: 5, story: 'Sudden high-pressure alarm in an agitated patient; tube between the teeth.' },
  { id: 'secretions', label: 'Secretions in tube', peak: 36, plat: 13, peep: 5, tpeep: 5, story: 'Coarse sounds over the trachea; the suction catheter meets resistance and brings back thick plugs.' },
  { id: 'ptx', label: 'Pneumothorax', peak: 42, plat: 32, peep: 5, tpeep: 5, story: 'Sudden rise with hypotension and falling SpO2; absent breath sounds on one side.' },
  { id: 'mainstem', label: 'Right mainstem tube', peak: 38, plat: 28, peep: 5, tpeep: 5, story: 'After transport the tube is 3 cm deeper; left chest moves poorly.' },
  { id: 'autopeep', label: 'Auto-PEEP (asthma)', peak: 50, plat: 30, peep: 5, tpeep: 14, story: 'RR 22 in severe asthma; end-expiratory hold reads 14 with set PEEP 5.' },
  { id: 'abdomen', label: 'Abdominal distension', peak: 36, plat: 27, peep: 5, tpeep: 5, story: 'Tense abdomen after laparotomy; bladder pressure high.' },
];

function PeakPlateau() {
  const [peak, setPeak] = useState(40);
  const [plat, setPlat] = useState(12);
  const [peep, setPeep] = useState(5);
  const [tpeep, setTpeep] = useState(5);
  const [flow, setFlow] = useState(60);
  const [vt, setVt] = useState(450);
  const [scen, setScen] = useState('bronchospasm');
  const pk = Math.max(peak, plat);
  const tp = Math.max(tpeep, peep);
  const pl = Math.max(plat, tp + 1);
  const res = peakPlat(pk, pl, tp, flow, vt);
  const sc = PP_SCEN.find((x) => x.id === scen);
  const yMax = niceMax(pk + 5, 10);
  const ti = 1;
  const g = pk - pl;
  const tone: Tone = res.kind === 'normal' ? 'ok' : res.kind === 'both' ? 'stop' : 'warn';
  const ddxR = ['Bronchospasm', 'Kinked or bitten tube', 'Secretions or mucus plug in tube or airway', 'Small endotracheal tube'];
  const ddxC = ['Pneumothorax', 'Mainstem (right) intubation', 'Auto-PEEP from dynamic hyperinflation', 'Abdominal distension, ascites', 'Pulmonary edema, ARDS, atelectasis', 'Chest wall restriction, obesity'];
  return (
    <Frame id="peak-plateau" title="Peak or plateau? Resistance vs compliance" sub="Square flow + end-inspiratory hold splits airway pressure into resistive (peak − plateau) and elastic (plateau − PEEP) parts." src={['vt-walter2018', 'vt-emrath2021']}>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Scenarios">
        {PP_SCEN.map((x) => (
          <button key={x.id} type="button" aria-pressed={scen === x.id} onClick={() => { setScen(x.id); setPeak(x.peak); setPlat(x.plat); setPeep(x.peep); setTpeep(x.tpeep); setFlow(60); setVt(450); }}
            className={cn('rounded-full border px-3 py-1 text-xs font-medium', scen === x.id ? 'border-primary bg-primary/10' : 'hover:bg-muted')}>{x.label}</button>
        ))}
      </div>
      {sc && <p className="mb-2 text-xs text-muted-foreground">{sc.story}</p>}
      <Plot w={360} h={190} x={[0, 2.2]} y={[0, yMax]} xTicks={[0, 0.5, 1, 1.5, 2]} yTicks={ticks(0, yMax, 10)} xLabel="Time (s), square flow 1 L/s shown" yLabel="Paw cmH2O" title="Pressure trace split into PEEP, elastic and resistive parts">
        {(sx, sy) => (
          <g>
            <rect x={sx(0)} y={sy(tp)} width={sx(2.2) - sx(0)} height={sy(0) - sy(tp)} fill="currentColor" className="text-muted-foreground" fillOpacity={0.15} />
            <polygon points={`${sx(0)},${sy(tp)} ${sx(ti)},${sy(pl)} ${sx(ti)},${sy(tp)}`} fill={V_COL} fillOpacity={0.3} />
            <polygon points={`${sx(0)},${sy(tp)} ${sx(0)},${sy(tp + g)} ${sx(ti)},${sy(pk)} ${sx(ti)},${sy(pl)}`} fill={P_COL} fillOpacity={0.35} />
            <path d={pathOf([[0, peep], [0, tp + g], [ti, pk], [ti + 0.05, pl], [1.5, pl], [1.55, peep], [2.2, peep]], sx, sy)} fill="none" stroke="currentColor" strokeWidth={1.8} />
            <text x={sx(ti) + 4} y={sy(pk) + 4} fontSize={10} fill="currentColor">Ppeak {pk}</text>
            <text x={sx(1.25)} y={sy(pl) - 4} fontSize={10} fill="currentColor" textAnchor="middle">Pplat {pl}</text>
            <text x={sx(0.45)} y={sy((tp + g + pk) / 2) - 6} fontSize={9} fill={P_COL} textAnchor="middle">resistive {g}</text>
            <text x={sx(0.75)} y={sy((tp + pl) / 2) + 10} fontSize={9} fill={V_COL} textAnchor="middle">elastic {pl - tp}</text>
            <text x={sx(1.85)} y={sy(tp / 2) + 3} fontSize={9} fill="currentColor" textAnchor="middle">{tp > peep ? `total PEEP ${tp}` : `PEEP ${tp}`}</text>
          </g>
        )}
      </Plot>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
        <Stat label="Peak − plateau" value={`${g} cmH2O`} />
        <Stat label="R = gap ÷ flow" value={`${f1(res.r)}`} tone={res.highR ? RED : undefined} />
        <Stat label="C = Vt ÷ (Pplat − PEEPtot)" value={`${f0(res.c)} mL/cmH2O`} tone={res.lowC ? RED : undefined} />
        <Stat label="Driving pressure" value={`${f1(res.driving)}`} />
      </div>
      <div className="mt-3">
        <Verdict tone={tone} title={res.kind === 'resistance' ? 'Resistance problem: high peak, normal plateau' : res.kind === 'compliance' ? 'Compliance problem: peak and plateau both high' : res.kind === 'both' ? 'Both: high resistance and low compliance' : 'Resistance and compliance in the normal range'}>
          <p>R {f1(res.r)} cmH2O/L/s (normal &lt; 15) · C {f0(res.c)} mL/cmH2O (normal 60-80 when ventilated).</p>
          {(res.kind === 'resistance' || res.kind === 'both') && <p className="mt-1"><b>Airway causes:</b> {ddxR.join('; ')}. <b>Next:</b> pass a suction catheter, check the tube for kinks or biting, listen for wheeze, give inhaled bronchodilator.</p>}
          {(res.kind === 'compliance' || res.kind === 'both') && <p className="mt-1"><b>Lung, pleura, chest or abdomen:</b> {ddxC.join('; ')}. <b>Next:</b> exclude pneumothorax and auto-PEEP first; check tube depth and chest rise, ultrasound or film, end-expiratory hold.</p>}
          <p className="mt-1"><b>Unstable?</b> Disconnect from the ventilator and bag at 8-10 breaths/min: if auto-PEEP was the cause, pressure and blood pressure recover as the chest empties.</p>
        </Verdict>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Slider label="Peak pressure" value={peak} min={10} max={70} unit=" cmH2O" onChange={(v) => { setPeak(v); setScen(''); }} />
        <Slider label="Plateau pressure" value={plat} min={6} max={50} unit=" cmH2O" onChange={(v) => { setPlat(v); setScen(''); }} hint={plat > peak ? 'Plateau cannot exceed peak: peak treated as equal' : undefined} />
        <Slider label="Set PEEP" value={peep} min={0} max={20} unit=" cmH2O" onChange={(v) => { setPeep(v); setScen(''); }} />
        <Slider label="Total PEEP (expiratory hold)" value={tpeep} min={0} max={30} unit=" cmH2O" onChange={(v) => { setTpeep(v); setScen(''); }} hint="Equal to set PEEP when there is no auto-PEEP" />
        <Slider label="Square inspiratory flow" value={flow} min={30} max={100} step={5} unit=" L/min" onChange={(v) => { setFlow(v); setScen(''); }} />
        <Slider label="Tidal volume" value={vt} min={250} max={800} step={10} unit=" mL" onChange={(v) => { setVt(v); setScen(''); }} />
      </div>
    </Frame>
  );
}

/* ═════════════ 3. Time constants and auto-PEEP calculator */
function AutoPeepCalc() {
  const [r, setR] = useState(30);
  const [c, setC] = useState(50);
  const [rr, setRr] = useState(20);
  const [ie, setIe] = useState(2);
  const [vt, setVt] = useState(600);
  const x = { r, c, rr, ie, vt };
  const res = autoPeepCalc(x);
  const fixes = rankFixes(x);
  const tEnd = Math.max(res.te * 1.2, 5 * res.tau);
  const curve: [number, number][] = [];
  for (let i = 0; i <= 120; i++) { const t = (tEnd * i) / 120; curve.push([t, 100 * Math.exp(-t / res.tau)]); }
  const tone: Tone = res.nTau >= 3 ? 'ok' : res.nTau >= 2 ? 'warn' : 'stop';
  const xStep = tEnd > 10 ? 2 : tEnd > 5 ? 1 : 0.5;
  return (
    <Frame id="autopeep-calc" title="Time constants and auto-PEEP" sub="τ = R × C. About 63% of the volume leaves in 1 τ, 95% in 3 τ and 99% in 5 τ (exponential emptying)." src={['vt-depta2025', 'vt-walter2018']}>
      <Plot w={360} h={200} x={[0, tEnd]} y={[0, 100]} xTicks={ticks(0, Math.floor(tEnd), xStep)} yTicks={[0, 25, 50, 75, 100]} xLabel="Time from start of exhalation (s)" yLabel="% volume left" title="Exponential emptying with the next breath arriving">
        {(sx, sy) => (
          <g>
            <rect x={sx(Math.min(res.te, tEnd))} y={sy(100)} width={Math.max(0, sx(tEnd) - sx(Math.min(res.te, tEnd)))} height={sy(0) - sy(100)} fill="currentColor" className="text-muted-foreground" fillOpacity={0.1} />
            <path d={pathOf(curve, sx, sy)} fill="none" stroke={Q_COL} strokeWidth={2} />
            {[1, 3, 5].map((n) => n * res.tau <= tEnd && (
              <g key={n}>
                <line x1={sx(n * res.tau)} x2={sx(n * res.tau)} y1={sy(0)} y2={sy(100 * Math.exp(-n))} stroke={Q_COL} strokeDasharray="2 2" />
                <text x={sx(n * res.tau) + 2} y={sy(100 * Math.exp(-n)) - 4} fontSize={9} fill={Q_COL}>{n}τ</text>
              </g>
            ))}
            <line x1={sx(Math.min(res.te, tEnd))} x2={sx(Math.min(res.te, tEnd))} y1={sy(0)} y2={sy(100)} stroke={RED} strokeWidth={2} />
            <text x={sx(Math.min(res.te, tEnd)) + 3} y={sy(92)} fontSize={10} fill={RED}>next breath</text>
            <circle cx={sx(Math.min(res.te, tEnd))} cy={sy(100 * res.leftFrac)} r={3.5} fill={RED} />
            <text x={sx(Math.min(res.te, tEnd)) + 5} y={sy(100 * res.leftFrac) - 5} fontSize={10} fill={RED}>{f0(100 * res.leftFrac)}% left</text>
          </g>
        )}
      </Plot>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-live="polite">
        <Stat label="τ" value={`${res.tau.toFixed(2)} s`} />
        <Stat label="Te" value={`${res.te.toFixed(2)} s`} />
        <Stat label="Time constants in Te" value={f1(res.nTau)} tone={res.nTau < 3 ? RED : undefined} />
        <Stat label="Est. auto-PEEP" value={`${f1(res.autoPeep)} cmH2O`} tone={res.autoPeep >= 1 ? RED : undefined} />
      </div>
      <div className="mt-3">
        <Verdict tone={tone} title={`${f1(res.nTau)} τ fit in Te: ${f0(100 * res.leftFrac)}% of end-inspiratory volume is still in the lung when the next breath comes`}>
          Steady state: trapped volume {f0(res.vtrap)} mL, so auto-PEEP ≈ {f0(res.vtrap)} ÷ {c} = {f1(res.autoPeep)} cmH2O. Cycle {res.ttot.toFixed(2)} s = Ti {res.ti.toFixed(2)} + Te {res.te.toFixed(2)} s.
        </Verdict>
      </div>
      <div className="mt-3">
        <div className="mb-1 text-sm font-medium">Fixes, each tried alone, ranked</div>
        <ol className="space-y-1.5">
          {fixes.map((fx, i) => {
            const pct = res.autoPeep > 0 ? Math.max(0, Math.min(100, (fx.res.autoPeep / res.autoPeep) * 100)) : 0;
            return (
              <li key={fx.key} className="rounded-xl bg-muted/60 p-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2"><span><b>{i + 1}. {fx.label}</b></span><span className="tabular-nums">auto-PEEP {f1(res.autoPeep)} → <b>{f1(fx.res.autoPeep)}</b></span></div>
                <div className="mt-1 h-2 w-full rounded-full bg-background"><div className="h-2 rounded-full" style={{ width: `${pct}%`, background: RED }} /></div>
                <div className="mt-1 text-xs text-muted-foreground">{fx.why} Te {fx.res.te.toFixed(2)} s = {f1(fx.res.nTau)} τ.</div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Slider label="Resistance" value={r} min={5} max={50} unit=" cmH2O/L/s" onChange={setR} />
        <Slider label="Compliance" value={c} min={20} max={100} step={5} unit=" mL/cmH2O" onChange={setC} />
        <Slider label="Rate" value={rr} min={6} max={35} unit="/min" onChange={setRr} />
        <Slider label="I:E (1 : x)" value={ie} min={1} max={6} step={0.5} onChange={setIe} unit="" hint={`I:E 1:${ie}`} />
        <Slider label="Tidal volume" value={vt} min={250} max={800} step={10} unit=" mL" onChange={setVt} />
      </div>
    </Frame>
  );
}

/* ═════════════ 4. PBW and tidal volume */
function PbwVt() {
  const [sex, setSex] = useState<Sex>('female');
  const [h, setH] = useState(165);
  const [wt, setWt] = useState(95);
  const w = pbw(sex, h);
  const rows = [4, 6, 7, 8].map((k) => ({ k, v: w * k }));
  const actual8 = wt * 8;
  const perPbw = actual8 / Math.max(1, w);
  return (
    <Frame id="pbw-vt" title="Predicted body weight and tidal volume" sub="ARDSNet: male 50 + 0.91 × (height cm − 152.4); female 45.5 + 0.91 × (height cm − 152.4). Size Vt to the lungs (height and sex), not to body weight." src={['vt-ardsnet', 'vt-ardsnet-card']}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Segmented label="Sex" value={sex} onChange={setSex} options={[{ v: 'female', l: 'Female' }, { v: 'male', l: 'Male' }]} />
        <Slider label="Height" value={h} min={130} max={210} unit=" cm" onChange={setH} hint={`${(h / 2.54).toFixed(1)} in`} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-live="polite">
        <Stat label="PBW" value={`${f1(w)} kg`} />
        <Stat label="Vt 6 mL/kg" value={`${f0(w * 6)} mL`} tone={V_COL} />
        <Stat label="Vt 6-8 mL/kg" value={`${f0(w * 6)}-${f0(w * 8)} mL`} />
      </div>
      <svg viewBox="0 0 360 70" className="mt-3 h-auto w-full" role="img" aria-label="Tidal volume scale from 4 to 8 mL per kg predicted body weight">
        {rows.map(({ k, v }) => {
          const x = 20 + ((k - 4) / 4) * 320;
          return (
            <g key={k}>
              <line x1={x} x2={x} y1={18} y2={40} stroke="currentColor" className="text-muted-foreground" />
              <text x={x} y={12} fontSize={10} textAnchor="middle" fill="currentColor">{k} mL/kg</text>
              <text x={x} y={54} fontSize={11} textAnchor="middle" fill="currentColor" fontWeight={600}>{f0(v)} mL</text>
            </g>
          );
        })}
        <rect x={20 + (2 / 4) * 320} y={24} width={(2 / 4) * 320} height={10} rx={5} fill={V_COL} fillOpacity={0.5} />
        <rect x={20} y={24} width={(2 / 4) * 320} height={10} rx={5} fill={Q_COL} fillOpacity={0.25} />
        <text x={20 + 0.75 * 320} y={67} fontSize={9} textAnchor="middle" fill={V_COL}>7-8 allowed for stacking or dyssynchrony</text>
        <text x={20 + 0.25 * 320} y={67} fontSize={9} textAnchor="middle" fill={Q_COL}>floor 4, goal 6</text>
      </svg>
      <div className="mt-3 rounded-xl bg-muted/60 p-3 text-sm">
        <Slider label="Actual body weight (to see the error)" value={wt} min={40} max={160} unit=" kg" onChange={setWt} />
        <p className="mt-2" aria-live="polite">8 mL/kg of <b>actual</b> weight = {f0(actual8)} mL = <b className={perPbw > 8 ? 'text-rose-600 dark:text-rose-400' : ''}>{f1(perPbw)} mL/kg PBW</b>. {perPbw > 8 ? 'Lungs do not grow with fat: dosing by actual weight overdistends them.' : 'Here actual and predicted weight are close.'}</p>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">ARDSNet low-Vt arm: start 6 mL/kg PBW, plateau ≤ 30 cmH2O (mortality 31.0% vs 39.8% with 12 mL/kg). The formula is for adults; for children, size Vt to the child's own predicted weight.</p>
    </Frame>
  );
}

/* ═════════════ 5. Bronchiolitis pathway walker (AAP 2014, updated prevention) */
interface WalkStep { stage: string; q: string; options: { t: string; ok: boolean; fb: string }[]; grade: string; src: string[] }
const BRONCH: WalkStep[] = [
  { stage: 'Diagnose', q: 'A 7-month-old has 2 days of rhinorrhea, then cough, RR 56, wheeze and fine crackles. How do you make the diagnosis and judge severity?', grade: 'KAS 1a · Evidence B · Strong', src: ['vt-aap2014'],
    options: [
      { t: 'History and physical examination', ok: true, fb: 'Right. Bronchiolitis is a clinical diagnosis: viral prodrome, then tachypnea, wheeze, crackles and increased work of breathing in a child 1-23 months old.' },
      { t: 'Chest radiograph to confirm', ok: false, fb: 'Not routinely (KAS 1c, B, moderate). Films show atelectasis that looks like pneumonia and lead to antibiotics without changing outcome.' },
      { t: 'RSV PCR to confirm', ok: false, fb: 'Not routinely (KAS 1c). The virus result does not change management in a typical case.' },
    ] },
  { stage: 'Risk', q: 'Which features put an infant at risk of severe disease?', grade: 'KAS 1b · Evidence B · Moderate', src: ['vt-aap2014'],
    options: [
      { t: 'Age < 12 weeks, prematurity, cardiopulmonary disease, immunodeficiency', ok: true, fb: 'Right. These are the risk factors the guideline names; also hemodynamically significant heart disease and chronic lung disease of prematurity.' },
      { t: 'Fever ≥ 39 °C and loud wheeze', ok: false, fb: 'Neither is a named risk factor. Severity is judged by work of breathing, feeding, hydration and oxygenation.' },
      { t: 'Day-care attendance and older siblings', ok: false, fb: 'These raise exposure, not severity once infected.' },
    ] },
  { stage: 'Avoid drugs', q: 'She is wheezy and her parents ask for a nebulizer. What do you give?', grade: 'KAS 2 (B, strong) · KAS 3 (B, strong) · KAS 5 (A, strong)', src: ['vt-aap2014'],
    options: [
      { t: 'No albuterol, no epinephrine, no systemic corticosteroids', ok: true, fb: 'Right. None changes admission or length of stay; the 2014 guideline dropped the 2006 option of an albuterol trial.' },
      { t: 'Albuterol trial; continue if she looks better', ok: false, fb: 'No (KAS 2). Short-term score changes do not translate into better outcomes, and responses are hard to judge in a fluctuating illness.' },
      { t: 'Oral dexamethasone 0.6 mg/kg', ok: false, fb: 'No (KAS 5, evidence A). Steroids do not help bronchiolitis in any setting.' },
    ] },
  { stage: 'Saline', q: 'Should she get nebulized 3% hypertonic saline?', grade: 'KAS 4a (B, moderate) · KAS 4b (B, weak)', src: ['vt-aap2014'],
    options: [
      { t: 'Not in the ED; may consider for inpatients only where stays usually exceed 72 h', ok: true, fb: 'Right. The benefit seen in trials was a shorter stay only where length of stay typically exceeded 3 days.' },
      { t: 'Yes, in the ED to prevent admission', ok: false, fb: 'No (KAS 4a). ED trials did not reduce admission.' },
      { t: 'Yes, every admitted infant from arrival', ok: false, fb: 'Weak recommendation only, and it applies only where average stay is > 72 h.' },
    ] },
  { stage: 'Oxygen', q: 'SpO2 is 91% on room air; she is feeding and comfortable. What about oxygen and monitoring?', grade: 'KAS 6a (D, weak) · KAS 6b (C, weak)', src: ['vt-aap2014'],
    options: [
      { t: 'No oxygen needed above 90%; continuous oximetry is optional', ok: true, fb: 'Right. The guideline lets you withhold oxygen when SpO2 exceeds 90% and skip continuous oximetry; transient desaturation is normal in healthy infants.' },
      { t: 'Start oxygen to keep SpO2 ≥ 95%', ok: false, fb: 'No. Above 90% the curve is flat: large rises in PaO2 add little saturation, and chasing 95% prolongs stays.' },
      { t: 'Continuous oximetry until discharge is mandatory', ok: false, fb: 'No (KAS 6b). Continuous monitoring catches brief, harmless dips and delays discharge.' },
    ] },
  { stage: 'Feeding', q: 'Day 2: she takes < 50% of feeds and has fewer wet diapers. What now?', grade: 'KAS 9 (X, strong) · KAS 7 (B, moderate) · KAS 8 (B, strong)', src: ['vt-aap2014'],
    options: [
      { t: 'Nasogastric or IV fluids', ok: true, fb: 'Right (KAS 9). Either route works when she cannot keep up orally.' },
      { t: 'Chest physiotherapy to clear secretions', ok: false, fb: 'No (KAS 7). It does not help and distresses the infant. Gentle nasal suction is supportive.' },
      { t: 'Antibiotics for presumed bacterial superinfection', ok: false, fb: 'No (KAS 8), unless there is a concomitant bacterial infection or strong suspicion of one (e.g. acute otitis media).' },
    ] },
  { stage: 'Escalate', q: 'On the ward she now needs oxygen and has rising RR and heart rate. What does the evidence say about high-flow nasal cannula?', grade: 'PARIS RCT, NEJM 2018 (1472 infants < 12 months)', src: ['vt-paris2018', 'vt-aap2014'],
    options: [
      { t: 'HFNC cut escalation of care (12% vs 23%) but not length of stay', ok: true, fb: 'Right. In PARIS, 61% of standard-oxygen failures responded to rescue HFNC; stay and oxygen duration did not differ. Pneumothorax: 1 per group.' },
      { t: 'Routine HFNC for every admission shortens the stay', ok: false, fb: 'No. PARIS found no difference in length of stay or duration of oxygen.' },
      { t: 'HFNC is contraindicated outside the ICU', ok: false, fb: 'No. PARIS treated infants outside ICUs safely.' },
    ] },
  { stage: 'Discharge', q: 'Day 3: on room air with SpO2 92% awake, brief dips to 88% asleep that recover; feeding well. What next?', grade: 'KAS 6a/6b; "Transient desaturation is a normal phenomenon in healthy infants"', src: ['vt-aap2014'],
    options: [
      { t: 'Discharge with return advice; brief dips do not justify staying', ok: true, fb: 'Right. The AAP guideline gives no discharge criteria, but it warns that transient desaturation is normal in healthy infants and that chasing brief dips with monitoring and oxygen prolongs stays. Feeding, hydration and work of breathing are what matter.' },
      { t: 'Keep until SpO2 never dips below 92%', ok: false, fb: 'This prolongs stays for harmless, brief desaturations.' },
      { t: 'Send home on oxygen for the dips', ok: false, fb: 'Not supported: brief self-resolving dips in a well-feeding infant need no oxygen.' },
    ] },
  { stage: 'Prevent', q: 'Her mother is 33 weeks pregnant with a sibling due in October. What prevents RSV in the newborn?', grade: 'CDC/ACIP 2025 · AAP policy Sept 2026 · KAS 10a, 12, 13', src: ['vt-cdc-rsv', 'vt-mmwr-clesro2025', 'vt-aap-rsv2026', 'vt-aap2014'],
    options: [
      { t: 'Maternal RSVpreF at 32-36 weeks (Sept-Jan) OR infant nirsevimab or clesrovimab; plus smoke-free home and breastfeeding', ok: true, fb: 'Right. Most infants need one, not both: an antibody is needed if the mother was unvaccinated or vaccinated < 14 days before birth. Nirsevimab 50 mg (< 5 kg) or 100 mg (≥ 5 kg); clesrovimab 105 mg any weight.' },
      { t: 'Monthly palivizumab for all term infants', ok: false, fb: 'No. Palivizumab was never for healthy infants ≥ 29 weeks (KAS 10a), and long-acting antibodies have replaced it.' },
      { t: 'Clesrovimab for high-risk children in their second season', ok: false, fb: 'No. Only nirsevimab (200 mg) is used at 8-19 months; clesrovimab is for infants < 8 months in their first season.' },
    ] },
];

function PathWalker({ id, title, sub, src, steps }: { id: string; title: string; sub: string; src: string[]; steps: WalkStep[] }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const done = i >= steps.length;
  const st = steps[Math.min(i, steps.length - 1)];
  return (
    <Frame id={id} title={title} sub={sub} src={src}>
      <ol className="mb-3 flex flex-wrap gap-1" aria-label="Pathway stages">
        {steps.map((s, k) => (
          <li key={s.stage} className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', k < i ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200' : k === i && !done ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')} aria-current={k === i ? 'step' : undefined}>{k + 1}. {s.stage}</li>
        ))}
      </ol>
      {done ? (
        <div className="flex flex-col items-center gap-2 py-4 text-center" aria-live="polite">
          <div className="text-lg font-semibold">{score} / {steps.length} first-choice correct</div>
          <p className="text-sm text-muted-foreground">Supportive care is the treatment: clinical diagnosis, no bronchodilators or steroids, oxygen only below 90%, fluids when feeding fails, HFNC as rescue, prevention with maternal vaccine or long-acting antibody.</p>
          <Button variant="outline" onClick={() => { setI(0); setPick(null); setScore(0); }}><RotateCcw className="h-4 w-4" /> Again</Button>
        </div>
      ) : (
        <div>
          <div className="font-medium">{st.q}</div>
          <div className="mt-2 grid gap-2">
            {st.options.map((o, k) => (
              <button key={o.t} type="button" disabled={pick !== null} onClick={() => { setPick(k); if (o.ok) setScore((v) => v + 1); }}
                className={cn('rounded-xl border p-2.5 text-left text-sm transition', pick === null && 'hover:border-primary hover:bg-primary/5', pick !== null && o.ok && 'border-emerald-500 bg-emerald-500/10', pick === k && !o.ok && 'border-rose-500 bg-rose-500/10')}>
                <span className="flex items-start gap-2">
                  {pick !== null && (o.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-label="correct" /> : pick === k ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-label="incorrect" /> : <span className="w-4" />)}
                  <span>{o.t}{pick !== null && (o.ok || pick === k) && <span className="mt-1 block text-xs text-muted-foreground">{o.fb}</span>}</span>
                </span>
              </button>
            ))}
          </div>
          {pick !== null && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2" aria-live="polite">
              <span className="text-xs"><b>Evidence:</b> {st.grade} <Cite ids={st.src} /></span>
              <Button onClick={() => { setI(i + 1); setPick(null); }}>{i + 1 === steps.length ? 'Finish' : 'Next'}</Button>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}
function BronchiolitisWalker() {
  return <PathWalker id="bronchiolitis-walker" title="Bronchiolitis pathway walker" sub="AAP 2014 key action statements, PARIS trial and 2025-2026 RSV prevention. Pick the action at each stage." src={['vt-aap2014', 'vt-paris2018', 'vt-cdc-rsv']} steps={BRONCH} />;
}

/* ═════════════ 6. Westley croup score */
const W_ITEMS: { k: keyof WestleyItems; label: string; opts: { v: number; l: string }[] }[] = [
  { k: 'loc', label: 'Level of consciousness', opts: [{ v: 0, l: 'Normal (incl. asleep) 0' }, { v: 5, l: 'Disoriented 5' }] },
  { k: 'cyanosis', label: 'Cyanosis', opts: [{ v: 0, l: 'None 0' }, { v: 4, l: 'With agitation 4' }, { v: 5, l: 'At rest 5' }] },
  { k: 'stridor', label: 'Stridor', opts: [{ v: 0, l: 'None 0' }, { v: 1, l: 'With agitation 1' }, { v: 2, l: 'At rest 2' }] },
  { k: 'air', label: 'Air entry', opts: [{ v: 0, l: 'Normal 0' }, { v: 1, l: 'Decreased 1' }, { v: 2, l: 'Markedly decreased 2' }] },
  { k: 'retractions', label: 'Retractions', opts: [{ v: 0, l: 'None 0' }, { v: 1, l: 'Mild 1' }, { v: 2, l: 'Moderate 2' }, { v: 3, l: 'Severe 3' }] },
];
const BANDS = [
  { id: 'mild', lo: 0, hi: 2, label: 'Mild', hue: 150 },
  { id: 'moderate', lo: 3, hi: 7, label: 'Moderate', hue: 45 },
  { id: 'severe', lo: 8, hi: 11, label: 'Severe', hue: 20 },
  { id: 'failure', lo: 12, hi: 17, label: 'Impending failure', hue: 0 },
];
function CroupScore() {
  const [it, setIt] = useState<WestleyItems>({ loc: 0, cyanosis: 0, stridor: 2, air: 1, retractions: 2 });
  const [kg, setKg] = useState(12);
  const { total, band } = westley(it);
  const d = croupDoses(kg);
  const tone: Tone = band === 'mild' ? 'ok' : band === 'moderate' ? 'warn' : 'stop';
  const plan: Record<string, string> = {
    mild: 'Single oral dexamethasone dose, then home with return advice (stridor at rest, retractions, drooling, cyanosis, lethargy).',
    moderate: 'Dexamethasone now. Nebulized epinephrine for stridor at rest with retractions; observe 2-4 h after epinephrine because the effect fades by about 2 h. Steroid benefit on admission rates appears over 3-6 h.',
    severe: 'Nebulized epinephrine plus dexamethasone; repeat epinephrine as needed and observe 2-4 h after the last dose. Recurrent need for epinephrine → admit.',
    failure: 'Nebulized epinephrine, oxygen, call the most skilled airway clinician and PICU; give dexamethasone (IM/IV if oral not possible). Fatigue makes stridor quieter: a falling score can be a worse child.',
  };
  return (
    <Frame id="croup-score" title="Westley croup score" sub="Five items, 0-17 points. Bands: 0-2 mild, 3-7 moderate, 8-11 severe, ≥ 12 impending respiratory failure." src={['vt-westley-bmj', 'vt-msd-westley', 'vt-aafp-croup2026', 'vt-cochrane-steroid2023']}>
      <div className="grid gap-3">
        {W_ITEMS.map((w) => (
          <Segmented key={w.k} label={w.label} value={String(it[w.k])} onChange={(v) => setIt((o) => ({ ...o, [w.k]: Number(v) }))} options={w.opts.map((o) => ({ v: String(o.v), l: o.l }))} />
        ))}
      </div>
      <svg viewBox="0 0 360 54" className="mt-4 h-auto w-full" role="img" aria-label={`Westley score ${total} of 17, ${band}`}>
        {BANDS.map((b) => {
          const x0 = 10 + (b.lo / 18) * 340;
          const x1 = 10 + ((b.hi + 1) / 18) * 340;
          return (
            <g key={b.id}>
              <rect x={x0} y={14} width={x1 - x0 - 1} height={14} fill={`hsl(${b.hue} 70% 50%)`} fillOpacity={band === b.id ? 0.85 : 0.25} />
              <text x={(x0 + x1) / 2} y={42} fontSize={9} textAnchor="middle" fill="currentColor">{b.label} {b.lo}-{b.hi}</text>
            </g>
          );
        })}
        <polygon points={`${10 + ((total + 0.5) / 18) * 340},12 ${10 + ((total + 0.5) / 18) * 340 - 5},3 ${10 + ((total + 0.5) / 18) * 340 + 5},3`} fill="currentColor" />
      </svg>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-live="polite">
        {W_ITEMS.map((w) => <Stat key={w.k} label={w.label} value={it[w.k]} />)}
      </div>
      <div className="mt-3">
        <Verdict tone={tone} title={`Westley ${total}/17: ${BANDS.find((b) => b.id === band)?.label}`}>{plan[band]}</Verdict>
      </div>
      <div className="mt-3 rounded-xl bg-muted/60 p-3 text-sm">
        <Slider label="Weight" value={kg} min={3} max={40} unit=" kg" onChange={setKg} />
        <ul className="mt-2 space-y-1" aria-live="polite">
          <li><b>Dexamethasone</b> 0.6 mg/kg once = <b>{f1(d.dexStd)} mg</b> (max 12 mg). Low dose 0.15 mg/kg = {f1(d.dexLow)} mg may be as effective (Cochrane 2023).</li>
          <li><b>L-epinephrine 1 mg/mL (1:1000)</b> nebulized 0.5 mL/kg = <b>{f1(d.lEpiMl)} mL</b> (max 5 mL).</li>
          <li><b>Racemic epinephrine 2.25%</b> 0.5 mL nebulized (equivalent to 5 mL of 1:1000 L-epinephrine).</li>
        </ul>
      </div>
    </Frame>
  );
}

/* ═════════════ 7. Modified asthma predictive index */
function ApiCalc() {
  const [x, setX] = useState({ episodes4: true, parentAsthma: false, eczema: true, aeroSens: false, wheezeNoCold: false, eos4: false, foodSens: false });
  const [pre, setPre] = useState(30);
  const r = mapi(x);
  const lr = r.positive ? 21 : 0.84;
  const post = postTest(pre / 100, lr);
  const t = (k: keyof typeof x) => (v: boolean) => setX((o) => ({ ...o, [k]: v }));
  return (
    <Frame id="api-calc" title="Modified Asthma Predictive Index (mAPI)" sub="Positive = ≥ 4 wheezing episodes in a year AND (≥ 1 major OR ≥ 2 minor criteria)." src={['vt-guilbert2004', 'vt-chang2013', 'vt-castro2000']}>
      <Toggle label="≥ 4 wheezing episodes in the past year" on={x.episodes4} onChange={t('episodes4')} hint="Primary criterion" />
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="text-sm font-semibold">Major (need 1)</div>
          <Toggle label="Parent with physician-diagnosed asthma" on={x.parentAsthma} onChange={t('parentAsthma')} />
          <Toggle label="Physician-diagnosed atopic dermatitis" on={x.eczema} onChange={t('eczema')} />
          <Toggle label="Sensitization to ≥ 1 aeroallergen" on={x.aeroSens} onChange={t('aeroSens')} />
        </div>
        <div className="space-y-2">
          <div className="text-sm font-semibold">Minor (need 2)</div>
          <Toggle label="Wheezing apart from colds" on={x.wheezeNoCold} onChange={t('wheezeNoCold')} />
          <Toggle label="Blood eosinophils ≥ 4%" on={x.eos4} onChange={t('eos4')} />
          <Toggle label="Sensitization to milk, egg or peanut" on={x.foodSens} onChange={t('foodSens')} />
        </div>
      </div>
      <div className="mt-3">
        <Verdict tone={r.positive ? 'warn' : 'info'} title={r.positive ? 'mAPI positive' : 'mAPI negative'}>
          {!x.episodes4 ? 'The primary criterion (≥ 4 episodes in a year) is not met, so the index is negative whatever the other criteria.' : r.secondary ? `Primary criterion met, plus ${r.major} major and ${r.minor} minor.` : `Primary criterion met, but only ${r.major} major and ${r.minor} minor (need 1 major or 2 minor).`}
          {' '}{r.positive ? 'A positive index rules asthma in: post-test probability rises steeply.' : 'A negative index barely lowers risk (LR− 0.84): it does not rule asthma out.'}
        </Verdict>
      </div>
      <div className="mt-3 rounded-xl bg-muted/60 p-3 text-sm">
        <Slider label="Pre-test probability of school-age asthma" value={pre} min={5} max={60} unit="%" onChange={setPre} hint="11% ≈ unselected population; 30% ≈ family history of asthma or allergy (Chang 2013)" />
        <svg viewBox="0 0 360 46" className="mt-2 h-auto w-full" role="img" aria-label={`Pre-test ${pre}% to post-test ${f0(post * 100)}%`}>
          <rect x={10} y={16} width={340} height={8} rx={4} fill="currentColor" className="text-muted-foreground" fillOpacity={0.2} />
          <circle cx={10 + (pre / 100) * 340} cy={20} r={5} fill="currentColor" className="text-muted-foreground" />
          <circle cx={10 + post * 340} cy={20} r={6} fill={r.positive ? RED : Q_COL} />
          <line x1={10 + (pre / 100) * 340} x2={10 + post * 340} y1={20} y2={20} stroke={r.positive ? RED : Q_COL} strokeWidth={2} />
          <text x={10 + (pre / 100) * 340} y={40} fontSize={9} textAnchor="middle" fill="currentColor">pre {pre}%</text>
          <text x={10 + post * 340} y={11} fontSize={10} textAnchor="middle" fill={r.positive ? RED : Q_COL} fontWeight={600}>post {f0(post * 100)}%</text>
        </svg>
        <p className="mt-1 text-xs text-muted-foreground">LR+ 21 and LR− 0.84 for asthma at age 6 from the mAPI at age 3 (COAST high-risk cohort). Original stringent API: 76% of positives had active asthma at 6-13 years; over 95% of negatives never did.</p>
      </div>
    </Frame>
  );
}

/* ═════════════ 8. Wheeze sorter */
function WheezeSorter() {
  return (
    <Sorter id="wheeze-sorter" title="Sort the wheezing child" sub="Read the vignette, pick the most likely category." src={['vt-aap2014', 'vt-ers2014', 'vt-fba2023', 'vt-bjornson2013']}
      buckets={[
        { id: 'bronch', label: 'Bronchiolitis', hue: 200, hint: '< 2 y, first viral LRTI' },
        { id: 'evw', label: 'Episodic viral wheeze', hue: 150, hint: 'Only with colds, well between' },
        { id: 'asthma', label: 'Multiple-trigger / asthma', hue: 225, hint: 'Interval symptoms, atopy' },
        { id: 'fb', label: 'Foreign body', hue: 30, hint: 'Choking, unilateral signs' },
        { id: 'croup', label: 'Croup / upper airway', hue: 280, hint: 'Barky cough, inspiratory stridor' },
        { id: 'red', label: 'Red flag: needs workup', hue: 0, hint: 'FTT, neonatal onset, clubbing…' },
      ]}
      items={[
        { text: '4-month-old, 3 days of runny nose, now RR 60, diffuse crackles and wheeze, feeding 60% of usual. First episode.', bucket: 'bronch', why: 'First viral lower respiratory infection under 2 years with crackles and wheeze: bronchiolitis. Supportive care.' },
        { text: '3-year-old with 3 wheezy episodes this year, each with a cold; completely well between, no eczema, no family history.', bucket: 'evw', why: 'Wheezes only with viral colds and is symptom-free between: episodic (viral) wheeze. The 2014 ERS update notes children can move between patterns.' },
        { text: '4-year-old with wheeze 5 times in a year, night cough and wheeze with running and laughing between colds; eczema; mother has asthma.', bucket: 'asthma', why: 'Interval symptoms and multiple triggers with atopy: multiple-trigger wheeze, likely asthma (mAPI positive). Trial of daily ICS.' },
        { text: '18-month-old coughed and choked while eating peanuts 2 days ago; now wheeze over the right chest only, reduced breath sounds right.', bucket: 'fb', why: 'Choking episode plus unilateral wheeze and reduced air entry: foreign body until proven otherwise. Inspiratory/expiratory films may show air trapping, but a normal film does not exclude it; rigid bronchoscopy.' },
        { text: '2-year-old woke at 2 am with a barky cough, hoarse voice and inspiratory stridor at rest after a day of coryza.', bucket: 'croup', why: 'Barky cough, hoarseness, inspiratory stridor: croup (laryngotracheitis). Dexamethasone; epinephrine if stridor at rest with distress.' },
        { text: '10-month-old with wheeze since 2 weeks of age, weight fell from 50th to 5th centile, oily stools, recurrent chest infections.', bucket: 'red', why: 'Neonatal onset, failure to thrive and steatorrhea: cystic fibrosis must be excluded (sweat test). Not asthma.' },
        { text: '6-month-old with noisy breathing since birth, worse when crying and feeding, biphasic and loudest over the trachea, no fever.', bucket: 'red', why: 'Present since birth, monophonic and central: tracheomalacia or a vascular ring. Needs airway imaging or bronchoscopy, not bronchodilators.' },
        { text: '15-month-old vomits after most feeds and coughs and wheezes during and after feeding; recurrent right upper lobe pneumonia.', bucket: 'red', why: 'Feeding-related cough and recurrent lobar pneumonia suggest aspiration (swallow dysfunction, reflux, tracheo-esophageal fistula). Investigate.' },
        { text: '5-year-old with daily wet cough since infancy, recurrent otitis media, situs inversus on an old chest film.', bucket: 'red', why: 'Neonatal onset wet cough, chronic otitis and situs inversus: primary ciliary dyskinesia. Refer for nasal NO and ciliary studies.' },
        { text: '9-month-old in January with fever 38.2 °C, rhinorrhea for 2 days, then tachypnea, retractions, fine crackles and wheeze; first ever wheeze.', bucket: 'bronch', why: 'Season, age and a first viral wheezing illness with crackles: bronchiolitis. No albuterol, steroids or routine film.' },
      ]}
    />
  );
}

export const TOOLS_VENT: Record<string, () => ReactElement> = {
  'vent-waveforms': () => <VentWaveforms />,
  'peak-plateau': () => <PeakPlateau />,
  'autopeep-calc': () => <AutoPeepCalc />,
  'pbw-vt': () => <PbwVt />,
  'bronchiolitis-walker': () => <BronchiolitisWalker />,
  'croup-score': () => <CroupScore />,
  'api-calc': () => <ApiCalc />,
  'wheeze-sorter': () => <WheezeSorter />,
};
