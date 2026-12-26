import { neutral } from '@/lib/tokens';
import data from './pca.json';
import { blue, orange } from './palette';
import styles from './Representation.module.css';

type Panel = {
  /** PC1 and PC2 of b = 0..30. */
  points: number[][];
  /** Fraction of the variance that PC1 and PC2 capture together. */
  variance: number;
  /** Fourier fraction of k = 1..15. */
  power: number[];
};
type Shape = 'circle' | 'square' | 'triangle';

const states = [
  { key: 'before', label: '追加学習前', shape: 'circle', color: blue },
  { key: 'sub_lora_r4', label: '引き算', shape: 'square', color: orange },
  { key: 'mul_lora_r4', label: '掛け算', shape: 'triangle', color: orange },
] as const;
/** Seed 42, after the second layer. */
const panels = data.find(({ seed }) => seed === 42)!.layers[2]!.panels;

const highlightedB = 5;
const highlightedK = [1, 7, 11, 15];

/** The scatter and the bars share one frame, so they line up both stacked and side by side. */
const viewBox = '0 0 200 146';
const frame = { left: 36, right: 190, top: 10, bottom: 122 };
const center = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 };
/** Pixels per PCA unit, the same for both axes and all panels. */
const scale = Math.min(...states.flatMap(({ key }) => panels[key].points.map(([x, y]) =>
  Math.min((frame.right - center.x - 8) / Math.abs(x!), (center.y - frame.top - 8) / Math.abs(y!)))));
const step = (frame.right - frame.left) / 15;

const percent = (fraction: number) => `${(100 * fraction).toFixed(1)}%`;

function Mark({ shape, x, y, color }: { shape: Shape; x: number; y: number; color: string }) {
  if (shape === 'circle') return <circle cx={x} cy={y} r={2.8} fill={color} />;
  if (shape === 'square') return <rect x={x - 2.5} y={y - 2.5} width={5} height={5} fill={color} />;
  return <path d={`M${x} ${y - 3.6}l3.4 6h-6.8z`} fill={color} />;
}

const starPath = `M${Array.from({ length: 10 }, (_, i) => {
  const radius = i % 2 === 0 ? 7 : 3;
  const angle = Math.PI * i / 5;
  return `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
}).join('L')}Z`;

function Star({ x, y }: { x: number; y: number }) {
  return (
    <path d={starPath} transform={`translate(${x} ${y})`} fill={neutral.ink}
      stroke={neutral.bg} strokeWidth={1.5} paintOrder="stroke" />
  );
}

function Scatter({ label, panel, shape, color }: {
  label: string; panel: Panel; shape: Shape; color: string;
}) {
  const points = panel.points.map(([x, y]) => ({ x: center.x + scale * x!, y: center.y - scale * y! }));
  const highlighted = points[highlightedB]!;
  return (
    <svg className={styles.scatter} viewBox={viewBox} role="img"
      aria-label={`${label}の PCA。b = 0 から 30 の 31 点。PC1 と PC2 で分散の ${percent(panel.variance)}`}>
      <rect x={frame.left} y={frame.top} width={frame.right - frame.left} height={frame.bottom - frame.top}
        fill="none" stroke={neutral.lineStrong} />
      <path d={`M${frame.left} ${center.y}H${frame.right}M${center.x} ${frame.top}V${frame.bottom}`}
        stroke={neutral.line} />
      <text x={center.x} y={frame.bottom + 17} textAnchor="middle" fill={neutral.muted}>PC1</text>
      <text transform={`translate(${frame.left - 9} ${center.y}) rotate(-90)`} textAnchor="middle"
        fill={neutral.muted}>PC2</text>
      {points.map((point, b) => b !== highlightedB && (
        <Mark key={b} shape={shape} x={point.x} y={point.y} color={color} />
      ))}
      <Star x={highlighted.x} y={highlighted.y} />
    </svg>
  );
}

function Frequencies({ label, panel, color }: { label: string; panel: Panel; color: string }) {
  const x = (k: number) => frame.left + (k - 0.5) * step;
  const height = (fraction: number) => fraction / 0.5 * (frame.bottom - frame.top);
  return (
    <svg className={styles.frequencies} viewBox={viewBox} role="img"
      aria-label={`${label}の周波数ごとの割合。${highlightedK
        .map(k => `k = ${k} は ${percent(panel.power[k - 1]!)}`).join('、')}`}>
      {[0, 0.25, 0.5].map(tick => (
        <g key={tick}>
          <path d={`M${frame.left} ${frame.bottom - height(tick)}H${frame.right}`}
            stroke={tick === 0 ? neutral.faint : neutral.line} />
          <text x={frame.left - 4} y={frame.bottom - height(tick)} textAnchor="end" dominantBaseline="central"
            fill={neutral.muted}>{100 * tick}%</text>
        </g>
      ))}
      {panel.power.map((fraction, i) => (
        <rect key={i} x={x(i + 1) - 3.5} y={frame.bottom - height(fraction)} width={7} height={height(fraction)}
          fill={color} />
      ))}
      {highlightedK.map(k => (
        <g key={k}>
          <path d={`M${x(k)} ${frame.bottom}v5`} stroke={neutral.ink} strokeWidth={1.5} />
          <text x={x(k)} y={frame.bottom + 18} textAnchor="middle" fill={neutral.ink}>{k}</text>
        </g>
      ))}
      <text x={frame.left - 9} y={frame.bottom + 18} textAnchor="end" fill={neutral.muted}>k</text>
    </svg>
  );
}

export function Representation() {
  return (
    <div className={`article-figure ${styles.figure}`} data-block="representation">
      {states.map(({ key, label, shape, color }) => (
        <div key={key} className={styles.panel}>
          <div className={styles.label}>{label}</div>
          <Scatter label={label} panel={panels[key]} shape={shape} color={color} />
          <div className={styles.variance}>2 軸で分散の {percent(panels[key].variance)}</div>
          <Frequencies label={label} panel={panels[key]} color={color} />
        </div>
      ))}
    </div>
  );
}
