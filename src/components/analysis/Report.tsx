"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { counts, metric } from "@/lib/analysis/derive";
import { POSITIONS, type AnalysisJob, type AnalysisResult, type MatchEvent, type Metric, type MetricGroup } from "@/lib/analysis/types";
import { ACCEPT, fmtBytes, fmtTime, probeVideo, videoStore } from "@/lib/analysis/video";
import { EventReplay, EventTimeline, STATUS_LABEL, VideoPlayer, describe } from "./charts/Evidence";
import { SvgDefs } from "./charts/Pitch";
import { Heatmap, MovementMap, PassMap, PassNetwork, ShotMap } from "./charts/PitchCharts";
import { CountUp, ParticlePortrait, Radar, RatingDial } from "./charts/Profile";
import { AnalysisHeader } from "./Shell";
import { BallImageMap, BallTimeline, CapabilityList, RealKeyNumbers, SegmentLog, Unavailable } from "./RealPanels";
import { getLiveProvider } from "@/lib/analysis/provider";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "performance", label: "Performance" },
  { id: "passing", label: "Passing" },
  { id: "movement", label: "Movement" },
  { id: "video", label: "Video" },
  { id: "report", label: "Scouting report" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const posName = (c: string | null) => POSITIONS.find((p) => p.code === c)?.label ?? "Not set";

export function Report({ job, result: r }: { job: AnalysisJob; result: AnalysisResult }) {
  const [tab, setTab] = useState<TabId>("overview");
  const [sel, setSel] = useState<MatchEvent | null>(null);
  const demo = r.provenance.provider === "demo";
  // a real result from the ML service (today: the ball model). Its panels read only what the service produced
  const live = r.provenance.dataSource === "real" && !!r.ball;
  const [seek, setSeek] = useState<{ t: number; key: string } | null>(null);
  const who = r.player.name || (r.player.jersey != null ? `No. ${r.player.jersey}` : "Unnamed player");
  const tabsRef = useRef<HTMLDivElement>(null);

  // deep links: #passing etc. open that tab (and survive a refresh)
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1) as TabId; if (TABS.some((t) => t.id === h)) setTab(h); };
    read(); addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const go = (t: TabId) => { setTab(t); if (location.hash !== `#${t}`) history.pushState(null, "", `#${t}`); window.scrollTo({ top: 0 }); };
  const openEvent = (e: MatchEvent) => { setSel(e); go("video"); };
  const openAt = (t: number) => { setSeek({ t, key: `${t}-${Date.now()}` }); go("video"); };
  const onKeyTabs = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab), n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (n < 0 && e.key !== "ArrowLeft") return;
    const next = TABS[(n + TABS.length) % TABS.length]; go(next.id);
    (tabsRef.current?.querySelector(`[data-tab="${next.id}"]`) as HTMLButtonElement | null)?.focus();
    e.preventDefault();
  };

  const fig = (n: number, s: string) => `Fig. ${String(n).padStart(2, "0")} · ${s}${demo ? (r.sample ? ", sample data" : ", simulated data") : ""}`;

  return (
    <div className="an-report-root">
      <SvgDefs />
      <AnalysisHeader center={demo ? (r.sample ? "Sample report" : "Simulated report") : "Analysis report · real inference"} mode={demo ? "sample" : "real"} />
      <div className="an-print-only" style={{ padding: "0 0 6mm" }}>
        <div className="an-head" style={{ position: "static", display: "grid", padding: 0 }}><div>Scoutra AI</div><div className="an-head__c">Player scouting report</div><div className="an-head__r">{new Date().toLocaleDateString("en-GB")}</div></div>
        <p className="an-disclose" style={{ marginTop: "4mm" }}><strong>{demo ? "Simulated data" : "Real analysis"}</strong><span>{r.provenance.disclaimer}</span></p>
      </div>

      <div className="an-tabs an-noprint" role="tablist" aria-label="Report sections" ref={tabsRef} onKeyDown={onKeyTabs}>
        {TABS.map((t, i) => (
          <button key={t.id} data-tab={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-controls={`panel-${t.id}`} aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onClick={() => go(t.id)}>
            <span className="an-mono">{String(i + 1).padStart(2, "0")}</span>{t.label}
          </button>
        ))}
        <div className="an-tabs__end">
          <button type="button" className="an-pill" style={{ minHeight: 32, fontSize: 13 }} onClick={() => window.print()}>Export PDF</button>
          <Link className="an-pill" style={{ minHeight: 32, fontSize: 13 }} href="/analysis">New analysis</Link>
        </div>
      </div>

      {/* ---------- 01 overview ---------- */}
      <section className={`an-panel${tab !== "overview" ? " is-off" : ""}`} role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" aria-hidden={tab !== "overview"}>
        <p className="an-disclose an-noprint" style={{ marginBottom: 28 }}>
          <strong>{demo ? (r.sample ? "Sample analysis" : "Simulated analysis") : "Real analysis"}</strong>
          <span>{r.provenance.disclaimer}</span>
        </p>
        <div className="an-over">
          <div className="an-portrait an-marks">
            <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
            <ParticlePortrait label="Particle illustration of a footballer (not a likeness of this player)" />
            <span className="an-fig an-portrait__lab">{`Fig. 01 · Player, illustration`}</span>
            <div className="an-portrait__foot"><span className="an-mono">Not a likeness</span><span className="an-mono">{r.player.jersey != null ? `No. ${r.player.jersey}` : ""}</span></div>
          </div>

          <div className="an-ident">
            <div style={{ display: "grid", gap: 10 }}>
              <span className="an-fig">Player overview</span>
              <h1 className="an-display an-ident__name" style={{ fontSize: "clamp(52px, 7.2vw, 132px)" }}>
                <span>{who}</span>
              </h1>
            </div>
            <p className="an-lead" style={{ maxWidth: "46ch" }}>{r.report.summary}</p>
            <dl className="an-dl">
              <Field k="Jersey" v={r.player.jersey != null ? `No. ${r.player.jersey}` : null} src={r.sample ? "Sample" : "Provided"} />
              <Field k="Team" v={r.player.team} src={r.sample ? "Sample" : "Provided"} />
              <Field k="Age group" v={r.player.ageGroup} src={r.sample ? "Sample" : "Provided"} />
              <Field k="Primary position" v={r.player.primary ? posName(r.player.primary) : null} src={r.sample ? "Sample" : r.player.position ? "Provided" : "Assumed"} />
              <Field k="Secondary" v={r.player.secondary ? posName(r.player.secondary) : null} src={demo ? "Simulated" : "Inferred"} none={live ? "Not available" : undefined} />
              <Field k="Footage" v={r.mode === "match" ? `Full match${r.coverage.minutesPlayed ? ` · ${r.coverage.minutesPlayed}′` : ""}` : `Highlights · ${fmtTime(r.coverage.videoDurationSec)}`} src={r.sample ? "Sample" : "Provided"} />
            </dl>
          </div>

          <RatingDial rating={r.rating} figure="Fig. 02 · Scoutra Rating" />
        </div>

        {live ? <RealKeyNumbers r={r} /> : <KeyNumbers r={r} />}

        <div className="an-two" style={{ marginTop: 40 }}>
          <Radar attrs={r.attributes} figure={fig(3, "Attributes")} />
          {live ? (
            <div style={{ display: "grid", gap: 20, alignContent: "start" }}>
              <span className="an-fig">What the current model can do</span>
              <p className="an-h2" style={{ maxWidth: "26ch" }}>{r.report.profile}</p>
              <CapabilityList caps={r.capabilities ?? []} />
              <div className="an-actions an-noprint">
                <button type="button" className="an-pill" onClick={() => go("video")}>Watch the detections</button>
                <button type="button" className="an-pill" onClick={() => go("report")}>Read the report</button>
              </div>
            </div>
          ) : (
          <div style={{ display: "grid", gap: 24, alignContent: "start" }}>
            <span className="an-fig">Scouting summary</span>
            <p className="an-h2" style={{ maxWidth: "26ch" }}>{r.report.profile}</p>
            <div className="an-two an-two--even" style={{ gap: 24 }}>
              <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
                <span className="an-mono">Key strengths</span>
                {r.report.strengths.map((s) => <p key={s.title} className="an-body"><b style={{ fontWeight: 500 }}>{s.title}.</b> {s.body}</p>)}
              </div>
              <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
                <span className="an-mono">Development areas</span>
                {r.report.development.map((s) => <p key={s.title} className="an-body"><b style={{ fontWeight: 500 }}>{s.title}.</b> {s.body}</p>)}
              </div>
            </div>
            <div className="an-actions an-noprint">
              <button type="button" className="an-pill" onClick={() => go("report")}>Read the scouting report</button>
              <button type="button" className="an-pill" onClick={() => go("video")}>Review the events</button>
            </div>
          </div>
          )}
        </div>
        <Coverage r={r} job={job} />
      </section>

      {/* ---------- 02 performance ---------- */}
      <section className={`an-panel${tab !== "performance" ? " is-off" : ""}`} role="tabpanel" id="panel-performance" aria-labelledby="tab-performance" aria-hidden={tab !== "performance"}>
        <div className="an-section">
          <div className="an-section__head">
            <h2 className="an-h1">Performance.</h2>
            <span className="an-mono">{live ? "Player statistics need a tracked player" : <>{r.mode === "highlights" ? "Counts within the uploaded clips" : `Over ${r.coverage.minutesPlayed ?? "–"} minutes`} · {r.events.filter(counts).length} counted events</>}</span>
          </div>
          {live && <p className="an-body">The current model detects the ball, not players, so no player action is counted yet. Each statistic below stays empty instead of showing zero.</p>}
          {!live && r.mode === "highlights" && <p className="an-body">Highlights show chosen moments. Totals that need the whole match are marked “not available” instead of being counted as zero.</p>}
          <MetricTable metrics={r.metrics} />
        </div>
      </section>

      {/* ---------- 03 passing ---------- */}
      <section className={`an-panel${tab !== "passing" ? " is-off" : ""}`} role="tabpanel" id="panel-passing" aria-labelledby="tab-passing" aria-hidden={tab !== "passing"}>
        <div className="an-section">
          <div className="an-section__head">
            <h2 className="an-h1">Passing.</h2>
            {!live && <PassSummary m={r.metrics} />}
          </div>
          {live ? <Unavailable figure={fig(4, "Pass map")} title="Pass detection is not available in the current model." reason="Passes need player tracks, release and reception detection, and attribution to the sender and receiver. The supplied files contain the ball model only." />
            : <PassMap r={r} figure={fig(4, "Pass map")} onSelect={openEvent} />}
        </div>
        <div className="an-section">
          <div className="an-two">
            <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
              <h3 className="an-h2">Who the player combines with.</h3>
              <p className="an-body">{live ? "This needs every pass attributed to a tracked sender and receiver. It will appear here once the pipeline has player tracking and pass detection." : "Average positions of the team, and how often each pair of players exchanged completed passes. The selected player’s lines come from their own counted passes and receptions."}</p>
            </div>
            {live ? <Unavailable figure={fig(5, "Passing network")} title="No passing network yet." reason="It is built from attributed passes between tracked players, which the current model does not produce." />
              : <PassNetwork r={r} figure={fig(5, "Passing network")} />}
          </div>
        </div>
      </section>

      {/* ---------- 04 movement ---------- */}
      <section className={`an-panel${tab !== "movement" ? " is-off" : ""}`} role="tabpanel" id="panel-movement" aria-labelledby="tab-movement" aria-hidden={tab !== "movement"}>
        <div className="an-section">
          <div className="an-section__head"><h2 className="an-h1">Movement.</h2><span className="an-mono">{live ? `${r.ball!.stats.framesWithBall} ball detections · image coordinates` : `${r.spatial.positions.length.toLocaleString("en-US")} tracked positions · pitch coordinates`}</span></div>
          {live ? (
            <div className="an-two">
              <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
                <h3 className="an-h2">Where the ball went, in the camera’s picture.</h3>
                <p className="an-body">Real detections from your video. Without pitch calibration the positions stay in image pixels: they show the camera view, not distances on the pitch. A player heatmap needs player tracking, which the current model does not do.</p>
              </div>
              <BallImageMap ball={r.ball!} figure="Fig. 06 · Ball positions, real detections" onSeek={openAt} />
            </div>
          ) : (
          <div className="an-two an-two--even">
            <Heatmap r={r} figure={fig(6, "Heatmap")} />
            <MovementMap r={r} figure={fig(7, "Movement")} />
          </div>
          )}
        </div>
        <div className="an-section">
          <div className="an-two">
            <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
              <h3 className="an-h2">Shots.</h3>
              <p className="an-body">{live ? "Shot detection is not part of the current model." : (metric(r.metrics, "shots")?.value ?? 0) === 0 ? "No shots in this footage." : `${metric(r.metrics, "shots_on_target")?.value} of ${metric(r.metrics, "shots")?.value} on target. Select a shot to replay it.`}</p>
              {demo && <p className="an-hint">Positions are simulated. Real positions need pitch calibration, which the service reports when it has it.</p>}
            </div>
            {live ? <Unavailable figure={fig(8, "Shot map")} title="Not available in the current model." reason="Shots need player tracking and a shot detector with its own validated examples." />
              : <ShotMap r={r} figure={fig(8, "Shot map")} onSelect={openEvent} />}
          </div>
        </div>
      </section>

      {/* ---------- 05 video ---------- */}
      <section className={`an-panel${tab !== "video" ? " is-off" : ""}`} role="tabpanel" id="panel-video" aria-labelledby="tab-video" aria-hidden={tab !== "video"} data-print="false">
        {live ? <LiveVideoTab r={r} job={job} seek={seek} onSeek={(t) => setSeek({ t, key: `${t}-${Date.now()}` })} /> : <VideoTab r={r} job={job} sel={sel} setSel={setSel} fig={fig} />}
      </section>

      {/* ---------- 06 written report ---------- */}
      <section className={`an-panel${tab !== "report" ? " is-off" : ""}`} role="tabpanel" id="panel-report" aria-labelledby="tab-report" aria-hidden={tab !== "report"}>
        {live ? <LiveWrittenReport r={r} who={who} openAt={openAt} /> : <WrittenReport r={r} who={who} openEvent={openEvent} />}
      </section>
    </div>
  );
}

