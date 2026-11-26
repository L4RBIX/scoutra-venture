"use client";

/*
 * Report panels for REAL analysis results (provenance.dataSource === "real"). They read only what the ML service
 * produced: today, ball detections from the supplied model. Everything else is shown as not available, in the report's
 * own visual language.
 */
import { useMemo, useState } from "react";
import type { AnalysisResult, BallResult, Capability } from "@/lib/analysis/types";
import { fmtTime } from "@/lib/analysis/video";
import { CountUp } from "./charts/Profile";

/** a figure-shaped empty state: the component keeps its place, the reason is the content */
export function Unavailable({ figure, title, reason }: { figure: string; title: string; reason: string }) {
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Not available</span></div>
      <div className="an-marks an-na">
        <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
        <p className="an-h2" style={{ maxWidth: "20ch" }}>{title}</p>
        <p className="an-body">{reason}</p>
      </div>
    </figure>
  );
}

export function RealKeyNumbers({ r }: { r: AnalysisResult }) {
  const b = r.ball!, s = b.stats, p = r.provenance.processing ?? {};
  const pct = s.sampledFrames ? (s.framesWithBall / s.sampledFrames) * 100 : 0;
  const cells: { label: string; node: React.ReactNode; sub?: string }[] = [
    { label: "Frames analysed", node: <CountUp value={s.sampledFrames} />, sub: `${b.sampleFps} per second of video` },
    { label: "Ball detected", node: <><CountUp value={s.framesWithBall} /><sub>/{s.sampledFrames}</sub></>, sub: `${pct.toFixed(0)}% of analysed frames` },
    { label: "Ball visible", node: <><CountUp value={s.visibleSec} dec={1} /><sub>s</sub></>, sub: `of ${fmtTime(r.coverage.videoDurationSec)}` },
    { label: "Trajectory segments", node: <CountUp value={s.segments} />, sub: s.longestSegmentSec != null ? `longest ${s.longestSegmentSec.toFixed(1)} s` : undefined },
    { label: "Mean confidence", node: s.meanConfidence != null ? <CountUp value={s.meanConfidence} dec={2} /> : "–", sub: `threshold ${b.threshold}` },
    { label: "Processing time", node: <><CountUp value={Number(p.totalSec ?? 0)} dec={0} /><sub>s</sub></>, sub: `${p.msPerFrame ?? "–"} ms per frame · ${String(p.device ?? b.model.device).toUpperCase()}` },
  ];
  return (
    <div className="an-keys" aria-label="Key numbers from the analysis">
      {cells.map((c) => (
        <div key={c.label}>
          <span className="an-mono">{c.label}</span>
          <div><b className="an-num">{c.node}</b>{c.sub && <div className="an-hint" style={{ marginTop: 8 }}>{c.sub}</div>}</div>
        </div>
      ))}
    </div>
  );
}

const STATUS_TXT = { available: "Available", experimental: "Experimental", unavailable: "Not available" } as const;
export function CapabilityList({ caps }: { caps: Capability[] }) {
  return (
    <div className="an-caps" role="list" aria-label="What the current model can and cannot do">
      {caps.map((c) => (
        <div key={c.key} role="listitem" className={`an-cap is-${c.status}`}>
          <span className="an-cap__l">{c.label}</span>
          <span className="an-tag">{STATUS_TXT[c.status]}</span>
          <span className="an-cap__n">{c.note}</span>
        </div>
      ))}
    </div>
  );
}

