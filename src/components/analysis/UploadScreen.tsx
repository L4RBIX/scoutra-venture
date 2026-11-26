"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { checkService, getDemoProvider, getLiveProvider, type ServiceHealth } from "@/lib/analysis/provider";
import { POSITIONS, type AnalysisMode, type PositionCode, type VideoMeta } from "@/lib/analysis/types";
import { ACCEPT, MAX_BYTES, VideoError, fmtBytes, fmtTime, probeVideo, videoStore } from "@/lib/analysis/video";
import { AnalysisHeader } from "./Shell";

type FileState =
  | { s: "empty" }
  | { s: "checking"; name: string }
  | { s: "ready"; file: File; url: string; meta: VideoMeta }
  | { s: "error"; message: string };

const AGE_GROUPS = ["U10", "U12", "U14", "U15", "U16", "U17", "U19", "U21", "Senior"];
const DRAFT = "scoutra.demo.draft.v1";

export function UploadScreen() {
  const router = useRouter();
  // real analysis when the ML service answers; otherwise a clearly labelled simulated run (never a silent fallback)
  const [health, setHealth] = useState<ServiceHealth>({ state: "offline" });
  const [checked, setChecked] = useState(false);
  const real = health.state === "online";
  const provider = real ? getLiveProvider()! : getDemoProvider();
  const [file, setFile] = useState<FileState>({ s: "empty" });
  const [over, setOver] = useState(false);
  const [mode, setMode] = useState<AnalysisMode>("highlights");
  const [name, setName] = useState(""), [jersey, setJersey] = useState(""), [position, setPosition] = useState<PositionCode | "">("");
  const [team, setTeam] = useState(""), [age, setAge] = useState("");
  const [busy, setBusy] = useState<null | "sample" | "upload">(null);
  const [upload, setUpload] = useState<{ loaded: number; total: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null), abort = useRef<AbortController | null>(null), restored = useRef(false);

  // the player details are a small draft: they survive a reload (the video can't, by design)
  useEffect(() => {
    // after the first paint (the server rendered the empty form; restoring before hydration would mismatch)
    const id = requestAnimationFrame(() => {
      try {
        const d = JSON.parse(sessionStorage.getItem(DRAFT) || "null");
        if (d) { setName(d.name ?? ""); setJersey(d.jersey ?? ""); setPosition(d.position ?? ""); setTeam(d.team ?? ""); setAge(d.age ?? ""); if (d.mode) setMode(d.mode); }
      } catch { /* nothing saved */ }
      restored.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(() => { if (!restored.current) return; try { sessionStorage.setItem(DRAFT, JSON.stringify({ name, jersey, position, team, age, mode })); } catch { /* private mode */ } }, [name, jersey, position, team, age, mode]);

  useEffect(() => {
    let alive = true, timer: ReturnType<typeof setTimeout>;
    const check = () => checkService().then((h) => {
      if (!alive) return;
      setHealth(h); setChecked(true);
      if (h.state === "loading") timer = setTimeout(check, 2500);   // the model is still loading: look again shortly
    });
    check();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  const take = useCallback(async (f: File | undefined) => {
    if (!f) return;
    setErr(null);
    setFile((prev) => { if (prev.s === "ready") URL.revokeObjectURL(prev.url); return { s: "checking", name: f.name }; });
    try {
      const { url, meta } = await probeVideo(f);
      setFile({ s: "ready", file: f, url, meta });
      // a long recording is most likely a match; short footage most likely highlights
      if (meta.durationSec != null) setMode(meta.durationSec >= 20 * 60 ? "match" : "highlights");
    } catch (e) {
      setFile({ s: "error", message: e instanceof VideoError ? e.message : "This file could not be read." });
    }
  }, []);

  const jerseyNum = jersey.trim() === "" ? null : Number(jersey);
  const jerseyBad = jerseyNum != null && (!Number.isInteger(jerseyNum) || jerseyNum < 0 || jerseyNum > 99);

  async function start() {
    if (file.s !== "ready" || jerseyBad) return;
    const lim = health.limits;
    if (real && lim && file.meta.durationSec != null && file.meta.durationSec > lim.maxDurationSec) { setErr(`This video is ${(file.meta.durationSec / 60).toFixed(1)} minutes long. The analysis service accepts up to ${Math.round(lim.maxDurationSec / 60)} minutes.`); return; }
    if (real && lim && file.meta.sizeBytes > lim.maxUploadMb * 1024 * 1024) { setErr(`This video is larger than the ${lim.maxUploadMb} MB limit.`); return; }
    setBusy("upload"); setErr(null);
    abort.current = new AbortController();
    try {
      const job = await provider.createJob({
        mode, sample: false, video: file.meta,
        player: { name: name.trim() || null, jersey: jerseyNum, position: position || null, team: team.trim() || null, ageGroup: age || null },
      }, file.file, { onUpload: setUpload, signal: abort.current.signal });
      videoStore.set(job.id, file.file, file.url, file.meta);
      router.push(`/analysis/job/${job.id}`);
    } catch (e) {
      setBusy(null); setUpload(null);
      if (e instanceof DOMException && e.name === "AbortError") return;
      setErr(e instanceof Error ? e.message : "The analysis could not be started.");
    }
  }

  async function sample() {
    const demo = getDemoProvider();
    setBusy("sample");
    await demo.createJob({ mode: "match", sample: true, video: null, player: { name: null, jersey: null, position: null, team: null, ageGroup: null } });
    router.push(`/analysis/job/${demo.sampleJobId}`);
  }

  const reset = () => { if (file.s === "ready") URL.revokeObjectURL(file.url); setFile({ s: "empty" }); if (input.current) input.current.value = ""; };

  return (
    <>
      <AnalysisHeader />
      <main className="an-upload" id="main">
        <section className="an-upload__intro" aria-labelledby="up-title">
          <div className="an-fig">Fig. 01 · Upload</div>
          <h1 id="up-title" className="an-display an-upload__title">Your game.<br />In detail.</h1>
          <div style={{ display: "grid", gap: 22 }}>
            <p className="an-lead">Upload your football footage and explore player-level analysis.</p>
            {(
              <div className="an-sample an-noprint">
                <button type="button" className="an-pill an-pill--solid" onClick={sample} disabled={busy !== null}>
                  {busy === "sample" ? "Opening…" : "Try sample analysis"}
                </button>
                <span className="an-hint">A complete report on a fictional player. No upload needed.</span>
              </div>
            )}
          </div>
        </section>

        <section aria-label="Your footage">
          {file.s !== "ready" ? (
            <div
              className={`an-drop an-marks${over ? " is-over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
            >
              <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
              <div className="an-drop__labels"><span className="an-fig">Fig. 02 · Your footage</span><span className="an-mono">MP4 · MOV · WebM</span></div>
              <div className="an-drop__inner">
                <p className="an-drop__big">{file.s === "checking" ? <>Reading<br />{file.name}…</> : <>Drop a match<br />or highlights here</>}</p>
                <p className="an-body" style={{ textAlign: "center" }}>
                  One fixed or following camera works best: the whole pitch or a wide part of it, the player visible most of the time.
                </p>
                <input ref={input} id="video-file" type="file" accept={ACCEPT} hidden onChange={(e) => take(e.target.files?.[0])} />
                <button type="button" className="an-pill" onClick={() => input.current?.click()} disabled={file.s === "checking"}>Choose a video</button>
                {file.s === "error" && <p className="an-error" role="alert">{file.message}</p>}
              </div>
              <div className="an-drop__foot">
                <span className="an-mono">Up to {fmtBytes(MAX_BYTES)}</span>
                <span className="an-mono">{real ? "Sent to the analysis service" : "Stays on this device"}</span>
              </div>
            </div>
          ) : (
            <div className="an-preview">
              <div className="an-figure__top" style={{ marginBottom: 10 }}>
                <span className="an-fig">Fig. 02 · Preview</span>
                <span className="an-actions">
                  <button type="button" className="an-link" onClick={() => input.current?.click()}>Replace</button>
                  <button type="button" className="an-link" onClick={reset}>Remove</button>
                </span>
              </div>
              <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => take(e.target.files?.[0])} />
              <div className="an-marks">
                <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
                <video src={file.url} controls playsInline preload="metadata" aria-label={`Preview of ${file.meta.fileName}`} />
              </div>
              <div className="an-meta">
                <div><span className="an-mono">File</span><strong>{file.meta.fileName}</strong></div>
                <div><span className="an-mono">Duration</span><strong className="an-num">{fmtTime(file.meta.durationSec)}</strong></div>
                <div><span className="an-mono">Resolution</span><strong className="an-num">{file.meta.width && file.meta.height ? `${file.meta.width}×${file.meta.height}` : "Unknown"}</strong></div>
                <div><span className="an-mono">Size</span><strong className="an-num">{fmtBytes(file.meta.sizeBytes)}</strong></div>
              </div>
            </div>
          )}

          <form className="an-form" onSubmit={(e) => { e.preventDefault(); start(); }} aria-label="The player to analyse">
            <div className="an-figure__top">
              <span className="an-fig">Fig. 03 · The player</span>
              <div className="an-seg" role="group" aria-label="What the footage is">
                <button type="button" aria-pressed={mode === "highlights"} onClick={() => setMode("highlights")}>Highlights</button>
                <button type="button" aria-pressed={mode === "match"} onClick={() => setMode("match")}>Full match</button>
              </div>
            </div>
            <p className="an-hint" style={{ marginTop: -12 }}>
              {mode === "highlights"
                ? "Highlights: the report describes what the clips show. No minutes played, per-90 figures or rating."
                : "Full match: a continuous recording. Minutes, per-90 figures and a rating need at least 30 minutes."}
            </p>
            <div className="an-form__grid">
              <div className="an-field w3"><label htmlFor="pl-name">Player name</label><input id="pl-name" className="an-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" autoComplete="off" maxLength={60} /></div>
              <div className="an-field w3"><label htmlFor="pl-team">Team</label><input id="pl-team" className="an-input" value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Optional" autoComplete="off" maxLength={60} /></div>
              <div className="an-field w2">
                <label htmlFor="pl-no">Jersey number</label>
                <input id="pl-no" className="an-input an-num" inputMode="numeric" value={jersey} onChange={(e) => setJersey(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} placeholder="e.g. 14" aria-invalid={jerseyBad} aria-describedby="pl-no-h" />
                <span id="pl-no-h" className="an-hint">{jerseyBad ? "Use a number from 0 to 99." : "Helps find the player. Not an identity."}</span>
              </div>
              <div className="an-field w2">
                <label htmlFor="pl-pos">Position</label>
                <select id="pl-pos" className="an-input" value={position} onChange={(e) => setPosition(e.target.value as PositionCode | "")}>
                  <option value="">Not set</option>
                  {POSITIONS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                </select>
              </div>
              <div className="an-field w2">
                <label htmlFor="pl-age">Age group</label>
                <select id="pl-age" className="an-input" value={age} onChange={(e) => setAge(e.target.value)}>
                  <option value="">Not set</option>
                  {AGE_GROUPS.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
            </div>

            {busy === "upload" && upload && upload.total > 0 && (
              <div style={{ display: "grid", gap: 8 }} aria-live="polite">
                <span className="an-mono">Uploading {Math.round((upload.loaded / upload.total) * 100)}% · {fmtBytes(upload.loaded)} of {fmtBytes(upload.total)}</span>
                <div className="an-progress"><i style={{ width: `${(upload.loaded / upload.total) * 100}%` }} /></div>
              </div>
            )}
            {err && <p className="an-error" role="alert">{err} <button type="button" className="an-link" onClick={start}>Try again</button></p>}

            <div className={`an-status${real ? " is-online" : ""}`} aria-live="polite">
              <i aria-hidden="true" />
              {!checked ? "Checking the analysis service…"
                : real ? `Analysis service online · ${health.model?.name ?? "model"} (${health.model?.classes.join(", ")}) · ${health.model?.device?.toUpperCase()}`
                : health.state === "loading" ? "Analysis service starting · loading the model…"
                : health.state === "not_configured" ? "Analysis service not connected to this site"
                : "Analysis service offline"}
            </div>
            {real && <p className="an-hint" style={{ marginTop: -14 }}>Real analysis: the Scoutra model detects the ball in your video. Player statistics, events and ratings are not available in the current model and will be marked as such.</p>}
            <div className="an-actions">
              <button type="submit" className="an-pill an-pill--solid" disabled={file.s !== "ready" || jerseyBad || busy !== null || health.state === "loading"}>
                {busy === "upload" ? (real ? "Uploading…" : "Starting…") : real ? "Start analysis" : "Run simulated analysis"}
              </button>
              {busy === "upload" && provider.kind === "live" && <button type="button" className="an-pill" onClick={() => abort.current?.abort()}>Cancel upload</button>}
              {file.s !== "ready" && <span className="an-hint">Add a video to start.</span>}
              {file.s === "ready" && !real && <span className="an-hint">Simulated analysis: your video is not analysed and the results are generated sample data.</span>}
            </div>
          </form>
        </section>
      </main>
    </>
  );
}
