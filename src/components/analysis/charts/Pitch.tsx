/* A football pitch in metres (105 × 68), drawn with the landing page's 1 px lines. Children draw in the same units. */
import type { ReactNode } from "react";

export function PitchLines({ half = false }: { half?: boolean }) {
  // the "D": the part of the 9.15 m circle around the penalty spot that lies outside the penalty area (edge at 16.5 m)
  const arc = (goalX: number, dir: 1 | -1) => {
    const edge = goalX + dir * 16.5, h = Math.sqrt(9.15 ** 2 - (16.5 - 11) ** 2);
    return `M ${edge} ${34 - h} A 9.15 9.15 0 0 ${dir === 1 ? 1 : 0} ${edge} ${34 + h}`;
  };

  return (
    <g aria-hidden="true">
      <rect className="pl" x={0} y={0} width={105} height={68} />
      <line className="pl" x1={52.5} y1={0} x2={52.5} y2={68} />
      <circle className="pl" cx={52.5} cy={34} r={9.15} />
      <circle cx={52.5} cy={34} r={0.45} fill="var(--blue)" />
      {[0, 1].map((s) => {
        const x = s ? 105 : 0, d = s ? -1 : 1;
        return (
          <g key={s}>
            <rect className="pl" x={s ? 105 - 16.5 : 0} y={13.84} width={16.5} height={40.32} />
            <rect className="pl" x={s ? 105 - 5.5 : 0} y={24.84} width={5.5} height={18.32} />
            <rect className="pl" x={s ? 105 : -2} y={30.34} width={2} height={7.32} />
            <circle cx={x + d * 11} cy={34} r={0.45} fill="var(--blue)" />
            <path className="pl" d={arc(x, d as 1 | -1)} />
          </g>
        );
      })}
      {half && <rect x={-3} y={-3} width={55.5} height={74} fill="var(--paper)" />}
    </g>
  );
}

export function Pitch({ children, half = false, label, className = "" }: { children?: ReactNode; half?: boolean; label: string; className?: string }) {
  const vb = half ? "50.5 -3 57.5 74" : "-3 -3 111 74";
  return (
    <svg className={`an-svg an-pitch ${className}`} viewBox={vb} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <PitchLines half={half} />
      {children}
      <text x={104} y={71.4} fontSize={1.7} textAnchor="end" letterSpacing={0.2}>ATTACKING →</text>
    </svg>
  );
}

/** a zone name in coaches' words, for read-outs */
export function zoneName(x: number, y: number): string {
  const third = x < 35 ? "defensive third" : x < 70 ? "middle third" : "final third";
  const lane = y < 13.84 ? "left wing" : y < 24.84 ? "left half-space" : y < 43.16 ? "centre" : y < 54.16 ? "right half-space" : "right wing";
  return `${lane}, ${third}`;
}

/** shared markers, rendered once per page in an always-rendered (never display:none) svg so every chart can use them */
export function SvgDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <marker id="an-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#1f3cff" />
        </marker>
        <marker id="an-arrow-w" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,1 L9,5 L0,9" fill="none" stroke="#1f3cff" strokeWidth="1.4" />
        </marker>
      </defs>
    </svg>
  );
}
