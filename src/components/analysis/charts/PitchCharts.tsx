"use client";

import { useMemo, useState } from "react";
import { isProgressive } from "@/lib/analysis/derive";
import type { AnalysisResult, MatchEvent, MovementSegment } from "@/lib/analysis/types";
import { Pitch } from "./Pitch";

/** the 18-zone grid (6 columns × 3 channels) in coaches' words */
const ZONE_COL = ["deep defensive third", "defensive third", "middle third, own half", "middle third, opponent half", "final third", "deep final third"];
const ZONE_ROW = ["left channel", "central channel", "right channel"];
const zoneLabel = (i: number) => `${ZONE_ROW[Math.floor(i / 6)]}, ${ZONE_COL[i % 6]}`;

const pctTxt = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;

/* ---------- heatmap: share of observed time, with zone read-outs ---------- */
export function Heatmap({ r, figure }: { r: AnalysisResult; figure: string }) {
  const { cols, rows, values } = r.spatial.heat, max = Math.max(...values, 1e-9), cw = 105 / cols, ch = 68 / rows;
  const zones = useMemo(() => {
    const z = Array.from({ length: 18 }, () => 0);
    for (const { p } of r.spatial.positions) z[Math.min(2, Math.floor((p.y / 68) * 3)) * 6 + Math.min(5, Math.floor((p.x / 105) * 6))]++;
    return z.map((n) => n / Math.max(1, r.spatial.positions.length));
  }, [r]);
  const [zone, setZone] = useState<number | null>(null);
  const top = zones.indexOf(Math.max(...zones));
  const shown = zone ?? top;
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Share of observed time</span></div>
      <Pitch label={`Heatmap. Most time in the ${zoneLabel(top)}.`}>
        <g>
          {values.map((v, i) => v > 0.0004 && (
            <rect key={i} x={(i % cols) * cw} y={Math.floor(i / cols) * ch} width={cw + 0.05} height={ch + 0.05} fill="var(--blue)" opacity={Math.pow(v / max, 0.75) * 0.9} />
          ))}
        </g>
        <g>
          {zones.map((v, i) => {
            const x = (i % 6) * 17.5, y = Math.floor(i / 6) * (68 / 3);
            return (
              <rect key={i} x={x} y={y} width={17.5} height={68 / 3} fill="transparent" className="an-hit" tabIndex={0}
                stroke={zone === i ? "var(--blue)" : "none"} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray={zone === i ? "3 3" : undefined}
                onMouseEnter={() => setZone(i)} onFocus={() => setZone(i)} onMouseLeave={() => setZone(null)} onBlur={() => setZone(null)}
                aria-label={`${zoneLabel(i)}: ${pctTxt(v)} of observed time`} />
            );
          })}
        </g>
      </Pitch>
      <div className="an-readout" aria-live="polite">
        {zone == null ? "MOST TIME: " : "ZONE: "}{zoneLabel(shown).toUpperCase()} · {pctTxt(zones[shown])} OF OBSERVED TIME
      </div>
    </figure>
  );
}

/* ---------- pass map ---------- */
type PassFilter = "all" | "completed" | "failed" | "progressive" | "key" | "long";
const FILTERS: { k: PassFilter; label: string }[] = [
  { k: "all", label: "All" }, { k: "completed", label: "Completed" }, { k: "failed", label: "Unsuccessful" },
  { k: "progressive", label: "Progressive" }, { k: "key", label: "Key passes" }, { k: "long", label: "Long" },
];

