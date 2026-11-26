/*
 * Statistics, attributes and the Scoutra Rating, derived from events and positions.
 *
 * Shared by every provider: whatever produces the events (the demo generator today, the ML pipeline later), the numbers a
 * coach sees are computed here, the same way, from the same events. Nothing is randomised in this file — every value is
 * a function of the events, so the report is internally consistent by construction (e.g. pass accuracy is always
 * completed ÷ attempted of the counted passes).
 *
 * The attribute and rating formulas are a documented *illustrative* method (docs/ml-integration/ANALYSIS_API.md §6): a
 * product-interface placeholder until the real methodology is validated.
 */
import type {
  AnalysisMode, Attribute, AttributeKey, HeatGrid, MatchEvent, Metric, PitchPoint, PositionCode, Rating,
} from "./types";

/** events that count towards statistics: accepted by the verifier or verified by a person */
export const counts = (e: MatchEvent) => e.status === "accepted" || e.status === "verified";

const GOAL: PitchPoint = { x: 105, y: 34 };
const dist = (a: PitchPoint, b: PitchPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** a completed pass that moves the ball at least 25% closer to the opponent's goal and at least 10 m forward */
export function isProgressive(e: MatchEvent): boolean {
  if (e.type !== "pass" || !e.start || !e.end) return false;
  return dist(e.end, GOAL) <= dist(e.start, GOAL) * 0.75 && e.end.x - e.start.x >= 10;
}

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : null);

export interface MetricContext {
  mode: AnalysisMode;
  minutesPlayed: number | null;
}

export function deriveMetrics(events: MatchEvent[], ctx: MetricContext): Metric[] {
  const ev = events.filter(counts);
  const of = (t: MatchEvent["type"]) => ev.filter((e) => e.type === t);
  const passes = of("pass"), done = passes.filter((e) => e.outcome === "success");
  const shots = of("shot"), dribbles = of("dribble"), tackles = of("tackle"), duels = of("duel");
  const won = (xs: MatchEvent[]) => xs.filter((e) => e.outcome === "success").length;
  const highlights = ctx.mode === "highlights";
  const partial = "Highlights show selected moments, not the whole match: this total would not be meaningful";
  const touches = passes.length + shots.length + dribbles.length + of("reception").length;
  const duelsAll = tackles.length + dribbles.length + duels.length, duelsWon = won(tackles) + won(dribbles) + won(duels);

  const m = (key: string, label: string, group: Metric["group"], value: number | null, definition: string, extra: Partial<Metric> = {}): Metric =>
    ({ key, label, group, value, unit: "count", definition, ...extra });

  return [
    m("passes", "Passes attempted", "possession", passes.length, highlights ? "Passes visible in the uploaded clips" : "All counted pass attempts"),
    m("passes_completed", "Completed passes", "possession", done.length, "Passes that reached a teammate"),
    m("pass_accuracy", "Pass accuracy", "possession", pct(done.length, passes.length), highlights
      ? "Completed ÷ attempted, over the passes shown in the clips only"
      : "Completed ÷ attempted", { unit: "pct", numerator: done.length, denominator: passes.length, reason: passes.length ? undefined : "No passes observed" }),
    m("key_passes", "Key passes", "attacking", passes.filter((e) => e.tags.includes("key_pass")).length, "Passes immediately followed by a teammate's shot"),
    m("progressive_passes", "Progressive passes", "possession", done.filter(isProgressive).length, "Completed passes moving the ball ≥ 25% closer to goal and ≥ 10 m forward"),
    m("assists", "Assists", "attacking", passes.filter((e) => e.tags.includes("assist")).length, "Passes immediately followed by a teammate's goal"),
    m("shots", "Shots", "attacking", shots.length, "All shot attempts"),
    m("shots_on_target", "Shots on target", "attacking", shots.filter((e) => e.tags.includes("on_target") || e.tags.includes("goal")).length, "Shots that would have entered the goal without a save",
      { numerator: shots.filter((e) => e.tags.includes("on_target") || e.tags.includes("goal")).length, denominator: shots.length }),
    m("goals", "Goals", "attacking", shots.filter((e) => e.tags.includes("goal")).length, "Shots that resulted in a goal"),
    m("dribbles", "Successful dribbles", "attacking", won(dribbles), "Take-ons that beat the opponent and kept the ball", { numerator: won(dribbles), denominator: dribbles.length }),
    m("interceptions", "Interceptions", "defending", of("interception").length, "Opponent passes cut out"),
    m("tackles", "Tackles won", "defending", won(tackles), "Tackles that won the ball or put it out of play", { numerator: won(tackles), denominator: tackles.length }),
    m("recoveries", "Ball recoveries", "defending", highlights ? null : of("recovery").length, "Loose balls the player picked up", highlights ? { reason: partial } : {}),
    m("touches", "Touches", "involvement", highlights ? null : touches, "On-ball actions: passes, receptions, dribbles and shots", highlights ? { reason: partial } : {}),
    m("duels", "Duels won", "involvement", highlights ? null : duelsWon, "Tackles, take-ons and contested balls won",
      highlights ? { reason: partial } : { numerator: duelsWon, denominator: duelsAll }),
  ];
}

