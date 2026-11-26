/*
 * RealAnalysisProvider — the HTTP client for the Scoutra ML service (ml-service/ in this repo).
 *
 * Enabled by NEXT_PUBLIC_SCOUTRA_ANALYSIS_API. Each job gets an owner token from the service at creation; it is kept in
 * this browser (localStorage) and sent with every request for that job, so only the uploader can read its status,
 * result and video. Responses are checked for the fields the UI depends on. Nothing here ever substitutes mock data:
 * a failure is shown as a failure.
 */
import type { AnalysisProvider, ServiceHealth, UploadProgress } from "../provider";
import { deriveAttributes, deriveMetrics, deriveRating, heatGrid, counts } from "../derive";
import { writeReport } from "../report";
import type { AnalysisJob, AnalysisResult, CreateJobRequest } from "../types";

const TOKENS = "scoutra.live.tokens.v1";

class ContractError extends Error {
  constructor(what: string) { super(`The analysis service returned an unexpected response (${what}).`); }
}
export class ServiceError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

function tokens(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(TOKENS) || "{}"); } catch { return {}; }
}
function saveToken(id: string, token: string) {
  const all = tokens(); all[id] = token;
  try { localStorage.setItem(TOKENS, JSON.stringify(all)); } catch { /* private mode: the job lives for this tab only */ }
  mem[id] = token;
}
const mem: Record<string, string> = {};
const tokenFor = (id: string) => tokens()[id] ?? mem[id] ?? null;

function assertJob(x: unknown): AnalysisJob {
  const j = x as AnalysisJob;
  if (!j || typeof j.id !== "string" || !j.status || typeof j.status.stage !== "string") throw new ContractError("job");
  return { ...j, provider: "live" };
}

/** fills the derived parts the service may leave out, from its own events — but only when it says it detects events */
export function complete(r: AnalysisResult): AnalysisResult {
  if (!r || !Array.isArray(r.events) || !r.player) throw new ContractError("result");
  const eventsSupported = !r.capabilities || r.capabilities.some((c) => c.key === "passes" && c.status !== "unavailable");
  if (!eventsSupported) {
    // the service sent explicit nulls for everything it cannot measure: never derive zeros from an empty event list
    if (!r.metrics || !r.attributes || !r.rating || !r.report) throw new ContractError("result without metrics");
    return { ...r, provenance: { ...r.provenance, provider: "live" } };
  }
  const ctx = { mode: r.mode, minutesPlayed: r.coverage?.minutesPlayed ?? null };
  const positions = r.spatial?.positions ?? [];
  const metrics = r.metrics?.length ? r.metrics : deriveMetrics(r.events, ctx);
  const attributes = r.attributes?.length ? r.attributes : deriveAttributes(metrics, ctx, positions);
  const primary = r.player.primary ?? r.player.position ?? "CM";
  return {
    ...r,
    metrics,
    attributes,
    rating: r.rating ?? deriveRating(attributes, primary, ctx, r.events.filter(counts).length),
    spatial: { positions, heat: r.spatial?.heat ?? heatGrid(positions), movement: r.spatial?.movement ?? [], network: r.spatial?.network ?? null },
    report: r.report ?? writeReport({ player: { ...r.player, primary }, mode: r.mode, minutes: ctx.minutesPlayed, metrics, attributes, events: r.events }),
    provenance: { ...r.provenance, provider: "live" },
  };
}

export class RealAnalysisProvider implements AnalysisProvider {
  readonly kind = "live" as const;
  readonly sampleJobId = null;
  constructor(private base: string) { this.base = base.replace(/\/$/, ""); }