export function PassMap({ r, figure, onSelect }: { r: AnalysisResult; figure: string; onSelect?: (e: MatchEvent) => void }) {
  const passes = useMemo(() => r.events.filter((e) => e.type === "pass" && e.start && e.end && (e.status === "accepted" || e.status === "verified")), [r]);
  const [f, setF] = useState<PassFilter>("all"), [hot, setHot] = useState<string | null>(null);
  const keep = (e: MatchEvent) => f === "all" || (f === "completed" && e.outcome === "success") || (f === "failed" && e.outcome === "fail")
    || (f === "progressive" && e.outcome === "success" && isProgressive(e)) || (f === "key" && e.tags.includes("key_pass")) || (f === "long" && e.tags.includes("long"));
  const shown = passes.filter(keep), h = passes.find((e) => e.id === hot);
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top">
        <span className="an-fig">{figure}</span>
        <div className="an-chips" role="group" aria-label="Filter passes">
          {FILTERS.map((x) => <button key={x.k} type="button" aria-pressed={f === x.k} onClick={() => setF(x.k)}>{x.label}</button>)}
        </div>
      </div>
      <Pitch label={`Pass map: ${shown.length} passes shown`}>
        <g key={f}>
          {shown.map((e, i) => {
            const ok = e.outcome === "success", prog = ok && isProgressive(e), key = e.tags.includes("key_pass"), on = hot === e.id;
            return (
              <g key={e.id} className="an-hit" tabIndex={0} role="button" aria-label={`${ok ? "Completed" : "Unsuccessful"} pass at ${e.minute ?? "–"}′${key ? ", key pass" : ""}`}
                onMouseEnter={() => setHot(e.id)} onFocus={() => setHot(e.id)} onMouseLeave={() => setHot(null)} onClick={() => onSelect?.(e)}
                onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onSelect?.(e); } }}
                opacity={hot && !on ? 0.25 : 1}>
                <line x1={e.start!.x} y1={e.start!.y} x2={e.end!.x} y2={e.end!.y} stroke="transparent" strokeWidth={3} />
                {ok
                  ? <line className="an-draw" pathLength={1} x1={e.start!.x} y1={e.start!.y} x2={e.end!.x} y2={e.end!.y} stroke="var(--blue)" strokeWidth={on ? 2.4 : prog || key ? 1.7 : 1}
                      vectorEffect="non-scaling-stroke" style={{ animationDelay: `${Math.min(i * 12, 500)}ms` }} markerEnd="url(#an-arrow)" />
                  : <line x1={e.start!.x} y1={e.start!.y} x2={e.end!.x} y2={e.end!.y} stroke="var(--blue)" strokeWidth={on ? 2.4 : 1} vectorEffect="non-scaling-stroke"
                      strokeDasharray="1.4 1.1" markerEnd="url(#an-arrow-w)" />}
                <circle cx={e.start!.x} cy={e.start!.y} r={0.55} fill="var(--blue)" />
                {key && <circle className="ring" cx={e.end!.x} cy={e.end!.y} r={1.6} fill="none" stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}
        </g>
      </Pitch>
      <div className="an-figure__cap">
        <span className="an-mono">— Completed · - - Unsuccessful · ○ Key pass · Thicker: progressive</span>
        <span className="an-mono">{shown.length} of {passes.length} counted passes</span>
      </div>
      <div className="an-readout" aria-live="polite">
        {h ? `${h.minute != null ? h.minute + "′ · " : ""}${h.outcome === "success" ? "COMPLETED" : "UNSUCCESSFUL"}${h.partner?.jersey != null ? ` TO NO. ${h.partner.jersey}` : ""} · ${Math.round(Math.hypot(h.end!.x - h.start!.x, h.end!.y - h.start!.y))} M${isProgressive(h) && h.outcome === "success" ? " · PROGRESSIVE" : ""}${h.tags.includes("key_pass") ? " · KEY PASS" : ""} · ${h.id}`
          : "HOVER OR FOCUS A PASS FOR DETAILS · SELECT TO REPLAY IT"}
      </div>
    </figure>
  );
}

