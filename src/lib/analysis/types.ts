/*
 * Scoutra analysis — the frontend-facing contract.
 *
 * Every provider (the in-browser MockAnalysisProvider used for the Startup Battle demo, and the RealAnalysisProvider that
 * talks to the ML service once it exists) produces exactly these shapes. The UI only ever reads these types, so switching
 * providers needs no UI change. The full request/response documentation lives in docs/ml-integration/ANALYSIS_API.md.
 *
 * Unknown-data rules (they mirror the ML pipeline's own conventions):
 *   - a number that cannot be established is `null`, never 0, and carries a `reason`
 *   - 0 means "observed, and none happened"
 *   - identity that cannot be established is `null` / "unknown"
 */

export const CONTRACT_VERSION = "2026-11-26.1";

/* ---------- inputs ---------- */

/** "match": a continuous recording of a whole match (or a long part of it). "highlights": cut clips of one player. */
export type AnalysisMode = "match" | "highlights";

export type PositionCode = "GK" | "CB" | "FB" | "DM" | "CM" | "AM" | "W" | "ST";

export const POSITIONS: { code: PositionCode; label: string }[] = [
  { code: "GK", label: "Goalkeeper" },
  { code: "CB", label: "Centre-back" },
  { code: "FB", label: "Full-back" },
  { code: "DM", label: "Defensive midfielder" },
  { code: "CM", label: "Central midfielder" },
  { code: "AM", label: "Attacking midfielder" },
  { code: "W", label: "Winger" },
  { code: "ST", label: "Striker" },
];

/** what the coach tells us. Every field is optional; nothing here is ever presented as model output */
export interface PlayerInput {
  name: string | null;
  jersey: number | null;
  position: PositionCode | null;
  team: string | null;
  ageGroup: string | null;
}

