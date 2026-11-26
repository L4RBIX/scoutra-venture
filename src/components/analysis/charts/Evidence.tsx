"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BallResult, EventType, MatchEvent } from "@/lib/analysis/types";
import { fmtTime } from "@/lib/analysis/video";
import { Pitch } from "./Pitch";

export const EVENT_LABEL: Record<EventType, string> = {
  pass: "Pass", shot: "Shot", dribble: "Dribble", tackle: "Tackle", interception: "Interception", recovery: "Recovery", duel: "Duel", reception: "Reception",
};
export function describe(e: MatchEvent): string {
  const t = EVENT_LABEL[e.type];
  if (e.type === "pass") return `${e.outcome === "success" ? "Completed pass" : e.outcome === "fail" ? "Unsuccessful pass" : "Pass"}${e.partner?.jersey != null && e.outcome === "success" ? ` to No. ${e.partner.jersey}` : ""}${e.tags.includes("assist") ? " · assist" : e.tags.includes("key_pass") ? " · key pass" : ""}`;
  if (e.type === "reception") return `Received${e.partner?.jersey != null ? ` from No. ${e.partner.jersey}` : ""}`;
  if (e.type === "shot") return `Shot · ${e.tags.includes("goal") ? "goal" : e.tags.includes("on_target") ? "on target" : e.tags.includes("blocked") ? "blocked" : "off target"}`;
  return `${t}${e.outcome ? (e.outcome === "success" ? " · won" : " · lost") : ""}`;
}
export const STATUS_LABEL = { candidate: "Candidate", accepted: "Accepted", verified: "Verified", rejected: "Rejected", uncertain: "Uncertain" } as const;

/* ---------- event timeline: one row per action type across the footage ---------- */
const ROWS: EventType[] = ["pass", "reception", "shot", "dribble", "duel", "tackle", "interception", "recovery"];
export function EventTimeline({ events, duration, selected, onSelect, figure }: { events: MatchEvent[]; duration: number; selected: string | null; onSelect: (e: MatchEvent) => void; figure: string }) {
  const present = ROWS.filter((t) => events.some((e) => e.type === t));
  const [on, setOn] = useState<Set<EventType>>(() => new Set(present.filter((t) => t !== "reception")));
  const toggle = (t: EventType) => setOn((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  const rows = present.filter((t) => on.has(t)), rh = 22, W = 1000, L = 100;
  const ticks = useMemo(() => { const step = duration > 3600 ? 900 : duration > 1200 ? 600 : duration > 300 ? 60 : duration > 60 ? 10 : duration > 20 ? 5 : 1; const out = []; for (let s = 0; s <= duration; s += step) out.push(s); return out; }, [duration]);
  const x = (t: number) => L + (t / Math.max(1, duration)) * (W - L - 10);
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top">
        <span className="an-fig">{figure}</span>
        <div className="an-chips" role="group" aria-label="Show event types">
          {present.map((t) => <button key={t} type="button" aria-pressed={on.has(t)} onClick={() => toggle(t)}>{EVENT_LABEL[t]}s</button>)}
        </div>
      </div>
      <svg className="an-svg" viewBox={`0 0 ${W} ${rows.length * rh + 30}`} role="group" aria-label="Event timeline">
        {rows.map((t, i) => (
          <g key={t}>
            <text x={0} y={i * rh + 15} fontSize={10.5} style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>{EVENT_LABEL[t]}</text>
            <line x1={L} x2={W - 10} y1={i * rh + 11} y2={i * rh + 11} className="pl-faint" />
            {events.filter((e) => e.type === t).map((e) => {
              const sel = e.id === selected, X = x(e.t), unc = e.status === "uncertain" || e.status === "rejected";
              return (
                <g key={e.id} className="an-hit" tabIndex={0} role="button" aria-label={`${fmtTime(e.t)} ${describe(e)}${unc ? " (uncertain, not counted)" : ""}`}
                  onClick={() => onSelect(e)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); onSelect(e); } }}>
                  <rect x={X - 4} y={i * rh + 2} width={8} height={18} fill="transparent" />
                  <line x1={X} x2={X} y1={i * rh + 4} y2={i * rh + 18} stroke="var(--blue)" strokeWidth={sel ? 3 : e.outcome === "fail" ? 1 : 1.8} strokeDasharray={unc ? "2 2" : undefined} />
                  {sel && <circle cx={X} cy={i * rh + 11} r={5} fill="none" stroke="var(--blue)" strokeWidth={1.2} />}
                </g>
              );
            })}
          </g>
        ))}
        {ticks.map((s) => (
          <g key={s}>
            <line x1={x(s)} x2={x(s)} y1={rows.length * rh + 2} y2={rows.length * rh + 8} stroke="var(--blue)" />
            <text x={x(s)} y={rows.length * rh + 22} fontSize={10} textAnchor="middle">{duration > 300 ? `${Math.round(s / 60)}′` : fmtTime(s)}</text>
          </g>
        ))}
      </svg>
      <div className="an-figure__cap"><span className="an-mono">Thin: unsuccessful · Dashed: uncertain (listed, not counted)</span><span className="an-mono">Select a mark to review it</span></div>
    </figure>
  );
}