function Field({ k, v, src, none = "Not provided" }: { k: string; v: string | null; src: string; none?: string }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{v ?? <span className="an-muted">{none}</span>}{v && <span className="an-src">{src}</span>}</dd>
    </div>
  );
}

function KeyNumbers({ r }: { r: AnalysisResult }) {
  const m = (k: string) => metric(r.metrics, k);
  const acc = m("pass_accuracy");
  const cells: { label: string; node: React.ReactNode; sub?: string }[] = [
    { label: "Passes completed", node: <><CountUp value={m("passes_completed")?.value ?? 0} /><sub>/{m("passes")?.value}</sub></> },
    { label: "Pass accuracy", node: acc?.value != null ? <><CountUp value={acc.value} /><sub>%</sub></> : "–", sub: acc?.value != null ? `${acc.numerator} of ${acc.denominator}` : acc?.reason },
    { label: "Key passes", node: <CountUp value={m("key_passes")?.value ?? 0} />, sub: `${m("assists")?.value ?? 0} assist${m("assists")?.value === 1 ? "" : "s"}` },
    { label: "Progressive passes", node: <CountUp value={m("progressive_passes")?.value ?? 0} /> },
    r.mode === "match"
      ? { label: "Duels won", node: <><CountUp value={m("duels")?.value ?? 0} /><sub>/{m("duels")?.denominator}</sub></> }
      : { label: "Successful dribbles", node: <><CountUp value={m("dribbles")?.value ?? 0} /><sub>/{m("dribbles")?.denominator}</sub></> },
    { label: "Shots on target", node: <><CountUp value={m("shots_on_target")?.value ?? 0} /><sub>/{m("shots")?.value}</sub></> },
  ];
  return (
    <div className="an-keys" aria-label="Key numbers">
      {cells.map((c) => (
        <div key={c.label}>
          <span className="an-mono">{c.label}</span>
          <div><b className="an-num">{c.node}</b>{c.sub && <div className="an-hint" style={{ marginTop: 8 }}>{c.sub}</div>}</div>
        </div>
      ))}
    </div>
  );
}

