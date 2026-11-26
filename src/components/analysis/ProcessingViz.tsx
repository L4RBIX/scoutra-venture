"use client";

import { useEffect, useRef } from "react";
import type { JobStage } from "@/lib/analysis/types";

/*
 * The processing illustration: a pitch seen from one camera, in the landing page's ink (white on blue). It shows what each
 * stage of the pipeline does — it is a concept animation, not the uploaded footage, and it is labelled as such.
 * Stage by stage: the frame is scanned; players appear as detections; boxes, IDs and trails link them over time; a pass
 * is proposed (release → reception); the selected player is isolated; the report is drawn.
 */
const ORDER: JobStage[] = ["preparing", "detecting", "tracking", "identifying_actions", "building_profile", "generating_report", "completed"];

interface Agent { x: number; y: number; vx: number; vy: number; team: 0 | 1; id: number; trail: [number, number][]; seen: number }

export function ProcessingViz({ stage, stageProgress }: { stage: JobStage; stageProgress: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ stage, sp: stageProgress ?? 0 });
  useEffect(() => { live.current = { stage, sp: stageProgress ?? 0 }; }, [stage, stageProgress]);

  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext("2d")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let raf = 0, W = 0, H = 0, dpr = 1, last = t0;
    const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
    // two teams of nine in a 4-3-2 shape, pushed into each other's half a little: a believable moment of a match
    const SHAPE: [number, number][] = [[0.14, 0.2], [0.12, 0.4], [0.12, 0.6], [0.14, 0.8], [0.32, 0.26], [0.3, 0.5], [0.32, 0.74], [0.46, 0.4], [0.47, 0.62]];
    const agents: Agent[] = Array.from({ length: 18 }, (_, i) => {
      const team = (i < 9 ? 0 : 1) as 0 | 1, [sx, sy] = SHAPE[i % 9];
      const x = team === 0 ? sx + 0.12 : 1 - sx - 0.06, y = team === 0 ? sy : 1 - sy;
      return { x: x + (rnd() - 0.5) * 0.05, y: y + (rnd() - 0.5) * 0.05, vx: (rnd() - 0.5) * 0.04, vy: (rnd() - 0.5) * 0.03, team, id: 3 + i * 2 + (i > 7 ? 1 : 0), trail: [], seen: 0 };
    });
    const subject = agents[6];
    let ball = { x: 0.5, y: 0.5 }, pass = { from: 5, to: 7, t: 0 };

    const resize = () => {
      const r = cv.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(cv);

    // the pitch in light perspective: u,v in 0..1 → screen
    const P = (u: number, v: number): [number, number] => {
      const top = 0.16, bot = 0.92, inset = 0.16 * (1 - v);
      const y = top + (bot - top) * v, x0 = 0.04 + inset, x1 = 0.96 - inset;
      return [(x0 + (x1 - x0) * u) * W, y * H];
    };
    const line = (pts: [number, number][]) => { ctx.beginPath(); pts.forEach(([u, v], i) => { const [x, y] = P(u, v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); };

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = (now - t0) / 1000, { stage: st, sp } = live.current, k = Math.max(0, ORDER.indexOf(st));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = "#fff"; ctx.fillStyle = "#fff"; ctx.lineWidth = 1;

      // pitch
      ctx.globalAlpha = 0.9;
      line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]); line([[0.5, 0], [0.5, 1]]);
      line([[0, 0.22], [0.16, 0.22], [0.16, 0.78], [0, 0.78]]); line([[1, 0.22], [0.84, 0.22], [0.84, 0.78], [1, 0.78]]);
      line([[0, 0.38], [0.055, 0.38], [0.055, 0.62], [0, 0.62]]); line([[1, 0.38], [0.945, 0.38], [0.945, 0.62], [1, 0.62]]);
      { ctx.beginPath(); for (let a = 0; a <= 64; a++) { const [x, y] = P(0.5 + Math.cos((a / 64) * Math.PI * 2) * 0.087, 0.5 + Math.sin((a / 64) * Math.PI * 2) * 0.135); if (a) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
      ctx.globalAlpha = 1;

      // movement
      if (!reduced) for (const a of agents) {
        a.vx += (rnd() - 0.5) * 0.02 * dt * 10; a.vy += (rnd() - 0.5) * 0.016 * dt * 10;
        a.vx *= 0.985; a.vy *= 0.985;
        a.x = Math.min(0.95, Math.max(0.05, a.x + a.vx * dt)); a.y = Math.min(0.93, Math.max(0.07, a.y + a.vy * dt));
        if (Math.floor(t * 10) % 2 === 0) { a.trail.push([a.x, a.y]); if (a.trail.length > 26) a.trail.shift(); }
      }

      // 0: scanning the frame
      if (k <= 1) {
        const sx = ((t * 0.45) % 1.2) - 0.1;
        ctx.globalAlpha = 0.85; ctx.fillRect(sx * W, 0.12 * H, 1, 0.84 * H);
        ctx.globalAlpha = 0.12; ctx.fillRect(sx * W - 40, 0.12 * H, 40, 0.84 * H); ctx.globalAlpha = 1;
      }
      // players: dots (detected progressively from stage 1)
      agents.forEach((a, i) => {
        const vis = k === 0 ? 0 : k === 1 ? (sp > i / agents.length ? 1 : 0) : 1;
        if (!vis) return;
        const [x, y] = P(a.x, a.y), r = 3 + a.y * 2.5;
        if (a.team === 0) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
        // detection boxes from stage 1, IDs and trails from stage 2
        const bw = 10 + a.y * 9, bh = 22 + a.y * 18;
        if (k >= 1 && !(k >= 4 && a !== subject)) {
          ctx.globalAlpha = k >= 4 ? 1 : 0.8;
          ctx.strokeRect(x - bw / 2, y - bh + r, bw, bh);
          ctx.globalAlpha = 1;
        }
        if (k >= 2 && !(k >= 4 && a !== subject)) {
          ctx.font = `400 ${9.5}px "JetBrains Mono", monospace`;
          const lab = `T${String(a.id).padStart(2, "0")}`, lw = ctx.measureText(lab).width + 6;
          ctx.fillRect(x - bw / 2, y - bh + r - 13, lw, 12);
          ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.fillText(lab, x - bw / 2 + 3, y - bh + r - 4); ctx.restore();
          if (a.trail.length > 1) { ctx.globalAlpha = 0.45; line(a.trail); ctx.globalAlpha = 1; }
        }
        if (k >= 4 && a === subject) {                                     // the selected player
          const s = 1 + Math.sin(t * 3) * 0.04;
          ctx.lineWidth = 2; ctx.strokeRect(x - bw * 0.8 * s, y - bh * 1.15 * s + r, bw * 1.6 * s, bh * 1.3 * s); ctx.lineWidth = 1;
          ctx.font = `400 ${10}px "JetBrains Mono", monospace`; ctx.fillText("SELECTED PLAYER", x + bw, y - bh);
        }
      });
      // 3: a candidate pass, release → reception, and the ball's path
      if (k >= 3) {
        pass.t += dt * 0.7;
        if (pass.t > 1.4) { pass = { from: pass.to, to: [1, 4, 5, 6, 7, 8][Math.floor(rnd() * 6)], t: 0 }; if (pass.to === pass.from) pass.to = pass.from === 8 ? 7 : 8; }
        const A = agents[pass.from], B = agents[pass.to], e = Math.min(1, pass.t);
        ball = { x: A.x + (B.x - A.x) * e, y: A.y + (B.y - A.y) * e };
        const [ax, ay] = P(A.x, A.y), [bx, by] = P(B.x, B.y), [qx, qy] = P(ball.x, ball.y);
        ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(ax, ay, 9, 0, Math.PI * 2); ctx.stroke();
        if (e >= 1) { ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(qx, qy, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.font = `400 ${9.5}px "JetBrains Mono", monospace`;
        ctx.fillText("RELEASE", ax + 12, ay + 14);
        if (e >= 1) ctx.fillText("RECEPTION", bx + 12, by + 14);
      }
      // 5: the report draws itself over the pitch
      if (k >= 5) {
        const p = k >= 6 ? 1 : sp, bars = [0.78, 0.77, 0.75, 0.72, 0.69];
        bars.forEach((b, i) => { const y = 0.2 * H + i * 14; ctx.globalAlpha = 0.9; ctx.fillRect(W * 0.62, y, W * 0.3 * b * Math.min(1, p * 1.6 - i * 0.12), 2); });
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);

  return <canvas ref={ref} aria-hidden="true" />;
}