/** what the browser could read from the file itself (all of it may be unknown) */
export interface VideoMeta {
  fileName: string;
  sizeBytes: number;
  mimeType: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface CreateJobRequest {
  mode: AnalysisMode;
  player: PlayerInput;
  /** null for the built-in sample analysis */
  video: VideoMeta | null;
  /** true: the built-in sample analysis (no upload) */
  sample: boolean;
}

/* ---------- jobs ---------- */

/** the stages a job reports. A provider only reports stages it really runs */
export type JobStage =
  | "queued"
  | "uploading"
  | "preparing"
  | "detecting"
  | "tracking"
  | "identifying_actions"
  | "building_profile"
  | "generating_report"
  | "completed"
  | "failed"
  | "canceled";

export const ACTIVE_STAGES: { stage: JobStage; label: string; detail: string }[] = [
  { stage: "preparing", label: "Preparing footage", detail: "Reading the video, its frame timing and playable intervals" },
  { stage: "detecting", label: "Detecting players", detail: "Finding players and the ball in sampled frames" },
  { stage: "tracking", label: "Tracking movement", detail: "Linking detections into tracks over time" },
  { stage: "identifying_actions", label: "Identifying actions", detail: "Proposing passes and other on-ball actions" },
  { stage: "building_profile", label: "Building player profile", detail: "Attributing actions to the selected player" },
  { stage: "generating_report", label: "Generating scouting report", detail: "Statistics, attributes and written observations" },
];

export type ProviderKind = "demo" | "live";

export interface JobStatus {
  stage: JobStage;
  /** overall progress 0..1 when it can be measured; null = indeterminate (show the stage name only) */
  progress: number | null;
  /** progress within the current stage 0..1, or null */
  stageProgress: number | null;
  message: string | null;
  error: { code: string; message: string } | null;
  /** for failed / canceled jobs: the stage that was running when it stopped */
  lastStage?: JobStage | null;
  updatedAt: string;
}

export interface AnalysisJob {
  id: string;
  createdAt: string;
  request: CreateJobRequest;
  status: JobStatus;
  provider: ProviderKind;
  /** the stages this pipeline really runs, in order (live jobs). Missing → the demo's six stages */
  stages?: { stage: JobStage; label: string; detail: string }[];
}

/* ---------- results ---------- */

/** pitch coordinates in metres on a 105 × 68 pitch. x: 0 = own goal line → 105 = opponent goal line (the subject's team
 *  always attacks left to right). y: 0 = top touchline → 68 = bottom touchline */
export interface PitchPoint {
  x: number;
  y: number;
}

export type EventType = "pass" | "shot" | "dribble" | "tackle" | "interception" | "recovery" | "duel" | "reception";

/** the pipeline's own vocabulary: a candidate is a proposal, accepted = passed the internal verifier, verified = checked
 *  by a person against the source frames. Only accepted and verified events count towards statistics */
export type EventStatus = "candidate" | "accepted" | "verified" | "rejected" | "uncertain";

export type EventTag =
  | "key_pass" | "assist" | "progressive" | "long" | "cross"
  | "on_target" | "off_target" | "blocked" | "goal"
  | "aerial" | "won" | "lost";

export interface EvidenceRef {
  /** source_timestamp: a moment in the uploaded video; clip: an exported clip URL; illustration: a drawn replay */
  kind: "source_timestamp" | "clip" | "illustration";
  /** seconds in the source video (PTS based), not sampled-frame indices */
  startSec: number | null;
  endSec: number | null;
  url: string | null;
  label: string;
}

export interface MatchEvent {
  id: string;
  type: EventType;
  /** seconds from the start of the source video */
  t: number;
  /** match minute when known (full-match mode); null for highlights */
  minute: number | null;
  start: PitchPoint | null;
  end: PitchPoint | null;
  outcome: "success" | "fail" | null;
  tags: EventTag[];
  /** the teammate involved (receiver of a pass / passer of a reception) when known */
  partner: { jersey: number | null; trackId: string | null } | null;
  status: EventStatus;
  /** model confidence 0..1 if the pipeline produced one, else null */
  confidence: number | null;
  /** local track ID of the subject during this event (not a shirt number, not an identity) */
  trackId: string | null;
  evidence: EvidenceRef | null;
}

export type MetricGroup = "possession" | "attacking" | "defending" | "involvement";

export interface Metric {
  key: string;
  label: string;
  group: MetricGroup;
  /** null when it cannot be established for this footage — see `reason` */
  value: number | null;
  unit: "count" | "pct";
  numerator?: number;
  denominator?: number;
  reason?: string;
  /** short definition shown on hover */
  definition: string;
}

export interface Attribute {
  key: AttributeKey;
  label: string;
  value: number | null;
  reason?: string;
  definition: string;
  /** which metrics fed it, for the explanation */
  basis: string;
}

export type AttributeKey = "passing" | "control" | "dribbling" | "vision" | "movement" | "finishing" | "defending" | "decisions";

export interface Rating {
  value: number | null;
  eligible: boolean;
  reason: string | null;
  components: { key: AttributeKey; label: string; weight: number; value: number | null }[];
  method: string;
  /** always true until the real methodology is validated */
  illustrative: boolean;
}

export interface HeatGrid {
  cols: number;
  rows: number;
  /** share of observed time per cell, row-major from the top-left, sums to 1 */
  values: number[];
}

export interface MovementSegment {
  id: string;
  label: string;
  fromSec: number;
  toSec: number;
  points: PitchPoint[];
}

export interface NetworkNode {
  jersey: number;
  label: string;
  x: number;
  y: number;
  /** completed passes this player made in the network */
  passes: number;
  subject: boolean;
}

export interface NetworkEdge {
  from: number;
  to: number;
  count: number;
}

export interface Coverage {
  videoDurationSec: number | null;
  /** seconds in which the subject was visible in processed frames */
  observedSec: number | null;
  /** only for full-match mode; never derived from highlights */
  minutesPlayed: number | null;
  notes: string[];
}

export interface ReportSection {
  title: string;
  body: string;
  /** event ids that support the observation */
  evidence: string[];
}

export interface ScoutingReport {
  summary: string;
  profile: string;
  strengths: ReportSection[];
  development: ReportSection[];
  technical: ReportSection;
  tactical: ReportSection;
  inPossession: ReportSection;
  outOfPossession: ReportSection;
  focus: string[];
}

export interface Provenance {
  provider: ProviderKind;
  /** real: inference on this video · demo: generated · verified_example: a historical run with its own footage */
  dataSource?: "real" | "demo" | "verified_example";
  /** measured processing figures from the service (seconds, frames, device…) */
  processing?: Record<string, string | number>;
  /** e.g. "MockAnalysisProvider" or the pipeline name */
  generatedBy: string;
  pipelineVersion: string | null;
  profile: string | null;
  contractVersion: string;
  generatedAt: string;
  disclaimer: string;
}

export interface AnalysisResult {
  jobId: string;
  mode: AnalysisMode;
  sample: boolean;
  /** primary is null when the coach didn't give a position and no model inferred one */
  player: PlayerInput & { primary: PositionCode | null; secondary: PositionCode | null };
  video: VideoMeta | null;
  coverage: Coverage;
  events: MatchEvent[];
  metrics: Metric[];
  attributes: Attribute[];
  rating: Rating;
  spatial: {
    positions: { t: number; p: PitchPoint }[];
    heat: HeatGrid;
    movement: MovementSegment[];
    network: { nodes: NetworkNode[]; edges: NetworkEdge[] } | null;
  };
  report: ScoutingReport;
  provenance: Provenance;
  /** what the producing pipeline can and cannot do (live results). The UI shows unavailable parts as such */
  capabilities?: Capability[];
  /** real ball detections and linked trajectory segments (live results from the ball model) */
  ball?: BallResult;
}

export interface Capability {
  key: string;
  label: string;
  status: "available" | "experimental" | "unavailable";
  note: string;
}

export interface BallBox { x1: number; y1: number; x2: number; y2: number; conf: number }

export interface BallResult {
  model: { name: string; checkpoint: string; classes: string[]; resolution: number; device: string; threshold: number; framework: string };
  sampleFps: number;
  threshold: number;
  /** source video pixels: boxes and points are in this space, never pitch metres */
  frameSize: { width: number; height: number };
  /** one entry per sampled frame: t is the presentation time (s), frame the decoded-frame index */
  frames: { t: number; frame: number; boxes: BallBox[] }[];
  segments: { id: string; start: number; end: number; points: { t: number; frame: number; x: number; y: number; conf: number }[] }[];
  stats: { sampledFrames: number; framesWithBall: number; detections: number; visibleSec: number; segments: number; longestSegmentSec: number | null; meanConfidence: number | null };
}
