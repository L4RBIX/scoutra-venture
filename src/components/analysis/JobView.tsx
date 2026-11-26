"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getDemoProvider, getLiveProvider, providerForJob } from "@/lib/analysis/provider";
import { videoStore } from "@/lib/analysis/video";
import { MockAnalysisProvider } from "@/lib/analysis/mock/MockAnalysisProvider";
import { ACTIVE_STAGES, type AnalysisJob, type AnalysisResult } from "@/lib/analysis/types";
import { fmtTime } from "@/lib/analysis/video";
import { ProcessingViz } from "./ProcessingViz";
import { Report } from "./Report";
import { AnalysisHeader } from "./Shell";

type View = { s: "loading" } | { s: "missing" } | { s: "job"; job: AnalysisJob } | { s: "result"; job: AnalysisJob; result: AnalysisResult } | { s: "error"; message: string };

export function JobView({ id }: { id: string }) {
  const provider = providerForJob(id);
  const router = useRouter();
  const [view, setView] = useState<View>({ s: "loading" });
  const [reveal, setReveal] = useState(false);

  useEffect(() => {
    let alive = true;
    let unwatch = () => {};
    provider.getJob(id).then((job) => {
      if (!alive) return;
      if (!job) { setView({ s: "missing" }); return; }
      const settle = (j: AnalysisJob) => {
        if (j.status.stage === "completed") {
          provider.getResult(j.id).then((result) => { if (alive) { setView({ s: "result", job: j, result }); setReveal(true); } })
            .catch((e: unknown) => alive && setView({ s: "error", message: e instanceof Error ? e.message : "The report could not be loaded." }));
        } else setView({ s: "job", job: j });
      };
      if (job.status.stage === "completed") settle(job);
      else unwatch = provider.watchJob(id, settle);
    }).catch((e: unknown) => alive && setView({ s: "error", message: e instanceof Error ? e.message : "The analysis could not be loaded." }));
    return () => { alive = false; unwatch(); };
  }, [id, provider]);

  useEffect(() => { if (!reveal) return; const t = setTimeout(() => setReveal(false), 900); return () => clearTimeout(t); }, [reveal]);

  if (view.s === "loading") return <><AnalysisHeader mode={provider.kind === "live" ? "real" : "sample"} /><main className="an-panel" aria-busy="true"><p className="an-mono">Loading the analysis…</p></main></>;
  if (view.s === "missing" || view.s === "error") return (
    <>
      <AnalysisHeader />
      <main className="an-panel" style={{ display: "grid", gap: 24, maxWidth: 760 }}>
        <span className="an-fig">{view.s === "missing" ? "Not found" : "Something went wrong"}</span>
        <h1 className="an-h1">{view.s === "missing" ? "This analysis isn't on this device." : "The analysis could not be opened."}</h1>
        <p className="an-body">{view.s === "missing" ? (provider.kind === "live" ? "Real analyses can be opened only in the browser that uploaded the video, and are deleted after the retention period." : getLiveProvider() || id.startsWith("a-") || id === "sample" ? "Analyses are kept in this browser only. Start a new one, or open the sample report." : "This analysis was made by the analysis service, which this site is not connected to right now.") : view.message}</p>
        <div className="an-actions">
          <Link className="an-pill an-pill--solid" href="/analysis">Start a new analysis</Link>
          {<button type="button" className="an-pill" onClick={async () => { const demo = getDemoProvider(); await demo.createJob({ mode: "match", sample: true, video: null, player: { name: null, jersey: null, position: null, team: null, ageGroup: null } }); if (id === demo.sampleJobId) location.reload(); else router.push(`/analysis/job/${demo.sampleJobId}`); }}>Open the sample report</button>}
        </div>
      </main>
    </>
  );
  if (view.s === "job") return <Processing job={view.job} />;
  return (
    <>
      <Report job={view.job} result={view.result} />
      {reveal && <div className="an-ink" aria-hidden="true" style={{ animationDuration: "620ms", animationDelay: "0ms" }} />}
    </>
  );
}

