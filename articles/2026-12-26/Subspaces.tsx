'use client';

import { useState, type ReactNode } from 'react';
import { neutral } from '@/lib/tokens';
import { blue, orange } from './palette';
import { SvgTex } from '../2026-09-26/TeX';
import styles from './Geometry.module.css';

function Angle({ children, degrees, setDegrees, result }: {
  children: ReactNode;
  degrees: number;
  setDegrees: (degrees: number) => void;
  result: string;
}) {
  return (
    <div className={`article-figure ${styles.figure}`}>
      <svg viewBox="0 0 320 174" width="100%" role="img" aria-label={`${degrees}°: ${result}`}
        style={{ display: 'block', maxWidth: 420, margin: '0 auto', fontSize: 12, fill: neutral.ink }}>
        {children}
      </svg>
      <output>{result}</output>
      <label className={styles.control}>
        <span>θ = {degrees}°</span>
        <span className={styles.track}>
          0°
          <input type="range" min="0" max="90" value={degrees} aria-label="水平軸からの角度"
            onChange={e => setDegrees(e.target.valueAsNumber)} />
          90°
        </span>
      </label>
    </div>
  );
}

export function SearchLine() {
  const [degrees, setDegrees] = useState(45);
  const angle = degrees * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  // In plot units the start is (0,0) and the target centre is (120,60).
  const t = 120 * c + 60 * s;
  const hit = Math.abs(120 * s - 60 * c) <= 32;
  return (
    <Angle degrees={degrees} setDegrees={setDegrees} result={hit ? '目標に届く' : '目標に届かない'}>
      <g transform="translate(70,134)">
        <path d="M0,0 H222" stroke={neutral.faint} strokeDasharray="4 4" />
        <circle cx="120" cy="-60" r="32" stroke={orange} fill={`${orange}30`} />
        <text x="180" y="-56" fill={orange}>目標</text>
        <path d={`M${-38*c},${38*s} L${172*c},${-172*s}`} stroke={blue} strokeWidth="2" />
        <path d={`M120,-60 L${t*c},${-t*s}`} stroke={neutral.ink} strokeDasharray="3 3" />
        <rect x={t*c-4} y={-t*s-4} width="8" height="8" fill={blue} />
        <circle r="4" fill={neutral.ink} />
        <text x="-10" y="-10" textAnchor="end">初期値</text>
      </g>
    </Angle>
  );
}

export function Overlap() {
  const [degrees, setDegrees] = useState(60);
  const angle = degrees * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return (
    <Angle degrees={degrees} setDegrees={setDegrees} result={`φ = ${(c*c).toFixed(3)}`}>
      <g transform="translate(99,139)">
        <path d="M0,-112 A112,112 0 0 1 112,0" fill="none" stroke={neutral.lineStrong} />
        <path d="M-40,0 H156" stroke={blue} strokeWidth="2" />
        <path d={`M0,0 L${112*c},${-112*s}`} stroke={orange} strokeWidth="2" />
        <path d={`M${112*c},${-112*s} V0`} stroke={neutral.ink} strokeDasharray="3 3" />
        <path d={`M0,0 H${112*c}`} stroke={blue} strokeWidth="6" />
        <circle cx={112*c} cy={-112*s} r="4" fill={orange} />
        <text x={112*c-10} y={-112*s-10} fill={orange} textAnchor="end">v</text>
        <text x="162" y="4" fill={blue}>u</text>
        <SvgTex x={56*c} y={20} tex="\cos\theta" anchor="middle" color={neutral.ink} scale={1.15} />
      </g>
    </Angle>
  );
}
