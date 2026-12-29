import { neutral } from '@/lib/tokens';
import { blue, orange } from './palette';
import styles from './Geometry.module.css';

function SearchSpace({ restricted }: { restricted: boolean }) {
  const [x, y] = restricted ? [75, 98] : [65, 50];
  const angle = Math.atan2(y - 121, x - 175) * 180 / Math.PI;
  return (
    <div>
      <div>{restricted ? '平面上だけを動く (d = 2)' : '空間全体を動く (D = 3)'}</div>
      <svg viewBox="0 0 300 230" role="img" aria-label={restricted
        ? '初期値 w⁽⁰⁾ を通る青い平面上で、w⁽⁰⁾ から Pz だけ動いた点が w'
        : '初期値 w⁽⁰⁾ から 3 次元空間のどの方向にも w を動かせる'}>
        <path d="M142 140 22 220l4-8m-4 8 9-1 M26 160H280l-7-4m7 4-7 4 M112 204V10l-4 7m4-7 4 7"
          fill="none" stroke={neutral.faint} strokeWidth="1.4" />
        {restricted && (
          <path d="M14 89 153 27 289 133 150 195Z" fill={blue} fillOpacity=".24"
            stroke={blue} strokeWidth="1.6" />
        )}
        <line x1="175" y1="121" x2={x} y2={y} stroke={orange} strokeWidth="2.4" strokeDasharray="6 4" />
        <path transform={`translate(${x} ${y}) rotate(${angle})`} d="M-7 0-18-5V5Z" fill={orange} />
        <circle cx="175" cy="121" r="5" fill={neutral.text} />
        <text x="186" y="139">w<tspan dy="-9" fontSize="15" fontStyle="normal">(0)</tspan></text>
        <rect x={x - 5} y={y - 5} width="10" height="10" fill={orange} />
        <text x={x - 10} y={y - 11} fill={orange}>w</text>
        {restricted && <text x="124" y="96" fill={orange}>Pz</text>}
      </svg>
      {restricted ? '学習する係数は 2 個' : '学習するパラメータは 3 個'}
    </div>
  );
}

export function SubspaceComparison() {
  return (
    <div className={`article-figure ${styles.figure} ${styles.search}`} data-block="subspace-comparison">
      <SearchSpace restricted={false} />
      <SearchSpace restricted />
    </div>
  );
}
