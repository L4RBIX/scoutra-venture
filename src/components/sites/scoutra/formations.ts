/*
 * Scoutra AI — particle formations. Every diagram is generated here from geometry:
 * the footballer sampled from the supplied photograph's silhouette (heroPlayer.ts), film strips, a single-camera pitch in perspective, top-down tracks, a pass, track
 * lanes, a reconstruction frame, clip thumbnails, an identity track and the full pitch.
 */
import type { FormationId } from "./content";
import { PLAYER_GRID } from "./heroPlayer";

export type V = [number, number, number] | [number, number, number, number];

export interface Anchor {
  /** "tag": a filled ID tag; "box": a bounding box with a tag; "text": a plain label; "point": a ring marker + label */
  kind: "tag" | "box" | "text" | "point";
  label: string;
  x: number;
  y: number;
  z: number;
  /** box size (local units) for kind "box" */
  bw?: number;
  bh?: number;
  /** where the label sits relative to the anchor */
  side?: "left" | "right" | "above" | "below";
  /** 0..1: when during the scene's hold the anchor appears (progressive reveal) */
  at?: number;
}

export interface Formation {
  id: FormationId;
  pos: Float32Array;
  mark: Float32Array;
  w: number;
  h: number;
  /** a 3D object that turns; flat diagrams stay square to the screen */
  depth: boolean;
  gain: number;
  size: number;
  /** blur radius of the ink, in half-resolution pixels at ×1 */
  blur: number;
  /** fine line work (crisp ink) rather than a soft filled mass */
  crisp: boolean;
  anchors: Anchor[];
}

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const gauss = (r: Rng) => (r() + r() + r() - 1.5) / 1.5;

type Sampler = (r: Rng) => V;

class Builder {
  private parts: { w: number; fn: Sampler; mark: number }[] = [];
  anchors: Anchor[] = [];
  /** the point count build() was asked for (lets a sampler stratify its points) */
  expected = 0;
  add(weight: number, fn: Sampler, mark = 0): this {
    if (weight > 0) this.parts.push({ w: weight, fn, mark });
    return this;
  }
  build(n: number, r: Rng): { pos: Float32Array; mark: Float32Array } {
    this.expected = n;
    const pos = new Float32Array(n * 3), mark = new Float32Array(n);
    const total = this.parts.reduce((a, p) => a + p.w, 0);
    const counts = this.parts.map((p) => Math.floor((n * p.w) / total));
    let rest = n - counts.reduce((a, c) => a + c, 0);
    for (let i = 0; rest > 0; i = (i + 1) % counts.length, rest--) counts[i]++;
    let k = 0;
    this.parts.forEach((p, j) => {
      for (let c = 0; c < counts[j]; c++, k++) {
        const v = p.fn(r);
        pos[k * 3] = v[0];
        pos[k * 3 + 1] = v[1];
        pos[k * 3 + 2] = v[2];
        mark[k] = v.length > 3 ? (v[3] as number) : p.mark;
      }
    });
    return { pos, mark };
  }
}

/* ---------- samplers ---------- */
const seg = (ax: number, ay: number, bx: number, by: number, th = 0.006, z = 0): Sampler => (r) => {
  const t = r();
  return [ax + (bx - ax) * t + gauss(r) * th, ay + (by - ay) * t + gauss(r) * th, z + gauss(r) * th];
};
const segLen = (ax: number, ay: number, bx: number, by: number) => Math.hypot(bx - ax, by - ay);
const arc = (cx: number, cy: number, rx: number, ry: number, a0 = 0, a1 = TAU, th = 0.006): Sampler => (r) => {
  const a = a0 + (a1 - a0) * r();
  return [cx + Math.cos(a) * rx + gauss(r) * th, cy + Math.sin(a) * ry + gauss(r) * th, gauss(r) * th];
};
const disc = (cx: number, cy: number, rad: number, ry = rad): Sampler => (r) => {
  const a = r() * TAU, d = Math.sqrt(r());
  return [cx + Math.cos(a) * rad * d, cy + Math.sin(a) * ry * d, (r() - 0.5) * 0.01];
};
const rect = (x0: number, y0: number, x1: number, y1: number): Sampler => (r) => [x0 + (x1 - x0) * r(), y0 + (y1 - y0) * r(), (r() - 0.5) * 0.01];