/* ---------- an illustrative replay of one event, drawn on the pitch (used when no matching footage exists) ---------- */
export function EventReplay({ e, figure }: { e: MatchEvent | null; figure: string }) {
  const [run, setRun] = useState(0);
  if (!e || !e.start) return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span></div>
      <p className="an-body">Select an event in the timeline or the list to replay it.</p>
    </figure>
  );
  const end = e.end ?? { x: e.start.x + 4, y: e.start.y };
  // labels sit beyond each end of the action, along its direction, so short passes don't stack their words
  const len = Math.hypot(end.x - e.start.x, end.y - e.start.y) || 1, dx = (end.x - e.start.x) / len, dy = (end.y - e.start.y) / len;
  const A = { x: e.start.x - dx * 5, y: e.start.y - dy * 5 }, B = { x: end.x + dx * 5, y: end.y + dy * 5 };
  return (
    <figure className="an-figure" style={{ margin: 0 }}>
      <div className="an-figure__top"><span className="an-fig">{figure}</span><button type="button" className="an-link an-mono" onClick={() => setRun((r) => r + 1)}>Replay</button></div>
      {/* a new <svg> per event / replay: SMIL animations run on their own svg's clock, which starts when it is inserted */}
      <Pitch key={`${e.id}-${run}`} label={`Illustrative replay: ${describe(e)}`}>
        <g>
          <circle cx={e.start.x} cy={e.start.y} r={2.2} fill="var(--blue)" className="an-pop" />
          <text x={A.x} y={A.y - 1.3} fontSize={2.1} textAnchor="middle">{e.trackId ?? "PLAYER"}</text>
          {e.end && <>
            <line className="an-draw" pathLength={1} x1={e.start.x} y1={e.start.y} x2={end.x} y2={end.y} stroke="var(--blue)" strokeWidth={1.3} vectorEffect="non-scaling-stroke" strokeDasharray="1" style={{ animationDuration: "1100ms" }} />
            {e.partner?.jersey != null && e.outcome === "success" && <>
              <circle cx={end.x} cy={end.y} r={2.2} fill="var(--paper)" stroke="var(--blue)" strokeWidth={1} vectorEffect="non-scaling-stroke" className="an-pop" style={{ animationDelay: "900ms" }} />
              <text x={B.x} y={B.y - 1.3} fontSize={2.1} textAnchor="middle">NO. {e.partner.jersey}</text>
            </>}
          </>}
          <circle r={0.9} fill="var(--blue)">
            <animateMotion dur="1.1s" fill="freeze" path={`M${e.start.x},${e.start.y} L${end.x},${end.y}`} keyTimes="0;1" keySplines=".23 1 .32 1" calcMode="spline" />
          </circle>
          {e.type === "pass" && <text x={A.x} y={A.y + 2.6} fontSize={1.8} textAnchor="middle">RELEASE</text>}
          {e.type === "pass" && e.end && <text x={B.x} y={B.y + 2.6} fontSize={1.8} textAnchor="middle">{e.outcome === "success" ? "RECEPTION" : "LOST"}</text>}
        </g>
      </Pitch>
      <div className="an-readout">
        {fmtTime(e.t)} · {describe(e).toUpperCase()} · {STATUS_LABEL[e.status].toUpperCase()}{e.confidence != null ? ` · CONFIDENCE ${e.confidence.toFixed(2)}` : ""} · {e.id}
        <br /><span className="an-muted">{e.evidence?.label ?? "Illustration"}. Not footage.</span>
      </div>
    </figure>
  );
}

