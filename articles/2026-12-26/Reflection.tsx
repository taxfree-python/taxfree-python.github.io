'use client';

import { useState } from 'react';
import { neutral } from '@/lib/tokens';
import { blue, orange } from './palette';
import { Tex } from '../2026-09-26/TeX';
import styles from './Geometry.module.css';

const p = 97;
const radius = 84;

/** Two decimals; adding 0 turns a rounded -0 into 0. */
const fixed = (value: number) => (Math.round(value * 100) / 100 + 0).toFixed(2);

function Circle({ b, reflected = false }: { b: number; reflected?: boolean }) {
  const angle = 2 * Math.PI * b / p;
  const cos = Math.cos(angle);
  const sin = reflected ? -Math.sin(angle) : Math.sin(angle);
  const x = radius * cos;
  const y = -radius * sin;
  const color = reflected ? orange : blue;
  const residue = reflected ? (p - b) % p : b;
  const theta = `${reflected ? '-' : ''}2\\pi b/${p}`;
  return (
    <div>
      <div><Tex tex={reflected ? `-b \\bmod ${p}` : 'b'} /></div>
      <div style={{ color }}><Tex tex={`${residue}`} /></div>
      <svg viewBox="-130 -115 260 230" role="img"
        aria-label={`${reflected ? `-b mod ${p}` : 'b'} = ${residue} の点。x = ${fixed(cos)}、y = ${fixed(sin)}`}>
        <path d="M-118 0H118m-5 -3 5 3-5 3 M0 106V-106m-3 5 3-5 3 5"
          fill="none" stroke={neutral.faint} />
        <circle r={radius} fill="none" stroke={neutral.lineStrong} />
        {Array.from({ length: p }, (_, i) => (
          <circle key={i} cx={radius} r={1.45} fill={neutral.faint} transform={`rotate(${360 * i / p})`} />
        ))}
        <path d={`M0 0H${x}`} stroke={neutral.ink} strokeWidth={4} />
        <path d={`M0 ${y}H${x}V0`} fill="none" stroke={color} strokeWidth={1.6} strokeDasharray="4 4" />
        {reflected && (
          <g fill="none" stroke={blue} strokeWidth={1.6}>
            <path d={`M${x} 0V${-y}`} strokeDasharray="4 4" />
            <circle cx={x} cy={-y} r={6} />
          </g>
        )}
        <path d={`M0 0L${x} ${y}`} stroke={color} strokeWidth={2.5} />
        {reflected
          ? <rect x={x - 6} y={y - 6} width={12} height={12} fill={color} />
          : <circle cx={x} cy={y} r={6} fill={color} />}
        <text x={112} y={24} fill={neutral.ink}>x</text>
        <text x={18} y={-91} fill={neutral.ink}>y</text>
      </svg>
      <Tex tex={`\\begin{aligned}\\theta&=${theta}\\\\x&=${fixed(cos)}\\\\\\textcolor{${color}}{y}&\\textcolor{${color}}{{}=${fixed(sin)}}\\end{aligned}`} />
    </div>
  );
}

export function Reflection() {
  const [b, setB] = useState(8);
  return (
    <div className={`article-figure ${styles.figure}`} data-block="reflection">
      <div className={styles.pair}>
        <Circle b={b} />
        <span className={styles.arrow} aria-hidden="true">→</span>
        <Circle b={b} reflected />
      </div>
      <label className={styles.control}>
        <span>b = {b}</span>
        <span className={styles.track}>
          0
          <input type="range" min={0} max={p - 1} step={1} value={b} aria-label="b"
            onChange={event => setB(event.currentTarget.valueAsNumber)} />
          {p - 1}
        </span>
      </label>
    </div>
  );
}