/** an outline rectangle as four weighted segments */
function outline(b: Builder, x0: number, y0: number, x1: number, y1: number, density: number, th = 0.006) {
  b.add(segLen(x0, y0, x1, y0) * density, seg(x0, y0, x1, y0, th));
  b.add(segLen(x1, y0, x1, y1) * density, seg(x1, y0, x1, y1, th));
  b.add(segLen(x1, y1, x0, y1) * density, seg(x1, y1, x0, y1, th));
  b.add(segLen(x0, y1, x0, y0) * density, seg(x0, y1, x0, y0, th));
}

type P3 = [number, number, number];
const norm = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** a solid 2D capsule (a limb seen flat): uniform over its area */
const cap2d = (a: P3, b: P3, rad: number): Sampler => {
  const x0 = Math.min(a[0], b[0]) - rad, x1 = Math.max(a[0], b[0]) + rad, y0 = Math.min(a[1], b[1]) - rad, y1 = Math.max(a[1], b[1]) + rad;
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
  return (r) => {
    for (let i = 0; i < 40; i++) {
      const x = x0 + (x1 - x0) * r(), y = y0 + (y1 - y0) * r();
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
      if (Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) <= rad) return [x, y, (r() - 0.5) * 0.01];
    }
    return [a[0], a[1], 0];
  };
};
const cap2dArea = (a: P3, b: P3, rad: number) => Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 * rad + Math.PI * rad * rad;

/** a football: a sphere whose twelve pentagon panels are marked (they print as holes in the ink) */
function football(b: Builder, c: P3, rad: number, weight: number) {
  const phi = (1 + Math.sqrt(5)) / 2;
  const ico: P3[] = [[-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0], [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi], [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]].map((v) => norm(v as P3));
  b.add(weight, (r) => {
    const d = norm([gauss(r), gauss(r), gauss(r)]);
    const near = ico.some((v) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2] > 0.93);
    return [c[0] + d[0] * rad, c[1] + d[1] * rad, c[2] + d[2] * rad, near ? 1 : 0];
  });
}

/* ---------- the footballer: the supplied photograph's kicking pose, sampled from its silhouette grid ---------- */
let gridCache: Uint8Array | null = null;
function playerGrid(): Uint8Array {
  if (gridCache) return gridCache;
  const g = new Uint8Array(PLAYER_GRID.w * PLAYER_GRID.h);
  let k = 0;
  for (const run of PLAYER_GRID.rle.split(",")) { const v = +run[0], n = parseInt(run.slice(1), 36); g.fill(v, k, k + n); k += n; }
  return (gridCache = g);
}
function player(b: Builder) {
  const { w: GW, h: GH } = PLAYER_GRID, g = playerGrid(), S = 1.9 / GH;          // ~1.9 units tall, like the other figures
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= GW || y >= GH ? 0 : g[(y | 0) * GW + (x | 0)]);
  const toLocal = (x: number, y: number): [number, number] => [x * S, (GH - y) * S];
  let fill = 0;
  for (let i = 0; i < g.length; i++) if (g[i]) fill++;
  // stratified (jittered-grid) samples over the ink cells: an even density gives a clean ink edge at only N points, where
  // pure random sampling leaves clumps and gaps the threshold turns into a lumpy outline. Marked cells (contours, the
  // ball's panels) print as holes. The list is built once per call to build(n) and handed out in order.
  let list: V[] | null = null, at0 = 0;
  b.add(fill, (r) => {
    if (!list) {
      const n = b.expected || 9000, step = Math.sqrt(fill / n), pts: V[] = [];
      for (let y = 0; y < GH; y += step) for (let x = 0; x < GW; x += step) {
        const jx = x + r() * step, jy = y + r() * step, c = at(jx, jy);
        if (c) { const [lx, ly] = toLocal(jx, jy); pts.push([lx, ly, (r() - 0.5) * 0.01, c === 2 ? 1 : 0]); }
      }
      for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
      while (pts.length < n) {                                        // top up (rarely needed) with plain rejection samples
        const x = r() * GW, y = r() * GH, c = at(x, y);
        if (c) { const [lx, ly] = toLocal(x, y); pts.push([lx, ly, (r() - 0.5) * 0.01, c === 2 ? 1 : 0]); }
      }
      list = pts;
    }
    return list[at0++ % list.length];
  });
  const [hx, hy] = toLocal(PLAYER_GRID.head[0], PLAYER_GRID.head[1]), [bx, by] = toLocal(PLAYER_GRID.ball[0], PLAYER_GRID.ball[1]);
  b.anchors.push({ kind: "tag", label: "ball", x: bx, y: by, z: 0, side: "right" });
  b.anchors.push({ kind: "tag", label: "player", x: hx, y: hy + 0.06, z: 0, side: "right" });
}

