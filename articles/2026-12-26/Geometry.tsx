'use client';

import { useState, type ReactNode } from 'react';
import { neutral } from '@/lib/tokens';
import { blue, orange } from './palette';
import { Tex } from '../2026-09-26/TeX';
import styles from './Geometry.module.css';

function Plane({ label, unit, children }: { label: string; unit: number; children: ReactNode }) {
  const ticks = Array.from({ length: Math.floor(106 / unit) }, (_, i) => (i + 1) * unit);
  return (
    <svg viewBox="-130 -115 260 230" role="img" aria-label={label}>
      <g stroke={neutral.line}>
        {ticks.flatMap(d => [-d, d]).map(d => (
          <path key={d} d={`M${d} -106v212 M-118 ${d}h236`} />
        ))}
      </g>
      <path d="M-118 0H118m-5 -3 5 3-5 3 M0 106V-106m-3 5 3-5 3 5"
        fill="none" stroke={neutral.faint} />
      {children}
    </svg>
  );
}

function Vector({ x, y, color }: { x: number; y: number; color: string }) {
  const angle = Math.atan2(y, x) * 180 / Math.PI;
  return (
    <g stroke={color} strokeWidth={2.5} strokeLinecap="round" fill="none">
      <line x2={x} y2={y} />
      <path transform={`translate(${x} ${y}) rotate(${angle})`} d="M-9 -4 0 0-9 4" />
    </g>
  );
}

function Slider({ name, min, max, value, onChange }: {
  name: string; min: number; max: number; value: number; onChange: (value: number) => void;
}) {
  return (
    <label className={styles.control}>
      <span>{name} = {value.toFixed(1)}</span>
      <span className={styles.track}>
        {min}
        <input type="range" min={min} max={max} step={0.1} value={value}
          aria-label={name} onChange={event => onChange(event.currentTarget.valueAsNumber)} />
        {max}
      </span>
    </label>
  );
}

export function ReadWrite() {
  const [t, setT] = useState(1);
  const u = 46;
  const y = -u * t;
  return (
    <div className={`article-figure ${styles.figure}`} data-block="read-write">
      <div className={styles.pair}>
        <div>
          <span style={{ color: blue }}><Tex tex={`x = (1, ${t.toFixed(1)})^\\top`} /></span>
          <Plane unit={u} label="入力 x を a の方向に射影すると (1, 0)">
            <path d={`M${u} ${y}V0`} stroke={blue} strokeDasharray="4 4" strokeWidth={1.6} />
            <path d={`M0 0H${u}`} stroke={neutral.ink} strokeWidth={4} />
            <Vector x={u} y={y} color={blue} />
            <rect x={u - 5} y={-5} width={10} height={10} fill={neutral.ink} />
            <circle cx={u} cy={y} r={3.5} fill={blue} />
            <text x={u + 13} y={y + (t >= 0 ? -2 : 13)} fill={blue}>x</text>
            <text x={u + 13} y={t >= 0 ? 22 : -12} fill={neutral.ink}>a</text>
          </Plane>
          <Tex tex="a^\top x = 1" />
        </div>
        <span className={styles.arrow} aria-hidden="true">→</span>
        <div>
          <span style={{ color: orange }}><Tex tex="b = (2, 1)^\top" /></span>
          <Plane unit={u} label="出力は常に b = (2, 1)">
            <path d={`M${2 * u} 0V${-u}H0`} fill="none" stroke={orange} strokeDasharray="4 4" />
            <Vector x={2 * u} y={-u} color={orange} />
            <text x={2 * u - 4} y={-u - 12} fill={orange}>b</text>
          </Plane>
          <Tex tex="ba^\top x = (2, 1)^\top" />
        </div>
      </div>
      <Slider name="x₂" min={-2} max={2} value={t} onChange={setT} />
    </div>
  );
}

function Oval({ a, b }: { a: number; b: number }) {
  const u = 31;
  return (
    <Plane unit={u} label={`横の半径 ${a}、縦の半径 ${b}`}>
      <ellipse rx={a * u} ry={b * u} fill={blue} fillOpacity={0.09} stroke={neutral.inkDark} strokeWidth={1.6} />
      <path d={`M${-a * u} 0H${a * u}`} stroke={blue} strokeWidth={3} />
      <circle cx={a * u} r={5} fill={blue} />
      <path d={`M0 ${b * u}V${-b * u}`} stroke={orange} strokeWidth={3} strokeDasharray="6 4" />
      <rect x={-5} y={-b * u - 5} width={10} height={10} fill={orange} />
    </Plane>
  );
}

export function Spectrum() {
  const [t, setT] = useState(2);
  const share = 9 / (9 + t * t);
  return (
    <div className={`article-figure ${styles.figure}`} data-block="spectrum">
      <div className={styles.pair}>
        <div>
          単位円
          <Oval a={1} b={1} />
        </div>
        <span className={styles.arrow} aria-hidden="true">→</span>
        <div>
          <Tex tex={`\\operatorname{diag}(3, ${t.toFixed(1)})`} />
          <Oval a={3} b={t} />
        </div>
      </div>
      <div className={styles.stats}>
        <span>rank = {t === 0 ? 1 : 2}</span>
        <span>横方向の割合　<Tex tex="9/(9+t^2)" /> ≈ {Number((100 * share).toFixed(1))}%</span>
      </div>
      <Slider name="第 2 特異値 t" min={0} max={3} value={t} onChange={setT} />
    </div>
  );
}
