'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { neutral } from '@/lib/tokens';
import { Tex } from '../2026-09-26/TeX';
import { blue, orange } from './palette';
import styles from './TransferMovie.module.css';

type Row = {
  step: number;
  xy: number[];
  r2: number;
  plane_r2: number;
  validation_accuracy: number;
};
type Recording = { units: number; k: number; rows: Row[] };

const modulus = 97;
const percent = (value: number) => `${(100 * value).toFixed(1)}%`;
const steps = (value: number) => value.toLocaleString('ja-JP');

function project(row: Row, units: number) {
  const sum = new Float64Array(modulus);
  const diff = new Float64Array(modulus);
  let mean = 0;
  let total = 0;
  const points = Array.from({ length: modulus ** 2 }, (_, i) => {
    const a = Math.floor(i / modulus);
    const b = i % modulus;
    const x = row.xy[2 * i]! / units;
    const y = row.xy[2 * i + 1]! / units;
    const s = (a + b) % modulus;
    const d = (a - b + modulus) % modulus;
    sum[s] = sum[s]! + x / modulus;
    diff[d] = diff[d]! + x / modulus;
    mean += x / modulus ** 2;
    total += x * x;
    return { x, y, sum: s, diff: d };
  });
  const share = (values: Float64Array) =>
    modulus * values.reduce((n, v) => n + (v - mean) ** 2, 0) / (total - modulus ** 2 * mean ** 2);
  return { points, sum, diff, sumR: share(sum), diffR: share(diff) };
}

type Projection = ReturnType<typeof project>;

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

type Selection = { delta: number; onlySelected: boolean };

function Plane({ points, delta, onlySelected }: Pick<Projection, 'points'> & Selection) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    const scale = 5.5;
    ctx.setTransform(1, 0, 0, -1, 720, 560);
    ctx.clearRect(-720, -560, 1440, 1120);
    ctx.fillStyle = neutral.lineStrong;
    ctx.fillRect(-720, 0, 1440, 3);
    ctx.fillRect(0, -560, 3, 1120);
    if (!onlySelected) {
      ctx.fillStyle = `${neutral.ink}20`;
      for (const { x, y } of points) dot(ctx, x * scale, y * scale, 3);
    }
    const group = points.filter(p => p.diff === delta);
    const cx = group.reduce((v, p) => v + p.x, 0) * scale / modulus;
    const cy = group.reduce((v, p) => v + p.y, 0) * scale / modulus;
    ctx.fillStyle = blue;
    for (const { x, y } of group) dot(ctx, x * scale, y * scale, 9);
    ctx.fillStyle = neutral.bg;
    ctx.fillRect(cx - 19, cy - 19, 38, 38);
    ctx.fillStyle = orange;
    ctx.fillRect(cx - 14, cy - 14, 28, 28);
  }, [points, delta, onlySelected]);
  return <canvas ref={canvas} width={1440} height={1120} role="img"
    aria-label={`足し算の平面上の${onlySelected ? '' : '全入力と、'}差が ${delta} の 97 点とその重心`} />;
}

function Wave({ frame, axis, delta, onlySelected }: Selection & {
  frame: Projection; axis: 'sum' | 'diff';
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sum = axis === 'sum';
  const label = `${sum ? '和' : '差'}　(a ${sum ? '+' : '−'} b) mod 97`;
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    const X = (t: number) => 58 + t * 6.65;
    const Y = (v: number) => 131 - v * .92;
    ctx.clearRect(0, 0, 720, 305);
    ctx.font = `23px ${getComputedStyle(canvas.current!).fontFamily}`;
    ctx.textAlign = 'right';
    for (const v of [-100, 0, 100]) {
      ctx.fillStyle = v === 0 ? neutral.lineStrong : neutral.line;
      ctx.fillRect(55, Y(v), 650, 1.5);
      ctx.fillStyle = neutral.muted;
      ctx.fillText(String(v), 49, Y(v) + 8);
    }
    ctx.textAlign = 'center';
    for (const t of [0, 24, 48, 72, 96]) ctx.fillText(String(t), X(t), 293);
    if (!onlySelected) {
      ctx.fillStyle = `${neutral.ink}28`;
      for (const p of frame.points) {
        ctx.fillRect(X(p[axis]) - 1.6, Y(p.x) - 1.6, 3.2, 3.2);
      }
    }
    ctx.fillStyle = `${blue}cc`;
    for (const p of frame.points) {
      if (p.diff === delta) dot(ctx, X(p[axis]), Y(p.x), 4.5);
    }
    ctx.strokeStyle = orange;
    ctx.lineWidth = 3;
    ctx.beginPath();
    frame[axis].forEach((value, t) => ctx.lineTo(X(t), Y(value)));
    ctx.stroke();
  }, [axis, frame, delta, onlySelected]);
  return (
    <div>
      <div className={styles.waveTitle}>
        <span>{sum ? '和' : '差'}　<Tex tex={`(a ${sum ? '+' : '-'} b)\\bmod 97`} /></span>
        <span>R² = {percent(sum ? frame.sumR : frame.diffR)}</span>
      </div>
      <canvas ref={canvas} width={720} height={305} role="img"
        aria-label={`${label}、${onlySelected ? `差が ${delta} の 97 点` : '全入力'}と全組の平均線`} />
    </div>
  );
}