/* ---------- a match on a timeline: frames, and the few moments that matter ---------- */
function timeline(b: Builder) {
  const n = 30, x0 = -1.6, x1 = 1.6, cw = (x1 - x0) / n, gap = cw * 0.34, hot = new Set([6, 13, 14, 23]);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * cw, h = hot.has(i) ? 0.42 : 0.2;
    b.add((cw - gap) * h * 2 * 6000, rect(a, -h, a + cw - gap, h));
    if (hot.has(i) && !hot.has(i - 1)) b.anchors.push({ kind: "point", label: "a decision", x: a + (cw - gap) / 2 + (hot.has(i + 1) ? cw / 2 : 0), y: h, z: 0, side: "above" });
  }
  b.anchors.push({ kind: "text", label: "kick-off", x: x0, y: -0.42, z: 0, side: "below" });
  b.anchors.push({ kind: "text", label: "full time", x: x1, y: -0.42, z: 0, side: "below" });
}

/* ---------- one fixed camera: the pitch in perspective, players as blobs ---------- */
const FOOT_PLAYERS: [number, number, string][] = [
  [-0.62, 0.22, "21"], [-0.42, 0.62, "3"], [-0.3, 0.12, "5"], [-0.12, 0.45, "16"], [0.02, 0.78, "11"], [0.12, 0.3, "14"],
  [0.26, 0.6, "8"], [0.36, 0.16, "2"], [0.48, 0.42, "9"], [0.58, 0.72, "7"], [0.72, 0.26, "4"], [-0.82, 0.5, "1"],
];
function footage(b: Builder) {
  const P = (u: number, v: number): [number, number] => [u * (1.85 - 0.8 * v), -0.62 + 1.18 * Math.pow(v, 0.85)];
  const line = (pts: [number, number][], density: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      b.add(segLen(ax, ay, bx, by) * density, seg(ax, ay, bx, by, 0.005));
    }
  };
  const path = (fn: (t: number) => [number, number], steps: number, density: number) => line(Array.from({ length: steps + 1 }, (_, i) => fn(i / steps)), density);
  const D = 1400;
  path((t) => P(-1 + 2 * t, 0), 24, D); path((t) => P(-1 + 2 * t, 1), 24, D);
  path((t) => P(-1, t), 12, D); path((t) => P(1, t), 12, D); path((t) => P(0, t), 12, D);
  path((t) => { const a = t * TAU; return P((9.15 * Math.cos(a)) / 52.5, 0.5 + (9.15 * Math.sin(a)) / 68); }, 48, D);
  for (const s of [-1, 1]) {                                       // penalty areas
    const ud = s * (1 - 16.5 / 52.5), v0 = 0.5 - 20.15 / 68, v1 = 0.5 + 20.15 / 68;
    path((t) => P(s, v0 + (v1 - v0) * t), 8, D * 0.9);
    path((t) => P(s + (ud - s) * t, v0), 6, D * 0.9); path((t) => P(s + (ud - s) * t, v1), 6, D * 0.9); path((t) => P(ud, v0 + (v1 - v0) * t), 8, D * 0.9);
  }
  for (const [u, v, id] of FOOT_PLAYERS) {
    const [x, y] = P(u, v), k = 1 - 0.5 * v, h = 0.17 * k, w = 0.045 * k;
    b.add(900 * k, disc(x, y + h * 0.5, w, h * 0.5));
    b.add(220 * k, disc(x, y + h * 1.12, w * 0.62, w * 0.62));
    b.anchors.push({ kind: "box", label: id, x, y: y + h * 0.62, z: 0, bw: w * 3.4, bh: h * 1.65, at: 0.08 + ((u + 1) / 2) * 0.5 });
  }
  const [bx, by] = P(-0.06, 0.4);
  b.add(140, disc(bx, by + 0.02, 0.022));
  b.anchors.push({ kind: "tag", label: "ball", x: bx, y: by + 0.02, z: 0, side: "below", at: 0.62 });
}

