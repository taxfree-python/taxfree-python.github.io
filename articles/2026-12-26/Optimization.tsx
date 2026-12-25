import { Figure } from '@/components/article/Figure';
import { neutral } from '@/lib/tokens';
import { SvgTex } from '../2026-09-26/TeX';
import { blue, orange } from './palette';
const svgStyle = { width: '100%', height: 'auto', display: 'block', fontFamily: 'inherit' };

function products(a: number, b: number) {
  const values = [b * a];
  for (let step = 1; step <= 12; step++) {
    const delta = 0.1 * (b * a - 2);
    [a, b] = [a - delta * b, b - delta * a];
    values.push(b * a);
  }
  return values;
}

const runs = [
  { label: '(1, 1)', color: blue, values: products(1, 1), diamond: false },
  { label: '(1/2, 2)', color: orange, values: products(1 / 2, 2), diamond: true },
] as const;

function Marker({ diamond }: { diamond: boolean }) {
  return diamond ? <path d="M0 -4.5 4.5 0 0 4.5 -4.5 0Z" /> : <circle r={3.3} />;
}

function Plot({ mobile }: { mobile: boolean }) {
  const width = mobile ? 340 : 800;
  const bottom = mobile ? 225 : 275;
  const x = (step: number) => 38 + (width - 56) * step / 12;
  const y = (value: number) => bottom - (bottom - 46) * (value - 1);
  return (
    <svg viewBox={`0 0 ${width} ${bottom + 50}`} style={svgStyle} role="img"
      aria-label="積 ba はどちらも 1 から始まり、SGD の初回更新で (1, 1) は 1.21、(1/2, 2) は 1.435 になる。その後どちらも 2 に近づく。"
      fontSize={mobile ? 12 : 15} fill={neutral.muted}>
      <SvgTex x={mobile ? 16 : 18} y={mobile ? 25 : 22} tex="ba" anchor="middle" color={neutral.ink} />
      <SvgTex x={width / 2 - (mobile ? 125 : 160)} y={15} tex="(a_0,b_0)" color={neutral.ink} />
      {[1, 1.25, 1.5, 1.75, 2].map(value => (
        <g key={value}>
          <line x1={x(0)} x2={x(12)} y1={y(value)} y2={y(value)}
            stroke={value === 2 ? neutral.faint : neutral.lineStrong} strokeDasharray={value === 2 ? '4 4' : undefined} />
          <text x={x(0) - 8} y={y(value) + 4} textAnchor="end">{value}</text>
        </g>
      ))}
      {runs[0].values.map((_, step) => (
        <text key={step} x={x(step)} y={bottom + 21} textAnchor="middle">{step}</text>
      ))}
      <text x={x(6)} y={bottom + 43} textAnchor="middle">更新回数</text>
      {runs.map(({ label, color, values, diamond }, i) => (
        <g key={label} fill={color}>
          <g transform={`translate(${width / 2 + (i - 0.5) * (mobile ? 88 : 112)} 15)`}>
            <path d="M-12 0H12" stroke={color} strokeWidth={2} />
            <Marker diamond={diamond} />
            <text x={18} y={4}>{label}</text>
          </g>
          <polyline points={values.map((v, step) => `${x(step)},${y(v)}`).join(' ')}
            fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
          {values.slice(1).map((v, j) => (
            <g key={j} transform={`translate(${x(j + 1)} ${y(v)})`}>
              <Marker diamond={diamond} />
            </g>
          ))}
          <text x={x(1) + (diamond ? -12 : 15)} y={y(values[1]!) + (diamond ? (mobile ? -19 : -24) : 17)}
            fontWeight={600} textAnchor="middle">{values[1]!.toFixed(diamond ? 3 : 2)}</text>
        </g>
      ))}
      <circle cx={x(0)} cy={bottom} r={4} fill={neutral.ink} />
    </svg>
  );
}

export function Trajectory() {
  return <Figure id="trajectory" desktop={<Plot mobile={false} />} mobile={<Plot mobile />} />;
}

function Projection({ mobile }: { mobile: boolean }) {
  const width = mobile ? 340 : 800;
  const w = mobile ? 95 : 114;
  const h = mobile ? 49 : 75;
  const gap = mobile ? 6 : 9;
  const top = mobile ? 55 : 77;
  const stride = top + 2 * h + gap + 46;
  const center = top + h + gap / 2;
  return (
    <svg viewBox={`0 0 ${width} ${top + 2 * h + gap + 8 + (mobile ? stride : 0)}`} style={svgStyle} role="img"
      aria-label="行の基底を U と U⊥、列の基底を V と V⊥ に分ける。接空間への射影では G の右下のブロックだけをゼロにする。"
      textAnchor="middle" fontSize={mobile ? 13 : 17} fill={neutral.ink}>
      <path d={mobile ? `M184 ${stride-34}v23m-5 -6 5 6 5 -6` : `M356 ${center}h68m-6 -5 6 5 -6 5`}
        fill="none" stroke={neutral.muted} strokeWidth={1.5} />
      {['G', '接空間への射影'].map((title, panel) => (
        <g key={title} transform={`translate(${mobile ? 184 : width * (0.25 + panel / 2) + 12} ${top + (mobile ? panel * stride : 0)})`}>
          <text y={20 - top} fontStyle={panel === 0 ? 'italic' : 'normal'}>{title}</text>
          {[0, 1].map(index => (
            <g key={index}>
              <SvgTex x={(index - 0.5) * (w + gap)} y={-15} tex={index ? 'V^\\perp' : 'V'} anchor="middle" color={neutral.inkDark} />
              <SvgTex x={-w - gap / 2 - 10} y={h / 2 + index * (h + gap)} tex={index ? 'U^\\perp' : 'U'} anchor="end" color={neutral.inkDark} />
            </g>
          ))}
          {['11', '12', '21', '22'].map((sub, i) => {
            const zero = panel === 1 && i === 3;
            const color = i === 3 ? orange : blue;
            return (
              <g key={sub} fill={color} transform={`translate(${(i % 2 - 0.5) * (w + gap)} ${Math.floor(i / 2) * (h + gap)})`}>
                <rect x={-w / 2} width={w} height={h} rx={3} stroke={color}
                  fillOpacity={zero ? 0 : 0.13} strokeDasharray={i === 3 ? '4 3' : undefined} />
                <SvgTex x={0} y={h / 2} tex={zero ? '0' : `G_{${sub}}`} anchor="middle" color={color} scale={1.2} />
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}

export function Tangent() {
  return <Figure id="tangent" desktop={<Projection mobile={false} />} mobile={<Projection mobile />} />;
}