function Player({ rows, units, k }: Recording) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [delta, setDelta] = useState(52);
  const [onlySelected, setOnlySelected] = useState(true);
  const last = rows.length - 1;
  const row = rows[index]!;
  const frame = useMemo(() => project(row, units), [row, units]);

  useEffect(() => {
    if (!playing) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pause = () => setPlaying(false);
    motion.addEventListener('change', pause);
    const timer = window.setTimeout(() => {
      setIndex(index + 1);
      if (index + 1 === last) pause();
    }, motion.matches ? 1200 : 600);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', pause);
    };
  }, [playing, index, last]);

  function seek(next: number) {
    setPlaying(false);
    setIndex(next);
  }

  return (
    <>
      <div className={styles.plots}>
        <div>
          <div className={styles.waveTitle}>
            <span>足し算で選んだ平面　<Tex tex={`k=${k}`} /></span>
          </div>
          <Plane points={frame.points} delta={delta} onlySelected={onlySelected} />
          <div className={styles.key}>
            <span style={{ color: blue }}>● 差が {delta} の入力</span>
            <span style={{ color: orange }}>■ 重心</span>
          </div>
        </div>
        <div className={styles.waves}>
          <Wave frame={frame} axis="sum" delta={delta} onlySelected={onlySelected} />
          <Wave frame={frame} axis="diff" delta={delta} onlySelected={onlySelected} />
        </div>
      </div>
      <div className={styles.controls}>
        <span>{steps(row.step)} step</span>
        <button type="button" onClick={() => {
          if (index === last) setIndex(0);
          setPlaying(!playing);
        }}>{playing ? '一時停止' : '再生'}</button>
        <button type="button" aria-label="前の測定点" disabled={index === 0} onClick={() => seek(index - 1)}>‹</button>
        <input type="range" min={0} max={last} value={index} aria-label="学習の測定点"
          aria-valuetext={`${steps(row.step)} step`} onChange={e => seek(e.currentTarget.valueAsNumber)} />
        <button type="button" aria-label="次の測定点" disabled={index === last} onClick={() => seek(index + 1)}>›</button>
      </div>
      <div className={styles.row}>
        <label className={styles.delta}>
          差 <input type="range" min={0} max={modulus - 1} value={delta} aria-label="選択する差"
            onChange={e => setDelta(e.currentTarget.valueAsNumber)} />
          <span>{delta}</span>
        </label>
        <label><input type="checkbox" checked={onlySelected} onChange={e => setOnlySelected(e.target.checked)} /> 選んだ差の 97 点だけを表示</label>
      </div>
      <div className={styles.metrics}>
        <span>差の R² (512 次元) {percent(row.r2)}</span>
        <span>Validation accuracy {percent(row.validation_accuracy)}</span>
      </div>
    </>
  );
}

export function TransferMovie() {
  const [data, setData] = useState<Recording | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/data/posts/2026-12-26/frames.json', { signal })
      .then(response => {
        if (!response.ok) throw new Error(response.statusText);
        return response.json();
      })
      .then(setData)
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  return (
    <div className={`article-figure ${styles.movie}`} data-block="transfer-movie">
      {data ? <Player {...data} /> : (
        <div role="status">{failed ? '測定データを読み込めませんでした。' : '測定データを読み込んでいます…'}</div>
      )}
    </div>
  );
}