/* ---------- top-down tracks ---------- */
const TRACKS: [number, number, number, string][] = [
  // x, y, heading (rad), id
  [-1.18, 0.05, 0.1, "1"], [-0.78, 0.55, -0.3, "3"], [-0.82, -0.5, 0.4, "5"], [-0.35, 0.12, 0.2, "16"], [-0.2, -0.62, 0.7, "11"],
  [0.05, 0.62, -0.5, "14"], [0.55, -0.32, 0.25, "8"], [0.42, 0.3, -0.2, "21"], [0.88, 0.62, 0.9, "9"], [0.95, -0.08, 2.9, "4"],
  [1.25, -0.55, 2.5, "2"], [0.15, -0.05, 3.3, "7"],
];
function tracking(b: Builder) {
  const L = 1.5, Wd = 0.97, D = 650;
  outline(b, -L, -Wd, L, Wd, D, 0.004);
  b.add(segLen(0, -Wd, 0, Wd) * D, seg(0, -Wd, 0, Wd, 0.004));
  b.add(TAU * 0.26 * D, arc(0, 0, 0.26, 0.26, 0, TAU, 0.004));
  for (const s of [-1, 1]) {
    const bx = s * (L - (16.5 / 52.5) * L), by = (20.15 / 34) * Wd;
    b.add(segLen(s * L, by, bx, by) * D, seg(s * L, by, bx, by, 0.004));
    b.add(segLen(s * L, -by, bx, -by) * D, seg(s * L, -by, bx, -by, 0.004));
    b.add(by * 2 * D, seg(bx, -by, bx, by, 0.004));
  }
  for (const [x, y, hd, id] of TRACKS) {
    const hot = id === "16" || id === "8";
    b.add(hot ? 520 : 380, disc(x, y, hot ? 0.062 : 0.052));
    // the trail behind: a curve that thins out
    const len = 0.42, curl = (Number(id) % 3 - 1) * 0.6;
    b.add(hot ? 700 : 420, (r) => {
      const t = Math.pow(r(), 1.6), a = hd + Math.PI + curl * t, d = 0.07 + t * len;
      return [x + Math.cos(a) * d + gauss(r) * 0.006, y + Math.sin(a) * d + gauss(r) * 0.006, 0];
    });
    b.anchors.push({ kind: "tag", label: id, x, y, z: 0, side: "right" });
  }
  // the ball and its path from 16 to 8
  const [ax, ay] = [-0.35, 0.12], [cx, cy] = [0.55, -0.32];
  b.add(160, disc(ax + (cx - ax) * 0.62, ay + (cy - ay) * 0.62, 0.03));
  b.add(420, (r) => {
    const t = Math.floor(r() * 14) / 14 + r() * 0.035;           // dashed
    return [ax + (cx - ax) * t + gauss(r) * 0.005, ay + (cy - ay) * t + gauss(r) * 0.005, 0];
  });
}

/* ---------- a 2D footballer for the diagrams ---------- */
function mini(b: Builder, x: number, ground: number, h: number, dir: number, striking: boolean, D = 9000) {
  const s = h / 2;
  const head: P3 = [x + dir * 0.06 * s, ground + 1.82 * s, 0];
  const hip: P3 = [x, ground + 0.98 * s, 0], sh: P3 = [x + dir * 0.05 * s, ground + 1.52 * s, 0];
  const footA: P3 = striking ? [x + dir * 0.55 * s, ground + 0.12 * s, 0] : [x + dir * 0.18 * s, ground, 0];
  const footB: P3 = [x - dir * 0.2 * s, ground, 0];
  const kneeA: P3 = striking ? [x + dir * 0.32 * s, ground + 0.55 * s, 0] : [x + dir * 0.1 * s, ground + 0.5 * s, 0];
  const kneeB: P3 = [x - dir * 0.06 * s, ground + 0.5 * s, 0];
  const parts: [P3, P3, number][] = [
    [hip, sh, 0.16 * s], [hip, kneeA, 0.075 * s], [kneeA, footA, 0.058 * s], [hip, kneeB, 0.075 * s], [kneeB, footB, 0.058 * s],
    [sh, [x - dir * 0.3 * s, ground + 1.05 * s, 0], 0.045 * s], [sh, [x + dir * 0.34 * s, ground + 1.15 * s, 0], 0.045 * s],
  ];
  for (const [a, c, rad] of parts) b.add(cap2dArea(a, c, rad) * D, cap2d(a, c, rad));
  b.add(Math.PI * (0.13 * s) ** 2 * D, disc(head[0], head[1], 0.13 * s));
  return { head, footA };
}