/* ---------- the uploaded video, with real controls ---------- */
/** the detection nearest to time t, if one was sampled within half a sampling interval (never a stale box) */
export function ballAt(ball: BallResult, t: number) {
  const f = ball.frames;
  let lo = 0, hi = f.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (f[mid].t < t) lo = mid + 1; else hi = mid; }
  const cand = [f[lo - 1], f[lo]].filter(Boolean).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
  return cand && Math.abs(cand.t - t) <= 0.5 / ball.sampleFps + 0.02 ? cand : null;
}

/** draws real ball boxes (and the recent trajectory of the current segment) over the video, in the video's own pixels */
function drawOverlay(cv: HTMLCanvasElement, v: HTMLVideoElement, ball: BallResult, t: number) {
  const r = v.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
  const vw = v.videoWidth || ball.frameSize.width, vh = v.videoHeight || ball.frameSize.height;
  // object-fit: contain → the picture's rectangle inside the element (letterbox / pillarbox)
  const k = Math.min(r.width / vw, r.height / vh), ox = (r.width - vw * k) / 2, oy = (r.height - vh * k) / 2;
  const sx = (vw / ball.frameSize.width) * k, sy = (vh / ball.frameSize.height) * k;
  const seg = ball.segments.find((s) => s.points.length >= 3 && t >= s.start - 0.05 && t <= s.end + 0.05);
  if (seg) {
    const pts = seg.points.filter((p) => p.t <= t + 0.05 && p.t >= t - 1.5);
    if (pts.length > 1) {
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.globalAlpha = 0.55; ctx.beginPath();
      pts.forEach((p, i) => { const x = ox + p.x * sx, y = oy + p.y * sy; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.strokeStyle = "#1f3cff"; ctx.lineWidth = 1.5; ctx.globalAlpha = 1; ctx.stroke();
    }
  }
  const f = ballAt(ball, t);
  if (!f) return;
  ctx.font = '400 11px "JetBrains Mono", monospace';
  for (const b of f.boxes) {
    const x = ox + b.x1 * sx, y = oy + b.y1 * sy, w = (b.x2 - b.x1) * sx, h = (b.y2 - b.y1) * sy, pad = 4;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
    ctx.strokeStyle = "#1f3cff"; ctx.lineWidth = 1.5; ctx.strokeRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
    const label = `BALL ${b.conf.toFixed(2)}`, lw = ctx.measureText(label).width + 8;
    ctx.fillStyle = "#1f3cff"; ctx.fillRect(x - pad, y - pad - 16, lw, 15);
    ctx.fillStyle = "#fff"; ctx.fillText(label, x - pad + 4, y - pad - 5);
  }
}

export function VideoPlayer({ src, label, onTime, seek, markers = [], ball }: {
  src: string; label: string; onTime?: (t: number) => void;
  /** real ball detections to draw over the footage (live analysis) */
  ball?: BallResult;
  /** jump here when it changes (seconds in the source video) */
  seek?: { t: number; key: string } | null;
  /** events with real source timestamps, drawn on the timeline (live analysis only) */
  markers?: { t: number; id: string; label: string }[];
}) {
  const v = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [overlay, setOverlay] = useState(true);
  const [playing, setPlaying] = useState(false), [t, setT] = useState(0), [dur, setDur] = useState(0), [vol, setVol] = useState(1), [muted, setMuted] = useState(false), [rate, setRate] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (v.current) v.current.playbackRate = rate; }, [rate]);
  const seekKey = seek?.key, seekT = seek?.t;
  useEffect(() => { const el = v.current; if (el && seekT != null) { el.currentTime = Math.max(0, seekT); el.pause(); } }, [seekKey, seekT]);
  useEffect(() => { if (v.current) { v.current.volume = vol; v.current.muted = muted; } }, [vol, muted]);
  // overlay sync: requestVideoFrameCallback reports the presentation time of the frame actually on screen
  useEffect(() => {
    const el = v.current, c = cv.current;
    if (!el || !c || !ball) return;
    if (!overlay) { c.getContext("2d")?.clearRect(0, 0, c.width, c.height); return; }
    type RVFC = (cb: (now: number, meta: { mediaTime: number }) => void) => number;
    const rvfc = (el as HTMLVideoElement & { requestVideoFrameCallback?: RVFC }).requestVideoFrameCallback?.bind(el);
    let handle = 0, raf = 0, stop = false;
    const paint = () => drawOverlay(c, el, ball, el.currentTime);
    if (rvfc) {
      const loop: Parameters<RVFC>[0] = (_n, meta) => { if (stop) return; drawOverlay(c, el, ball, meta.mediaTime); handle = rvfc(loop); };
      handle = rvfc(loop);
    } else {
      const loop = () => { if (stop) return; paint(); raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
    }
    const onSeek = () => paint();
    el.addEventListener("seeked", onSeek); el.addEventListener("loadeddata", onSeek);
    const ro = new ResizeObserver(paint); ro.observe(el);
    paint();
    return () => {
      stop = true; cancelAnimationFrame(raf); ro.disconnect();
      el.removeEventListener("seeked", onSeek); el.removeEventListener("loadeddata", onSeek);
      (el as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void }).cancelVideoFrameCallback?.(handle);
    };
  }, [ball, overlay, src]);
  const toggle = () => { const el = v.current; if (!el) return; if (el.paused) el.play().catch(() => setErr("Playback was blocked by the browser. Press play again.")); else el.pause(); };
  const full = () => { const el = box.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {}); };
  return (
    <div className="an-figure">
      <div ref={box} className="an-player">
        <video ref={v} src={src} playsInline preload="metadata" aria-label={label} onClick={toggle}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => { setT(e.currentTarget.currentTime); onTime?.(e.currentTarget.currentTime); }}
          onError={() => setErr("This video can no longer be played. Choose the file again.")} />
        {ball && <canvas ref={cv} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />}
      </div>
      <div className="an-ctrl">
        <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? "Pause" : "Play"}</button>
        <span className="an-mono an-num" aria-live="off">{fmtTime(t)} / {fmtTime(dur)}</span>
        <div style={{ position: "relative" }}>
          <input className="an-range" type="range" min={0} max={dur || 0} step={0.1} value={t} aria-label="Seek" onChange={(e) => { const el = v.current; if (el) el.currentTime = +e.target.value; }} />
          {dur > 0 && markers.map((m) => (
            <button key={m.id} type="button" title={m.label} aria-label={`Jump to ${fmtTime(m.t)}: ${m.label}`} onClick={() => { const el = v.current; if (el) el.currentTime = m.t; }}
              style={{ position: "absolute", left: `${(m.t / dur) * 100}%`, top: -6, width: 2, minWidth: 2, height: 10, background: "var(--blue)", padding: 0, transform: "translateX(-1px)" }} />
          ))}
        </div>
        <button type="button" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"} className="an-ctrl__wide">{muted ? "Unmute" : "Mute"}</button>
        <input className="an-range an-ctrl__wide" style={{ width: 80 }} type="range" min={0} max={1} step={0.05} value={muted ? 0 : vol} aria-label="Volume" onChange={(e) => { setVol(+e.target.value); setMuted(false); }} />
        <select value={rate} onChange={(e) => setRate(+e.target.value)} aria-label="Playback speed">
          {[0.25, 0.5, 1, 1.5, 2].map((r) => <option key={r} value={r}>{r}×</option>)}
        </select>
        {ball && <button type="button" onClick={() => setOverlay((o) => !o)} aria-pressed={overlay}>{overlay ? "Detections on" : "Raw footage"}</button>}
        <button type="button" onClick={full} aria-label="Fullscreen">Full</button>
      </div>
      {err && <p className="an-error" role="alert">{err}</p>}
    </div>
  );
}
