/*
 * DEMO DATA — the deterministic generator behind MockAnalysisProvider.
 *
 * It does not look at any video. It produces a plausible, internally consistent set of *events and positions* from a
 * seed; every statistic, attribute, rating and sentence is then derived from those events by the shared code in
 * ../derive.ts and ../report.ts (exactly as real pipeline output would be). Same seed → byte-identical result, so the
 * sample report is stable across repeated demonstrations.
 *
 * The sample analysis uses an authored fixture (exact action counts for a fictional central midfielder); uploads use
 * per-position rates scaled to the footage length and mode.
 */
import { deriveAttributes, deriveMetrics, deriveRating, heatGrid, counts } from "../derive";
import { writeReport } from "../report";
import {
  CONTRACT_VERSION, type AnalysisMode, type AnalysisResult, type CreateJobRequest, type EventTag, type MatchEvent,
  type MovementSegment, type NetworkEdge, type NetworkNode, type PitchPoint, type PositionCode,
} from "../types";

/* ---------- seeded randomness ---------- */
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = () => number;
const gauss = (r: Rng) => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const clampP = (p: PitchPoint): PitchPoint => ({ x: Math.min(104, Math.max(1, p.x)), y: Math.min(67, Math.max(1, p.y)) });
const round1 = (v: number) => Math.round(v * 10) / 10;

/** a moving average over `win` samples, kept every `every` samples: a trajectory a coach can read, not sensor jitter */
function smooth(pts: PitchPoint[], win: number, every: number): PitchPoint[] {
  const out: PitchPoint[] = [], h = Math.floor(win / 2);
  for (let i = 0; i < pts.length; i += every) {
    let x = 0, y = 0, n = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(pts.length - 1, i + h); j++) { x += pts[j].x; y += pts[j].y; n++; }
    out.push({ x: round1(x / n), y: round1(y / n) });
  }
  return out;
}

/* ---------- the team shape (4-3-3, attacking left → right) ---------- */
const SLOTS: { slot: PositionCode | "LCM" | "LB" | "LCB" | "LW"; jersey: number; label: string; p: PitchPoint }[] = [
  { slot: "GK", jersey: 1, label: "GK", p: { x: 6, y: 34 } },
  { slot: "LB", jersey: 3, label: "LB", p: { x: 33, y: 10 } },
  { slot: "LCB", jersey: 4, label: "LCB", p: { x: 22, y: 25 } },
  { slot: "CB", jersey: 5, label: "RCB", p: { x: 22, y: 43 } },
  { slot: "FB", jersey: 2, label: "RB", p: { x: 33, y: 58 } },
  { slot: "DM", jersey: 6, label: "DM", p: { x: 40, y: 34 } },
  { slot: "LCM", jersey: 10, label: "LCM", p: { x: 55, y: 23 } },
  { slot: "CM", jersey: 8, label: "RCM", p: { x: 53, y: 45 } },
  { slot: "LW", jersey: 11, label: "LW", p: { x: 78, y: 10 } },
  { slot: "ST", jersey: 9, label: "ST", p: { x: 88, y: 34 } },
  { slot: "W", jersey: 7, label: "RW", p: { x: 78, y: 58 } },
];
const AM_SLOT: PitchPoint = { x: 68, y: 34 };