/* ---------- passing network ---------- */
export function PassNetwork({ r, figure }: { r: AnalysisResult; figure: string }) {
  const net = r.spatial.network;
  const [hot, setHot] = useState<number | null>(null);
  if (!net) return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span></div>
      <p className="an-body">Not available for highlights: a passing network needs a continuous recording of the team.</p>
    </figure>
  );
  const pairs = new Map<string, { a: number; b: number; n: number }>();
  for (const e of net.edges) { const k = [e.from, e.to].sort((x, y) => x - y).join("-"), p = pairs.get(k); if (p) p.n += e.count; else pairs.set(k, { a: e.from, b: e.to, n: e.count }); }
  const maxN = Math.max(...[...pairs.values()].map((p) => p.n), 1), node = (j: number) => net.nodes.find((n) => n.jersey === j)!;
  const subj = net.nodes.find((n) => n.subject)!;
  const focus = hot ?? subj.jersey;
  const links = [...pairs.values()].filter((p) => p.a === focus || p.b === focus).sort((x, y) => y.n - x.n);
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Line weight: completed passes between players</span></div>
      <Pitch label={`Passing network. ${subj.label} connects most with No. ${links[0] ? (links[0].a === focus ? links[0].b : links[0].a) : "–"}.`}>
        <g>
          {[...pairs.values()].map((p) => {
            const A = node(p.a), B = node(p.b), on = p.a === focus || p.b === focus;
            return <line key={`${p.a}-${p.b}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="var(--blue)" strokeWidth={0.4 + (p.n / maxN) * 4.2} vectorEffect="non-scaling-stroke" opacity={on ? 0.95 : 0.16} strokeLinecap="round" />;
          })}
        </g>
        <g>
          {net.nodes.map((n, i) => (
            <g key={n.jersey} className="an-hit an-pop" style={{ animationDelay: `${i * 30}ms` }} tabIndex={0} role="button" aria-label={`No. ${n.jersey} ${n.label}: ${n.passes} completed passes`}
              onMouseEnter={() => setHot(n.jersey)} onFocus={() => setHot(n.jersey)} onMouseLeave={() => setHot(null)} onBlur={() => setHot(null)}>
              <circle cx={n.x} cy={n.y} r={n.subject ? 3.4 : 2.6} fill={n.subject ? "var(--blue)" : "var(--paper)"} stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" className="ring" />
              <text x={n.x} y={n.y + 0.85} fontSize={2.3} textAnchor="middle" style={{ fill: n.subject ? "#fff" : "var(--blue)", fontFamily: '"Inter Tight", sans-serif', fontWeight: 500 }}>{n.jersey}</text>
            </g>
          ))}
        </g>
      </Pitch>
      <div className="an-readout" aria-live="polite">
        NO. {focus}{focus === subj.jersey ? ` (${subj.label.toUpperCase()})` : ""} · {links.slice(0, 3).map((l) => `NO. ${l.a === focus ? l.b : l.a} × ${l.n}`).join(" · ")}
      </div>
    </figure>
  );
}

/* ---------- movement ---------- */
export function MovementMap({ r, figure }: { r: AnalysisResult; figure: string }) {
  const segs = r.spatial.movement;
  const [sel, setSel] = useState(segs[0]?.id ?? "");
  const cur = segs.find((s) => s.id === sel) ?? segs[0];
  const path = (s: MovementSegment) => s.points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const arrows = cur ? cur.points.filter((_, i) => i > 0 && i % 18 === 0).map((p, i) => ({ p, q: cur.points[cur.points.indexOf(p) - 1], i })) : [];
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top">
        <span className="an-fig">{figure}</span>
        <div className="an-chips" role="group" aria-label="Choose a period">
          {segs.map((s) => <button key={s.id} type="button" aria-pressed={s.id === cur?.id} onClick={() => setSel(s.id)}>{s.label}</button>)}
        </div>
      </div>
      <Pitch label={`Movement during ${cur?.label ?? ""}`}>
        {segs.map((s) => s.id !== cur?.id && <path key={s.id} d={path(s)} fill="none" stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.1} />)}
        {cur && (
          <g key={cur.id}>
            <path className="an-draw" pathLength={1} d={path(cur)} fill="none" stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" style={{ animationDuration: "1400ms" }} />
            {arrows.map(({ p, q, i }) => <line key={i} x1={q.x} y1={q.y} x2={p.x} y2={p.y} stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" markerEnd="url(#an-arrow)" />)}
            {cur.points[0] && <circle cx={cur.points[0].x} cy={cur.points[0].y} r={1.1} fill="var(--paper)" stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
            {cur.points.at(-1) && <circle cx={cur.points.at(-1)!.x} cy={cur.points.at(-1)!.y} r={1.1} fill="var(--blue)" />}
          </g>
        )}
      </Pitch>
      <div className="an-figure__cap"><span className="an-mono">○ Start · ● End · Arrows: direction of travel</span><span className="an-mono">Positions in pitch metres{r.sample ? "" : " (simulated)"}</span></div>
    </figure>
  );
}

/* ---------- shot map ---------- */
export function ShotMap({ r, figure, onSelect }: { r: AnalysisResult; figure: string; onSelect?: (e: MatchEvent) => void }) {
  const shots = r.events.filter((e) => e.type === "shot" && e.start && (e.status === "accepted" || e.status === "verified"));
  const [hot, setHot] = useState<string | null>(null);
  const h = shots.find((s) => s.id === hot);
  const kind = (e: MatchEvent) => (e.tags.includes("goal") ? "Goal" : e.tags.includes("on_target") ? "On target" : e.tags.includes("blocked") ? "Blocked" : "Off target");
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">{shots.length} {shots.length === 1 ? "shot" : "shots"}</span></div>
      {shots.length === 0 ? <p className="an-body">No shots in this footage.</p> : (
        <Pitch half label={`Shot map: ${shots.length} shots`}>
          {shots.map((e) => {
            const k = kind(e), { x, y } = e.start!, s = 1.5;
            return (
              <g key={e.id} className="an-hit an-pop" tabIndex={0} role="button" aria-label={`${k} at ${e.minute ?? "–"}′`}
                onMouseEnter={() => setHot(e.id)} onFocus={() => setHot(e.id)} onMouseLeave={() => setHot(null)} onClick={() => onSelect?.(e)}
                onKeyDown={(ev) => { if (ev.key === "Enter") onSelect?.(e); }}>
                <line x1={x} y1={y} x2={105} y2={e.end?.y ?? 34} stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="2 3" opacity={hot === e.id ? 1 : 0.4} />
                {k === "Goal" && <circle cx={x} cy={y} r={s} fill="var(--blue)" />}
                {k === "On target" && <circle className="ring" cx={x} cy={y} r={s} fill="var(--paper)" stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />}
                {k === "Blocked" && <rect x={x - s * 0.8} y={y - s * 0.8} width={s * 1.6} height={s * 1.6} fill="var(--paper)" stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />}
                {k === "Off target" && <path d={`M${x - s},${y - s} L${x + s},${y + s} M${x + s},${y - s} L${x - s},${y + s}`} stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />}
              </g>
            );
          })}
        </Pitch>
      )}
      <div className="an-figure__cap"><span className="an-mono">● Goal · ○ On target · × Off target · □ Blocked</span></div>
      <div className="an-readout" aria-live="polite">{h ? `${h.minute != null ? h.minute + "′ · " : ""}${kind(h).toUpperCase()} · ${Math.round(Math.hypot(105 - h.start!.x, 34 - h.start!.y))} M FROM GOAL · ${h.id}` : "HOVER OR FOCUS A SHOT FOR DETAILS"}</div>
    </figure>
  );
}