export const metric = (ms: Metric[], key: string) => ms.find((x) => x.key === key);
const val = (ms: Metric[], key: string) => metric(ms, key)?.value ?? null;
const ratio = (ms: Metric[], key: string) => { const x = metric(ms, key); return x && x.denominator ? (x.numerator ?? 0) / x.denominator : null; };

/* ---------- attributes (illustrative method) ---------- */

/** maps v from [lo, hi] to 0..1, clamped */
const lin = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
/** a 0..1 score to the 30–95 attribute scale */
const scale = (s: number) => Math.round(30 + 65 * s);

/** share of the 18 pitch zones (6 × 3) where the player spent ≥ 4% of observed time */
export function zoneSpread(positions: { p: PitchPoint }[]): number {
  if (!positions.length) return 0;
  const z = new Array(18).fill(0);
  for (const { p } of positions) z[Math.min(2, Math.floor((p.y / 68) * 3)) * 6 + Math.min(5, Math.floor((p.x / 105) * 6))]++;
  return z.filter((c) => c / positions.length >= 0.04).length / 18;
}

export const ATTRIBUTE_DEFS: Record<AttributeKey, { label: string; definition: string; basis: string }> = {
  passing: { label: "Passing", definition: "How reliably and how purposefully the player moves the ball to teammates", basis: "pass accuracy, progressive passes per 90" },
  control: { label: "Ball control", definition: "Security on the ball: involvement without losing possession", basis: "touches per 90, dribble success, pass accuracy" },
  dribbling: { label: "Dribbling", definition: "Beating an opponent with the ball and keeping it", basis: "take-on success rate and volume per 90" },
  vision: { label: "Vision", definition: "Creating chances: passes that lead directly to shots and goals", basis: "key passes and assists per 90, progressive passes" },
  movement: { label: "Movement", definition: "How much of the pitch the player covers and occupies", basis: "share of pitch zones occupied (≥ 4% of time)" },
  finishing: { label: "Finishing", definition: "Getting shots away, on target and into the goal", basis: "shots on target %, shots per 90, goals" },
  defending: { label: "Defensive contribution", definition: "Winning the ball back", basis: "interceptions, tackles won and recoveries per 90; tackle success" },
  decisions: { label: "Decision-making", definition: "Choosing actions that keep and advance possession", basis: "pass accuracy, duel success, key passes per 90" },
};

export function deriveAttributes(ms: Metric[], ctx: MetricContext, positions: { p: PitchPoint }[]): Attribute[] {
  const min = ctx.minutesPlayed;
  const per90 = (key: string) => { const v = val(ms, key); return v != null && min ? (v / min) * 90 : null; };
  const acc = val(ms, "pass_accuracy"), prog = per90("progressive_passes"), key90 = per90("key_passes"), ast90 = per90("assists");
  const drbRate = ratio(ms, "dribbles"), drbAtt = metric(ms, "dribbles")?.denominator ?? 0;
  const shots = val(ms, "shots") ?? 0, sotRate = ratio(ms, "shots_on_target"), goals = val(ms, "goals") ?? 0;
  const touch90 = per90("touches"), duelRate = ratio(ms, "duels"), tackRate = ratio(ms, "tackles");
  const def90 = min ? (((val(ms, "interceptions") ?? 0) + (val(ms, "tackles") ?? 0)) / min) * 90 : null, rec90 = per90("recoveries");
  const shortMatch = "Needs at least 20 minutes of continuous match footage";

  const a = (key: AttributeKey, value: number | null, reason?: string): Attribute => ({ key, ...ATTRIBUTE_DEFS[key], value, reason: value == null ? reason : undefined });
  const ok = min != null && min >= 20;
  return [
    a("passing", ok && acc != null && prog != null ? scale(0.6 * lin(acc, 70, 92) + 0.4 * lin(prog, 2, 12)) : null, ok ? "Not enough passes observed" : shortMatch),
    a("control", ok && touch90 != null && acc != null ? scale(0.4 * lin(touch90, 50, 120) + 0.3 * (drbRate == null ? 0.5 : lin(drbRate * 100, 40, 85)) + 0.3 * lin(acc, 70, 92)) : null, ok ? "Not enough on-ball actions observed" : shortMatch),
    a("dribbling", ok && drbRate != null && drbAtt >= 3 ? scale(0.6 * lin(drbRate * 100, 40, 85) + 0.4 * lin((drbAtt / min!) * 90, 1, 9)) : null, ok ? "Fewer than three take-ons observed" : shortMatch),
    a("vision", ok && key90 != null && prog != null ? scale(0.5 * lin(key90, 0, 6) + 0.3 * lin(ast90 ?? 0, 0, 1.5) + 0.2 * lin(prog, 2, 16)) : null, ok ? "Not enough passes observed" : shortMatch),
    a("movement", ok && positions.length > 600 ? scale(lin(zoneSpread(positions), 0.08, 0.45)) : null, ok ? "Not enough tracked positions" : shortMatch),
    a("finishing", ok && shots >= 2 && sotRate != null ? scale(0.4 * lin(sotRate * 100, 25, 85) + 0.3 * lin((shots / min!) * 90, 1, 6) + 0.3 * lin(goals, 0, 2)) : null, ok ? "Fewer than two shots observed" : shortMatch),
    a("defending", ok && def90 != null && rec90 != null ? scale(0.4 * lin(def90, 2, 12) + 0.3 * (tackRate == null ? 0.5 : lin(tackRate * 100, 40, 85)) + 0.3 * lin(rec90, 3, 14)) : null, ok ? "Not enough defensive actions observed" : shortMatch),
    a("decisions", ok && acc != null && duelRate != null && key90 != null ? scale(0.5 * lin(acc, 70, 92) + 0.3 * lin(duelRate * 100, 30, 75) + 0.2 * lin(key90, 0, 6)) : null, ok ? "Not enough actions observed" : shortMatch),
  ];
}