  private async json<T>(path: string, init?: RequestInit, id?: string): Promise<T> {
    const tok = id ? tokenFor(id) : null;
    let res: Response;
    try {
      res = await fetch(this.base + path, { ...init, headers: { Accept: "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(init?.headers ?? {}) } });
    } catch {
      throw new ServiceError(0, "unreachable", "The analysis service could not be reached. Check that it is running, then try again.");
    }
    if (!res.ok) {
      let code = "http_" + res.status, msg = `${res.status} ${res.statusText}`;
      try { const b = await res.json(); if (b?.error) { code = b.error.code ?? code; msg = b.error.message ?? msg; } } catch { /* not JSON */ }
      throw new ServiceError(res.status, code, msg);
    }
    return res.json() as Promise<T>;
  }

  async health(timeoutMs = 4000): Promise<ServiceHealth> {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(this.base + "/v1/health", { signal: ctl.signal });
      if (!res.ok) return { state: "error", message: `The analysis service answered ${res.status}.` };
      const h = await res.json();
      const state = h.status === "ok" ? "online" : h.status === "loading" ? "loading" : "error";
      return { state, model: h.model, capabilities: h.capabilities, limits: h.limits, message: h.modelError ?? undefined };
    } catch {
      return { state: "offline", message: "The analysis service is not reachable." };
    } finally { clearTimeout(t); }
  }

  /** the uploaded video, streamed back with range support (owner token in the query: <video> can't send headers) */
  videoUrl(id: string): string | null {
    const tok = tokenFor(id);
    return tok ? `${this.base}/v1/jobs/${encodeURIComponent(id)}/video?token=${encodeURIComponent(tok)}` : null;
  }

  /** POST /v1/jobs — multipart: `request` (JSON) + `video` (file). XHR for upload progress and cancel */
  createJob(req: CreateJobRequest, file: File | null, opts?: { onUpload?: (p: UploadProgress) => void; signal?: AbortSignal }): Promise<AnalysisJob> {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error("Choose a video to analyse.")); return; }
      const fd = new FormData();
      fd.append("request", JSON.stringify(req));
      fd.append("video", file, file.name);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", this.base + "/v1/jobs");
      xhr.responseType = "json";
      xhr.upload.onprogress = (e) => opts?.onUpload?.({ loaded: e.loaded, total: e.lengthComputable ? e.total : file.size });
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const body = xhr.response as AnalysisJob & { token?: string };
            const job = assertJob(body);
            if (body.token) saveToken(job.id, body.token);
            resolve(job);
          } catch (e) { reject(e); }
        } else reject(new ServiceError(xhr.status, xhr.response?.error?.code ?? "upload_failed", xhr.response?.error?.message ?? `Upload failed (${xhr.status}).`));
      };
      xhr.onerror = () => reject(new ServiceError(0, "unreachable", "The analysis service could not be reached during the upload. Check the connection and try again."));
      xhr.onabort = () => reject(new DOMException("Upload canceled", "AbortError"));
      opts?.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
      xhr.send(fd);
    });
  }

  async getJob(id: string): Promise<AnalysisJob | null> {
    if (!tokenFor(id)) return null;                    // not created in this browser: not ours to read
    try { return assertJob(await this.json(`/v1/jobs/${encodeURIComponent(id)}`, undefined, id)); } catch (e) {
      if (e instanceof ServiceError && e.status === 404) return null;
      throw e;
    }
  }

  /** polls GET /v1/jobs/:id every second (the status carries real frame counts) */
  watchJob(id: string, onChange: (job: AnalysisJob) => void): () => void {
    let stop = false, timer: ReturnType<typeof setTimeout>, fails = 0;
    const tick = async () => {
      if (stop) return;
      try {
        const job = await this.getJob(id);
        fails = 0;
        if (job) {
          onChange(job);
          if (["completed", "failed", "canceled"].includes(job.status.stage)) return;
        }
      } catch {
        if (++fails >= 10) {                          // ~10 s without an answer: tell the user instead of spinning forever
          onChange({ id, createdAt: new Date().toISOString(), provider: "live", request: { mode: "highlights", sample: false, video: null, player: { name: null, jersey: null, position: null, team: null, ageGroup: null } },
            status: { stage: "failed", progress: null, stageProgress: null, message: null, updatedAt: new Date().toISOString(), error: { code: "unreachable", message: "Lost contact with the analysis service. It may have stopped; the job is still on the server if it restarts." } } });
          return;
        }
      }
      timer = setTimeout(tick, 1000);
    };
    timer = setTimeout(tick, 0);
    return () => { stop = true; clearTimeout(timer); };
  }

  async cancelJob(id: string): Promise<void> {
    await this.json(`/v1/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" }, id);
  }

  async getResult(id: string): Promise<AnalysisResult> {
    return complete(await this.json<AnalysisResult>(`/v1/jobs/${encodeURIComponent(id)}/result`, undefined, id));
  }

  async deleteJob(id: string): Promise<void> {
    const tok = tokenFor(id);
    await fetch(`${this.base}/v1/jobs/${encodeURIComponent(id)}`, { method: "DELETE", headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
  }
}
