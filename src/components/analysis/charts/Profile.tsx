"use client";

import { useEffect, useRef, useState } from "react";
import { PLAYER_GRID } from "@/components/sites/scoutra/heroPlayer";
import type { Attribute, Rating } from "@/lib/analysis/types";

const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- a number that counts up once it is on screen ---------- */
export function CountUp({ value, dec = 0, duration = 900 }: { value: number; dec?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduced()) return;                                      // no motion: the final value is already shown
    const el = ref.current; if (!el) return;
    let raf = 0;
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (t: number) => { const k = Math.min(1, (t - t0) / duration), e = 1 - Math.pow(1 - k, 3); setShown(value * e); if (k < 1) raf = requestAnimationFrame(step); };
      setShown(0); raf = requestAnimationFrame(step);
    }, { threshold: 0.3 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value, duration]);
  return <span ref={ref} className="an-num">{shown.toFixed(dec)}</span>;
}

/* ---------- attribute radar ---------- */
export function Radar({ attrs, figure }: { attrs: Attribute[]; figure: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const n = attrs.length, R = 100, cx = 160, cy = 150;
  const ang = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * (v / 100) * R, cy + Math.sin(ang(i)) * (v / 100) * R] as const;
  const poly = attrs.map((a, i) => pt(i, a.value ?? 0).join(",")).join(" ");
  const cur = attrs.find((a) => a.key === sel) ?? null;
  if (attrs.every((a) => a.value == null)) return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Not available</span></div>
      <div className="an-marks" style={{ border: "1px solid var(--line)", padding: "48px 28px", display: "grid", gap: 10 }}>
        <p className="an-h2" style={{ maxWidth: "18ch" }}>No attribute profile for this footage.</p>
        <p className="an-body">{attrs[0]?.reason ?? "Not enough footage."} Attributes are never estimated from too little evidence.</p>
      </div>
    </figure>
  );
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">0–100 · illustrative method</span></div>
      <svg className="an-svg" viewBox="-36 -4 392 304" role="img" aria-label={`Attribute radar: ${attrs.map((a) => `${a.label} ${a.value ?? "not available"}`).join(", ")}`}>
        {[20, 40, 60, 80, 100].map((g) => (
          <polygon key={g} points={attrs.map((_, i) => pt(i, g).join(",")).join(" ")} className={g === 100 ? "pl" : "pl-faint"} />
        ))}
        {attrs.map((_, i) => { const [x, y] = pt(i, 100); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className="pl-faint" />; })}
        <g className="an-pop" style={{ transformOrigin: `${cx}px ${cy}px`, transformBox: "view-box" }}>
          <polygon points={poly} fill="var(--blue)" fillOpacity={0.09} stroke="var(--blue)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {attrs.map((a, i) => { const [x, y] = pt(i, a.value ?? 0); return a.value == null ? null : <circle key={a.key} cx={x} cy={y} r={sel === a.key ? 4 : 2.6} fill="var(--blue)" />; })}
        </g>
        {attrs.map((a, i) => {
          const [x, y] = pt(i, 122), anchor = Math.abs(x - cx) < 8 ? "middle" : x > cx ? "start" : "end";
          return (
            <g key={a.key} className="an-hit" tabIndex={0} role="button" aria-pressed={sel === a.key} aria-label={`${a.label}: ${a.value ?? "not available"}`}
              onMouseEnter={() => setSel(a.key)} onFocus={() => setSel(a.key)} onClick={() => setSel(a.key)}>
              <text x={x} y={y - 3} textAnchor={anchor} fontSize={9.5} style={{ fontFamily: '"Inter Tight", sans-serif', fontWeight: 500, textDecoration: sel === a.key ? "underline" : "none" }}>{a.key === "defending" ? "Defending" : a.label}</text>
              <text x={x} y={y + 9} textAnchor={anchor} fontSize={8.5}>{a.value ?? "N/A"}</text>
            </g>
          );
        })}
      </svg>
      <div className="an-readout" aria-live="polite" style={{ fontFamily: '"Inter Tight", sans-serif', fontSize: 13.5, letterSpacing: "-0.005em", minHeight: 58 }}>
        {cur ? <><b style={{ fontWeight: 500 }}>{cur.label} · {cur.value ?? "Not available"}</b> — {cur.value == null ? cur.reason : cur.definition}. <span className="an-muted">From {cur.basis}.</span></>
          : "Hover, focus or tap an attribute to see what it means and what it is computed from."}
      </div>
    </figure>
  );
}