/* ---------- Scoutra Rating (illustrative) ---------- */

/** how much each attribute matters for a position (each row sums to 1) */
export const POSITION_WEIGHTS: Record<PositionCode, Record<AttributeKey, number>> = {
  GK: { passing: 0.3, control: 0.2, dribbling: 0, vision: 0.1, movement: 0.1, finishing: 0, defending: 0.15, decisions: 0.15 },
  CB: { passing: 0.18, control: 0.1, dribbling: 0.02, vision: 0.05, movement: 0.1, finishing: 0.02, defending: 0.35, decisions: 0.18 },
  FB: { passing: 0.16, control: 0.1, dribbling: 0.1, vision: 0.1, movement: 0.16, finishing: 0.02, defending: 0.22, decisions: 0.14 },
  DM: { passing: 0.2, control: 0.12, dribbling: 0.03, vision: 0.1, movement: 0.1, finishing: 0.02, defending: 0.25, decisions: 0.18 },
  CM: { passing: 0.22, control: 0.14, dribbling: 0.06, vision: 0.18, movement: 0.1, finishing: 0.04, defending: 0.12, decisions: 0.14 },
  AM: { passing: 0.16, control: 0.14, dribbling: 0.14, vision: 0.22, movement: 0.1, finishing: 0.12, defending: 0.02, decisions: 0.1 },
  W: { passing: 0.12, control: 0.14, dribbling: 0.22, vision: 0.14, movement: 0.14, finishing: 0.14, defending: 0.02, decisions: 0.08 },
  ST: { passing: 0.08, control: 0.14, dribbling: 0.12, vision: 0.08, movement: 0.16, finishing: 0.32, defending: 0.02, decisions: 0.08 },
};

export const RATING_METHOD =
  "Weighted mean of the available attributes, with weights for the player's position. Attributes that cannot be established are left out and the remaining weights rescaled. A rating needs at least 30 minutes of continuous match footage, 20 counted events and attributes covering at least 70% of the position's weight.";

export function deriveRating(attrs: Attribute[], position: PositionCode, ctx: MetricContext, countedEvents: number): Rating {
  const w = POSITION_WEIGHTS[position];
  const components = attrs.filter((a) => w[a.key] > 0).map((a) => ({ key: a.key, label: a.label, weight: w[a.key], value: a.value }));
  const have = components.filter((c) => c.value != null), covered = have.reduce((s, c) => s + c.weight, 0);
  const base = { components, method: RATING_METHOD, illustrative: true };
  if (ctx.mode === "highlights") return { ...base, value: null, eligible: false, reason: "Highlights show selected moments, so a whole-match rating would be misleading" };
  if ((ctx.minutesPlayed ?? 0) < 30) return { ...base, value: null, eligible: false, reason: "Insufficient data for rating: needs at least 30 minutes of match footage" };
  if (countedEvents < 20) return { ...base, value: null, eligible: false, reason: "Insufficient data for rating: fewer than 20 counted events" };
  if (covered < 0.7) return { ...base, value: null, eligible: false, reason: "Insufficient data for rating: too few attributes could be established" };
  const value = Math.round(have.reduce((s, c) => s + c.weight * (c.value as number), 0) / covered);
  return { ...base, value, eligible: true, reason: null };
}

/* ---------- spatial ---------- */

/** positions → a smoothed share-of-time grid */
export function heatGrid(positions: { p: PitchPoint }[], cols = 21, rows = 14): HeatGrid {
  const raw = new Array(cols * rows).fill(0);
  for (const { p } of positions) {
    const c = Math.min(cols - 1, Math.max(0, Math.floor((p.x / 105) * cols))), r = Math.min(rows - 1, Math.max(0, Math.floor((p.y / 68) * rows)));
    raw[r * cols + c]++;
  }
  // a small blur so a sample count reads as a density, not as noise
  const k = [0.25, 0.5, 0.25], out = new Array(cols * rows).fill(0);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0, ws = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
      const w = k[dr + 1] * k[dc + 1]; s += raw[rr * cols + cc] * w; ws += w;
    }
    out[r * cols + c] = s / ws;
  }
  const total = out.reduce((a, b) => a + b, 0) || 1;
  return { cols, rows, values: out.map((v) => v / total) };
}