function Processing({ job }: { job: AnalysisJob }) {
  const provider = providerForJob(job.id);
  // the stages this pipeline really runs (live jobs send their own list); the demo's six otherwise
  const STAGES = job.stages?.length ? job.stages : ACTIVE_STAGES;
  const st = job.status, idx = STAGES.findIndex((s) => s.stage === (st.stage === "canceled" || st.stage === "failed" ? st.lastStage : st.stage));
  const current = STAGES[idx];
  const footage = provider.kind === "live" ? (videoStore.get(job.id)?.url ?? getLiveProvider()?.videoUrl(job.id) ?? null) : null;
  const canceled = st.stage === "canceled", failed = st.stage === "failed";
  const demo = provider.kind === "demo";
  const v = job.request.video, p = job.request.player;
  const subject = job.request.sample ? "Sample player · No. 8" : [p.name, p.jersey != null ? `No. ${p.jersey}` : null].filter(Boolean).join(" · ") || "Player not named";

  return (
    <div className="an-blue" style={{ minHeight: "100dvh" }}>
      <AnalysisHeader onBlue center={demo ? "Simulated analysis" : "Analysis in progress"} mode={demo ? "sample" : "real"} />
      <main className="an-proc">
        <section className="an-proc__left" aria-live="polite">
          <div style={{ display: "grid", gap: 8 }}>
            <span className="an-fig">{demo ? "Fig. 04 · Simulated analysis workflow" : "Fig. 04 · Analysis"}</span>
            <span className="an-mono">{job.request.sample ? "Sample analysis · simulated data" : `${v?.fileName ?? "Video"} · ${fmtTime(v?.durationSec ?? null)} · ${job.request.mode === "match" ? "Full match" : "Highlights"}`}</span>
            <span className="an-mono">{subject}</span>
          </div>
          <div className="an-proc__stage">
            <h1 className="an-h1">{canceled ? "Analysis canceled." : failed ? "Analysis failed." : st.stage === "queued" ? "Waiting for the analysis worker." : current ? `${current.label}.` : "Finishing."}</h1>
            <p className="an-body" style={{ marginTop: 14, maxWidth: "40ch" }}>
              {canceled ? `Stopped during “${current?.label.toLowerCase() ?? "the analysis"}”. No report was generated. Start again whenever you’re ready.` : failed ? st.error?.message ?? "The service reported an error." : (!demo && st.message) || current?.detail}
            </p>
          </div>
          <div style={{ display: "grid", gap: 18 }}>
            {!canceled && !failed && (
              <div style={{ display: "grid", gap: 8 }}>
                <div className="an-progress" style={{ background: "rgba(255,255,255,.3)" }}>
                  <i style={{ width: st.progress == null ? "30%" : `${st.progress * 100}%`, background: "#fff" }} />
                </div>
                <span className="an-mono">{st.progress == null ? "Working…" : `${Math.round(st.progress * 100)}%${demo ? " · simulated timing" : " · measured from frames processed"}`}</span>
              </div>
            )}
            <ol className="an-steps">
              {STAGES.map((s, i) => (
                <li key={s.stage} className={i > idx ? "is-todo" : ""}>
                  <span className="an-mono">{String(i + 1).padStart(2, "0")}</span>
                  <span>{s.label}</span>
                  <span className="an-mono">{i < idx ? "Done" : i === idx ? (canceled ? "Canceled" : failed ? "Failed" : st.stageProgress == null ? "Working" : `${Math.round(st.stageProgress * 100)}%`) : ""}</span>
                </li>
              ))}
            </ol>
            <div className="an-actions">
              {canceled || failed ? (
                <Link className="an-pill on-blue" href="/analysis">Start a new analysis</Link>
              ) : (
                <>
                  {provider instanceof MockAnalysisProvider && <button type="button" className="an-pill on-blue" onClick={() => provider.skip(job.id)}>Skip to report</button>}
                  <button type="button" className="an-pill on-blue" onClick={() => provider.cancelJob(job.id)}>Cancel</button>
                </>
              )}
            </div>
          </div>
        </section>
        {footage ? (
          <section className="an-proc__canvas an-marks" aria-label="Your footage">
            <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
            <video src={footage} muted loop autoPlay playsInline aria-hidden="true" style={{ position: "absolute", inset: "32px 0", width: "100%", height: "calc(100% - 64px)", objectFit: "contain" }} />
            <div className="an-proc__labels">
              <div><span className="an-fig">Fig. 05 · Your footage</span><span className="an-mono">Being analysed on the server</span></div>
              <div><span className="an-mono">Detections appear in the report when the analysis finishes</span></div>
            </div>
          </section>
        ) : (
        <section className="an-proc__canvas an-marks" aria-label="Illustration of the analysis stages">
          <i className="an-mk tl" /><i className="an-mk tr" /><i className="an-mk bl" /><i className="an-mk br" />
          <ProcessingViz stage={st.stage} stageProgress={st.stageProgress} />
          <div className="an-proc__labels">
            <div><span className="an-fig">Fig. 05 · Concept illustration</span><span className="an-mono">Not your footage</span></div>
            <div><span className="an-mono">Track IDs are system labels, not shirt numbers</span></div>
          </div>
        </section>
        )}
      </main>
    </div>
  );
}