/* ---------- a candidate pass ---------- */
function pass(b: Builder) {
  const g = -0.55;
  b.add(3.4 * 520, seg(-1.7, g - 0.04, 1.7, g - 0.04, 0.004));
  const A = mini(b, -1.25, g, 0.95, 1, true, 22000), B = mini(b, 1.25, g, 0.95, -1, false, 22000);
  const sx = A.footA[0] + 0.08, ex = 1.25 - 0.22, y0 = g + 0.06;
  const P = (t: number): [number, number] => [sx + (ex - sx) * t, y0 + Math.sin(Math.PI * t) * 0.16];
  b.add(520, (r) => { const t = Math.floor(r() * 18) / 18 + r() * 0.022; const [x, y] = P(t); return [x + gauss(r) * 0.005, y + gauss(r) * 0.005, 0]; });
  const [bx, by] = P(0.58);
  football(b, [bx, by, 0], 0.062, 520);
  b.add(TAU * 0.13 * 1500, arc(sx, y0, 0.13, 0.13, 0, TAU, 0.005));
  b.add(TAU * 0.13 * 1500, arc(ex, y0, 0.13, 0.13, 0, TAU, 0.005));
  b.anchors.push({ kind: "point", label: "release", x: sx, y: y0, z: 0, side: "below" });
  b.anchors.push({ kind: "point", label: "reception", x: ex, y: y0, z: 0, side: "below" });
  b.anchors.push({ kind: "tag", label: "16", x: A.head[0], y: A.head[1] + 0.14, z: 0, side: "above" });
  b.anchors.push({ kind: "tag", label: "8", x: B.head[0], y: B.head[1] + 0.14, z: 0, side: "above" });
}

/* ---------- track lanes: an action tied to two tracks and one moment ---------- */
const LANES = ["3", "16", "5", "11", "8", "14", "21"];
function attribution(b: Builder) {
  const x0 = -1.3, x1 = 1.6, top = 0.84, step = 0.28, ex = 0.42, r = mulberry32(77);
  LANES.forEach((id, i) => {
    const y = top - i * step;
    b.add((x1 - x0) * 420, seg(x0, y, x1, y, 0.004));
    for (let k = 0; k < 3; k++) {                                   // stretches where this player is on screen
      const a = x0 + r() * (x1 - x0 - 0.5), w = 0.18 + r() * 0.42;
      b.add(w * 2600, rect(a, y - 0.022, Math.min(a + w, x1), y + 0.022));
    }
    b.anchors.push({ kind: "text", label: `track ${id}`, x: x0 - 0.06, y, z: 0, side: "left" });
  });
  const y16 = top - step, y8 = top - 4 * step;
  b.add(500, disc(ex, y16, 0.06)); b.add(500, disc(ex, y8, 0.06));
  b.add((y16 - y8) * 1700, seg(ex, y16, ex, y8, 0.006));
  b.add(260, (rr) => { const t = rr(), s = (rr() - 0.5) * t; return [ex + s * 0.14, y8 + 0.07 + t * 0.12, 0]; });   // arrowhead
  outline(b, ex - 0.32, top + 0.12, ex + 0.32, top - 6 * step - 0.12, 500, 0.004);   // the exported clip's window
  b.anchors.push({ kind: "point", label: "candidate pass", x: ex, y: y16, z: 0, side: "right" });
  b.anchors.push({ kind: "text", label: "exported clip", x: ex - 0.32, y: top + 0.12, z: 0, side: "above" });
}

