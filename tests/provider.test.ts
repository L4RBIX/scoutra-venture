/*
 * MockAnalysisProvider lifecycle tests (MOCKED: the demo provider simulates jobs; these test the job semantics the UI
 * relies on, which the real provider must also honour — see docs/ml-integration/ANALYSIS_API.md).
 */
import test from "node:test";
import assert from "node:assert/strict";

// a minimal localStorage for Node
const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(), key: () => null, length: 0,
} as Storage;

import { MockAnalysisProvider } from "../src/lib/analysis/mock/MockAnalysisProvider";
import type { CreateJobRequest } from "../src/lib/analysis/types";

const realNow = Date.now;
const at = (ms: number) => { Date.now = () => ms; };
const req = (name: string): CreateJobRequest => ({
  mode: "match", sample: false,
  video: { fileName: `${name}.mp4`, sizeBytes: 1000 + name.length, mimeType: "video/mp4", durationSec: 3600, width: 1280, height: 720 },
  player: { name, jersey: 7, position: "W", team: null, ageGroup: null },
});

test("a job moves through the real stage order and completes", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  at(1_000_000); const job = await p.createJob(req("a"));
  // createJob stamps createdAt with new Date(): align the clock to it
  const t0 = Date.parse(job.createdAt);
  const seen: string[] = [];
  for (let s = 0; s <= 12; s += 0.25) { at(t0 + s * 1000); const j = await p.getJob(job.id); if (seen.at(-1) !== j!.status.stage) seen.push(j!.status.stage); }
  assert.deepEqual(seen, ["preparing", "detecting", "tracking", "identifying_actions", "building_profile", "generating_report", "completed"]);
  Date.now = realNow;
});

test("results are refused until the job completes", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  const job = await p.createJob(req("b"));
  at(Date.parse(job.createdAt) + 500);
  await assert.rejects(() => p.getResult(job.id), /not finished/);
  at(Date.parse(job.createdAt) + 60_000);
  const r = await p.getResult(job.id);
  assert.equal(r.player.name, "b");
  Date.now = realNow;
});

test("cancel stops the job and records the stage it stopped in", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  const job = await p.createJob(req("c"));
  at(Date.parse(job.createdAt) + 2000);
  await p.cancelJob(job.id);
  at(Date.parse(job.createdAt) + 60_000);
  const j = await p.getJob(job.id);
  assert.equal(j!.status.stage, "canceled");
  assert.ok(j!.status.lastStage && j!.status.lastStage !== "completed");
  await assert.rejects(() => p.getResult(job.id));
  Date.now = realNow;
});

test("state survives a reload (a new provider instance reads the same storage)", async () => {
  mem.clear(); const p1 = new MockAnalysisProvider();
  const job = await p1.createJob(req("d"));
  const p2 = new MockAnalysisProvider();
  const again = await p2.getJob(job.id);
  assert.equal(again?.id, job.id);
  assert.deepEqual(again?.request, job.request);
});

test("jobs are isolated: different inputs, different results; deleting one leaves the other", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  const a = await p.createJob(req("alpha")), b = await p.createJob(req("beta"));
  p.skip(a.id); p.skip(b.id);
  const ra = await p.getResult(a.id), rb = await p.getResult(b.id);
  assert.notEqual(ra.jobId, rb.jobId);
  assert.notDeepEqual(ra.events, rb.events);
  await p.deleteJob(a.id);
  assert.equal(await p.getJob(a.id), null);
  assert.ok(await p.getJob(b.id));
});

test("the sample job exists on any device and opens finished", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  const j = await p.getJob("sample");
  assert.equal(j?.status.stage, "completed");
  assert.equal((await p.getResult("sample")).sample, true);
});

test("an unknown job id is reported as missing, not invented", async () => {
  mem.clear(); const p = new MockAnalysisProvider();
  assert.equal(await p.getJob("demo-does-not-exist"), null);
});
