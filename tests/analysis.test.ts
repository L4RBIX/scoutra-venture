/*
 * Contract and demo-data tests for the analysis layer (no browser needed): `npm test`.
 * These test the MOCK provider's data — they verify internal consistency and the unknown/null rules, not ML accuracy.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { generateResult } from "../src/lib/analysis/mock/generate";
import { counts, deriveMetrics, isProgressive, metric } from "../src/lib/analysis/derive";
import type { CreateJobRequest } from "../src/lib/analysis/types";

const SAMPLE: CreateJobRequest = { mode: "match", sample: true, video: null, player: { name: null, jersey: null, position: null, team: null, ageGroup: null } };
const upload = (over: Partial<CreateJobRequest> = {}, dur = 5400): CreateJobRequest => ({
  mode: "match", sample: false,
  video: { fileName: "u17-final.mp4", sizeBytes: 812_000_000, mimeType: "video/mp4", durationSec: dur, width: 1920, height: 1080 },
  player: { name: "Test Player", jersey: 10, position: "AM", team: "Academy", ageGroup: "U15" }, ...over,
});
const T = "2026-11-24T12:00:00.000Z";

test("sample analysis is deterministic", () => {
  assert.deepEqual(generateResult("sample", SAMPLE, T), generateResult("sample", SAMPLE, T));
});

test("sample fixture counts are exact and internally consistent", () => {
  const r = generateResult("sample", SAMPLE, T);
  const v = (k: string) => metric(r.metrics, k)?.value;
  assert.equal(v("passes"), 54);
  assert.equal(v("passes_completed"), 47);
  assert.equal(Math.round(v("pass_accuracy")! * 10) / 10, Math.round((47 / 54) * 1000) / 10);
  assert.equal(v("key_passes"), 3);
  assert.equal(v("assists"), 1);
  assert.equal(v("shots"), 3);
  assert.equal(v("shots_on_target"), 2);
  assert.equal(v("dribbles"), 4);
  assert.equal(v("tackles"), 3);
  assert.equal(v("interceptions"), 3);
  assert.equal(v("recoveries"), 8);
  assert.equal(r.coverage.minutesPlayed, 80);
});

test("statistics are recomputable from the events", () => {
  const r = generateResult("sample", SAMPLE, T);
  assert.deepEqual(deriveMetrics(r.events, { mode: r.mode, minutesPlayed: r.coverage.minutesPlayed }), r.metrics);
  const prog = r.events.filter((e) => counts(e) && e.type === "pass" && e.outcome === "success" && isProgressive(e)).length;
  assert.equal(metric(r.metrics, "progressive_passes")?.value, prog);
});

test("uncertain candidates are listed but never counted", () => {
  const r = generateResult("sample", SAMPLE, T);
  const unc = r.events.filter((e) => e.status === "uncertain");
  assert.ok(unc.length > 0);
  const passes = r.events.filter((e) => e.type === "pass").length;
  assert.equal(metric(r.metrics, "passes")?.value, passes - unc.filter((e) => e.type === "pass").length);
});

test("sample rating is eligible and comes from the attributes", () => {
  const r = generateResult("sample", SAMPLE, T);
  assert.equal(r.rating.eligible, true);
  assert.ok(r.rating.value! >= 30 && r.rating.value! <= 95);
  assert.equal(r.rating.illustrative, true);
  const have = r.rating.components.filter((c) => c.value != null);
  const w = have.reduce((s, c) => s + c.weight, 0);
  assert.equal(r.rating.value, Math.round(have.reduce((s, c) => s + c.weight * c.value!, 0) / w));
});

test("highlights: no minutes, no rating, null totals with reasons (not zero)", () => {
  const r = generateResult("j1", upload({ mode: "highlights" }, 150), T);
  assert.equal(r.coverage.minutesPlayed, null);
  assert.equal(r.rating.value, null);
  assert.equal(r.rating.eligible, false);
  for (const k of ["touches", "recoveries", "duels"]) {
    const m = metric(r.metrics, k)!;
    assert.equal(m.value, null);
    assert.ok(m.reason && m.reason.length > 10);
  }
  assert.equal(r.spatial.network, null);
});

test("short match footage: attributes and rating are withheld", () => {
  const r = generateResult("j2", upload({}, 600), T);
  assert.ok(r.attributes.every((a) => a.value === null && a.reason));
  assert.equal(r.rating.value, null);
});

test("uploads carry the coach's player details and are labelled demo", () => {
  const r = generateResult("j3", upload(), T);
  assert.equal(r.player.name, "Test Player");
  assert.equal(r.player.jersey, 10);
  assert.equal(r.player.primary, "AM");
  assert.equal(r.provenance.provider, "demo");
  assert.match(r.coverage.notes[0], /not analysed/);
  assert.ok(r.events.every((e) => e.evidence?.kind === "illustration"));
});

test("network edges for the subject match its completed passes", () => {
  const r = generateResult("sample", SAMPLE, T);
  const out = r.spatial.network!.edges.filter((e) => e.from === r.player.jersey).reduce((s, e) => s + e.count, 0);
  assert.equal(out, metric(r.metrics, "passes_completed")?.value);
});

test("heatmap is a distribution", () => {
  const r = generateResult("sample", SAMPLE, T);
  const s = r.spatial.heat.values.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(s - 1) < 1e-9);
});

test("report text quotes the derived numbers", () => {
  const r = generateResult("sample", SAMPLE, T);
  assert.match(r.report.profile, /54 passes/);
  assert.match(r.report.profile, /87% completed/);
});