/* ---------- the reconstruction: a frame, two players, the pass and its 0.87 s ---------- */
function evidence(b: Builder) {
  const w = 1.42, h = 0.8;
  outline(b, -w, -h, w, h, 700, 0.004);
  for (const [cx, cy] of [[-w, -h], [w, -h], [-w, h], [w, h]]) {   // heavier corner brackets
    const sx = Math.sign(cx), sy = Math.sign(cy);
    b.add(0.16 * 3200, rect(cx - sx * 0.16, cy - sy * 0.012, cx, cy + sy * 0.012));
    b.add(0.16 * 3200, rect(cx - sx * 0.012, cy - sy * 0.16, cx + sx * 0.012, cy));
  }
  const g = -0.28;
  b.add(2.4 * 300, seg(-1.2, g - 0.03, 1.2, g - 0.03, 0.004));
  const A = mini(b, -0.82, g, 0.7, 1, true, 30000), B = mini(b, 0.86, g, 0.7, -1, false, 30000);
  const sx = A.footA[0] + 0.06, ex = 0.86 - 0.16, y0 = g + 0.05;
  b.add(380, (r) => { const t = Math.floor(r() * 14) / 14 + r() * 0.03; return [sx + (ex - sx) * t + gauss(r) * 0.004, y0 + Math.sin(Math.PI * t) * 0.1 + gauss(r) * 0.004, 0]; });
  football(b, [sx + (ex - sx) * 0.5, y0 + 0.1, 0], 0.05, 360);
  // the playhead: a scrub bar with the release → reception span
  const py = -0.62, p0 = -1.2, p1 = 1.2, ra = -0.3, rb = 0.22;
  b.add((p1 - p0) * 380, seg(p0, py, p1, py, 0.004));
  b.add((rb - ra) * 2400, rect(ra, py - 0.02, rb, py + 0.02));
  b.add(0.1 * 2200, rect(ra - 0.008, py - 0.06, ra + 0.008, py + 0.06));
  b.add(0.1 * 2200, rect(rb - 0.008, py - 0.06, rb + 0.008, py + 0.06));
  b.anchors.push({ kind: "tag", label: "track 16", x: A.head[0], y: A.head[1] + 0.12, z: 0, side: "above" });
  b.anchors.push({ kind: "tag", label: "track 8", x: B.head[0], y: B.head[1] + 0.12, z: 0, side: "above" });
  b.anchors.push({ kind: "text", label: "release", x: ra, y: py - 0.06, z: 0, side: "below" });
  b.anchors.push({ kind: "text", label: "reception", x: rb, y: py - 0.06, z: 0, side: "below" });
}

/* ---------- 22 clips ---------- */
function clips(b: Builder) {
  const cols = 6, cw = 0.48, ch = 0.27, gx = 0.07, gy = 0.08, rows = 4, total = 22;
  const W0 = cols * cw + (cols - 1) * gx, H0 = rows * ch + (rows - 1) * gy;
  for (let i = 0; i < total; i++) {
    const c = i % cols, rr = Math.floor(i / cols), x = -W0 / 2 + c * (cw + gx), y = H0 / 2 - rr * (ch + gy) - ch;
    const tx = x + cw / 2, ty = y + ch / 2, ts = 0.085;
    b.add(cw * ch * 7600, (r) => {
      const px = x + cw * r(), py = y + ch * r();
      // a play triangle, cut out of the thumbnail
      const inTri = px > tx - ts * 0.6 && px < tx + ts && Math.abs(py - ty) < (tx + ts - px) * 0.6;
      return [px, py, 0, inTri ? 1 : 0];
    });
  }
}

/* ---------- one identity track and seven reviewed checkpoints ---------- */
function identity(b: Builder) {
  const K: [number, number][] = [[-1.45, -0.42], [-1.0, 0.32], [-0.38, 0.5], [0.1, -0.06], [0.62, -0.38], [1.05, 0.12], [1.45, 0.48]];
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const pts: [number, number][] = [];
  for (let i = 0; i < K.length - 1; i++) {
    const p0 = K[Math.max(0, i - 1)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(K.length - 1, i + 2)];
    for (let s = 0; s < 40; s++) { const t = s / 40; pts.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t)]); }
  }
  pts.push(K[K.length - 1]);
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lens[lens.length - 1];
  const at = (d: number): [number, number] => {
    let i = 1; while (i < lens.length - 1 && lens[i] < d) i++;
    const t = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
  };
  b.add(total * 1300, (r) => { const [x, y] = at(r() * total); return [x + gauss(r) * 0.006, y + gauss(r) * 0.006, 0]; });
  for (let c = 0; c < 7; c++) {
    const [x, y] = at(total * (0.06 + (c / 6) * 0.88));
    b.add(TAU * 0.11 * 1700, arc(x, y, 0.11, 0.11, 0, TAU, 0.006));
    b.add(160, disc(x, y, 0.035));
    b.anchors.push({ kind: "tag", label: String(c + 1), x, y: y + 0.11, z: 0, side: "above" });
  }
}