/* ---------- how much a player of each position does, per 90 minutes ---------- */
interface Rates { passes: number; acc: number; key: number; shots: number; sot: number; drb: number; drbOk: number; tackles: number; tackleOk: number; ints: number; recs: number; duels: number; duelOk: number; recv: number; fwd: number }
const RATES: Record<PositionCode, Rates> = {
  GK: { passes: 30, acc: 0.78, key: 0, shots: 0, sot: 0, drb: 0, drbOk: 0, tackles: 0.3, tackleOk: 0.5, ints: 0.5, recs: 6, duels: 2, duelOk: 0.6, recv: 18, fwd: 0.4 },
  CB: { passes: 55, acc: 0.88, key: 0.2, shots: 0.5, sot: 0.3, drb: 0.5, drbOk: 0.6, tackles: 2.2, tackleOk: 0.68, ints: 2.5, recs: 8, duels: 7, duelOk: 0.58, recv: 38, fwd: 0.5 },
  FB: { passes: 45, acc: 0.8, key: 1, shots: 0.6, sot: 0.35, drb: 2, drbOk: 0.5, tackles: 2.5, tackleOk: 0.62, ints: 1.6, recs: 7, duels: 6, duelOk: 0.5, recv: 32, fwd: 0.6 },
  DM: { passes: 58, acc: 0.88, key: 0.6, shots: 0.6, sot: 0.33, drb: 1, drbOk: 0.6, tackles: 3, tackleOk: 0.66, ints: 2.4, recs: 9, duels: 6, duelOk: 0.55, recv: 40, fwd: 0.55 },
  CM: { passes: 52, acc: 0.85, key: 1.6, shots: 1.6, sot: 0.4, drb: 2.2, drbOk: 0.58, tackles: 2.2, tackleOk: 0.62, ints: 1.6, recs: 8, duels: 6, duelOk: 0.52, recv: 36, fwd: 0.62 },
  AM: { passes: 40, acc: 0.8, key: 2.4, shots: 2.4, sot: 0.42, drb: 3.4, drbOk: 0.55, tackles: 1, tackleOk: 0.55, ints: 0.8, recs: 5, duels: 6, duelOk: 0.45, recv: 32, fwd: 0.66 },
  W: { passes: 32, acc: 0.76, key: 1.8, shots: 2.6, sot: 0.4, drb: 4.6, drbOk: 0.5, tackles: 1, tackleOk: 0.5, ints: 0.6, recs: 4, duels: 8, duelOk: 0.46, recv: 28, fwd: 0.65 },
  ST: { passes: 24, acc: 0.72, key: 1.2, shots: 3.6, sot: 0.45, drb: 2.2, drbOk: 0.45, tackles: 0.6, tackleOk: 0.45, ints: 0.4, recs: 3, duels: 10, duelOk: 0.42, recv: 24, fwd: 0.6 },
};

/** the authored sample: a fictional central midfielder, 80-minute U17 match (counts chosen, positions generated) */
const SAMPLE = {
  minutes: 80,
  passes: 54, passOk: 47, key: 3, assists: 1, shots: 3, sot: 2, drb: 6, drbOk: 4, tackles: 4, tackleOk: 3,
  ints: 3, recs: 8, duels: 5, duelOk: 2, recv: 30, uncertain: 2,
};

export const SAMPLE_PLAYER = { name: "Sample player", jersey: 8, position: "CM" as PositionCode, team: "Sample Academy U17", ageGroup: "U17" };

interface Counts { minutes: number; passes: number; passOk: number; key: number; assists: number; shots: number; sot: number; drb: number; drbOk: number; tackles: number; tackleOk: number; ints: number; recs: number; duels: number; duelOk: number; recv: number; uncertain: number; fwd: number }

function countsFor(pos: PositionCode, minutes: number, mode: AnalysisMode, r: Rng, clips: number): Counts {
  const R = RATES[pos], f = minutes / 90, j = (v: number) => Math.max(0, Math.round(v * (0.85 + r() * 0.3)));
  if (mode === "highlights") {
    // highlight reels show chosen moments: on-ball actions of the player, roughly one or two per clip
    const n = Math.max(3, clips);
    const passes = Math.max(2, Math.round(n * 0.9)), shots = Math.round(n * (R.shots > 1.5 ? 0.35 : 0.15)), drb = Math.round(n * (R.drb > 2 ? 0.4 : 0.2));
    return { minutes, passes, passOk: Math.round(passes * Math.min(0.95, R.acc + 0.06)), key: Math.round(passes * 0.25), assists: Math.round(passes * 0.08), shots, sot: Math.round(shots * (R.sot + 0.1)), drb, drbOk: Math.round(drb * (R.drbOk + 0.15)),
      tackles: Math.round(n * 0.15), tackleOk: Math.round(n * 0.12), ints: Math.round(n * 0.12), recs: 0, duels: 0, duelOk: 0, recv: Math.round(n * 0.6), uncertain: 1, fwd: R.fwd };
  }
  const passes = j(R.passes * f), shots = j(R.shots * f), drb = j(R.drb * f), tackles = j(R.tackles * f), duels = j(R.duels * f), key = j(R.key * f);
  return { minutes, passes, passOk: Math.round(passes * R.acc), key: Math.min(key, Math.round(passes * R.acc)), assists: key > 1 && r() < 0.5 ? 1 : 0, shots, sot: Math.round(shots * R.sot), drb, drbOk: Math.round(drb * R.drbOk),
    tackles, tackleOk: Math.round(tackles * R.tackleOk), ints: j(R.ints * f), recs: j(R.recs * f), duels, duelOk: Math.round(duels * R.duelOk), recv: j(R.recv * f), uncertain: passes > 10 ? 2 : 0, fwd: R.fwd };
}

