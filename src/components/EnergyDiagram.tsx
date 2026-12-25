import React, { useMemo, useRef } from 'react';
import { ReactionMechanism } from '../chemistry/types';
import { clamp } from '../chemistry/math';
import { UiStrings } from '../i18n';

interface EnergyDiagramProps {
  reaction: ReactionMechanism;
  strings: UiStrings;
  t: number;
  onChangeT: (nextT: number) => void;
}

const W = 380;
const H = 158;
const PAD_L = 40;
const PAD_R = 16;
const PAD_T = 22;
const PAD_B = 30;

export const EnergyDiagram: React.FC<EnergyDiagramProps> = ({
  reaction,
  strings,
  t,
  onChangeT
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const { pathD, areaD, minE, maxE, toX, toY, tsX, tsY } = useMemo(() => {
    const samples = 80;
    const pts: Array<{ s: number; e: number }> = [];
    let lo = 0;
    let hi = 0;
    for (let i = 0; i <= samples; i++) {
      const s = i / samples;
      const e = reaction.energy.curve(s);
      pts.push({ s, e });
      if (e < lo) lo = e;
      if (e > hi) hi = e;
    }
    const span = Math.max(40, hi - lo);
    const minVal = lo - span * 0.16;
    const maxVal = hi + span * 0.16;

    const mapX = (s: number) => PAD_L + s * (W - PAD_L - PAD_R);
    const mapY = (e: number) =>
      PAD_T + ((maxVal - e) / (maxVal - minVal)) * (H - PAD_T - PAD_B);

    const d = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${mapX(p.s).toFixed(1)} ${mapY(p.e).toFixed(1)}`)
      .join(' ');
    const baselineY = H - PAD_B;
    const area = `${d} L ${mapX(1).toFixed(1)} ${baselineY} L ${mapX(0).toFixed(1)} ${baselineY} Z`;

    return {
      pathD: d,
      areaD: area,
      minE: minVal,
      maxE: maxVal,
      toX: mapX,
      toY: mapY,
      tsX: mapX(reaction.energy.tsT),
      tsY: mapY(reaction.energy.curve(reaction.energy.tsT))
    };
  }, [reaction]);

  const curE = reaction.energy.curve(t);
  const curX = toX(t);
  const curY = toY(curE);
  const zeroY = toY(0);
  const prodY = toY(reaction.energy.deltaH);

  const updateFromPointer = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * W;
    const nextT = clamp((relX - PAD_L) / (W - PAD_L - PAD_R), 0, 1);
    onChangeT(nextT);
  };

  return (
    <section className="monograph-section">
      <div className="section-head-row">
        <h2 className="section-heading">{strings.energyHeading}</h2>
        <div className="energy-figures">
          <span>
            Ea <strong className="mono-figure">+{reaction.energy.ea}</strong>
          </span>
          <span>
            ΔH <strong className="mono-figure">{reaction.energy.deltaH}</strong>
          </span>
          <span className="energy-current">
            E <strong className="mono-figure">{curE >= 0 ? `+${curE.toFixed(0)}` : curE.toFixed(0)} kJ/mol</strong>
          </span>
        </div>
      </div>

      <svg
        ref={svgRef}
        className="energy-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="slider"
        aria-label={strings.energyHeading}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(t * 100)}
        tabIndex={0}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromPointer(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onChangeT(clamp(t + 0.05, 0, 1));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onChangeT(clamp(t - 0.05, 0, 1));
          }
        }}
      >
        <line x1={PAD_L} y1={zeroY} x2={W - PAD_R} y2={zeroY} className="energy-ref-line" />
        <line x1={toX(0.68)} y1={prodY} x2={W - PAD_R} y2={prodY} className="energy-ref-line" />

        <line x1={PAD_L} y1={PAD_T - 4} x2={PAD_L} y2={H - PAD_B} className="energy-axis" />
        <line x1={PAD_L} y1={H - PAD_B} x2={W - PAD_R} y2={H - PAD_B} className="energy-axis" />

        <line x1={tsX} y1={tsY} x2={tsX} y2={zeroY} className="energy-ea-line" />

        <path d={areaD} className="energy-area" />
        <path d={pathD} className="energy-curve" />

        <circle cx={tsX} cy={tsY} r={3} className="energy-ts-dot" />
        <text x={tsX} y={Math.max(13, tsY - 7)} textAnchor="middle" className="energy-ts-label">
          TS ‡
        </text>

        <text x={PAD_L - 8} y={PAD_T + 5} textAnchor="end" className="energy-axis-text">
          {Math.round(maxE)}
        </text>
        <text x={PAD_L - 8} y={zeroY + 4} textAnchor="end" className="energy-axis-text">
          0
        </text>
        <text x={PAD_L - 8} y={H - PAD_B} textAnchor="end" className="energy-axis-text">
          {Math.round(minE)}
        </text>

        <text x={PAD_L + 2} y={H - 10} textAnchor="start" className="energy-stage-text">
          {reaction.energy.reactantLabel}
        </text>
        <text x={W - PAD_R} y={H - 10} textAnchor="end" className="energy-stage-text">
          {reaction.energy.productLabel}
        </text>

        <line x1={curX} y1={curY} x2={curX} y2={H - PAD_B} className="energy-cursor-line" />
        <circle cx={curX} cy={curY} r={4.5} className="energy-cursor-dot" />
      </svg>
    </section>
  );
};
