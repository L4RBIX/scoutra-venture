# Scoutra analysis API: the contract between the website and the ML service

- **Implemented by:** `ml-service/` (FastAPI).
- **Consumed by:** `src/lib/analysis/real/RealAnalysisProvider.ts`.
- **Shapes:** [`src/lib/analysis/types.ts`](../../src/lib/analysis/types.ts) is the source of truth. The service's adapter (`ml-service/scoutra_ml/adapter.py`) produces exactly those shapes.
- **Contract version:** `2026-11-26.1`.
- **What the model can do:** see [CAPABILITIES.md](CAPABILITIES.md).

## Modes

| Mode | Where it comes from | Labelled as |
|---|---|---|
| **Real analysis** | The ML service processes the uploaded video | "Real analysis" in the header; "Real inference" on the report and in the PDF |
| **Sample report** | `MockAnalysisProvider` in the browser (`/analysis/job/sample`) | "Sample data" |
| **Simulated run** | `MockAnalysisProvider`, only when the service is unreachable or not configured, and only if the user chooses "Run simulated analysis" | "Simulated analysis" |

Which provider serves a job is decided by its id (`providerForJob`):
- `sample`, `a-…` and legacy `demo-…` ids are local;
- everything else belongs to the service.

A real job is never filled with mock data: if the service fails, the UI shows the error.

## Configuration

**Website:**
- `NEXT_PUBLIC_SCOUTRA_ANALYSIS_API` is the service base URL. `NEXT_PUBLIC_ANALYSIS_API_URL` is accepted as an alias.
- It is public by design and holds no secrets.
- Unset means real analysis is unavailable, and the upload screen says so.

**Service:** see `ml-service/.env.example`. The service settings are:
- model path and device;
- detection threshold, sample fps and batch size;
- storage, size and duration limits;
- retention and CORS origins.

## Access control

`POST /v1/jobs` returns a one-time **owner token** with the job.
- The website keeps it in `localStorage` and sends it as `Authorization: Bearer <token>`, or as `?token=` for `<video>` sources, which can't send headers.
- The service stores only its SHA-256.
- A wrong or missing token gets `404 not_found`, the same as a job that doesn't exist.

There are no user accounts yet: whoever holds the token owns the job.

## Endpoints

Errors always look like this:

```json
{ "error": { "code": "…", "message": "A sentence a coach can act on." } }
```

| Method & path | Purpose | Success | Errors |
|---|---|---|---|
| `GET /v1/health` | Service and model status, capabilities, limits | `200 {status: "ok"\|"loading"\|"error", model, modelError, capabilities[], limits{maxUploadMb, maxDurationSec, sampleFps}, contractVersion}` | — |
| `POST /v1/jobs` | Multipart upload: `request` (JSON `CreateJobRequest`) + `video` (file) | `201 AnalysisJob + token` | `400 bad_request`, `413 too_large \| too_long`, `415 empty \| undecodable \| no_video_stream` |
| `GET /v1/jobs/{id}` | Status, with real progress | `200 AnalysisJob` | `404 not_found` |
| `POST /v1/jobs/{id}/cancel` | Stops the worker between batches | `200 AnalysisJob` (stage `canceled`, `lastStage` set) | `404` |
| `GET /v1/jobs/{id}/result` | The report data | `200 AnalysisResult` | `404`, `409 not_ready` |
| `GET /v1/jobs/{id}/video` | The owner's upload, with HTTP range support (seeking) | `200` / `206` | `404` |
| `GET /v1/jobs/{id}/players` | Player selection from the video | — | `501 capability_unavailable` (no player detector in the current model) |
| `DELETE /v1/jobs/{id}` | Removes the video, status and result | `204` | `404` |

### Upload validation

On upload the service:
1. checks the size while copying, before the whole file is accepted;
2. computes a SHA-256 of the file;
3. decodes it with PyAV, so a renamed or corrupt file is rejected by its content;
4. checks the duration limit;
5. stores the file as `storage/jobs/<random 128-bit id>/source.<ext>`.

The user's file name is never used as a path, and no shell or subprocess is involved.

### Job lifecycle

The job's `stages` field lists what this pipeline really runs:

