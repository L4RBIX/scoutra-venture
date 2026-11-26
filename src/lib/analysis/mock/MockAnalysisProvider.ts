/*
 * MockAnalysisProvider — DEMO MODE.
 *
 * Simulates the job lifecycle in the browser and returns generated demo results (./generate.ts). Nothing is uploaded and
 * no video is analysed. Job status is a pure function of the time since the job started, and jobs are kept in
 * localStorage, so a refresh mid-analysis resumes exactly where it was and a finished report survives navigation.
 */
import type { AnalysisProvider } from "../provider";
import { ACTIVE_STAGES, type AnalysisJob, type AnalysisResult, type CreateJobRequest, type JobStage, type JobStatus } from "../types";
import { generateResult } from "./generate";

const KEY = "scoutra.demo.jobs.v1";
/** seconds per simulated stage: short enough for a live pitch, long enough to read each step */
const STAGE_SEC: Partial<Record<JobStage, number>> = { preparing: 1.4, detecting: 2.2, tracking: 2.0, identifying_actions: 1.8, building_profile: 1.3, generating_report: 1.1 };
const TOTAL = ACTIVE_STAGES.reduce((s, x) => s + (STAGE_SEC[x.stage] ?? 1), 0);
export const SAMPLE_JOB_ID = "sample";

interface Stored { id: string; createdAt: string; request: CreateJobRequest; canceledAt?: string; skipped?: boolean }

function load(): Record<string, Stored> {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
function save(all: Record<string, Stored>) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: jobs live for this page only */ }
}
const memory: Record<string, Stored> = {};
function read(id: string): Stored | null { return load()[id] ?? memory[id] ?? null; }
function write(s: Stored) { memory[s.id] = s; const all = load(); all[s.id] = s; save(all); }

function statusOf(s: Stored, now = Date.now()): JobStatus {
  const updatedAt = new Date(now).toISOString();
  if (s.canceledAt) {
    const at = statusOf({ ...s, canceledAt: undefined }, Date.parse(s.canceledAt));
    return { stage: "canceled", progress: at.progress, stageProgress: null, message: "Analysis canceled", error: null, lastStage: at.stage, updatedAt };
  }
  const el = s.skipped ? TOTAL : (now - Date.parse(s.createdAt)) / 1000;
  if (el >= TOTAL) return { stage: "completed", progress: 1, stageProgress: 1, message: null, error: null, updatedAt };
  let acc = 0;
  for (const st of ACTIVE_STAGES) {
    const d = STAGE_SEC[st.stage] ?? 1;
    if (el < acc + d) return { stage: st.stage, progress: el / TOTAL, stageProgress: (el - acc) / d, message: st.detail, error: null, updatedAt };
    acc += d;
  }
  return { stage: "completed", progress: 1, stageProgress: 1, message: null, error: null, updatedAt };
}

const toJob = (s: Stored): AnalysisJob => ({ id: s.id, createdAt: s.createdAt, request: s.request, status: statusOf(s), provider: "demo" });

export class MockAnalysisProvider implements AnalysisProvider {
  readonly kind = "demo" as const;
  readonly sampleJobId = SAMPLE_JOB_ID;

  async createJob(req: CreateJobRequest): Promise<AnalysisJob> {
    const id = req.sample ? SAMPLE_JOB_ID : `a-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
    const s: Stored = { id, createdAt: new Date().toISOString(), request: req };
    write(s);
    return toJob(s);
  }

  async getJob(id: string): Promise<AnalysisJob | null> {
    let s = read(id);
    // the sample report is always available: a shared /analysis/job/sample link opens straight on the finished report
    if (id === SAMPLE_JOB_ID && s?.canceledAt) s = null;   // a fresh visit after canceling the sample opens the report again
    if (!s && id === SAMPLE_JOB_ID) { s = { id, createdAt: new Date().toISOString(), skipped: true, request: { mode: "match", sample: true, video: null, player: { name: null, jersey: null, position: null, team: null, ageGroup: null } } }; write(s); }
    return s ? toJob(s) : null;
  }

  watchJob(id: string, onChange: (job: AnalysisJob) => void): () => void {
    let stop = false, last = "";
    const tick = () => {
      if (stop) return;
      const s = read(id);
      if (!s) return;
      const job = toJob(s), sig = job.status.stage + Math.round((job.status.progress ?? 0) * 200);
      if (sig !== last) { last = sig; onChange(job); }
      if (job.status.stage === "completed" || job.status.stage === "canceled" || job.status.stage === "failed") return;
      timer = setTimeout(tick, 80);
    };
    let timer: ReturnType<typeof setTimeout> = setTimeout(tick, 0);
    return () => { stop = true; clearTimeout(timer); };
  }

  async cancelJob(id: string): Promise<void> {
    const s = read(id);
    if (s && statusOf(s).stage !== "completed") write({ ...s, canceledAt: new Date().toISOString() });
  }

  /** demo only: jump straight to the finished report */
  skip(id: string) {
    const s = read(id);
    if (s && !s.canceledAt) write({ ...s, skipped: true });
  }

  async getResult(id: string): Promise<AnalysisResult> {
    const s = read(id);
    if (!s) throw new Error("This analysis no longer exists on this device.");
    if (statusOf(s).stage !== "completed") throw new Error("The analysis has not finished yet.");
    return generateResult(s.id, s.request, s.createdAt);
  }

  async deleteJob(id: string): Promise<void> {
    delete memory[id];
    const all = load(); delete all[id]; save(all);
  }
}
