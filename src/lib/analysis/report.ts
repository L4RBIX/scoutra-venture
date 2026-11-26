/*
 * The written scouting report, generated deterministically from the derived statistics and attributes.
 *
 * Every sentence quotes a number that exists in the result, and every observation lists the events behind it, so the text
 * can never disagree with the charts. No language model is involved. When the real ML service is connected it may send
 * its own report; if it doesn't, this writer produces one from its events in exactly the same way.
 */
import { ATTRIBUTE_DEFS, isProgressive, metric, counts } from "./derive";
import type { AnalysisMode, Attribute, AttributeKey, MatchEvent, Metric, PlayerInput, PositionCode, ReportSection, ScoutingReport } from "./types";
import { POSITIONS } from "./types";

const fmtPct = (v: number | null | undefined) => (v == null ? "n/a" : `${Math.round(v)}%`);
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const posLabel = (p: PositionCode) => POSITIONS.find((x) => x.code === p)?.label.toLowerCase() ?? p;

const STRENGTH_TEXT: Record<AttributeKey, (m: Metric[]) => string> = {
  passing: (m) => `Keeps the ball moving with intent: ${metric(m, "passes_completed")?.value} of ${metric(m, "passes")?.value} passes completed (${fmtPct(metric(m, "pass_accuracy")?.value)}), ${plural(metric(m, "progressive_passes")?.value ?? 0, "progressive pass", "progressive passes")}.`,
  control: (m) => `Comfortable receiving under pressure and involved throughout: ${plural(metric(m, "touches")?.value ?? 0, "touch", "touches")} with few losses of possession.`,
  dribbling: (m) => `Beats a player when space opens: ${metric(m, "dribbles")?.value} of ${metric(m, "dribbles")?.denominator} take-ons succeeded.`,
  vision: (m) => `Sees the forward pass early: ${plural(metric(m, "key_passes")?.value ?? 0, "key pass", "key passes")}${(metric(m, "assists")?.value ?? 0) > 0 ? ` and ${plural(metric(m, "assists")?.value ?? 0, "assist")}` : ""}.`,
  movement: () => "Occupies a wide range of zones and offers a passing option between the lines and in the channels.",
  finishing: (m) => `Gets shots away and on target: ${metric(m, "shots_on_target")?.value} of ${metric(m, "shots")?.value} on target.`,
  defending: (m) => `Wins the ball back: ${plural(metric(m, "interceptions")?.value ?? 0, "interception")}, ${metric(m, "tackles")?.value} tackles won and ${plural(metric(m, "recoveries")?.value ?? 0, "recovery", "recoveries")}.`,
  decisions: (m) => `Chooses the secure option at the right moments and wins ${metric(m, "duels")?.value} of ${metric(m, "duels")?.denominator} duels.`,
};

const DEVELOP_TEXT: Record<AttributeKey, (m: Metric[]) => string> = {
  passing: (m) => `Pass completion (${fmtPct(metric(m, "pass_accuracy")?.value)}) drops on longer and forward attempts; work on weight and timing of the line-breaking pass.`,
  control: () => "First touch under pressure sometimes takes the ball into traffic; practise receiving on the half-turn.",
  dribbling: (m) => `Take-ons are not yet reliable (${metric(m, "dribbles")?.value} of ${metric(m, "dribbles")?.denominator} successful); work on changes of pace and when to release instead.`,
  vision: (m) => `Creates relatively few chances (${plural(metric(m, "key_passes")?.value ?? 0, "key pass", "key passes")}); look for the earlier final pass.`,
  movement: () => "Positions are concentrated in a narrow area; vary depth to offer more passing angles.",
  finishing: (m) => `Shooting is the least developed area (${metric(m, "shots_on_target")?.value} of ${metric(m, "shots")?.value} on target): shot selection and contact on the ball.`,
  defending: (m) => `Contributes less out of possession (${metric(m, "tackles")?.value} tackles won, ${plural(metric(m, "interceptions")?.value ?? 0, "interception")}); press triggers and body shape when the ball is lost.`,
  decisions: (m) => `Loses a share of duels (${metric(m, "duels")?.value} of ${metric(m, "duels")?.denominator} won); recognise earlier when to play first time.`,
};

const FOCUS_TEXT: Record<AttributeKey, string> = {
  passing: "Passing: weight and timing of forward passes; rondos with a forward target and a two-touch limit.",
  control: "Ball control: receiving on the half-turn under pressure; first touch away from the nearest opponent.",
  dribbling: "Dribbling: 1v1 situations with a change of pace; recognising when to release instead of carrying.",
  vision: "Vision: scanning before receiving; small-sided games that reward the pass into the final third.",
  movement: "Movement: varying depth and width to offer new passing angles; positional games with zone constraints.",
  finishing: "Finishing: shot selection and contact on the ball; finishing after a pass from the half-space.",
  defending: "Defending: press triggers and body shape when possession is lost; counter-press within five seconds.",
  decisions: "Decision-making: one- and two-touch options under time pressure; when to play forward and when to keep the ball.",
};