| stage | label | progress |
|---|---|---|
| `queued` | waiting for the worker | indeterminate |
| `preparing` | Validating video | indeterminate |
| `detecting` | Detecting the ball | **measured**: frames processed ÷ expected sampled frames; the `message` reads "Frame 132 of about 325 sampled (10 per second of video)" |
| `tracking` | Linking detections | indeterminate |
| `generating_report` | Building the report | indeterminate |
| `completed` / `failed` / `canceled` | terminal | `failed` carries `error{code, message}` and `lastStage` |

**Persistence and recovery:**
- Status is written atomically to disk, so it survives reloads and navigation.
- After a service restart, unfinished jobs become `failed` with code `service_restarted`, while finished results are kept.
- Jobs older than `SCOUTRA_ML_RETENTION_HOURS` are deleted.

## Result: what a real analysis contains today

`AnalysisResult` with `provenance.dataSource = "real"`, plus two additions:

```ts
capabilities: { key; label; status: "available" | "experimental" | "unavailable"; note }[]
ball: {
  model: { name: "RFDETRSmall"; checkpoint: "ball_v21_ft.pth"; classes: ["ball"]; resolution: 768; device; threshold; framework };
  sampleFps: number;  threshold: number;
  frameSize: { width; height };                    // source pixels: every box and point is in this space
  frames: { t; frame; boxes: { x1; y1; x2; y2; conf }[] }[];   // t = presentation time (s), frame = decoded-frame index
  segments: { id; start; end; points: { t; frame; x; y; conf }[] }[];   // linked detections, gaps kept
  stats: { sampledFrames; framesWithBall; detections; visibleSec; segments; longestSegmentSec; meanConfidence };
}
provenance.processing: { decodeAndInferSec, inferenceSec, msPerFrame, sampledFrames, peakRssMb, totalSec, device, modelLoadSec, … }
```

**Null semantics:** everything the model cannot produce is sent explicitly, never as 0.

| Field | Sent as |
|---|---|
| Every player metric | `value: null` with `reason: "Not available in the current model…"` |
| Every attribute | `value: null` with a reason |
| `rating` | `value: null`, `eligible: false`, reason "Insufficient data for rating…" |
| `events`, `spatial.positions` | `[]` |
| `spatial.network` | `null` |
| `coverage.observedSec`, `coverage.minutesPlayed` | `null` (no player is tracked) |

The website's `complete()` refuses to derive statistics from an empty event list when `capabilities` says events are unavailable. The tests in `tests/live.test.ts` cover this.

**How the report uses it:**

| Tab | Real result |
|---|---|
| Overview | Real key numbers (frames analysed, ball detected, visible seconds, segments, mean confidence, processing time) and the capability list |
| Performance | Each statistic shows "Not available" with its reason |
| Passing, shots | A figure-shaped "not available" state |
| Movement | The ball's positions in **image space** (labelled "camera view, not pitch coordinates") |
| Video | Your footage with the model's boxes drawn per sampled frame. The overlay is synced to the decoded frame (`requestVideoFrameCallback`), letterbox-aware, and never shows stale boxes. It has a raw-footage toggle and a detection timeline, and segments jump to their source time. |
| Report | Factual sections, the method, measured processing figures, capabilities and limits. PDF export works as before. |

## Adding capabilities later

When the ML developer supplies player tracking and events:
1. Add them to the pipeline.
2. Send `events` with `trackId`, `partner`, `status`, and `evidence.kind = "source_timestamp"`, plus `positions` in pitch metres only if calibrated.
3. Flip the matching `capabilities` entries to `available` or `experimental`.

The website then derives statistics with the same code as the demo (`derive.ts`), or uses the service's own `metrics` if it sends them. Bump `CONTRACT_VERSION` on both sides together.

## Security status

**Implemented:**
- content validation;
- size and duration limits;
- random job ids;
- path-safe storage;
- per-job owner tokens, with 404 on mismatch;
- a private video endpoint (`Cache-Control: no-store`);
- CORS allow-list;
- retention cleanup;
- delete;
- no shell or subprocess;
- weights-only checkpoint loading;
- no face identification.

**Prerequisites before accepting public footage:**
- HTTPS hosting;
- real user accounts, if jobs must be shared across devices;
- rate limiting;
- consent handling for footage of minors.
