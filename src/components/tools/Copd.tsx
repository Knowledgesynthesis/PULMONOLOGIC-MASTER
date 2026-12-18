/* eslint-disable react-refresh/only-export-components -- tool registry: the file must export TOOLS_COPD alongside its components */
import { useRef, useState, type ReactElement, type PointerEvent as RPointerEvent } from 'react';
import { Frame, Stat } from './Frame';
import { Sorter } from './Kit';
import { Slider, Toggle, Segmented, Verdict } from '@/components/ui/Controls';
import { Plot } from '@/components/ui/Plot';
import { pathOf } from '@/lib/plot';
import { cn } from '@/lib/utils';
import {
  interpretSpiro, GRADE_INFO, goldGrade, CAT_ITEMS, catTotal, catBand, MMRC, abeGroup, initialTx, followUp, icsEffect, eosZone,
  type Group, type Therapy, type FollowInput,
} from '@/lib/clinical/copd';

const hsl = (h: number, a = 1) => `hsl(${h} 70% 50% / ${a})`;

/* ═════════════ gold-grade */
function GoldGradeTool() {
  const [ratio, setRatio] = useState(0.62);
  const [fev1, setFev1] = useState(58);
  const [repeated, setRepeated] = useState(false);
  const r = interpretSpiro(ratio, fev1, repeated);
  const presets: { l: string; ratio: number; fev1: number }[] = [
    { l: 'Smoker, 64 y', ratio: 0.62, fev1: 58 },
    { l: 'Borderline 0.69', ratio: 0.69, fev1: 84 },
    { l: 'PRISm', ratio: 0.78, fev1: 68 },
    { l: 'Very severe', ratio: 0.41, fev1: 24 },
  ];
  const W = 360;
  const x = (v: number) => 12 + (Math.min(120, Math.max(0, v)) / 120) * (W - 24);
  const rx = (v: number) => 12 + ((Math.min(1, Math.max(0.3, v)) - 0.3) / 0.7) * (W - 24);
  const seg: [number, number, 1 | 2 | 3 | 4][] = [[0, 30, 4], [30, 50, 3], [50, 80, 2], [80, 120, 1]];
  return (
    <Frame id="gold-grade" title="Confirm COPD and grade it" sub="Post-bronchodilator FEV1/FVC decides the diagnosis; FEV1 % predicted decides the GOLD grade." src={['cp-gold23', 'cp-plos13']}>
      <div className="mb-3 flex flex-wrap gap-2">
        {presets.map((p) => (
          <button key={p.l} type="button" onClick={() => { setRatio(p.ratio); setFev1(p.fev1); setRepeated(false); }} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{p.l}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Slider label="Post-BD FEV1/FVC" value={ratio} min={0.3} max={0.95} step={0.01} onChange={setRatio} hint="GOLD fixed ratio: <0.70" />
        <Slider label="Post-BD FEV1" value={fev1} min={10} max={120} unit="% pred" onChange={setFev1} />
      </div>
      <div className="mt-2"><Toggle label="This is already the repeat test" on={repeated} onChange={setRepeated} hint="GOLD: a single ratio of 0.60-0.80 is confirmed on a separate occasion" /></div>
      <svg viewBox={`0 0 ${W} 150`} className="mt-3 h-auto w-full" role="img" aria-label="FEV1/FVC gauge and GOLD grade bar">
        <text x={12} y={14} fontSize={11} fill="currentColor" className="text-muted-foreground">FEV1/FVC</text>
        <rect x={rx(0.3)} y={20} width={rx(0.7) - rx(0.3)} height={16} rx={4} fill={hsl(0, 0.25)} />
        <rect x={rx(0.7)} y={20} width={rx(1) - rx(0.7)} height={16} rx={4} fill={hsl(140, 0.25)} />
        <rect x={rx(0.6)} y={38} width={rx(0.8) - rx(0.6)} height={5} fill={hsl(45, 0.8)} />
        <text x={(rx(0.6) + rx(0.8)) / 2} y={53} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">0.60-0.80: repeat zone</text>
        <line x1={rx(0.7)} x2={rx(0.7)} y1={16} y2={40} stroke="currentColor" strokeWidth={2} />
        <text x={rx(0.7)} y={13} fontSize={9} textAnchor="middle" fill="currentColor">0.70</text>
        <path d={`M${rx(ratio)},18 l-6,-8 h12 z`} fill="hsl(var(--foreground))" />
        <text x={12} y={78} fontSize={11} fill="currentColor" className="text-muted-foreground">FEV1 % predicted → GOLD grade</text>
        {seg.map(([a, b, g]) => (
          <g key={g} opacity={r.grade === g ? 1 : r.obstructed ? 0.35 : 0.2}>
            <rect x={x(a)} y={84} width={x(b) - x(a) - 1} height={26} rx={4} fill={hsl(GRADE_INFO[g].hue, 0.75)} />
            <text x={(x(a) + x(b)) / 2} y={101} fontSize={11} fontWeight={700} textAnchor="middle" fill="white">GOLD {g}</text>
          </g>
        ))}
        {[0, 30, 50, 80, 120].map((v) => <text key={v} x={x(v)} y={124} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{v}%</text>)}
        <path d={`M${x(fev1)},82 l-6,-8 h12 z`} fill="hsl(var(--foreground))" />
        <text x={W / 2} y={143} fontSize={10} textAnchor="middle" fill="currentColor" className="text-muted-foreground">Grade describes airflow severity only, not symptoms or risk</text>
      </svg>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Stat label="FEV1/FVC" value={ratio.toFixed(2)} tone={r.obstructed ? hsl(0) : hsl(140)} />
        <Stat label="FEV1" value={`${fev1}%`} />
        <Stat label="Grade" value={r.grade ? `GOLD ${r.grade}` : '-'} tone={r.grade ? hsl(GRADE_INFO[r.grade].hue) : undefined} />
      </div>
      <div className="mt-3">
        {r.obstructed ? (
          <Verdict tone={r.repeat ? 'warn' : 'stop'} title={`${r.repeat ? 'Obstruction on this test; confirm on a repeat' : 'COPD confirmed (with symptoms or exposure)'} (GOLD ${r.grade}, ${GRADE_INFO[r.grade!].name.toLowerCase()})`}>
            Ratio {ratio.toFixed(2)} &lt; 0.70 after bronchodilator. FEV1 {fev1}% falls in {GRADE_INFO[r.grade!].range} predicted.
            {r.repeat && ' A single result between 0.60 and 0.80 can move across 0.70 with biological variation, so GOLD repeats spirometry on a separate occasion before labelling.'}
            {' '}Next: assess symptoms (mMRC or CAT) and exacerbation history for the ABE group.
          </Verdict>
        ) : r.prism ? (
          <Verdict tone="warn" title="Not COPD by spirometry: PRISm">
            Ratio {ratio.toFixed(2)} ≥ 0.70 with FEV1 {fev1}% (&lt;80%): preserved ratio impaired spirometry. PRISm carries more symptoms and higher mortality and can progress to obstruction; check lung volumes for restriction, look for obesity, follow up.
            {r.repeat && ' Ratio 0.70-0.80 on a single test: repeat it, as a borderline ratio can fall below 0.70.'}
          </Verdict>
        ) : (
          <Verdict tone="ok" title="No obstruction by the fixed ratio">
            Ratio {ratio.toFixed(2)} ≥ 0.70 and FEV1 {fev1}% ≥ 80%. A smoker with symptoms here may be pre-COPD (risk factor plus symptoms, CT changes or physiological impairment).
            {r.repeat && ' Ratio 0.70-0.80 on one test: repeat on another day.'}
          </Verdict>
        )}
      </div>
    </Frame>
  );
}

/* ═════════════ cat-score */
function CatScore() {
  const [v, setV] = useState<number[]>([3, 2, 1, 4, 3, 2, 1, 2]);
  const total = catTotal(v);
  const band = catBand(total);
  const set = (k: number, n: number) => setV(v.map((x, i) => (i === k ? n : x)));
  const W = 360;
  const sx = (t: number) => 12 + (t / 40) * (W - 24);
  const bands: [number, number, number, string][] = [[0, 10, 140, 'Low'], [10, 20.5, 50, 'Medium'], [20.5, 30.5, 25, 'High'], [30.5, 40, 0, 'Very high']];
  return (
    <Frame id="cat-score" title="CAT: COPD Assessment Test" sub="Eight items scored 0-5 (the same items are now issued as the Chronic Airways Assessment Test, CAAT)." src={['cp-jones09', 'cp-caat', 'cp-catguide']}>
      <div className="mb-3 flex flex-wrap gap-2">
        {[{ l: 'Well', p: [1, 1, 0, 2, 1, 0, 1, 1] }, { l: 'Typical B', p: [3, 2, 1, 4, 3, 2, 1, 2] }, { l: 'Heavy burden', p: [4, 4, 3, 5, 4, 4, 3, 4] }].map((p) => (
          <button key={p.l} type="button" onClick={() => setV(p.p)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{p.l}</button>
        ))}
        <button type="button" onClick={() => setV([0, 0, 0, 0, 0, 0, 0, 0])} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">Clear</button>
      </div>
      <ol className="space-y-3">
        {CAT_ITEMS.map((it, k) => (
          <li key={it.topic} className="rounded-xl border p-2">
            <div className="flex items-center justify-between text-sm font-medium"><span>{k + 1}. {it.topic}</span><span className="tabular-nums">{v[k]}</span></div>
            <div className="mt-1 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px] leading-tight text-muted-foreground">
              <span>{it.lo}</span>
              <input type="range" min={0} max={5} step={1} value={v[k]} onChange={(e) => set(k, Number(e.target.value))} aria-label={`${it.topic}, 0 means "${it.lo}", 5 means "${it.hi}"`} className="w-24 sm:w-40" />
              <span className="text-right">{it.hi}</span>
            </div>
          </li>
        ))}
      </ol>
      <svg viewBox={`0 0 ${W} 70`} className="mt-3 h-auto w-full" role="img" aria-label={`CAT total ${total} of 40`}>
        {bands.map(([a, b, h, l]) => (
          <g key={l}>
            <rect x={sx(a)} y={16} width={sx(b) - sx(a)} height={18} fill={hsl(h, band.band === l ? 0.8 : 0.25)} />
            <text x={(sx(a) + sx(b)) / 2} y={48} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">{l}</text>
          </g>
        ))}
        <line x1={sx(10)} x2={sx(10)} y1={8} y2={38} stroke="currentColor" strokeWidth={2} strokeDasharray="3 2" />
        <text x={sx(10)} y={64} fontSize={9} textAnchor="middle" fill="currentColor">≥10 = high symptoms (GOLD)</text>
        <path d={`M${sx(total)},14 l-6,-9 h12 z`} fill="hsl(var(--foreground))" />
      </svg>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Stat label="Total" value={`${total} / 40`} />
        <Stat label="Impact" value={band.band} />
        <Stat label="GOLD symptoms" value={total >= 10 ? 'High' : 'Low'} />
      </div>
      <div className="mt-3">
        <Verdict tone={band.tone} title={`CAT ${total}: ${band.band.toLowerCase()} impact; ${total >= 10 ? 'counts as high symptoms (CAT ≥10)' : 'below the GOLD threshold of 10'}`}>
          Item points: {v.join(' + ')} = {total}. {total >= 10 ? 'Without exacerbations this patient is group B.' : 'Without exacerbations this patient is group A.'} A change of 2 or more points over 2-3 months is clinically important. Exacerbations, not the CAT, decide group E.
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ mmrc */
function MmrcGlyph({ g, on }: { g: number; on: boolean }) {
  const c = on ? 'hsl(var(--primary))' : 'currentColor';
  const person = (x: number, y: number, lean = 0) => (
    <g transform={`translate(${x} ${y}) rotate(${lean})`} stroke={c} strokeWidth={2.2} fill="none" strokeLinecap="round">
      <circle cx={0} cy={-15} r={4} fill={c} />
      <path d="M0,-11 V3 M0,-6 L-6,0 M0,-6 L6,-1 M0,3 L-5,13 M0,3 L5,13" />
    </g>
  );
  return (
    <svg viewBox="0 0 80 44" className="h-11 w-20 shrink-0" aria-hidden>
      {g === 0 && <>{person(30, 26, 12)}<path d="M44,20 h12 M46,26 h14 M44,32 h10" stroke={c} strokeWidth={1.5} /></>}
      {g === 1 && <><path d="M4,42 L76,24" stroke={c} strokeWidth={1.5} />{person(40, 22, 8)}</>}
      {g === 2 && <><path d="M4,40 H76" stroke={c} strokeWidth={1.5} />{person(22, 26)}{person(58, 26)}<text x={40} y={14} fontSize={9} fill={c} textAnchor="middle">slower</text></>}
      {g === 3 && <><path d="M4,40 H76" stroke={c} strokeWidth={1.5} /><path d="M10,36 h40" stroke={c} strokeDasharray="3 3" />{person(58, 26)}<text x={30} y={30} fontSize={9} fill={c} textAnchor="middle">100 m</text></>}
      {g === 4 && <><path d="M18,40 V20 L36,8 L54,20 V40 Z" stroke={c} strokeWidth={1.8} fill="none" />{person(36, 30)}</>}
    </svg>
  );
}
function Mmrc() {
  const [g, setG] = useState(2);
  return (
    <Frame id="mmrc" title="mMRC dyspnea scale" sub="Pick the statement that fits. GOLD counts mMRC ≥2 as high symptoms." src={['cp-mmrc', 'cp-cazzola26']}>
      <div className="space-y-2" role="radiogroup" aria-label="mMRC grade">
        {MMRC.map((m) => (
          <button key={m.grade} type="button" role="radio" aria-checked={g === m.grade} onClick={() => setG(m.grade)}
            className={cn('flex w-full items-center gap-3 rounded-xl border p-2 text-left text-sm transition', g === m.grade ? 'border-primary bg-primary/10' : 'hover:bg-muted')}>
            <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold', m.grade >= 2 ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200' : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200')}>{m.grade}</span>
            <MmrcGlyph g={m.grade} on={g === m.grade} />
            <span>{m.text}</span>
          </button>
        ))}
      </div>
      <div className="mt-3">
        <Verdict tone={g >= 2 ? 'warn' : 'ok'} title={`mMRC ${g}: ${g >= 2 ? 'high symptoms (≥2)' : 'low symptoms (0-1)'}`}>
          {g >= 2 ? 'With no exacerbations in the past year, this patient is group B and starts LABA + LAMA.' : 'With no exacerbations in the past year, this patient is group A and starts a LAMA (GOLD 2027).'} The mMRC scores breathlessness only; the CAT covers cough, sputum, sleep and energy too. GOLD lets you use either; with exacerbations, the group is E regardless.
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ abe-tool */
function AbeTool() {
  const [mod, setMod] = useState(1);
  const [hosp, setHosp] = useState(false);
  const [tool, setTool] = useState<'mmrc' | 'cat'>('cat');
  const [mmrc, setMmrcV] = useState(1);
  const [cat, setCat] = useState(8);
  const [fev1, setFev1] = useState(62);
  const r = abeGroup({ moderate: mod, hospitalized: hosp, useCat: tool === 'cat', mmrc, cat });
  const grade = goldGrade(fev1);
  const box = (g: Group) => cn('transition-all', r.group === g ? 'opacity-100' : 'opacity-35');
  const fill = (g: Group, h: number) => hsl(h, r.group === g ? 0.85 : 0.3);
  return (
    <Frame id="abe-tool" title="GOLD ABE assessment tool" sub="Spirometry gives the grade (1-4); exacerbations and symptoms give the group (A, B, E). Report both, e.g. GOLD 2 E." src={['cp-gold26-key', 'cp-cazzola26', 'cp-gold23']}>
      <div className="mb-3 flex flex-wrap gap-2">
        {[{ l: 'One flare, few symptoms', m: 1, h: false, t: 'cat' as const, c: 8 }, { l: 'Breathless, no flares', m: 0, h: false, t: 'mmrc' as const, c: 0, mm: 2 }, { l: 'Admitted last winter', m: 0, h: true, t: 'cat' as const, c: 14 }, { l: 'Mild, quiet', m: 0, h: false, t: 'cat' as const, c: 5 }].map((p) => (
          <button key={p.l} type="button" onClick={() => { setMod(p.m); setHosp(p.h); setTool(p.t); setCat(p.c); if (p.mm !== undefined) setMmrcV(p.mm); }} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{p.l}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Slider label="Moderate exacerbations, past 12 months" value={mod} min={0} max={6} onChange={setMod} hint="Moderate = needed oral steroids and/or antibiotics" />
          <Toggle label="Any exacerbation leading to hospitalization" on={hosp} onChange={setHosp} />
        </div>
        <div className="space-y-2">
          <Segmented label="Symptom tool" value={tool} onChange={setTool} options={[{ v: 'mmrc', l: 'mMRC' }, { v: 'cat', l: 'CAT' }]} />
          {tool === 'mmrc' ? <Slider label="mMRC grade" value={mmrc} min={0} max={4} onChange={setMmrcV} /> : <Slider label="CAT score" value={cat} min={0} max={40} onChange={setCat} />}
          <Slider label="Post-BD FEV1" value={fev1} min={10} max={120} unit="% pred" onChange={setFev1} hint="FEV1/FVC <0.70 assumed" />
        </div>
      </div>
      <svg viewBox="0 0 360 230" className="mt-3 h-auto w-full" role="img" aria-label={`ABE figure: group ${r.group}`}>
        <text x={8} y={14} fontSize={10} fontWeight={600} fill="currentColor">Spirometric grade</text>
        {[1, 2, 3, 4].map((g, k) => (
          <g key={g}>
            <rect x={8} y={22 + k * 34} width={86} height={30} rx={6} fill={hsl(GRADE_INFO[g as 1].hue, grade === g ? 0.85 : 0.2)} />
            <text x={51} y={36 + k * 34} fontSize={11} fontWeight={700} textAnchor="middle" fill={grade === g ? 'white' : 'currentColor'}>GOLD {g}</text>
            <text x={51} y={47 + k * 34} fontSize={8} textAnchor="middle" fill={grade === g ? 'white' : 'currentColor'}>{GRADE_INFO[g as 1].range}</text>
          </g>
        ))}
        <text x={51} y={176} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">FEV1 {fev1}%</text>
        <path d="M100,90 h12" stroke="currentColor" strokeOpacity={0.5} />
        <text x={236} y={14} fontSize={10} fontWeight={600} textAnchor="middle" fill="currentColor">Exacerbation history (past 12 months)</text>
        <g className={box('E')}>
          <rect x={116} y={22} width={236} height={58} rx={8} fill={fill('E', 0)} />
          <text x={234} y={44} fontSize={20} fontWeight={800} textAnchor="middle" fill="white">E</text>
          <text x={234} y={60} fontSize={9} textAnchor="middle" fill="white">≥1 moderate exacerbation</text>
          <text x={234} y={72} fontSize={9} textAnchor="middle" fill="white">or ≥1 leading to hospitalization</text>
        </g>
        <text x={234} y={96} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">0 exacerbations</text>
        <g className={box('A')}>
          <rect x={116} y={102} width={114} height={58} rx={8} fill={fill('A', 140)} />
          <text x={173} y={130} fontSize={20} fontWeight={800} textAnchor="middle" fill="white">A</text>
          <text x={173} y={148} fontSize={8.5} textAnchor="middle" fill="white">low symptoms</text>
        </g>
        <g className={box('B')}>
          <rect x={238} y={102} width={114} height={58} rx={8} fill={fill('B', 45)} />
          <text x={295} y={130} fontSize={20} fontWeight={800} textAnchor="middle" fill="white">B</text>
          <text x={295} y={148} fontSize={8.5} textAnchor="middle" fill="white">high symptoms</text>
        </g>
        <text x={173} y={176} fontSize={9} textAnchor="middle" fill="currentColor">mMRC 0-1, CAT &lt;10</text>
        <text x={295} y={176} fontSize={9} textAnchor="middle" fill="currentColor">mMRC ≥2, CAT ≥10</text>
        <text x={234} y={192} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">Symptoms</text>
        <rect x={60} y={202} width={240} height={24} rx={12} fill="hsl(var(--muted))" />
        <text x={180} y={218} fontSize={12} fontWeight={700} textAnchor="middle" fill="currentColor">Patient: GOLD {grade} {r.group}</text>
      </svg>
      <div className="mt-2">
        <Verdict tone={r.group === 'E' ? 'stop' : r.group === 'B' ? 'warn' : 'ok'} title={`Group ${r.group} (GOLD ${grade} ${r.group})`}>
          {r.reason}
          {r.legacyGroup !== r.group && ` Under the 2023-2025 rule (≥2 moderate or ≥1 hospitalization) this patient would have been group ${r.legacyGroup}.`}
          {' '}Next: {r.group === 'A' ? 'start a LAMA.' : r.group === 'B' ? 'start LABA + LAMA and assess for rehabilitation.' : 'start LABA + LAMA; consider adding ICS if blood eosinophils are ≥300 cells/µL.'}
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ initial-tx */
function InitialTx() {
  const [g, setG] = useState<Group>('E');
  const [eos, setEos] = useState(340);
  const t = initialTx(g, eos);
  const on = (k: Group) => g === k;
  return (
    <Frame id="initial-tx" title="Initial pharmacologic treatment (GOLD 2027)" sub="For a treatment-naive patient, by ABE group. Everyone also gets a short-acting rescue bronchodilator." src={['cp-gold27', 'cp-gold27-epoc', 'cp-gold23']}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Segmented label="ABE group" value={g} onChange={setG} options={[{ v: 'A', l: 'Group A' }, { v: 'B', l: 'Group B' }, { v: 'E', l: 'Group E' }]} />
        <Slider label="Blood eosinophils" value={eos} min={0} max={1000} step={10} unit=" /µL" onChange={setEos} hint="Used in group E" />
      </div>
      <svg viewBox="0 0 360 190" className="mt-3 h-auto w-full" role="img" aria-label={`Initial treatment for group ${g}: ${t.main}`}>
        <g opacity={on('E') ? 1 : 0.35}>
          <rect x={8} y={8} width={344} height={74} rx={10} fill={hsl(0, on('E') ? 0.18 : 0.08)} stroke={hsl(0, 0.8)} strokeWidth={on('E') ? 2 : 1} />
          <text x={22} y={30} fontSize={16} fontWeight={800} fill={hsl(0)}>E</text>
          <rect x={46} y={18} width={130} height={30} rx={6} fill={hsl(0, on('E') && eos < 300 ? 0.85 : 0.3)} />
          <text x={111} y={37} fontSize={11} fontWeight={700} textAnchor="middle" fill="white">LABA + LAMA</text>
          <rect x={196} y={18} width={146} height={30} rx={6} fill={hsl(330, on('E') && eos >= 300 ? 0.85 : 0.25)} />
          <text x={269} y={37} fontSize={11} fontWeight={700} textAnchor="middle" fill="white">LABA + LAMA + ICS</text>
          <text x={269} y={64} fontSize={9} textAnchor="middle" fill="currentColor">consider if blood eos ≥300</text>
          <text x={111} y={64} fontSize={9} textAnchor="middle" fill="currentColor">eos &lt;300</text>
        </g>
        <g opacity={on('A') ? 1 : 0.35}>
          <rect x={8} y={94} width={168} height={74} rx={10} fill={hsl(140, on('A') ? 0.18 : 0.08)} stroke={hsl(140, 0.8)} strokeWidth={on('A') ? 2 : 1} />
          <text x={22} y={116} fontSize={16} fontWeight={800} fill={hsl(140)}>A</text>
          <rect x={46} y={104} width={118} height={30} rx={6} fill={hsl(140, on('A') ? 0.85 : 0.3)} />
          <text x={105} y={123} fontSize={11} fontWeight={700} textAnchor="middle" fill="white">LAMA</text>
          <text x={92} y={152} fontSize={8.5} textAnchor="middle" fill="currentColor">SABD only if LAMA unavailable</text>
        </g>
        <g opacity={on('B') ? 1 : 0.35}>
          <rect x={184} y={94} width={168} height={74} rx={10} fill={hsl(45, on('B') ? 0.2 : 0.08)} stroke={hsl(45, 0.8)} strokeWidth={on('B') ? 2 : 1} />
          <text x={198} y={116} fontSize={16} fontWeight={800} fill={hsl(40)}>B</text>
          <rect x={222} y={104} width={118} height={30} rx={6} fill={hsl(45, on('B') ? 0.85 : 0.3)} />
          <text x={281} y={123} fontSize={11} fontWeight={700} textAnchor="middle" fill="white">LABA + LAMA</text>
          <text x={268} y={152} fontSize={8.5} textAnchor="middle" fill="currentColor">+ rehabilitation assessment</text>
        </g>
        <text x={180} y={184} fontSize={9} textAnchor="middle" fill="currentColor" className="text-muted-foreground">Concomitant asthma: treat as asthma (ICS-containing). Otherwise LABA + ICS is not encouraged.</text>
      </svg>
      <div className="mt-2">
        <Verdict tone="info" title={`Group ${g}: start ${t.main}`}>
          <ul className="list-disc pl-5">{t.detail.map((d) => <li key={d}>{d}</li>)}</ul>
        </Verdict>
      </div>
    </Frame>
  );
}

/* ═════════════ followup-tx */
const THERAPY_LABEL: Record<Therapy, string> = { none: 'None', lama: 'LAMA', laba: 'LABA', laba_lama: 'LABA+LAMA', laba_ics: 'LABA+ICS', triple: 'Triple' };
function FollowupTx() {
  const [s, setS] = useState<FollowInput>({ current: 'laba_lama', problem: 'exac', eos: 80, chronicBronchitis: true, fev1Pct: 42, smoker: 'former', pneumonia: false });
  const up = (p: Partial<FollowInput>) => setS({ ...s, ...p });
  const r = followUp(s);
  const nodes: { id: string; label: string; x: number; y: number; on: (t: Therapy) => boolean }[] = [
    { id: 'mono', label: 'LABA or LAMA', x: 50, y: 60, on: (t) => t === 'lama' || t === 'laba' },
    { id: 'dual', label: 'LABA + LAMA', x: 150, y: 30, on: (t) => t === 'laba_lama' },
    { id: 'lics', label: 'LABA + ICS', x: 150, y: 92, on: (t) => t === 'laba_ics' },
    { id: 'trip', label: 'LABA+LAMA+ICS', x: 255, y: 60, on: (t) => t === 'triple' },
  ];
  const nextId = r.headline.includes('LABA + LAMA + ICS') || r.headline.includes('Add a LAMA') ? 'trip' : r.headline.startsWith('Escalate to LABA + LAMA') || r.headline.startsWith('Switch to LABA + LAMA') ? 'dual' : 'addon';
  const kindTone: Record<string, string> = { escalate: 'bg-rose-500/15', add: 'bg-sky-500/15', switch: 'bg-amber-500/15', review: 'bg-muted', deescalate: 'bg-violet-500/15' };
  return (
    <Frame id="followup-tx" title="Follow-up treatment: GOLD algorithm" sub="Already on treatment? Pick the dominant problem. If both dyspnea and exacerbations, follow the exacerbation track. One moderate exacerbation is enough to act (GOLD 2026)." src={['cp-gold26-key', 'cp-cazzola26', 'cp-gold23']}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Segmented label="Current maintenance" value={s.current} onChange={(v) => up({ current: v })} options={(Object.keys(THERAPY_LABEL) as Therapy[]).map((k) => ({ v: k, l: THERAPY_LABEL[k] }))} />
        <Segmented label="Dominant problem" value={s.problem} onChange={(v) => up({ problem: v })} options={[{ v: 'dyspnea', l: 'Dyspnea' }, { v: 'exac', l: 'Exacerbations' }]} />
        <Slider label="Blood eosinophils" value={s.eos} min={0} max={1000} step={10} unit=" /µL" onChange={(v) => up({ eos: v })} />
        <Slider label="Post-BD FEV1" value={s.fev1Pct} min={10} max={120} unit="% pred" onChange={(v) => up({ fev1Pct: v })} />
        <Segmented label="Smoking" value={s.smoker} onChange={(v) => up({ smoker: v })} options={[{ v: 'current', l: 'Current' }, { v: 'former', l: 'Former' }, { v: 'never', l: 'Never' }]} />
        <div className="space-y-2">
          <Toggle label="Chronic bronchitis (cough and sputum)" on={s.chronicBronchitis} onChange={(v) => up({ chronicBronchitis: v })} />
          <Toggle label="Pneumonia or ICS side effects" on={s.pneumonia} onChange={(v) => up({ pneumonia: v })} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[{ l: 'Low-eos exacerbator', p: { current: 'laba_lama', problem: 'exac', eos: 80, chronicBronchitis: true, fev1Pct: 42, smoker: 'former', pneumonia: false } }, { l: 'Eos 350 on triple', p: { current: 'triple', problem: 'exac', eos: 350, chronicBronchitis: true, fev1Pct: 48, smoker: 'former', pneumonia: false } }, { l: 'Breathless on dual', p: { current: 'laba_lama', problem: 'dyspnea', eos: 150, chronicBronchitis: false, fev1Pct: 55, smoker: 'never', pneumonia: false } }, { l: 'Pneumonia on triple', p: { current: 'triple', problem: 'exac', eos: 60, chronicBronchitis: false, fev1Pct: 60, smoker: 'former', pneumonia: true } }].map((p) => (
          <button key={p.l} type="button" onClick={() => setS(p.p as FollowInput)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{p.l}</button>
        ))}
      </div>
      <svg viewBox="0 0 360 130" className="mt-3 h-auto w-full" role="img" aria-label="Treatment ladder with current and next step">
        <defs><marker id="cp-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker></defs>
        <g stroke="currentColor" strokeOpacity={0.5} fill="none" markerEnd="url(#cp-arr)">
          <path d="M92,55 L108,36" /><path d="M92,65 L108,86" /><path d="M196,34 L212,54" /><path d="M196,88 L212,68" /><path d="M304,60 L318,60" />
        </g>
        {nodes.map((n) => {
          const cur = n.on(s.current);
          const nxt = n.id === nextId && !cur;
          return (
            <g key={n.id}>
              <rect x={n.x - 44} y={n.y - 14} width={88} height={28} rx={7} fill={cur ? hsl(210, 0.85) : nxt ? hsl(0, 0.8) : 'hsl(var(--muted))'} stroke={nxt ? hsl(0) : 'none'} strokeWidth={2} />
              <text x={n.x} y={n.y + 4} fontSize={10} fontWeight={700} textAnchor="middle" fill={cur || nxt ? 'white' : 'currentColor'}>{n.label}</text>
            </g>
          );
        })}
        <rect x={320} y={28} width={36} height={64} rx={7} fill={nextId === 'addon' && s.current !== 'none' ? hsl(0, 0.8) : 'hsl(var(--muted))'} />
        <text x={338} y={52} fontSize={8} fontWeight={700} textAnchor="middle" fill={nextId === 'addon' && s.current !== 'none' ? 'white' : 'currentColor'}>Add-</text>
        <text x={338} y={63} fontSize={8} fontWeight={700} textAnchor="middle" fill={nextId === 'addon' && s.current !== 'none' ? 'white' : 'currentColor'}>ons</text>
        <text x={338} y={104} fontSize={7} textAnchor="middle" fill="currentColor" className="text-muted-foreground">roflu, azithro,</text>
        <text x={338} y={113} fontSize={7} textAnchor="middle" fill="currentColor" className="text-muted-foreground">biologic, ensif.</text>
        <g fontSize={9} fill="currentColor"><rect x={8} y={110} width={10} height={10} rx={2} fill={hsl(210, 0.85)} /><text x={22} y={119}>current</text><rect x={70} y={110} width={10} height={10} rx={2} fill={hsl(0, 0.8)} /><text x={84} y={119}>next step</text></g>
      </svg>
      <div className="mt-2" aria-live="polite">
        <div className="rounded-xl border-2 border-primary/50 bg-primary/5 p-3 font-semibold">Next: {r.headline}</div>
        <ol className="mt-2 space-y-1.5">
          {r.steps.map((st) => (
            <li key={st.title} className={cn('rounded-xl p-2 text-sm', kindTone[st.kind])}>
              <span className="font-medium">{st.title}.</span> <span className="text-muted-foreground">{st.why}</span>
            </li>
          ))}
        </ol>
      </div>
    </Frame>
  );
}

/* ═════════════ eos-ics */
const FAVOR = ['History of hospitalization for an exacerbation', '≥2 moderate exacerbations per year', 'Blood eosinophils ≥300 cells/µL', 'History of, or concomitant, asthma'];
const CONSIDER = ['1 moderate exacerbation per year', 'Blood eosinophils 100-299 cells/µL'];
const AGAINST = ['Repeated pneumonia events', 'Blood eosinophils <100 cells/µL', 'History of mycobacterial infection'];
function EosIcs() {
  const [eos, setEos] = useState(220);
  const [ticks, setTicks] = useState<Record<string, boolean>>({ '1 moderate exacerbation per year': true });
  const svgWrap = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const X0 = 0, X1 = 600, W = 360, PL = 44, PR = 12;
  const fromPointer = (e: RPointerEvent<HTMLDivElement>) => {
    const el = svgWrap.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const v = X0 + ((px - PL) / (W - PL - PR)) * (X1 - X0);
    setEos(Math.round(Math.min(X1, Math.max(X0, v)) / 10) * 10);
  };
  const z = eosZone(eos);
  const curve: [number, number][] = Array.from({ length: 61 }, (_, k) => [k * 10, icsEffect(k * 10)]);
  const eosAuto = (item: string) => (item.includes('≥300') ? eos >= 300 : item.includes('100-299') ? eos >= 100 && eos < 300 : item.includes('<100') ? eos < 100 : !!ticks[item]);
  const isEos = (item: string) => item.startsWith('Blood eosinophils');
  const nF = FAVOR.filter(eosAuto).length, nC = CONSIDER.filter(eosAuto).length, nA = AGAINST.filter(eosAuto).length;
  const tone = nA > 0 && nF === 0 ? 'stop' : nF > 0 && nA === 0 ? 'ok' : nF > 0 && nA > 0 ? 'warn' : nC > 0 ? 'info' : 'info';
  const title = nA > 0 && nF === 0 ? 'Against ICS' : nF > 0 && nA === 0 ? 'Strongly favors adding ICS' : nF > 0 && nA > 0 ? 'Conflicting factors: weigh them individually' : nC > 0 ? 'Consider ICS' : 'No ICS indication yet';
  const col = (label: string, items: string[], h: number) => (
    <div className="rounded-xl border p-2" style={{ borderColor: hsl(h, 0.5) }}>
      <div className="mb-1 text-sm font-semibold" style={{ color: hsl(h) }}>{label}</div>
      <ul className="space-y-1">
        {items.map((it) => (
          <li key={it}>
            <label className={cn('flex items-start gap-2 text-xs', isEos(it) && 'opacity-80')}>
              <input type="checkbox" checked={eosAuto(it)} disabled={isEos(it)} onChange={(e) => setTicks({ ...ticks, [it]: e.target.checked })} className="mt-0.5" />
              <span>{it}{isEos(it) && ' (set by the slider)'}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <Frame id="eos-ics" title="Blood eosinophils and ICS benefit" sub="A continuum, not an on/off switch: little effect below 100 cells/µL, strong likelihood of benefit from 300. Drag the patient marker." src={['cp-gold23', 'cp-agusti18', 'cp-cazzola26']}>
      <div ref={svgWrap} className="touch-none select-none" onPointerDown={(e) => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); fromPointer(e); }} onPointerMove={(e) => dragging.current && fromPointer(e)} onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
        <Plot w={W} h={220} x={[X0, X1]} y={[0, 1.05]} xLabel="Blood eosinophils (cells/µL)" yLabel="ICS effect (schematic)" xTicks={[0, 100, 200, 300, 400, 500, 600]} yTicks={[0, 0.5, 1]} title={`ICS effect curve, patient at ${eos} cells per microliter`} pad={{ l: PL, r: PR, t: 14, b: 36 }}>
          {(sx, sy) => (
            <g>
              <rect x={sx(0)} y={sy(1.05)} width={sx(100) - sx(0)} height={sy(0) - sy(1.05)} fill={hsl(0, 0.1)} />
              <rect x={sx(100)} y={sy(1.05)} width={sx(300) - sx(100)} height={sy(0) - sy(1.05)} fill={hsl(45, 0.12)} />
              <rect x={sx(300)} y={sy(1.05)} width={sx(600) - sx(300)} height={sy(0) - sy(1.05)} fill={hsl(140, 0.1)} />
              <text x={sx(50)} y={sy(0.95)} fontSize={9} textAnchor="middle" fill={hsl(0)}>&lt;100</text>
              <text x={sx(200)} y={sy(0.95)} fontSize={9} textAnchor="middle" fill={hsl(40)}>100-299</text>
              <text x={sx(450)} y={sy(0.95)} fontSize={9} textAnchor="middle" fill={hsl(140)}>≥300</text>
              <path d={pathOf(curve, sx, sy)} fill="none" stroke="hsl(var(--primary))" strokeWidth={2.5} />
              <line x1={sx(eos)} x2={sx(eos)} y1={sy(0)} y2={sy(icsEffect(eos))} stroke="currentColor" strokeDasharray="3 3" />
              <circle cx={sx(eos)} cy={sy(icsEffect(eos))} r={8} fill="hsl(var(--primary))" stroke="white" strokeWidth={2} style={{ cursor: 'grab' }} />
            </g>
          )}
        </Plot>
      </div>
      <Slider label="Patient blood eosinophils" value={eos} min={0} max={600} step={10} unit=" /µL" onChange={setEos} />
      <div className="mt-2"><Verdict tone={z.tone} title={`${eos} cells/µL: ${z.zone} zone`}>{z.text}. Curve shape is schematic; GOLD shows the effect rising continuously across the range. Eosinophils predict ICS benefit only in patients who exacerbate.</Verdict></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {col('Strongly favors', FAVOR, 140)}
        {col('Favors (consider)', CONSIDER, 45)}
        {col('Against', AGAINST, 0)}
      </div>
      <div className="mt-3"><Verdict tone={tone} title={title}>Strongly favoring: {nF}. Consider: {nC}. Against: {nA}. These factors apply when adding ICS to one or two long-acting bronchodilators, judged on exacerbations despite that therapy.</Verdict></div>
    </Frame>
  );
}

/* ═════════════ copd-drugs */
function CopdDrugs() {
  return (
    <Sorter id="copd-drugs" title="COPD drugs: sort by class" sub="Tap the class. Feedback gives the mechanism and the adverse effect to remember." src={['cp-gold23', 'cp-lbl-roflumilast', 'cp-lbl-ohtuvayre', 'cp-lbl-dupixent', 'cp-lbl-nucala', 'cp-albert11']}
      buckets={[
        { id: 'saba', label: 'SABA', hue: 200 }, { id: 'sama', label: 'SAMA', hue: 170 }, { id: 'laba', label: 'LABA', hue: 220 }, { id: 'lama', label: 'LAMA', hue: 150 },
        { id: 'ics', label: 'ICS', hue: 30 }, { id: 'pde', label: 'PDE inhibitor', hue: 280 }, { id: 'mac', label: 'Macrolide', hue: 330 }, { id: 'bio', label: 'Biologic', hue: 260 },
      ]}
      items={[
        { text: 'Tiotropium', bucket: 'lama', why: 'Once-daily LAMA: blocks M3 receptors on airway smooth muscle. Dry mouth; urinary retention and acute angle-closure glaucoma risk.' },
        { text: 'Salmeterol', bucket: 'laba', why: 'Twice-daily LABA: β2 agonist raises cAMP and relaxes airway smooth muscle. Tremor, palpitations, hypokalemia. Never alone in asthma.' },
        { text: 'Roflumilast', bucket: 'pde', why: 'Oral PDE4 inhibitor (anti-inflammatory, not a bronchodilator), 500 µg daily. Diarrhea, weight loss, psychiatric events including suicidality; avoid in Child-Pugh B/C.' },
        { text: 'Albuterol', bucket: 'saba', why: 'Short-acting β2 agonist rescue, onset within minutes. Tremor, tachycardia, hypokalemia.' },
        { text: 'Umeclidinium', bucket: 'lama', why: 'Once-daily LAMA (Ellipta, with vilanterol in IMPACT). Anticholinergic effects: dry mouth, urinary retention.' },
        { text: 'Dupilumab', bucket: 'bio', why: 'Anti-IL-4Rα antibody blocking IL-4 and IL-13 signaling; 300 mg SC every 2 weeks for COPD with an eosinophilic phenotype. Adverse events were similar to placebo in BOREAS and NOTUS.' },
        { text: 'Budesonide', bucket: 'ics', why: 'Inhaled corticosteroid. In COPD: pneumonia risk, oral candidiasis, hoarseness; benefit tracks blood eosinophils.' },
        { text: 'Ipratropium', bucket: 'sama', why: 'Short-acting muscarinic antagonist, often nebulized with albuterol in exacerbations. Dry mouth, urinary retention.' },
        { text: 'Formoterol', bucket: 'laba', why: 'LABA with fast onset; twice daily. Tremor, palpitations.' },
        { text: 'Ensifentrine', bucket: 'pde', why: 'Inhaled (nebulized) dual PDE3/PDE4 inhibitor, 3 mg twice daily: bronchodilator plus anti-inflammatory. FDA-approved June 2024. Paradoxical bronchospasm; back pain, hypertension, diarrhea.' },
        { text: 'Glycopyrronium', bucket: 'lama', why: 'LAMA (glycopyrrolate), part of ETHOS triple therapy. Anticholinergic effects.' },
        { text: 'Azithromycin', bucket: 'mac', why: 'Macrolide 250 mg daily reduced exacerbations (HR 0.73; Albert NEJM 2011). Hearing decrement, QT prolongation, resistance; works better in former smokers.' },
        { text: 'Fluticasone', bucket: 'ics', why: 'Inhaled corticosteroid (furoate in IMPACT triple). Pneumonia (HR 1.53 for triple vs UMEC/VI in IMPACT), thrush.' },
        { text: 'Olodaterol', bucket: 'laba', why: 'Once-daily LABA, paired with tiotropium. Tremor, palpitations.' },
        { text: 'Mepolizumab', bucket: 'bio', why: 'Anti-IL-5 antibody, 100 mg SC every 4 weeks; FDA-approved for COPD in May 2025 after MATINEE. Adverse events were similar to placebo in MATINEE.' },
        { text: 'Aclidinium', bucket: 'lama', why: 'Twice-daily LAMA. Anticholinergic effects.' },
        { text: 'Vilanterol', bucket: 'laba', why: 'Once-daily LABA in Ellipta combinations. Tremor, palpitations.' },
        { text: 'Beclometasone', bucket: 'ics', why: 'Inhaled corticosteroid (in a beclometasone/formoterol/glycopyrronium triple). Pneumonia, dysphonia, candidiasis.' },
        { text: 'Indacaterol', bucket: 'laba', why: 'Once-daily LABA. Tremor, palpitations.' },
      ]}
    />
  );
}

export const TOOLS_COPD: Record<string, () => ReactElement> = {
  'gold-grade': () => <GoldGradeTool />,
  'cat-score': () => <CatScore />,
  'mmrc': () => <Mmrc />,
  'abe-tool': () => <AbeTool />,
  'initial-tx': () => <InitialTx />,
  'followup-tx': () => <FollowupTx />,
  'eos-ics': () => <EosIcs />,
  'copd-drugs': () => <CopdDrugs />,
};