/** where the ball was in the camera's picture: density + trajectory segments, in image pixels (not pitch metres) */
export function BallImageMap({ ball, figure, onSeek }: { ball: BallResult; figure: string; onSeek?: (t: number) => void }) {
  const { width: W, height: H } = ball.frameSize, cols = 32, rows = Math.max(8, Math.round((cols * H) / W));
  const grid = useMemo(() => {
    const g = new Array(cols * rows).fill(0);
    for (const f of ball.frames) for (const b of f.boxes.slice(0, 1)) {
      const c = Math.min(cols - 1, Math.floor((((b.x1 + b.x2) / 2) / W) * cols)), r = Math.min(rows - 1, Math.floor((((b.y1 + b.y2) / 2) / H) * rows));
      g[r * cols + c]++;
    }
    return g;
  }, [ball, cols, rows, W, H]);
  const max = Math.max(1, ...grid);
  const segs = ball.segments.filter((s) => s.points.length >= 3);
  const [hot, setHot] = useState<string | null>(null);
  const h = segs.find((s) => s.id === hot);
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Image space · camera view, not pitch coordinates</span></div>
      <svg className="an-svg" viewBox={`-8 -8 ${W + 16} ${H + 16}`} role="img" aria-label={`Ball positions in the camera picture: ${segs.length} trajectory segments`}>
        <rect x={0} y={0} width={W} height={H} className="pl" />
        {grid.map((v, i) => v > 0 && (
          <rect key={i} x={(i % cols) * (W / cols)} y={Math.floor(i / cols) * (H / rows)} width={W / cols + 0.5} height={H / rows + 0.5} fill="var(--blue)" opacity={0.12 + 0.6 * Math.pow(v / max, 0.7)} />
        ))}
        {segs.map((s) => (
          <g key={s.id} className="an-hit" tabIndex={0} role="button" aria-label={`Segment ${s.id}, ${fmtTime(s.start)} to ${fmtTime(s.end)}`}
            onMouseEnter={() => setHot(s.id)} onFocus={() => setHot(s.id)} onMouseLeave={() => setHot(null)} onBlur={() => setHot(null)}
            onClick={() => onSeek?.(s.start)} onKeyDown={(e) => { if (e.key === "Enter") onSeek?.(s.start); }} opacity={hot && hot !== s.id ? 0.25 : 1}>
            <polyline points={s.points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--blue)" strokeWidth={hot === s.id ? 3 : 1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            <circle cx={s.points[0].x} cy={s.points[0].y} r={W / 220} fill="var(--paper)" stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <circle cx={s.points.at(-1)!.x} cy={s.points.at(-1)!.y} r={W / 220} fill="var(--blue)" />
          </g>
        ))}
      </svg>
      <div className="an-figure__cap"><span className="an-mono">Shade: where the ball was detected · Lines: linked detections, gaps kept</span><span className="an-mono">{W}×{H} px</span></div>
      <div className="an-readout" aria-live="polite">{h ? `${h.id} · ${fmtTime(h.start)}–${fmtTime(h.end)} · ${h.points.length} DETECTIONS · SELECT TO WATCH IT` : "HOVER OR FOCUS A TRAJECTORY · SELECT IT TO JUMP TO THAT MOMENT IN THE VIDEO"}</div>
    </figure>
  );
}

/** ball presence over time: one tick per sampled frame with a detection; click to seek */
export function BallTimeline({ ball, duration, figure, onSeek }: { ball: BallResult; duration: number; figure: string; onSeek: (t: number) => void }) {
  const W = 1000, L = 0, x = (t: number) => L + (t / Math.max(1, duration)) * (W - L);
  const step = duration > 600 ? 60 : duration > 120 ? 15 : duration > 30 ? 5 : 1;
  const ticks: number[] = []; for (let s = 0; s <= duration; s += step) ticks.push(s);
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Select a moment to watch it</span></div>
      <svg className="an-svg" viewBox={`0 0 ${W} 74`} role="group" aria-label="Ball detections over time"
        onClick={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); onSeek(((e.clientX - r.left) / r.width) * duration); }} style={{ cursor: "pointer" }}>
        <text x={0} y={10} fontSize={10} style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>Ball detected</text>
        <line x1={0} x2={W} y1={30} y2={30} className="pl-faint" />
        {ball.frames.filter((f) => f.boxes.length).map((f) => <line key={f.t} x1={x(f.t)} x2={x(f.t)} y1={18} y2={42} stroke="var(--blue)" strokeWidth={1.4} opacity={0.35 + 0.65 * Math.max(...f.boxes.map((b) => b.conf))} />)}
        {ball.segments.filter((s) => s.points.length >= 3).map((s) => <line key={s.id} x1={x(s.start)} x2={x(s.end)} y1={48} y2={48} stroke="var(--blue)" strokeWidth={3} />)}
        {ticks.map((s) => <g key={s}><line x1={x(s)} x2={x(s)} y1={54} y2={58} stroke="var(--blue)" /><text x={Math.min(W - 18, x(s))} y={70} fontSize={10} textAnchor="middle">{fmtTime(s)}</text></g>)}
      </svg>
      <div className="an-figure__cap"><span className="an-mono">Ticks: frames with the ball (darker = more confident) · Bars: linked trajectory segments</span></div>
    </figure>
  );
}

export function SegmentLog({ ball, onSeek, current }: { ball: BallResult; onSeek: (t: number) => void; current: number }) {
  const segs = ball.segments.filter((s) => s.points.length >= 3);
  return (
    <div className="an-figure">
      <div className="an-figure__top"><span className="an-fig">Evidence log</span><span className="an-mono">Ball trajectory segments · source time</span></div>
      {segs.length === 0 ? <p className="an-body">The ball was never followed for three consecutive sampled frames.</p> : (
        <ol className="an-evlist">
          {segs.map((s) => {
            const conf = s.points.reduce((a, p) => a + p.conf, 0) / s.points.length;
            return (
              <li key={s.id}>
                <button type="button" aria-current={current >= s.start && current <= s.end} onClick={() => onSeek(s.start)}>
                  <span className="an-mono an-num">{fmtTime(s.start)}</span>
                  <span>Ball followed for {(s.end - s.start + 1 / ball.sampleFps).toFixed(1)} s</span>
                  <span className="an-mono an-hide-s">{s.points.length} detections</span>
                  <span className="an-tag">conf {conf.toFixed(2)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
