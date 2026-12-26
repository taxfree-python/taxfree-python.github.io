'use client';

import { useState } from 'react';
import { neutral } from '@/lib/tokens';
import data from './pca.json';
import { blue, orange } from './palette';
import styles from './Representation.module.css';

type Panel = {
  /** PC1 and PC2 of b = 0..30. */
  points: [number, number][];
  /** Fraction of the variance that PC1 and PC2 capture together. */
  variance: number;
  /** Fourier fraction of k = 1..15. */
  power: number[];
  movement: number;
};

/** The symbol in parentheses is the operator token in the input. */
const stateLabels = {
  initial: '学習前 (+)',
  pretrain: '足し算を学習 (+)',
  before: '追加学習前 (◇)',
  sub_lora_r4: '引き算 LoRA (◇)',
  mul_lora_r4: '掛け算 LoRA (◇)',
  sub_full: '引き算 全更新 (◇)',
  mul_full: '掛け算 全更新 (◇)',
} as const;
type State = keyof typeof stateLabels;

const comparisons: { from: State; to: State }[] = [
  { from: 'initial', to: 'pretrain' },
  { from: 'pretrain', to: 'before' },
  { from: 'before', to: 'sub_lora_r4' },
  { from: 'before', to: 'mul_lora_r4' },
  { from: 'before', to: 'sub_full' },
  { from: 'before', to: 'mul_full' },
];
const layerLabels = ['入力', '1 層目', '2 層目'];
const seeds = data as { seed: number; layers: { panels: Record<State, Panel> }[] }[];

type Shape = 'dot' | 'square';
const colors: Record<Shape, string> = { dot: blue, square: orange };

const percent = (fraction: number) => `${(100 * fraction).toFixed(1)}%`;

function Mark({ shape, x, y, r, selected = false }: {
  shape: Shape; x: number; y: number; r: number; selected?: boolean;
}) {
  const paint = selected
    ? { fill: neutral.ink, stroke: colors[shape], strokeWidth: 3 }
    : { fill: colors[shape] };
  return shape === 'dot'
    ? <circle cx={x} cy={y} r={r} {...paint} />
    : <rect x={x - r} y={y - r} width={2 * r} height={2 * r} {...paint} />;
}

/** `extent` is the largest absolute coordinate the plot has to hold; the origin is the centre. */
function Scatter({ state, panel, shape, extent, b }: {
  state: State; panel: Panel; shape: Shape; extent: number; b: number;
}) {
  const points = panel.points.map(([x, y]) => ({ x: 84 * x / extent, y: -84 * y / extent }));
  const selected = points[b]!;
  const inward = selected.x > 0 ? -1 : 1;
  return (
    <div>
      <div style={{ color: colors[shape] }}>{stateLabels[state]}</div>
      <svg className={styles.scatter} viewBox="-100 -120 200 240" role="img"
        aria-label={`${stateLabels[state]} の PCA。PC1 と PC2 で分散の ${percent(panel.variance)}`}>
        <rect x={-96} y={-96} width={192} height={192} fill="none" stroke={neutral.line} />
        <path d="M-96 0H96M0 96V-96" stroke={neutral.lineStrong} />
        <text x={0} y={-103} textAnchor="middle" fill={neutral.muted}>PC2</text>
        <text x={96} y={114} textAnchor="end" fill={neutral.muted}>PC1</text>
        {points.map((point, i) => i !== b && (
          <Mark key={i} shape={shape} x={point.x} y={point.y} r={3.2} />
        ))}
        <Mark shape={shape} x={selected.x} y={selected.y} r={6.5} selected />
        <text x={selected.x + 13 * inward} y={selected.y + (selected.y > 0 ? -9 : 19)}
          textAnchor={inward > 0 ? 'start' : 'end'} fill={neutral.ink}
          stroke={neutral.bg} strokeWidth={4} paintOrder="stroke">b = {b}</text>
      </svg>
      <div className={styles.variance}>PC1 + PC2: {percent(panel.variance)}</div>
    </div>
  );
}

const plot = { left: 58, right: 474, top: 14, bottom: 184 };
const step = (plot.right - plot.left) / 15;

