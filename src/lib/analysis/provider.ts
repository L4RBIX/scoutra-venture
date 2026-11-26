/*
 * The analysis provider boundary. The UI talks only to this interface.
 *
 *   MockAnalysisProvider  — in the browser, no network: the sample report and simulated runs (always clearly labelled)
 *   RealAnalysisProvider  — HTTP client for the Scoutra ML service (ml-service/, docs/ml-integration/ANALYSIS_API.md)
 *
 * Both exist side by side. Which one a job belongs to is decided by its id (see providerForJob), so a sample or
 * simulated job can never be read from the real service, and a real job never falls back to mock data.
 */
import type { AnalysisJob, AnalysisResult, Capability, CreateJobRequest } from "./types";
import { MockAnalysisProvider, SAMPLE_JOB_ID } from "./mock/MockAnalysisProvider";
import { RealAnalysisProvider } from "./real/RealAnalysisProvider";

export interface UploadProgress {
  loaded: number;
  total: number;
}

export interface AnalysisProvider {
  readonly kind: "demo" | "live";
  /** create a job; for the live provider this also uploads the file (progress reported through onUpload) */
  createJob(req: CreateJobRequest, file: File | null, opts?: { onUpload?: (p: UploadProgress) => void; signal?: AbortSignal }): Promise<AnalysisJob>;
  getJob(id: string): Promise<AnalysisJob | null>;
  /** calls back on every status change until the job is completed, failed or canceled; returns an unsubscribe function */
  watchJob(id: string, onChange: (job: AnalysisJob) => void): () => void;
  cancelJob(id: string): Promise<void>;
  getResult(id: string): Promise<AnalysisResult>;
  deleteJob(id: string): Promise<void>;
  /** the built-in sample analysis, when the provider offers one */
  sampleJobId: string | null;
}

export interface ServiceHealth {
  state: "online" | "loading" | "offline" | "not_configured" | "error";
  model?: { name: string; checkpoint: string; classes: string[]; resolution: number; device: string } | null;
  capabilities?: Capability[];
  limits?: { maxUploadMb: number; maxDurationSec: number; sampleFps: number };
  message?: string;
}

/** NEXT_PUBLIC_SCOUTRA_ANALYSIS_API (or NEXT_PUBLIC_ANALYSIS_API_URL): the ML service's base URL. Public by design: no secrets */
const API = process.env.NEXT_PUBLIC_SCOUTRA_ANALYSIS_API || process.env.NEXT_PUBLIC_ANALYSIS_API_URL || "";

let demo: MockAnalysisProvider | null = null;
let live: RealAnalysisProvider | null = null;

export function getDemoProvider(): MockAnalysisProvider {
  return (demo ??= new MockAnalysisProvider());
}
export function getLiveProvider(): RealAnalysisProvider | null {
  if (!API) return null;
  return (live ??= new RealAnalysisProvider(API));
}
/** sample and simulated jobs are local ("sample", "a-…"); anything else was created by the ML service */
export function isLocalJob(id: string): boolean {
  return id === SAMPLE_JOB_ID || id.startsWith("a-") || id.startsWith("demo-");   // demo- : ids from earlier site versions
}
export function providerForJob(id: string): AnalysisProvider {
  if (isLocalJob(id)) return getDemoProvider();
  return getLiveProvider() ?? getDemoProvider();     // a real id with no service configured → reported as missing
}
/** kept for older call sites: the provider new uploads go to when the service is configured */
export function getAnalysisProvider(): AnalysisProvider {
  return getLiveProvider() ?? getDemoProvider();
}

export async function checkService(timeoutMs = 4000): Promise<ServiceHealth> {
  const p = getLiveProvider();
  if (!p) return { state: "not_configured" };
  return p.health(timeoutMs);
}