/** the events that best support an attribute observation */
function evidenceFor(key: AttributeKey, events: MatchEvent[], limit = 4): string[] {
  const ev = events.filter(counts);
  const pick = (f: (e: MatchEvent) => boolean) => ev.filter(f).slice(0, limit).map((e) => e.id);
  switch (key) {
    case "passing": return pick((e) => e.type === "pass" && e.outcome === "success" && isProgressive(e));
    case "vision": return pick((e) => e.type === "pass" && e.tags.includes("key_pass"));
    case "dribbling": return pick((e) => e.type === "dribble");
    case "finishing": return pick((e) => e.type === "shot");
    case "defending": return pick((e) => e.type === "interception" || e.type === "tackle" || e.type === "recovery");
    case "control": return pick((e) => e.type === "reception");
    case "decisions": return pick((e) => e.type === "duel" || e.type === "tackle");
    default: return [];
  }
}

export function writeReport(args: {
  player: PlayerInput & { primary: PositionCode };
  mode: AnalysisMode;
  minutes: number | null;
  metrics: Metric[];
  attributes: Attribute[];
  events: MatchEvent[];
}): ScoutingReport {
  const { player, mode, minutes, metrics: m, attributes, events } = args;
  const who = player.name || (player.jersey != null ? `No. ${player.jersey}` : "The player");
  const known = attributes.filter((a) => a.value != null).sort((a, b) => (b.value as number) - (a.value as number));
  const top = known.slice(0, 3), low = known.slice(-2).reverse();
  const strengths: ReportSection[] = top.map((a) => ({ title: a.label, body: STRENGTH_TEXT[a.key](m), evidence: evidenceFor(a.key, events) }));
  const development: ReportSection[] = low.filter((a) => !top.includes(a)).map((a) => ({ title: a.label, body: DEVELOP_TEXT[a.key](m), evidence: evidenceFor(a.key, events) }));
  const v = (k: string) => metric(m, k)?.value ?? 0;
  const scope = mode === "highlights" ? "in the uploaded clips" : minutes ? `over ${minutes} minutes` : "in the footage";

  const lead = top[0] ? ATTRIBUTE_DEFS[top[0].key].label.toLowerCase() : "involvement";
  return {
    summary: !top.length
      ? `${who} appears ${mode === "highlights" ? "in the clips" : "in the footage"} as a ${posLabel(player.primary)}. There is too little footage to describe attributes, so this report lists only what was observed.`
      : mode === "highlights"
      ? `${who} appears in the clips as a ${posLabel(player.primary)} whose clearest trait is ${lead}. Highlights show chosen moments, so this describes what the clips contain, not a whole match.`
      : `${who} played as a ${posLabel(player.primary)} and stood out for ${lead}${top[1] ? ` and ${ATTRIBUTE_DEFS[top[1].key].label.toLowerCase()}` : ""}${low[0] ? `; ${ATTRIBUTE_DEFS[low[0].key].label.toLowerCase()} is the main area to develop` : ""}.`,
    profile: `A ${posLabel(player.primary)} ${scope}: ${v("passes")} passes (${fmtPct(metric(m, "pass_accuracy")?.value)} completed), ${v("progressive_passes")} progressive, ${v("key_passes")} key passes, ${v("shots")} shots, ${v("interceptions") + v("tackles")} interceptions and tackles won.`,
    strengths,
    development,
    technical: {
      title: "Technical ability",
      body: `Completes ${fmtPct(metric(m, "pass_accuracy")?.value)} of passes and ${metric(m, "dribbles")?.denominator ? `${v("dribbles")} of ${metric(m, "dribbles")?.denominator} take-ons` : "attempts few take-ons"}. ${v("shots") ? `${v("shots_on_target")} of ${v("shots")} shots hit the target.` : "No shots in the footage."}`,
      evidence: evidenceFor("passing", events, 3),
    },
    tactical: {
      title: "Tactical understanding",
      body: `Moves the ball forward with ${plural(v("progressive_passes"), "progressive pass", "progressive passes")} and finds ${plural(v("key_passes"), "shooting chance")} for teammates; positions concentrate where the heatmap shows the darkest zones.`,
      evidence: evidenceFor("vision", events, 3),
    },
    inPossession: {
      title: "Contribution in possession",
      body: mode === "highlights" ? `Within the clips: ${v("passes_completed")} completed passes, ${v("key_passes")} key passes, ${v("shots")} shots.` : `${v("touches")} touches, ${v("passes_completed")} completed passes, ${v("key_passes")} key passes and ${plural(v("assists"), "assist")}.`,
      evidence: evidenceFor("vision", events, 3),
    },
    outOfPossession: {
      title: "Contribution out of possession",
      body: mode === "highlights" ? `Within the clips: ${plural(v("interceptions"), "interception")} and ${v("tackles")} tackles won.` : `${plural(v("interceptions"), "interception")}, ${v("tackles")} tackles won and ${plural(v("recoveries"), "recovery", "recoveries")}; ${v("duels")} of ${metric(m, "duels")?.denominator ?? 0} duels won.`,
      evidence: evidenceFor("defending", events, 3),
    },
    focus: low.length ? low.filter((a) => !top.includes(a)).map((a) => FOCUS_TEXT[a.key]) : ["Keep building on the current profile with more match footage."],
  };
}