function Frequencies({ series }: { series: { state: State; panel: Panel; shape: Shape }[] }) {
  const x = (k: number) => plot.left + (k - 0.5) * step;
  const y = (fraction: number) => plot.bottom - fraction / 0.5 * (plot.bottom - plot.top);
  return (
    <div>
      <div className={styles.legend}>
        <span>周波数ごとの割合</span>
        {series.map(({ state, shape }) => (
          <span key={shape} style={{ color: colors[shape] }}>
            <svg viewBox="-6 -6 12 12" aria-hidden="true"><Mark shape={shape} x={0} y={0} r={4.5} /></svg>
            {stateLabels[state]}
          </span>
        ))}
      </div>
      <svg className={styles.frequencies} viewBox="0 0 480 236" role="img"
        aria-label={`周波数 k = 1 から 15 の割合。${series.map(({ state, panel }) => {
          const top = Math.max(...panel.power);
          return `${stateLabels[state]} の最大は k = ${panel.power.indexOf(top) + 1} の ${percent(top)}`;
        }).join('、')}`}>
        {[0, 0.25, 0.5].map(tick => (
          <g key={tick}>
            <path d={`M${plot.left} ${y(tick)}H${plot.right}`} stroke={tick === 0 ? neutral.lineStrong : neutral.line} />
            <text x={plot.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="central" fill={neutral.muted}>
              {100 * tick}%
            </text>
          </g>
        ))}
        {Array.from({ length: 15 }, (_, i) => (
          <text key={i} x={x(i + 1)} y={plot.bottom + 21} textAnchor="middle" fill={neutral.muted}>{i + 1}</text>
        ))}
        <text x={(plot.left + plot.right) / 2} y={230} textAnchor="middle" fill={neutral.muted}>k</text>
        {series.map(({ panel, shape }) => panel.power.map((fraction, i) => {
          const cx = x(i + 1) + (shape === 'dot' ? -5.5 : 5.5);
          return (
            <g key={`${shape}-${i}`}>
              <path d={`M${cx} ${plot.bottom}V${y(fraction)}`} stroke={colors[shape]} strokeWidth={2} />
              <Mark shape={shape} x={cx} y={y(fraction)} r={4.5} />
            </g>
          );
        }))}
      </svg>
    </div>
  );
}

export function Representation() {
  const [run, setRun] = useState(0);
  const [layer, setLayer] = useState(2);
  const [comparison, setComparison] = useState(2);
  const [zoom, setZoom] = useState(false);
  const [b, setB] = useState(5);
  const { panels } = seeds[run]!.layers[layer]!;
  const { from, to } = comparisons[comparison]!;
  // Random initialization precedes weight decay and has a much wider range.
  const extent = Math.max(...Object.entries(panels)
    .filter(([key]) => key !== 'initial')
    .flatMap(([, panel]) => panel.points.flat().map(Math.abs)));
  const leftExtent = from === 'initial' ? Math.max(...panels.initial.points.flat().map(Math.abs)) : extent;
  return (
    <div className={`article-figure ${styles.figure}`} data-block="representation">
      <div className={styles.selects}>
        <label>
          seed
          <select value={run} onChange={event => setRun(Number(event.currentTarget.value))}>
            {seeds.map(({ seed }, i) => <option key={seed} value={i}>{seed}</option>)}
          </select>
        </label>
        <label>
          層
          <select value={layer} onChange={event => setLayer(Number(event.currentTarget.value))}>
            {layerLabels.map((label, i) => <option key={label} value={i}>{label}</option>)}
          </select>
        </label>
        <label>
          比較
          <select value={comparison} onChange={event => setComparison(Number(event.currentTarget.value))}>
            {comparisons.map((pair, i) => (
              <option key={`${pair.from}-${pair.to}`} value={i}>
                {['足し算の学習前後', '演算記号の変更', '引き算 LoRA (rank 4)', '掛け算 LoRA (rank 4)', '引き算 全更新', '掛け算 全更新'][i]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {from === 'initial' && (
        <label>
          <input type="checkbox" checked={zoom} onChange={event => setZoom(event.currentTarget.checked)} />
          右図だけ拡大 (×{(leftExtent / extent).toFixed(1)})
        </label>
      )}
      <div className={styles.pair}>
        <Scatter state={from} panel={panels[from]} shape="dot" extent={leftExtent} b={b} />
        <Scatter state={to} panel={panels[to]} shape="square" extent={zoom ? extent : leftExtent} b={b} />
      </div>
      <label className={styles.slider}>
        <span>b = {b}</span>
        0
        <input type="range" min={0} max={30} step={1} value={b} aria-label="b"
          onChange={event => setB(event.currentTarget.valueAsNumber)} />
        30
      </label>
      <Frequencies series={[
        { state: from, panel: panels[from], shape: 'dot' },
        { state: to, panel: panels[to], shape: 'square' },
      ]} />
    </div>
  );
}
