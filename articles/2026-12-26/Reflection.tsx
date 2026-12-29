import { Tex } from '../2026-09-26/TeX';
import styles from './Geometry.module.css';
import { blue, orange } from './palette';

const radius = 96;
const beta = 2 * Math.PI * 8 / 97;
const x = radius * Math.cos(beta);
const y = radius * Math.sin(beta);

function Plane({ sub }: { sub: boolean }) {
  const color = sub ? orange : blue;
  return (
    <div>
      <div style={{ color }}>{sub ? 'Sub' : 'Add'}</div>
      <Tex tex={sub ? 'Y_{\\mathrm{Sub}}D' : 'Y_{\\mathrm{Add}}D'} />
      <svg viewBox="-125 -122 250 244" role="img"
        aria-label={sub ? '第 4 列の符号が反転し、角度が −β になる' : '第 2 入力を表す単位円上の角度 β の点'}>
        <g fill="none" stroke="currentColor" strokeOpacity=".38">
          <circle r={radius} />
          <path d="M-108 0H108 M0 -108V108" />
        </g>
        <text x="102" y="19">d₃</text>
        <text x="7" y="-102">d₄</text>
        <path d={`M0 0L${x} ${-y}V0`} fill="none" stroke={blue}
          strokeWidth="2" strokeDasharray={sub ? '4 4' : undefined} />
        <circle cx={x} cy={-y} r="5" fill={sub ? 'none' : blue} stroke={blue} strokeWidth="2" />
        {sub && (
          <g fill={orange}>
            <path d={`M0 0L${x} ${y} M${x} ${-y+7}V${y-8}`} stroke={orange} strokeWidth="2.5" />
            <path d={`M${x} ${y-6}l-6 -13h12Z`} />
            <rect x={x-5} y={y-5} width="10" height="10" />
            <text x="32" y="-51" textAnchor="middle">−2 sin β</text>
          </g>
        )}
        <path d={`M32 0A32 32 0 0 ${sub ? 1 : 0} ${x/3} ${(sub ? y : -y)/3}`}
          fill="none" stroke={color} strokeWidth="2" />
        <text x="51" y={sub ? 22 : -7} textAnchor="middle" fill={color}>{sub ? '−β' : 'β'}</text>
      </svg>
      <Tex tex={sub ? '(\\cos\\beta,-\\sin\\beta)' : '(\\cos\\beta,\\sin\\beta)'} />
      <div><Tex tex={sub ? '\\alpha-\\beta' : '\\alpha+\\beta'} /></div>
      <Tex tex={sub ? '(5-8)\\bmod 97=94' : '5+8=13'} />
    </div>
  );
}

export function Reflection() {
  return (
    <div className={`article-figure ${styles.figure}`} data-block="reflection">
      <div className={styles.planes}>
        <Plane sub={false} />
        <Plane sub />
      </div>
    </div>
  );
}