/* ---------- the whole pitch ---------- */
function pitch(b: Builder) {
  const L = 1.5, Wd = (68 / 105) * 1.5, k = L / 52.5, D = 700;
  outline(b, -L, -Wd, L, Wd, D, 0.005);
  b.add(Wd * 2 * D, seg(0, -Wd, 0, Wd, 0.005));
  b.add(TAU * 9.15 * k * D, arc(0, 0, 9.15 * k, 9.15 * k, 0, TAU, 0.005));
  b.add(60, disc(0, 0, 0.018));
  for (const s of [-1, 1]) {
    const pb = s * (L - 16.5 * k), pw = 20.15 * k, gb = s * (L - 5.5 * k), gw = 9.16 * k;
    b.add(Math.abs(s * L - pb) * D, seg(s * L, pw, pb, pw, 0.005)); b.add(Math.abs(s * L - pb) * D, seg(s * L, -pw, pb, -pw, 0.005)); b.add(pw * 2 * D, seg(pb, -pw, pb, pw, 0.005));
    b.add(Math.abs(s * L - gb) * D, seg(s * L, gw, gb, gw, 0.005)); b.add(Math.abs(s * L - gb) * D, seg(s * L, -gw, gb, -gw, 0.005)); b.add(gw * 2 * D, seg(gb, -gw, gb, gw, 0.005));
    b.add(40, disc(s * (L - 11 * k), 0, 0.014));
    const a0 = s > 0 ? Math.PI - 0.93 : -0.93, a1 = s > 0 ? Math.PI + 0.93 : 0.93;   // the arc outside the area
    b.add(9.15 * k * 1.86 * D, arc(s * (L - 11 * k), 0, 9.15 * k, 9.15 * k, a0, a1, 0.005));
  }
}

const BUILD: Record<FormationId, { fn: (b: Builder) => void; depth: boolean; gain: number; size: number; blur: number; crisp?: boolean }> = {
  player: { fn: player, depth: false, gain: 1, size: 0.9, blur: 3.6, crisp: false },
  timeline: { fn: timeline, depth: false, gain: 1.1, size: 0.85, blur: 2.4 },   // (1.2 before the particle count rose: the frames fused)
  footage: { fn: footage, depth: false, gain: 1.5, size: 0.75, blur: 2 },
  tracking: { fn: tracking, depth: false, gain: 1.5, size: 0.75, blur: 2 },
  pass: { fn: pass, depth: false, gain: 1.3, size: 0.9, blur: 2.4 },
  attribution: { fn: attribution, depth: false, gain: 1.5, size: 0.75, blur: 2 },
  evidence: { fn: evidence, depth: false, gain: 1.4, size: 0.8, blur: 2.2 },
  clips: { fn: clips, depth: false, gain: 1.1, size: 1.5, blur: 2.4 },
  identity: { fn: identity, depth: false, gain: 1.4, size: 0.8, blur: 2.2 },
  pitch: { fn: pitch, depth: false, gain: 1.5, size: 0.75, blur: 2 },
};

/** builds a formation of exactly n points, centred, sorted left-to-right so morphs sweep across instead of scrambling */
export function buildFormation(id: FormationId, n: number): Formation {
  const spec = BUILD[id], b = new Builder(), r = mulberry32(id.length * 7919 + id.charCodeAt(0));
  spec.fn(b);
  const { pos, mark } = b.build(n, r);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, c) => pos[a * 3] + pos[a * 3 + 1] * 0.25 - (pos[c * 3] + pos[c * 3 + 1] * 0.25));
  const P = new Float32Array(n * 3), M = new Float32Array(n);
  order.forEach((src, i) => { P[i * 3] = pos[src * 3] - cx; P[i * 3 + 1] = pos[src * 3 + 1] - cy; P[i * 3 + 2] = pos[src * 3 + 2]; M[i] = mark[src]; });
  return {
    id, pos: P, mark: M, w: x1 - x0, h: y1 - y0, depth: spec.depth, gain: spec.gain, size: spec.size, blur: spec.blur, crisp: spec.crisp ?? !spec.depth,
    anchors: b.anchors.map((a) => ({ ...a, x: a.x - cx, y: a.y - cy })),
  };
}
