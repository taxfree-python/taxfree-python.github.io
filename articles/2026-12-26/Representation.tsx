import { neutral } from '@/lib/tokens';
import reference from '@/public/lora/reference.json';
import { blue, orange } from './palette';
import styles from './Representation.module.css';

/** Accuracies are fractions of 1. */
type Row = { step: number; train: number; test: number };
type Run = { seed: number; history: Row[] };
type Split = 'train' | 'test';

const runs: Run[] = reference;
const series = [
  { split: 'train', label: '訓練', color: blue, dash: undefined },
  { split: 'test', label: 'テスト', color: orange, dash: '5 3' },
] as const;

const threshold = 0.99;
const frame = { left: 38, right: 208, top: 10, bottom: 122 };
/** Minimum distance in pixels between two marks on one curve. */
const markGap = 22;

/** All panels share both axes, so end points compare directly across seeds. */
const maxStep = Math.max(...runs.flatMap(({ history }) => history.map(({ step }) => step)));
const x = (step: number) => frame.left + step / maxStep * (frame.right - frame.left);
const y = (accuracy: number) => frame.bottom - accuracy * (frame.bottom - frame.top);

/** The smallest 1, 2 or 5 times a power of ten that divides the axis into at most five intervals. */
const magnitude = 10 ** Math.floor(Math.log10(maxStep / 5));
const tickStep = [1, 2, 5, 10].map(factor => factor * magnitude).find(size => maxStep / size <= 5)!;
const stepTicks = Array.from({ length: Math.floor(maxStep / tickStep) + 1 }, (_, i) => i * tickStep);

const percent = (accuracy: number) => `${(100 * accuracy).toFixed(1)}%`;

/** Logged rows to mark, at least markGap apart, counted back from `offset` pixels before the end. */
function markedRows(rows: Row[], offset: number) {
  let limit = x(rows.at(-1)!.step) - offset;
  return rows.toReversed().filter(({ step }) => {
    if (x(step) > limit) return false;
    limit = x(step) - markGap;
    return true;
  });
}

function Mark({ split, cx, cy, color }: { split: Split; cx: number; cy: number; color: string }) {
  if (split === 'train') return <circle cx={cx} cy={cy} r={2.8} fill={color} />;
  return <rect x={cx - 2.6} y={cy - 2.6} width={5.2} height={5.2} fill={color} />;
}

function Curves({ seed, rows }: { seed: number; rows: Row[] }) {
  const end = rows.at(-1)!;
  return (
    <svg className={styles.plot} viewBox="0 0 220 160" role="img"
      aria-label={`seed ${seed} の学習曲線。${end.step.toLocaleString('en-US')} ステップで訓練正解率は ${percent(end.train)}、テスト正解率は ${percent(end.test)}`}>
      {[0, 0.5, 1].map(tick => (
        <g key={tick}>
          <path d={`M${frame.left} ${y(tick)}H${frame.right}`} stroke={tick === 0 ? neutral.faint : neutral.line} />
          <text x={frame.left - 6} y={y(tick)} textAnchor="end" dominantBaseline="central"
            fill={neutral.muted}>{100 * tick}%</text>
        </g>
      ))}
      {stepTicks.map(tick => (
        <g key={tick}>
          <path d={`M${x(tick)} ${frame.bottom}v4`} stroke={neutral.faint} />
          <text x={x(tick)} y={frame.bottom + 16} textAnchor="middle" fill={neutral.muted}>{tick / 1000}</text>
        </g>
      ))}
      <text x={(frame.left + frame.right) / 2} y={frame.bottom + 33} textAnchor="middle"
        fill={neutral.muted}>ステップ数 (千)</text>
      {series.map(({ split, color, dash }) => (
        <g key={split}>
          <polyline fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeDasharray={dash}
            points={rows.map(row => `${x(row.step).toFixed(2)},${y(row[split]).toFixed(2)}`).join(' ')} />
          {/* The curves meet at the end, so the training marks sit between the test marks. */}
          {markedRows(rows, split === 'train' ? markGap / 2 : 0).map(row => (
            <Mark key={row.step} split={split} cx={x(row.step)} cy={y(row[split])} color={color} />
          ))}
        </g>
      ))}
    </svg>
  );
}

function Legend() {
  return (
    <div className={styles.legend}>
      {series.map(({ split, label, color, dash }) => (
        <span key={split} className={styles.entry}>
          <span className={styles.swatch}>
            <svg viewBox="0 0 32 12" aria-hidden="true">
              <path d="M0 6H32" stroke={color} strokeWidth={1.6} strokeDasharray={dash} />
              <Mark split={split} cx={16} cy={6} color={color} />
            </svg>
          </span>
          {label}
        </span>
      ))}
    </div>
  );
}

/** Modular multiplication, one panel per seed, drawn up to the first test accuracy of 99%. */
export function Representation() {
  return (
    <div className={`article-figure ${styles.figure}`} data-block="representation">
      <Legend />
      <div className={styles.panels}>
        {runs.map(({ seed, history }) => {
          const rows = history.slice(0, history.findIndex(({ test }) => test >= threshold) + 1);
          return (
            <div key={seed} className={styles.panel}>
              <div>seed {seed}</div>
              <div className={styles.end}>{rows.at(-1)!.step.toLocaleString('en-US')} ステップで 99% 到達</div>
              <Curves seed={seed} rows={rows} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
