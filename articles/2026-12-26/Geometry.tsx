'use client';

import { useState } from 'react';
import { neutral } from '@/lib/tokens';
import { blue, orange } from './palette';
import { Tex } from '../2026-09-26/TeX';
import styles from './Geometry.module.css';

function UpdateMatrix({ diagonal }: { diagonal: boolean }) {
  const count = diagonal ? '32' : '1,024';
  const id = diagonal ? 'diagonal-grid' : 'dense-grid';
  return (
    <div>
      <Tex tex={diagonal ? '\\Delta W=zI_{32}' : '\\Delta W=z\\mathbf{1}\\mathbf{1}^\\top'} />
      <svg viewBox="0 0 256 256" role="img" aria-label={diagonal ? '対角成分だけが変わる' : '全成分が変わる'}>
        <defs>
          <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="6.5" height="6.5" fill={diagonal ? neutral.lineStrong : blue} />
          </pattern>
        </defs>
        <rect width="256" height="256" fill={`url(#${id})`} />
        {diagonal && Array.from({ length: 32 }, (_, i) => (
          <rect key={i} x={8 * i} y={8 * i} width="6.5" height="6.5" fill={blue} />
        ))}
      </svg>
      <div>変わる重み: {count} 個</div>
      <div>rank = {diagonal ? 32 : 1}</div>
    </div>
  );
}

export function WeightUpdates() {
  return (
    <div className={`article-figure ${styles.figure}`} data-block="weight-updates">
      <div>学習する係数はどちらも <Tex tex="z" /> の 1 個 (<Tex tex="z\ne 0" />)</div>
      <div className={`${styles.planes} ${styles.updates}`}>
        <UpdateMatrix diagonal />
        <UpdateMatrix diagonal={false} />
      </div>
    </div>
  );
}

function MatrixGrid({ rows, cols, color }: {
  rows: number; cols: number; color: (row: number, col: number) => string;
}) {
  return (
    <g transform={`translate(${-cols * 5} ${-rows * 5})`}>
      {Array.from({ length: rows * cols }, (_, i) => {
        const row = Math.floor(i / cols);
        const col = i % cols;
        return <rect key={i} x={col * 10} y={row * 10} width="8.5" height="8.5"
          fill={color(row, col)} />;
      })}
    </g>
  );
}

export function LoRAFactors() {
  const [r, setR] = useState(3);
  return (
    <div className={`article-figure ${styles.figure}`} data-block="lora-factors">
      <label className={styles.control}>
        <Tex tex={`r=${r}`} />
        <span className={styles.track}>
          1
          <input type="range" min={1} max={6} value={r} aria-label="LoRA の r"
            onChange={event => setR(event.currentTarget.valueAsNumber)} />
          6
        </span>
      </label>
      <div className={styles.factorLabels}>
        <span><Tex tex="B" /><br />12 × {r}</span>
        <span><Tex tex="A" /><br />{r} × 16</span>
        <span><Tex tex="\Delta W" /><br />12 × 16</span>
      </div>
      <svg className={styles.product} viewBox="0 -62 460 124" role="img"
        aria-label={`差分の先頭 ${r} 行と先頭 ${r} 列は濃いオレンジ、重なる ${r * r} 個は白枠。残りの ${(12 - r) * (16 - r)} 個は薄いオレンジで、濃い部分の値に応じて変わる。`}>
        <g transform="translate(40 0)"><MatrixGrid rows={12} cols={r} color={() => blue} /></g>
        <g transform="translate(190 0)"><MatrixGrid rows={r} cols={16} color={() => blue} /></g>
        <g transform="translate(380 0)">
          <MatrixGrid rows={12} cols={16}
            color={(row, col) => row < r || col < r ? orange : `${orange}88`} />
          <rect x="-80" y="-60" width={10 * r - 1.5} height={10 * r - 1.5}
            fill="none" stroke={neutral.text} strokeWidth="2" />
        </g>
        <g fill="currentColor" fontSize="24" textAnchor="middle">
          <text x="90" y="7">×</text>
          <text x="285" y="7">=</text>
        </g>
      </svg>
      <div className={styles.factorLabels}>
        <span style={{ color: blue }}>{12 * r} 個</span>
        <span style={{ color: blue }}>{16 * r} 個</span>
        <span>192 個 (rank ≤ {r})</span>
      </div>
      <div className={styles.stats} aria-live="polite">
        <span style={{ color: blue }}>学習するパラメータ数: {28 * r}</span>
        <span style={{ color: orange }}>rank {r} の差分の自由度: {r * (28 - r)}</span>
      </div>
    </div>
  );
}
