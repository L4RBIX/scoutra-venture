/*
 * Scoutra AI — story content, in the scene format of the adapted Plastic Human engine. One source for the WebGL scenes
 * and for the accessible HTML version, so the two can never disagree. Every number is the team's own reported result;
 * nothing is rounded up or extrapolated. Illustrations are labelled as illustrations, results as results.
 */

export type FormationId =
  | "player"
  | "timeline"
  | "footage"
  | "tracking"
  | "pass"
  | "attribution"
  | "evidence"
  | "clips"
  | "identity"
  | "pitch";

/** [x, y, w, h]: x and w as fractions of the layout frame's width, y and h of the viewport height (engine convention) */
export type Rect = readonly [number, number, number, number];

export interface StoryScene {
  name: string;
  /** shown on the right of the header while the scene is on screen */
  route: string;
  /** scene marker, set like a match minute */
  minute: string;
  /** small label above the copy */
  kicker: string;
  text: string;
  formation: FormationId | null;
  /** which corner of the figure zone the FIG. label prefers: 1 top right, 2 bottom left, 3 bottom right (default top left) */
  figAt?: number;
  /** share of particles drawn as specks inside the object */
  plastic?: number;
  /** figure caption: says whether the figure is an illustration or a result */
  fig: string;
  /** footnote, bottom right */
  foot?: string;
  /** desktop zones: object, big type, copy, unit, stats */
  zones: readonly (Rect | null)[];
  /** phone and portrait zones (for k > 0 only y and h are used: text runs the full width) */
  mz: readonly (Rect | null)[];
  title?: readonly string[];
  num?: { to: number; dec?: number; pre?: string; suf?: string; ref?: string };
  unit?: string;
  src?: string;
  /** a qualifier that must stay attached to the claim it qualifies */
  note?: string;
  stats?: readonly (readonly [string, string])[];
  list?: readonly string[];
  kind?: "compare" | "finale" | "outro";
  hold?: number;
  face?: number;
  flush?: boolean;
  inkEdge?: boolean;
  bigBlur?: number;
  /** draw the formation's own labels (track IDs, release / reception, checkpoints…) */
  anchors?: boolean;
}

export const BRAND = "Scoutra AI";
export const STRAPLINE = "Player-level football analysis";
/** finale: the first line dissolves, the second grows and becomes the wordmark of the last page */
export const FIN_A = "Player by player.";
export const FIN_B = "Scoutra";

