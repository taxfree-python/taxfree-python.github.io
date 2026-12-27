import { Fragment } from 'react';
import { neutral } from '@/lib/tokens';
import results from '@/public/lora/results.json';
import { blue, orange } from './palette';
import styles from './Transfer.module.css';

/** Accuracies are fractions of 1. */
type Row = { step: number; train: number; test: number };
/** Every run logs the same steps. */
type Run = { seed: number; task: string; method: string; history: Row[] };
type Split = 'train' | 'test';

const runs: Run[] = results;
const tasks = [
  { task: 'sub', label: '引き算' },
  { task: 'mul', label: '掛け算' },
] as const;
const methods = [
  { method: 'scratch', label: '事前学習なし' },
  { method: 'full', label: '全パラメータ' },
  { method: 'r1', label: 'LoRA (rank 1)' },
  { method: 'r4', label: 'LoRA (rank 4)' },
  { method: 'r16', label: 'LoRA (rank 16)' },
] as const;

/** Marks sit on every sixth logged row; the offsets keep the two splits apart where the curves meet. */
const markEvery = 6;
const series = [
  { split: 'train', label: '訓練', color: blue, dash: undefined, markOffset: 0 },
  { split: 'test', label: 'テスト', color: orange, dash: '5 3', markOffset: 3 },
] as const;

const maxStep = 66_000;
const stepTicks = [0, 20_000, 40_000, 60_000];
const frame = { left: 40, right: 170, top: 8, bottom: 76 };
const x = (step: number) => frame.left + step / maxStep * (frame.right - frame.left);
const y = (accuracy: number) => frame.bottom - accuracy * (frame.bottom - frame.top);

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const percent = (accuracy: number) => `${(100 * accuracy).toFixed(1)}%`;

/** Accuracy at each logged step, averaged over the seeds. */
function meanHistory(task: string, method: string): Row[] {
  const histories = runs.filter(run => run.task === task && run.method === method).map(run => run.history);
  return histories[0]!.map(({ step }, i) => ({
    step,
    train: mean(histories.map(history => history[i]!.train)),
    test: mean(histories.map(history => history[i]!.test)),
  }));
}

function Mark({ split, cx, cy, color }: { split: Split; cx: number; cy: number; color: string }) {
  if (split === 'train') return <circle cx={cx} cy={cy} r={2.6} fill={color} />;
  return <rect x={cx - 2.4} y={cy - 2.4} width={4.8} height={4.8} fill={color} />;
}

/** The panels of a column share one x axis, labelled on the bottom panel only. */
function Curves({ rows, label, labelSteps }: { rows: Row[]; label: string; labelSteps: boolean }) {
  const end = rows.at(-1)!;
  return (
    <svg className={styles.plot} viewBox={`0 0 176 ${labelSteps ? 114 : 84}`} role="img"
      aria-label={`${label}の学習曲線。${end.step.toLocaleString('en-US')} ステップで平均の訓練正解率は ${percent(end.train)}、テスト正解率は ${percent(end.test)}`}>
      {[0, 0.5, 1].map(tick => (
        <g key={tick}>
          <path d={`M${frame.left} ${y(tick)}H${frame.right}`} stroke={tick === 0 ? neutral.faint : neutral.line} />
          <text x={frame.left - 5} y={y(tick)} textAnchor="end" dominantBaseline="central"
            fill={neutral.muted}>{100 * tick}%</text>
        </g>
      ))}
      {stepTicks.map(tick => (
        <g key={tick}>
          <path d={`M${x(tick)} ${frame.bottom}v4`} stroke={neutral.faint} />
          {labelSteps && (
            <text x={x(tick)} y={frame.bottom + 16} textAnchor="middle" fill={neutral.muted}>{tick / 1000}</text>
          )}
        </g>
      ))}
      {labelSteps && (
        <text x={(frame.left + frame.right) / 2} y={frame.bottom + 33} textAnchor="middle"
          fill={neutral.muted}>ステップ数 (千)</text>
      )}
      {series.map(({ split, color, dash, markOffset }) => (
        <g key={split}>
          <polyline fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeDasharray={dash}
            points={rows.map(row => `${x(row.step).toFixed(2)},${y(row[split]).toFixed(2)}`).join(' ')} />
          {rows.filter((_, i) => i % markEvery === markOffset).map(row => (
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

/** Seed-averaged accuracy while learning a new operation: one column per operation, one row per method. */
export function Transfer() {
  return (
    <div className={`article-figure ${styles.figure}`} data-block="transfer">
      <Legend />
      <div className={styles.panels}>
        {tasks.map(({ task, label }) => <div key={task} className={styles.task}>{label}</div>)}
        {methods.map(({ method, label }, i) => (
          <Fragment key={method}>
            <div className={styles.method}>{label}</div>
            {tasks.map(({ task, label: taskLabel }) => (
              <Curves key={task} rows={meanHistory(task, method)} label={`${taskLabel}・${label}`}
                labelSteps={i === methods.length - 1} />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