/* ---------- Scoutra Rating ---------- */
export function RatingDial({ rating, figure }: { rating: Rating; figure: string }) {
  const v = rating.value, ticks = Array.from({ length: 100 }, (_, i) => i);
  const r = 46, C = 2 * Math.PI * r;
  return (
    <div className="an-rating">
      <div className="an-figure__top"><span className="an-fig">{figure}</span><span className="an-mono">Illustrative</span></div>
      <div className="an-dial">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {ticks.map((i) => {
            const a = -Math.PI / 2 + (i / 100) * Math.PI * 2, long = i % 10 === 0, on = v != null && i < v;
            const r1 = 54, r2 = long ? 59 : 57;
            return <line key={i} x1={60 + Math.cos(a) * r1} y1={60 + Math.sin(a) * r1} x2={60 + Math.cos(a) * r2} y2={60 + Math.sin(a) * r2} stroke="var(--blue)" strokeWidth={on ? 0.9 : 0.5} opacity={on ? 1 : 0.35} />;
          })}
          <circle cx={60} cy={60} r={r} fill="none" stroke="var(--line)" strokeWidth={0.6} />
          {v != null && <circle cx={60} cy={60} r={r} fill="none" stroke="var(--blue)" strokeWidth={1.6} strokeDasharray={`${(v / 100) * C} ${C}`} transform="rotate(-90 60 60)" className="an-dial__arc" style={{ transition: "stroke-dasharray 1s" }} />}
        </svg>
        <div className="an-dial__n">
          <div>
            {v != null ? <b><CountUp value={v} /></b> : <b style={{ fontSize: 40, letterSpacing: "-0.04em" }}>—</b>}
            <small className="an-mono">{v != null ? "Scoutra Rating" : "No rating"}</small>
          </div>
        </div>
      </div>
      {v == null ? <p className="an-body" style={{ fontSize: 13 }}>{rating.reason}</p> : (
        <div className="an-comp" aria-label="Rating components">
          {rating.components.filter((c) => c.weight >= 0.04).map((c) => (
            <div key={c.key}>
              <span>{c.label}</span>
              <span className="an-mono an-num" style={{ textAlign: "right" }}>{Math.round(c.weight * 100)}%</span>
              <span className="an-num" style={{ textAlign: "right" }}>{c.value ?? "–"}</span>
              <div className="an-bar" style={{ gridColumn: "1 / -1" }}><i style={{ width: `${c.value ?? 0}%` }} /></div>
            </div>
          ))}
          <p className="an-hint" style={{ marginTop: 6 }}>Weighted by position. A product illustration while the real rating method is developed.</p>
        </div>
      )}
    </div>
  );
}

/* ---------- the player as particles: the hero footballer's silhouette, drawn as a dot screen that condenses in ---------- */
export function ParticlePortrait({ label }: { label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!;
    const { w: GW, h: GH, rle } = PLAYER_GRID, grid = new Uint8Array(GW * GH);
    let k = 0; for (const run of rle.split(",")) { const v = +run[0], n = parseInt(run.slice(1), 36); grid.fill(v, k, k + n); k += n; }
    let raf = 0, W = 0, H = 0, dpr = 1, t0 = performance.now();
    const still = reduced();
    type Dot = { x: number; y: number; sx: number; sy: number; d: number; r: number };
    let dots: Dot[] = [];
    const build = () => {
      const rect = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1); W = rect.width; H = rect.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      const s = Math.min((W * 0.84) / GW, (H * 0.84) / GH), ox = (W - GW * s) / 2, oy = (H - GH * s) / 2 + H * 0.02;
      const step = Math.max(1, Math.round(4.2 / s));               // one dot every ~4.2 px on screen
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      dots = [];
      for (let y = 0; y < GH; y += step) for (let x = (y / step) % 2 ? step / 2 : 0; x < GW; x += step) {
        const c = grid[Math.floor(y) * GW + Math.floor(x)];
        if (c !== 1) continue;                                       // contour lines and ball panels stay open, like the ink's holes
        const tx = ox + x * s, ty = oy + y * s, a = rnd() * Math.PI * 2, far = 0.25 + rnd() * 0.5;
        dots.push({ x: tx, y: ty, sx: tx + Math.cos(a) * W * far, sy: ty + Math.sin(a) * H * far, d: rnd() * 0.35, r: s * step * 0.36 });
      }
      t0 = performance.now();
    };
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = "#1f3cff";
      const T = still ? 1 : (now - t0) / 1300;
      let moving = false;
      for (const d of dots) {
        const k = Math.min(1, Math.max(0, (T - d.d) / 0.65)), e = 1 - Math.pow(1 - k, 4);
        if (k < 1) moving = true;
        const x = d.sx + (d.x - d.sx) * e, y = d.sy + (d.y - d.sy) * e;
        ctx.beginPath(); ctx.arc(x, y, d.r * (0.4 + 0.6 * e), 0, Math.PI * 2); ctx.fill();
      }
      if (moving) raf = requestAnimationFrame(draw);
    };
    build(); raf = requestAnimationFrame(draw);
    let first = true;   // the observer reports once on start: that is the size we already built for
    const ro = new ResizeObserver(() => { if (first) { first = false; return; } cancelAnimationFrame(raf); build(); t0 -= 5000; draw(performance.now()); });   // synchronous: a print relayout has no animation frames
    ro.observe(cv);
    // printing / PDF export: always the finished figure, never a frame of the fly-in
    const settle = () => { cancelAnimationFrame(raf); t0 = performance.now() - 10000; draw(performance.now()); };
    addEventListener("beforeprint", settle);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("beforeprint", settle); };
  }, []);
  return <canvas ref={ref} role="img" aria-label={label} />;
}