export const SCENES: readonly StoryScene[] = [
  {
    name: "Overview", route: "Overview", minute: "00′", kicker: "Scoutra AI", formation: "player", plastic: 0.03,
    text: "Player-level football analysis from a single camera. Scroll to see how a match becomes evidence a coach can check.",
    fig: "Footballer, concept illustration", figAt: 1, title: ["Every player.", "Every action."], flush: true, anchors: true,
    foot: "Figures marked “illustration” are concepts. Figures marked “result” show what we measured.",
    zones: [[0.56, 0.13, 0.4, 0.78], [0.0, 0.42, 0.62, 0.52], [0.0, 0.14, 0.27, 0.12], null],
    mz: [[0.17, 0.43, 0.66, 0.48], [0.05, 0.09, 0.9, 0.17], [0.05, 0.28, 0.9, 0.16], null],
  },
  {
    name: "The problem", route: "The problem", minute: "01′", kicker: "The problem", formation: "timeline", anchors: true,
    text: "For a youth coach, reviewing one player's decisions can mean searching an entire match recording for a handful of moments.",
    fig: "One match recording, illustration", title: ["One player.", "A whole match."], inkEdge: true,
    foot: "Scoutra helps coaches find those moments in footage their academy already records",
    zones: [[0.03, 0.37, 0.94, 0.24], [0.0, 0.66, 0.62, 0.3], [0.012, 0.14, 0.28, 0.2], null],
    mz: [[0.07, 0.43, 0.86, 0.13], [0.05, 0.1, 0.9, 0.14], [0.05, 0.66, 0.9, 0.2], null],
  },
  {
    name: "The footage", route: "From footage to understanding", minute: "02′", kicker: "From footage to understanding", formation: "footage",
    kind: "compare", hold: 1.2, anchors: true,
    text: "Ordinary single-camera match video, the kind academies already keep. Move across the frame: on one side the raw footage, on the other the structure Scoutra finds in it.",
    fig: "Single fixed camera, illustration", title: ["Footage you", "already record."], inkEdge: true,
    foot: "Illustration: player positions are drawn, not detected",
    zones: [[0.3, 0.12, 0.67, 0.6], [0.0, 0.68, 0.5, 0.28], [0.012, 0.14, 0.26, 0.24], null],
    mz: [[0.0, 0.37, 1, 0.26], [0.05, 0.1, 0.9, 0.14], [0.05, 0.69, 0.9, 0.2], null],
  },
  {
    name: "Tracking", route: "Tracking the play", minute: "03′", kicker: "Step 1 of 4: tracking", formation: "tracking", anchors: true,
    text: "Pre-trained vision models follow every player and the ball through the clip. Each player gets a track with its own ID.",
    fig: "Player and ball tracks, illustration", title: ["Tracking", "the play."], inkEdge: true,
    foot: "Track IDs are assigned by the system and are not shirt numbers",
    zones: [[0.42, 0.11, 0.55, 0.74], [0.0, 0.64, 0.4, 0.31], [0.012, 0.14, 0.27, 0.22], null],
    mz: [[0.05, 0.32, 0.86, 0.34], [0.05, 0.1, 0.9, 0.14], [0.05, 0.72, 0.9, 0.18], null],
  },
  {
    name: "Passes", route: "Detecting passes", minute: "04′", kicker: "Step 2 of 4: candidate passes", formation: "pass", anchors: true,
    text: "Our own logic reads motion and contact cues to propose candidate passes: the moment the ball leaves one player and the moment it reaches another.",
    fig: "A candidate pass, illustration", title: ["Release.", "Reception."], inkEdge: true,
    foot: "A candidate is a proposal. Each one can be checked against the original frames",
    zones: [[0.08, 0.2, 0.84, 0.4], [0.0, 0.66, 0.6, 0.3], [0.69, 0.68, 0.29, 0.22], null],
    mz: [[0.0, 0.34, 1, 0.24], [0.05, 0.1, 0.9, 0.14], [0.05, 0.68, 0.9, 0.2], null],
  },
  {
    name: "Attribution", route: "Player attribution", minute: "05′", kicker: "Steps 3 and 4: attribution and export", formation: "attribution", anchors: true,
    text: "Each candidate is assigned to the tracks of the players involved and to the exact moment in the original video, then exported as a clip.",
    fig: "Player tracks over time, illustration", title: ["Who passed.", "Who received."], inkEdge: true,
    foot: "Every exported clip links back to the source frames",
    zones: [[0.48, 0.12, 0.5, 0.68], [0.0, 0.1, 0.36, 0.33], [0.012, 0.7, 0.27, 0.22], null],
    mz: [[0.2, 0.32, 0.74, 0.32], [0.05, 0.1, 0.9, 0.14], [0.05, 0.71, 0.9, 0.2], null],
  },
  {
    name: "Evidence", route: "Verified evidence", minute: "06′", kicker: "What we demonstrated", formation: "evidence", anchors: true,
    text: "A pass from track 16 to track 8, checked by hand against the original frames. Open the clip and you see who released the ball, who received it, and how the play developed.",
    fig: "Illustrative reconstruction, not the original footage", num: { to: 0.87, dec: 2, suf: "s" },
    unit: "from release to reception", src: "Track 16 → Track 8, verified manually",
    foot: "The frame is a reconstruction. The 0.87 s timing is the measured result",
    zones: [[0.45, 0.13, 0.52, 0.62], [0.0, 0.6, 0.44, 0.36], [0.012, 0.14, 0.27, 0.24], [0.0, 0.45, 0.42, 0.12]],
    mz: [[0.0, 0.4, 1, 0.24], [0.05, 0.1, 0.9, 0.12], [0.05, 0.69, 0.9, 0.2], [0.05, 0.25, 0.9, 0.12]],
  },
  {
    name: "Validation", route: "What we processed", minute: "07′", kicker: "Experimental results", formation: "clips",
    text: "One full match recording, run through the whole pipeline from tracking to exported clips.",
    fig: "Result: 22 clips prepared for blind review", num: { to: 7350 },
    unit: "sampled frames processed", src: "One recording, full pipeline",
    stats: [["12:15", "match recording processed"], ["22", "clips prepared for blind review"]],
    note: "No blind-review results are reported here.",
    foot: "Clips are prepared for review by people who have not seen the system's output",
    hold: 0.6,
    zones: [[0.48, 0.12, 0.49, 0.5], [0.0, 0.6, 0.46, 0.36], [0.012, 0.14, 0.27, 0.2], [0.0, 0.45, 0.42, 0.12], [0.48, 0.7, 0.49, 0.18]],
    mz: [[0.0, 0.39, 1, 0.2], [0.05, 0.1, 0.9, 0.11], [0.05, 0.61, 0.9, 0.1], [0.05, 0.23, 0.9, 0.12], [0.05, 0.73, 0.9, 0.16]],
  },
  {
    name: "Identity", route: "Identity linking", minute: "08′", kicker: "Separate replay test", formation: "identity", anchors: true,
    text: "The optional identity-linking module recovered the selected player at every checkpoint we reviewed in one replay sequence.",
    fig: "Result: one sequence, seven reviewed checkpoints", num: { to: 7, suf: "/7", ref: "7/7" },
    unit: "reviewed checkpoints", src: "One sequence, one selected player",
    note: "A single sequence. This is not a general accuracy figure.",
    foot: "Identity linking is an optional module, tested separately from pass detection",
    zones: [[0.03, 0.16, 0.52, 0.58], [0.64, 0.6, 0.34, 0.34], [0.64, 0.14, 0.32, 0.22], [0.64, 0.38, 0.34, 0.14]],
    mz: [[0.0, 0.38, 1, 0.24], [0.05, 0.1, 0.9, 0.12], [0.05, 0.68, 0.9, 0.22], [0.05, 0.24, 0.9, 0.13]],
  },
  {
    name: "Next", route: "What comes next", minute: "09′", kicker: "Where we are going", formation: "pitch",
    text: "Before adding event types, we are checking the ones we have against matches annotated independently of us.",
    fig: "The full pitch", title: ["What", "comes next."], inkEdge: true,
    list: ["Testing on independently annotated matches", "Interceptions", "Shots", "Player reports"],
    foot: "01 is in progress. 02 to 04 are planned",
    zones: [[0.52, 0.16, 0.45, 0.62], [0.0, 0.1, 0.44, 0.34], [0.012, 0.5, 0.34, 0.44], null],
    mz: [[0.04, 0.27, 0.92, 0.2], [0.05, 0.08, 0.9, 0.14], [0.05, 0.5, 0.9, 0.44], null],
  },
  {
    name: "Closing", route: "Scoutra AI", minute: "10′", kicker: "Scoutra AI", formation: "player", plastic: 0.03, kind: "finale", hold: 1.0, face: -1,
    text: "Understand the game, player by player. Built for youth football academies and coaches.",
    fig: "Footballer, concept illustration", bigBlur: 9,
    zones: [[0.33, 0.08, 0.34, 0.85], [0.08, 0.25, 0.84, 0.48], [0.012, 0.14, 0.2, 0.18], null],
    mz: [[0.2, 0.47, 0.6, 0.47], [0.05, 0.22, 0.9, 0.24], [0.05, 0.09, 0.9, 0.12], null],
  },
  {
    name: "In brief", route: "Scoutra in brief", minute: "11′", kicker: "In brief", formation: null, kind: "outro", bigBlur: 9,
    text: "Scoutra in brief: what we built, what we demonstrated, and how to reach us.",
    fig: "",
    zones: [[0.3, 0.2, 0.4, 0.6], null, null, null],
    mz: [[0.3, 0.2, 0.4, 0.6], null, null, null],
  },
];

/* ---------- the summary page (DOM, painted into the ink by the engine) ---------- */
export const DEMONSTRATED: readonly string[] = [
  "A manually verified pass from track 16 to track 8",
  "0.87 s between release and reception",
  "A 12 min 15 s match recording processed",
  "7,350 sampled frames processed",
  "22 clips prepared for blind review",
  "Identity linking: the selected player recovered at all 7 reviewed checkpoints of one replay sequence",
];

export const PIPELINE: readonly string[] = [
  "Tracking the play",
  "Detecting candidate passes",
  "Assigning them to player tracks",
  "Exporting video evidence",
];

export const NEXT_STEPS: readonly string[] = [
  "Testing on independently annotated matches",
  "Then interceptions, shots and player reports",
];