/* ---------- generation ---------- */
export function generateResult(jobId: string, req: CreateJobRequest, createdAt: string): AnalysisResult {
  const sample = req.sample;
  const input = sample ? SAMPLE_PLAYER : req.player;
  const pos: PositionCode = (sample ? SAMPLE_PLAYER.position : req.player.position) ?? "CM";
  const mode: AnalysisMode = sample ? "match" : req.mode;
  const seedKey = sample ? "scoutra-sample-01" : [req.video?.fileName, req.video?.sizeBytes, input.name, input.jersey, pos, mode].join("|");
  const r = mulberry32(hashSeed(seedKey));

  const duration = sample ? SAMPLE.minutes * 60 : req.video?.durationSec ?? null;
  const minutes = mode === "match" && duration != null ? Math.max(1, Math.round(Math.min(90 * 60, duration) / 60)) : null;
  const clipLen = 12, clips = mode === "highlights" && duration != null ? Math.max(1, Math.floor(duration / clipLen)) : 6;
  const span = duration ?? clips * clipLen;
  const c: Counts = sample ? { ...SAMPLE, fwd: RATES.CM.fwd } : countsFor(pos, minutes ?? span / 60, mode, r, clips);

  /* where the player is: a slow random walk around the position's base, pulled forward in attacking phases */
  const slot = pos === "AM" ? AM_SLOT : SLOTS.find((s) => s.slot === pos)!.p;
  const windows: [number, number][] = mode === "highlights"
    ? Array.from({ length: clips }, (_, i) => [i * clipLen, Math.min(span, (i + 1) * clipLen)])
    : [[0, span]];
  const positions: { t: number; p: PitchPoint }[] = [];
  let p = { ...slot }, phase = 0;
  for (const [a, b] of windows) {
    if (mode === "highlights") p = clampP({ x: slot.x + 10 + gauss(r) * 8, y: slot.y + gauss(r) * 8 });
    for (let t = a; t < b; t += 1) {
      phase += (r() - 0.5) * 0.08; phase = Math.max(-1, Math.min(1, phase));
      const goal = { x: slot.x + phase * 20 + 4, y: slot.y + Math.sin(t / 140) * 10 + Math.cos(t / 53) * 4 };
      p = clampP({ x: p.x + (goal.x - p.x) * 0.04 + gauss(r) * 0.9, y: p.y + (goal.y - p.y) * 0.04 + gauss(r) * 0.9 });
      positions.push({ t, p: { x: round1(p.x), y: round1(p.y) } });
    }
  }
  const at = (t: number) => positions[Math.max(0, Math.min(positions.length - 1, positions.findIndex((s) => s.t >= t)))]?.p ?? slot;

  /* the subject's jersey and the teammates around it */
  const jersey = input.jersey ?? 8;
  const subjectSlot = pos === "AM" ? null : SLOTS.find((s) => s.slot === pos)!;
  const used = new Set<number>([jersey]);
  const mates = SLOTS.filter((s) => s !== subjectSlot && !(pos === "AM" && s.slot === "LCM")).map((s) => {
    let n = s.jersey; while (used.has(n)) n += 10; used.add(n);
    return { jersey: n, label: s.label, p: s.p };
  });
  const nearestMate = (q: PitchPoint) => mates.slice(1).reduce((best, m) => (Math.hypot(m.p.x - q.x, m.p.y - q.y) < Math.hypot(best.p.x - q.x, best.p.y - q.y) ? m : best), mates[1]);

  /* events: times first (sorted), then each placed where the player is at that moment */
  const times = (n: number) => Array.from({ length: n }, () => {
    if (mode === "highlights") { const w = windows[Math.floor(r() * windows.length)]; return w[0] + Math.min(2, (w[1] - w[0]) / 4) + r() * Math.max(0, w[1] - w[0] - 4); }
    return 30 + r() * (span - 60);
  });
  const events: Omit<MatchEvent, "id">[] = [];
  const near = (q: PitchPoint, s = 1.6) => clampP({ x: q.x + gauss(r) * s, y: q.y + gauss(r) * s });
  const base = (type: MatchEvent["type"], t: number): Omit<MatchEvent, "id"> => ({
    type, t: round1(t), minute: minutes != null ? Math.floor(t / 60) + 1 : null, start: near(at(t)), end: null, outcome: null, tags: [],
    partner: null, status: "accepted", confidence: Math.round((0.62 + r() * 0.35) * 100) / 100,
    trackId: mode === "highlights" ? `T${String(3 + Math.floor(t / clipLen)).padStart(2, "0")}` : t < span * 0.62 ? "T07" : "T19",
    evidence: { kind: "illustration", startSec: round1(Math.max(0, t - 3)), endSec: round1(t + 3), url: null, label: "Illustrative replay drawn from simulated data" },
  });

  // passes: which ones fail, which are key passes / assists is decided up front so the counts are exact
  const pT = times(c.passes);
  const fail = new Set<number>(); while (fail.size < c.passes - c.passOk) fail.add(Math.floor(r() * c.passes));
  const okIdx = pT.map((_, i) => i).filter((i) => !fail.has(i));
  const shuffled = okIdx.slice(); for (let i = shuffled.length - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [shuffled[i], shuffled[k]] = [shuffled[k], shuffled[i]]; }
  const keyIdx = new Set(shuffled.slice(0, c.key));
  const assistIdx = new Set([...keyIdx].slice(0, c.assists));
  pT.forEach((t, i) => {
    const e = base("pass", t), s = e.start!, ok = !fail.has(i), key = keyIdx.has(i);
    let end: PitchPoint;
    if (key) end = clampP({ x: 86 + r() * 14, y: 18 + r() * 32 });
    else {
      const fwd = r() < c.fwd, len = Math.exp(2.2 + gauss(r) * 0.45) * (ok ? 1 : 1.35);
      const ang = fwd ? (gauss(r) * 0.55) : (Math.PI / 2) * (r() < 0.5 ? 1 : -1) + gauss(r) * 0.7 + (r() < 0.25 ? Math.PI / 2 : 0);
      end = clampP({ x: s.x + Math.cos(ang) * len, y: s.y + Math.sin(ang) * len });
    }
    const tags: EventTag[] = [];
    if (key) tags.push("key_pass");
    if (assistIdx.has(i)) tags.push("assist");
    if (Math.hypot(end.x - s.x, end.y - s.y) > 30) tags.push("long");
    const mate = nearestMate(end);
    events.push({ ...e, end, outcome: ok ? "success" : "fail", tags, partner: ok ? { jersey: mate.jersey, trackId: null } : null });
  });
  // a few candidates the verifier could not settle: listed, never counted
  for (const t of times(c.uncertain)) { const e = base("pass", t); events.push({ ...e, end: near(e.start!, 9), status: "uncertain", confidence: Math.round((0.32 + r() * 0.15) * 100) / 100 }); }
  // receptions: from the teammates around the player
  for (const t of times(c.recv)) { const e = base("reception", t); const from = mates[1 + Math.floor(r() * (mates.length - 1))]; events.push({ ...e, outcome: "success", partner: { jersey: from.jersey, trackId: null } }); }
  // shots: from the attacking half, on target / off target exactly as counted
  times(c.shots).forEach((t, i) => {
    const e = base("shot", t), s = clampP({ x: 82 + r() * 18, y: 22 + r() * 24 });
    events.push({ ...e, start: s, end: { x: 105, y: 30.3 + r() * 7.4 }, outcome: i < c.sot ? "success" : "fail", tags: [i < c.sot ? "on_target" : (r() < 0.5 ? "off_target" : "blocked")] });
  });
  const withOutcome = (type: MatchEvent["type"], n: number, ok: number) => times(n).forEach((t, i) => { const e = base(type, t); events.push({ ...e, outcome: i < ok ? "success" : "fail", tags: [i < ok ? "won" : "lost"] }); });
  withOutcome("dribble", c.drb, c.drbOk);
  withOutcome("tackle", c.tackles, c.tackleOk);
  withOutcome("duel", c.duels, c.duelOk);
  for (const t of times(c.ints)) events.push({ ...base("interception", t), outcome: "success" });
  for (const t of times(c.recs)) events.push({ ...base("recovery", t), outcome: "success" });

  events.sort((a, b) => a.t - b.t);
  const ids = events.map((e, i) => ({ ...e, id: `E${String(i + 1).padStart(3, "0")}` })) as MatchEvent[];

  /* derived: everything below is computed from the events and positions */
  const ctx = { mode, minutesPlayed: minutes };
  const metrics = deriveMetrics(ids, ctx);
  const attributes = deriveAttributes(metrics, ctx, positions);
  const rating = deriveRating(attributes, pos, ctx, ids.filter(counts).length);

  /* passing network: the subject's edges come from its own events; teammates' edges from their distance */
  let network: { nodes: NetworkNode[]; edges: NetworkEdge[] } | null = null;
  if (mode === "match") {
    const edges: NetworkEdge[] = [];
    const add = (from: number, to: number, n: number) => { if (n > 0) edges.push({ from, to, count: n }); };
    for (const m of mates) {
      add(jersey, m.jersey, ids.filter((e) => counts(e) && e.type === "pass" && e.outcome === "success" && e.partner?.jersey === m.jersey).length);
      add(m.jersey, jersey, ids.filter((e) => counts(e) && e.type === "reception" && e.partner?.jersey === m.jersey).length);
    }
    for (const a of mates) for (const b of mates) {
      if (a === b) continue;
      const d = Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y), n = Math.round((minutes ?? 90) / 90 * 9 * Math.exp(-d / 18) * (0.7 + r() * 0.6) - 0.6);
      add(a.jersey, b.jersey, n);
    }
    const avg = positions.reduce((s, q) => ({ x: s.x + q.p.x / positions.length, y: s.y + q.p.y / positions.length }), { x: 0, y: 0 });
    const nodes: NetworkNode[] = [
      { jersey, label: input.name || `No. ${jersey}`, x: round1(avg.x), y: round1(avg.y), passes: 0, subject: true },
      ...mates.map((m) => ({ jersey: m.jersey, label: m.label, x: m.p.x, y: m.p.y, passes: 0, subject: false })),
    ];
    for (const n of nodes) n.passes = edges.filter((e) => e.from === n.jersey).reduce((s, e) => s + e.count, 0);
    network = { nodes, edges };
  }

  /* movement: the path in 15-minute windows (full match) or per clip (highlights), sampled every 4 s */
  const movement: MovementSegment[] = [];
  if (mode === "match") {
    for (let a = 0, k = 0; a < span; a += 900, k++) {
      const b = Math.min(span, a + 900);
      movement.push({ id: `M${k + 1}`, label: `${Math.floor(a / 60)}–${Math.floor(b / 60)}′`, fromSec: a, toSec: b, points: smooth(positions.filter((q) => q.t >= a && q.t < b).map((q) => q.p), 31, 10) });
    }
  } else windows.forEach(([a, b], k) => movement.push({ id: `M${k + 1}`, label: `Clip ${k + 1}`, fromSec: a, toSec: b, points: smooth(positions.filter((q) => q.t >= a && q.t < b).map((q) => q.p), 3, 2) }));

  const primary = pos, secondary: PositionCode | null = pos === "CM" ? "AM" : pos === "DM" ? "CM" : pos === "AM" ? "W" : pos === "W" ? "AM" : null;
  const player = { name: input.name, jersey: input.jersey ?? null, position: pos, team: input.team, ageGroup: input.ageGroup, primary, secondary };

  const notes = sample
    ? ["Sample analysis: a fictional player and match, generated as sample data. No video was analysed.",
       "Local track ID changed once (T07 → T19) and was linked back to the selected player (simulated)."]
    : ["Simulated analysis: your video was not analysed. Every figure is generated sample data, seeded from the file details you entered.",
       ...(mode === "highlights" ? ["Highlights: counts describe what the clips show. No minutes played, per-90 values or rating are derived."] : []),
       ...(mode === "match" && (minutes ?? 0) < 20 ? ["The footage is shorter than 20 minutes, so attributes and the rating are not derived."] : [])];

  return {
    jobId,
    mode,
    sample,
    player,
    video: sample ? null : req.video,
    coverage: {
      videoDurationSec: duration,
      observedSec: mode === "match" ? Math.round(span * 0.93) : Math.round(span * 0.8),
      minutesPlayed: minutes,
      notes,
    },
    events: ids,
    metrics,
    attributes,
    rating,
    spatial: { positions, heat: heatGrid(positions), movement, network },
    report: writeReport({ player, mode, minutes, metrics, attributes, events: ids }),
    provenance: {
      provider: "demo",
      generatedBy: "MockAnalysisProvider",
      pipelineVersion: null,
      profile: sample ? "sample-fixture-01" : "sample-rates-v1",
      contractVersion: CONTRACT_VERSION,
      generatedAt: createdAt,
      disclaimer: "Simulated analysis. These results are generated sample data that show what the Scoutra report is designed to deliver. They are not measurements of any real player or video.",
    },
  };
}