const GROUPS: { g: MetricGroup; label: string }[] = [
  { g: "possession", label: "In possession" }, { g: "attacking", label: "Chance creation and shooting" }, { g: "defending", label: "Out of possession" }, { g: "involvement", label: "Involvement" },
];
function MetricTable({ metrics }: { metrics: Metric[] }) {
  const groups = GROUPS.map((x) => ({ ...x, items: metrics.filter((m) => m.group === x.g) })).filter((x) => x.items.length);
  // three columns: the last two small groups share a column
  const cols = [groups[0], groups[1], { label: "", items: [], subs: groups.slice(2) }];
  return (
    <div className="an-mtable">
      {cols.map((c, i) => (
        <div key={i} style={{ display: "grid", gap: 28, alignContent: "start" }}>
          {("subs" in c ? c.subs : [c]).filter(Boolean).map((g) => g && (
            <div key={g.label} className="an-mgroup">
              <h3>{g.label}</h3>
              {g.items.map((m) => (
                <div key={m.key} className={`an-mrow${m.value == null ? " is-null" : ""}`}>
                  <span className="an-mrow__l">{m.label}</span>
                  <span className="an-mrow__v an-num">
                    {m.value == null ? "Not available" : m.unit === "pct" ? <>{m.value.toFixed(1)}<small>%</small></> : <>{m.value}{m.denominator != null && <small>/ {m.denominator}</small>}</>}
                  </span>
                  <span className="an-mrow__d">{m.value == null ? m.reason : m.definition}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PassSummary({ m }: { m: Metric[] }) {
  const v = (k: string) => metric(m, k);
  return (
    <span className="an-mono">
      {v("passes_completed")?.value}/{v("passes")?.value} completed · {v("pass_accuracy")?.value != null ? `${v("pass_accuracy")!.value!.toFixed(1)}%` : "n/a"} · {v("progressive_passes")?.value} progressive · {v("key_passes")?.value} key
    </span>
  );
}

function Coverage({ r, job }: { r: AnalysisResult; job: AnalysisJob }) {
  const statuses = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of r.events) c[e.status] = (c[e.status] ?? 0) + 1;
    return c;
  }, [r]);
  return (
    <div className="an-section" style={{ marginTop: 40 }}>
      <div className="an-section__head"><h2 className="an-h2">Source, coverage and data quality.</h2><span className="an-mono">{r.provenance.generatedBy} · contract {r.provenance.contractVersion}</span></div>
      <dl className="an-dl" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
        <Field k="Video" v={r.video ? `${r.video.fileName} · ${fmtBytes(r.video.sizeBytes)}` : r.sample ? "None (sample)" : null} src="File" />
        <Field k="Duration" v={fmtTime(r.coverage.videoDurationSec)} src={r.sample ? "Sample" : "File"} />
        <Field k="Player visible" v={r.coverage.observedSec != null ? `${fmtTime(r.coverage.observedSec)}${r.coverage.videoDurationSec ? ` · ${Math.round((r.coverage.observedSec / r.coverage.videoDurationSec) * 100)}%` : ""}` : null} src={r.provenance.provider === "demo" ? "Simulated" : "Observed"} none="Not available" />
        {r.ball ? <Field k="Ball detected" v={`${r.ball.stats.framesWithBall} of ${r.ball.stats.sampledFrames} frames`} src="Model" />
          : <Field k="Events" v={`${statuses.accepted ?? 0} accepted · ${statuses.verified ?? 0} verified · ${statuses.uncertain ?? 0} uncertain`} src={r.provenance.provider === "demo" ? "Simulated" : "Observed"} />}
      </dl>
      <ul className="an-body" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6, maxWidth: "80ch" }}>
        {r.coverage.notes.map((n) => <li key={n}>{n}</li>)}
        {!r.ball && <li>Only accepted and verified events count. Uncertain candidates are listed in the event log but left out of every figure.</li>}
        {!r.ball && <li>Track IDs are labels the system gives a person within a stretch of video. They are not shirt numbers and not identities.</li>}
      </ul>
      <span className="an-mono an-muted">Job {job.id} · created {new Date(job.createdAt).toLocaleString("en-GB")}</span>
    </div>
  );
}

function VideoTab({ r, job, sel, setSel, fig }: { r: AnalysisResult; job: AnalysisJob; sel: MatchEvent | null; setSel: (e: MatchEvent) => void; fig: (n: number, s: string) => string }) {
  const [video, setVideo] = useState(() => videoStore.get(job.id));
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const events = r.events, duration = r.coverage.videoDurationSec ?? Math.max(...events.map((e) => e.t), 60);
  const listed = events.filter((e) => e.type !== "reception");
  const reattach = async (f?: File) => {
    if (!f) return; setErr(null);
    try {
      const { url, meta } = await probeVideo(f);
      if (r.video && (meta.fileName !== r.video.fileName || meta.sizeBytes !== r.video.sizeBytes)) { URL.revokeObjectURL(url); setErr(`That's a different file. This report was made for “${r.video.fileName}”.`); return; }
      videoStore.set(job.id, f, url, meta); setVideo(videoStore.get(job.id));
    } catch (e) { setErr(e instanceof Error ? e.message : "This file could not be read."); }
  };
  return (
    <>
      <div className="an-section">
        <div className="an-section__head"><h2 className="an-h1">Video review.</h2><span className="an-mono">{listed.length} events · times in source-video seconds</span></div>
        {r.sample ? (
          <p className="an-disclose"><strong>No footage</strong><span>The sample analysis has no video. Each event can be replayed as an illustration drawn from the sample data.</span></p>
        ) : video ? (
          <div className="an-two">
            <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <span className="an-fig">Fig. 09 · Your footage</span>
              <p className="an-body">Your video, played from this device.</p>
              {r.provenance.provider === "demo" && <p className="an-disclose"><strong>Not linked</strong><span>In this version the events are generated, not detected in this video, so they are not placed on its timeline. With the analysis service connected, each event will jump to its moment here.</span></p>}
            </div>
            <VideoPlayer src={video.url} label={`Uploaded footage: ${video.meta.fileName}`}
              seek={sel?.evidence?.kind === "source_timestamp" && sel.evidence.startSec != null ? { t: sel.evidence.startSec, key: sel.id } : null}
              markers={events.filter((e) => e.evidence?.kind === "source_timestamp" && e.evidence.startSec != null && e.type !== "reception").map((e) => ({ t: e.evidence!.startSec!, id: e.id, label: describe(e) }))} />
          </div>
        ) : (
          <div className="an-disclose" style={{ display: "grid", gap: 10 }}>
            <strong>Video not loaded</strong>
            <span>The browser releases local videos when the page reloads. Choose “{r.video?.fileName}” again to watch it here.</span>
            <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => reattach(e.target.files?.[0])} />
            <span><button type="button" className="an-pill" onClick={() => input.current?.click()}>Choose the video again</button></span>
            {err && <span role="alert">{err}</span>}
          </div>
        )}
      </div>
      <div className="an-section">
        <EventTimeline events={events} duration={duration} selected={sel?.id ?? null} onSelect={setSel} figure={fig(10, "Event timeline")} />
      </div>
      <div className="an-section">
        <div className="an-two">
          <EventReplay e={sel} figure={fig(11, "Event replay, illustration")} />
          <div className="an-figure">
            <div className="an-figure__top"><span className="an-fig">Event log</span><span className="an-mono">Time · action · status</span></div>
            <ol className="an-evlist">
              {listed.map((e) => (
                <li key={e.id}>
                  <button type="button" aria-current={sel?.id === e.id} onClick={() => setSel(e)}>
                    <span className="an-mono an-num">{fmtTime(e.t)}</span>
                    <span>{describe(e)}</span>
                    <span className="an-mono an-hide-s">{e.trackId}</span>
                    <span className="an-tag">{STATUS_LABEL[e.status]}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}

function WrittenReport({ r, who, openEvent }: { r: AnalysisResult; who: string; openEvent: (e: MatchEvent) => void }) {
  const rep = r.report, byId = (id: string) => r.events.find((e) => e.id === id);
  const Ev = ({ ids }: { ids: string[] }) => ids.length ? (
    <p style={{ marginTop: 10 }} className="an-noprint">
      <span className="an-mono" style={{ marginRight: 10 }}>Evidence</span>
      {ids.map((id) => { const e = byId(id); return e ? <button key={id} type="button" className="an-ev" onClick={() => openEvent(e)}>{fmtTime(e.t)} {id}</button> : null; })}
    </p>
  ) : null;
  const sections = [
    { title: "Overall profile", body: rep.profile, evidence: [] as string[] },
    ...rep.strengths.map((s) => ({ ...s, title: `Strength: ${s.title}` })),
    ...rep.development.map((s) => ({ ...s, title: `To develop: ${s.title}` })),
    rep.technical, rep.tactical, rep.inPossession, rep.outOfPossession,
  ];
  const key = r.events.filter((e) => counts(e) && (e.tags.includes("key_pass") || e.type === "shot" || e.tags.includes("assist")));
  return (
    <div className="an-report">
      <div style={{ display: "grid", gap: 20, alignContent: "start" }}>
        <span className="an-fig">Scouting report</span>
        <h2 className="an-h1">{who}.</h2>
        <p className="an-lead">{rep.summary}</p>
        <div className="an-actions an-noprint">
          <button type="button" className="an-pill an-pill--solid" onClick={() => window.print()}>Export PDF</button>
          <Link className="an-pill" href="/analysis">Start a new analysis</Link>
        </div>
        <p className="an-hint">Export opens your browser’s print dialog: choose “Save as PDF”. The PDF includes every section except the video.</p>
      </div>
      <div className="an-report__body">
        {sections.map((s) => (
          <div className="an-rsec" key={s.title}>
            <h3>{s.title}</h3>
            <div><p className="an-body">{s.body}</p><Ev ids={s.evidence} /></div>
          </div>
        ))}
        <div className="an-rsec">
          <h3>Recommended development focus</h3>
          <ol className="an-body" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>{rep.focus.map((f) => <li key={f}>{f}</li>)}</ol>
        </div>
        <div className="an-rsec">
          <h3>Key moments</h3>
          <ol className="an-body" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 4 }}>
            {key.map((e) => <li key={e.id} className="an-num"><span className="an-mono" style={{ display: "inline-block", width: 64 }}>{fmtTime(e.t)}</span>{describe(e)} <span className="an-mono an-muted">{e.id}</span></li>)}
          </ol>
        </div>
        <div className="an-rsec">
          <h3>Method and limitations</h3>
          <div style={{ display: "grid", gap: 10 }}>
            <p className="an-body">{r.rating.method}</p>
            <p className="an-body">Attributes are computed from the counted events with a documented illustrative formula; they are a product illustration, not a validated scouting grade.</p>
            {r.provenance.provider === "demo" && <p className="an-body"><b style={{ fontWeight: 500 }}>Simulated data.</b> {r.provenance.disclaimer}</p>}
            <p className="an-mono an-muted">{r.provenance.generatedBy} · profile {r.provenance.profile ?? "–"} · pipeline {r.provenance.pipelineVersion ?? "not connected"} · contract {r.provenance.contractVersion}</p>
          </div>
        </div>
      </div>
    </div>
  );
}


/* ---------- real analysis: video with the model's own detections, and the factual report ---------- */
function LiveVideoTab({ r, job, seek, onSeek }: { r: AnalysisResult; job: AnalysisJob; seek: { t: number; key: string } | null; onSeek: (t: number) => void }) {
  const local = videoStore.get(job.id);
  const src = local?.url ?? getLiveProvider()?.videoUrl(job.id) ?? null;     // after a reload, streamed back from the service (owner only)
  const [now, setNow] = useState(0);
  const ball = r.ball!, duration = r.coverage.videoDurationSec ?? (ball.frames.at(-1)?.t ?? 0);
  return (
    <>
      <div className="an-section">
        <div className="an-section__head"><h2 className="an-h1">Video evidence.</h2><span className="an-mono">{ball.model.name} · {ball.model.checkpoint} · {ball.sampleFps} fps · threshold {ball.threshold}</span></div>
        <div className="an-two">
          <div style={{ display: "grid", gap: 12, alignContent: "start" }}>
            <span className="an-fig">Fig. 09 · Your footage, real detections</span>
            <p className="an-body">Boxes are the model’s own detections on your video, drawn at the moment they were sampled. Between samples nothing is drawn, so a box never lingers after the ball has moved.</p>
            <p className="an-hint">Switch to “Raw footage” to watch without boxes. Selecting a moment below jumps the video to it.</p>
          </div>
          {src ? <VideoPlayer src={src} label={`Uploaded footage: ${r.video?.fileName ?? "video"}`} ball={ball} seek={seek} onTime={setNow} />
            : <p className="an-disclose"><strong>Video unavailable</strong><span>The video can be streamed back only in the browser that uploaded it.</span></p>}
        </div>
      </div>
      <div className="an-section"><BallTimeline ball={ball} duration={duration} figure="Fig. 10 · Ball detections over time" onSeek={onSeek} /></div>
      <div className="an-section">
        <div className="an-two">
          <BallImageMap ball={ball} figure="Fig. 11 · Ball positions" onSeek={onSeek} />
          <SegmentLog ball={ball} onSeek={onSeek} current={now} />
        </div>
      </div>
    </>
  );
}

function LiveWrittenReport({ r, who, openAt }: { r: AnalysisResult; who: string; openAt: (t: number) => void }) {
  const b = r.ball!, s = b.stats, p = r.provenance.processing ?? {};
  const top = [...b.segments].filter((x) => x.points.length >= 3).sort((a, c) => (c.end - c.start) - (a.end - a.start)).slice(0, 6).sort((a, c) => a.start - c.start);
  const available = (r.capabilities ?? []).filter((c) => c.status !== "unavailable"), missing = (r.capabilities ?? []).filter((c) => c.status === "unavailable");
  return (
    <div className="an-report">
      <div style={{ display: "grid", gap: 20, alignContent: "start" }}>
        <span className="an-fig">Analysis report</span>
        <h2 className="an-h1">{who}.</h2>
        <p className="an-lead">{r.report.summary}</p>
        <div className="an-actions an-noprint">
          <button type="button" className="an-pill an-pill--solid" onClick={() => window.print()}>Export PDF</button>
          <Link className="an-pill" href="/analysis">Start a new analysis</Link>
        </div>
        <p className="an-hint">Export opens your browser’s print dialog: choose “Save as PDF”. The PDF includes every section except the video.</p>
      </div>
      <div className="an-report__body">
        <div className="an-rsec"><h3>What was analysed</h3><p className="an-body">{r.video?.fileName} · {fmtTime(r.coverage.videoDurationSec)} · {r.video?.width}×{r.video?.height} · {r.mode === "highlights" ? "highlights" : "match recording"}. {s.sampledFrames} frames sampled at {b.sampleFps} per second of video, timestamps taken from the video’s own presentation times.</p></div>
        <div className="an-rsec"><h3>Ball detection</h3><p className="an-body">The ball was detected in {s.framesWithBall} of {s.sampledFrames} analysed frames ({s.sampledFrames ? Math.round((s.framesWithBall / s.sampledFrames) * 100) : 0}%), for about {s.visibleSec.toFixed(1)} s of the video, with a mean confidence of {s.meanConfidence?.toFixed(2) ?? "–"} (threshold {b.threshold}). A frame without a detection means the model did not find the ball there, not that the ball was out of play.</p></div>
        <div className="an-rsec"><h3>Ball trajectory</h3><div><p className="an-body">{s.segments} segments where the ball was followed for at least three consecutive samples{s.longestSegmentSec != null ? `; the longest lasts ${s.longestSegmentSec.toFixed(1)} s` : ""}. Linking is experimental: it does not detect camera cuts or replays.</p>
          {top.length > 0 && <p style={{ marginTop: 10 }} className="an-noprint"><span className="an-mono" style={{ marginRight: 10 }}>Watch</span>{top.map((x) => <button key={x.id} type="button" className="an-ev" onClick={() => openAt(x.start)}>{fmtTime(x.start)} {x.id}</button>)}</p>}</div></div>
        <div className="an-rsec"><h3>Player-level analysis</h3><p className="an-body">Not available in the current model. The details at the top are the ones entered with the upload; the model does not identify or track the player, so no statistics, attributes or rating are given for them.</p></div>
        <div className="an-rsec"><h3>Capabilities</h3><div style={{ display: "grid", gap: 8 }}>
          <p className="an-body"><b style={{ fontWeight: 500 }}>Working:</b> {available.map((c) => c.label + (c.status === "experimental" ? " (experimental)" : "")).join(", ")}.</p>
          <p className="an-body"><b style={{ fontWeight: 500 }}>Not available yet:</b> {missing.map((c) => c.label.toLowerCase()).join(", ")}.</p></div></div>
        <div className="an-rsec"><h3>Key moments</h3>
          <ol className="an-body" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 4 }}>
            {top.map((x) => <li key={x.id} className="an-num"><span className="an-mono" style={{ display: "inline-block", width: 64 }}>{fmtTime(x.start)}</span>Ball followed for {(x.end - x.start + 1 / b.sampleFps).toFixed(1)} s <span className="an-mono an-muted">{x.id}</span></li>)}
          </ol></div>
        <div className="an-rsec"><h3>Method and limitations</h3><div style={{ display: "grid", gap: 10 }}>
          <p className="an-body">{b.model.name} ({b.model.framework}) fine-tuned by the Scoutra team on football footage (checkpoint {b.model.checkpoint}, one class: ball), run at its native {b.model.resolution}×{b.model.resolution} input with the library’s own preprocessing and postprocessing.</p>
          <p className="an-body">Processed on {String(p.device ?? b.model.device).toUpperCase()} in {p.totalSec ?? "–"} s ({p.msPerFrame ?? "–"} ms per analysed frame). Positions are image pixels, not pitch coordinates. No accuracy figure is claimed: the model has not been evaluated on labelled footage here.</p>
          <p className="an-mono an-muted">{r.provenance.generatedBy} · {r.provenance.pipelineVersion} · contract {r.provenance.contractVersion} · {new Date(r.provenance.generatedAt).toLocaleString("en-GB")}</p>
        </div></div>
      </div>
    </div>
  );
}
