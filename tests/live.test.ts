/*
 * Frontend side of the real integration (no network): job routing between the demo and the ML service, and the rule
 * that a real result with unavailable capabilities is never "completed" with derived zeros.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { isLocalJob, providerForJob, getDemoProvider } from "../src/lib/analysis/provider";
import { complete } from "../src/lib/analysis/real/RealAnalysisProvider";
import type { AnalysisResult } from "../src/lib/analysis/types";

test("sample and simulated jobs stay local; service job ids do not", () => {
  assert.equal(isLocalJob("sample"), true);
  assert.equal(isLocalJob("a-mwuv9p5b1s8"), true);
  assert.equal(isLocalJob("demo-abc"), true);                       // ids from earlier site versions
  assert.equal(isLocalJob("26f5998a37c92976b2a4f3427fc80504"), false);
  assert.equal(providerForJob("sample"), getDemoProvider());
});

const NA = "Not available in the current model";
function liveResult(): AnalysisResult {
  return {
    jobId: "x".repeat(32), mode: "highlights", sample: false,
    player: { name: "P", jersey: 7, position: null, team: null, ageGroup: null, primary: null, secondary: null },
    video: { fileName: "v.mp4", sizeBytes: 1, mimeType: "video/mp4", durationSec: 9, width: 1280, height: 576 },
    coverage: { videoDurationSec: 9, observedSec: null, minutesPlayed: null, notes: [] },
    events: [],
    metrics: [{ key: "passes", label: "Passes attempted", group: "possession", value: null, unit: "count", reason: NA, definition: NA }],
    attributes: [{ key: "passing", label: "Passing", value: null, reason: NA, definition: NA, basis: "—" }],
    rating: { value: null, eligible: false, reason: "Insufficient data for rating", components: [], method: "", illustrative: true },
    spatial: { positions: [], heat: { cols: 21, rows: 14, values: new Array(294).fill(0) }, movement: [], network: null },
    report: { summary: "", profile: "", strengths: [], development: [], technical: { title: "", body: NA, evidence: [] }, tactical: { title: "", body: NA, evidence: [] }, inPossession: { title: "", body: NA, evidence: [] }, outOfPossession: { title: "", body: NA, evidence: [] }, focus: [] },
    provenance: { provider: "live", dataSource: "real", generatedBy: "scoutra-ml-service", pipelineVersion: "t", profile: null, contractVersion: "2026-11-26.1", generatedAt: "", disclaimer: "" },
    capabilities: [{ key: "ball_detection", label: "Ball detection", status: "available", note: "" }, { key: "passes", label: "Passes", status: "unavailable", note: "" }],
  };
}

test("a real result keeps its nulls: no zeros are derived from an empty event list", () => {
  const r = complete(liveResult());
  assert.equal(r.metrics[0].value, null);
  assert.equal(r.attributes[0].value, null);
  assert.equal(r.rating.value, null);
});

test("a real result that omits metrics while saying it cannot detect events is rejected, not filled in", () => {
  const bad = { ...liveResult(), metrics: undefined } as unknown as AnalysisResult;
  assert.throws(() => complete(bad), /unexpected response/);
});
