"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startPreloader } from "./preloader";
import { BRAND, DEMONSTRATED, NEXT_STEPS, PIPELINE, SCENES, STRAPLINE, type StoryScene } from "./content";
import "./scoutra.css";

const BASE = "/sites/scoutra";
/** set NEXT_PUBLIC_SCOUTRA_CONTACT_EMAIL to show a working "Email us about a pilot" button; without it there is none */
const CONTACT = process.env.NEXT_PUBLIC_SCOUTRA_CONTACT_EMAIL ?? "";

function figureText(sc: StoryScene): string | null {
  if (!sc.num) return null;
  const n = sc.num, v = n.to.toLocaleString("en-US", { minimumFractionDigits: n.dec ?? 0, maximumFractionDigits: n.dec ?? 0 });
  return `${n.pre ?? ""}${v}${n.suf === "s" ? " s" : n.suf ?? ""} ${sc.unit ?? ""}`.trim();
}

/** the whole story as plain HTML: the screen-reader version of the canvas, the text version, and the no-WebGL page */
function TextVersion({ onBack }: { onBack: (() => void) | null }) {
  const hero = SCENES[0];
  return (
    <div className="sc-text">
      <div className="sc-text__bar">
        <span>{BRAND}</span>
        <span style={{ display: "flex", gap: 24 }}>
          <a href="/analysis">Analyze video</a>
          {onBack ? <button type="button" onClick={onBack}>Back to the interactive version</button> : <span>{STRAPLINE}</span>}
        </span>
      </div>
      <h1>{hero.title?.join(" ")}</h1>
      <p className="sc-text__lead">{hero.text.replace("Scroll to see", "Read on to see")}</p>
      {SCENES.slice(1).filter((s) => s.kind !== "outro").map((s) => (
        <section key={s.name} aria-labelledby={`sc-${s.name}`}>
          <h2 id={`sc-${s.name}`}><span className="sc-text__minute">{s.minute} {s.kicker}</span>{s.title?.join(" ") ?? s.route}</h2>
          <div>
            {figureText(s) && <p className="sc-text__figure">{figureText(s)}</p>}
            {s.src && <p className="sc-text__fig">{s.src}</p>}
            {s.note && <p><strong>{s.note}</strong></p>}
            <p>{s.text}</p>
            {s.stats && <ul>{s.stats.map(([v, l]) => <li key={l}>{v} {l}</li>)}</ul>}
            {s.list && <ol>{s.list.map((l) => <li key={l}>{l}</li>)}</ol>}
            <p className="sc-text__fig">{s.fig}</p>
          </div>
        </section>
      ))}
      <section aria-labelledby="sc-brief">
        <h2 id="sc-brief"><span className="sc-text__minute">11′ In brief</span>What we demonstrated</h2>
        <div>
          <ul>{DEMONSTRATED.map((d) => <li key={d}>{d}</li>)}</ul>
          <p>The pipeline: {PIPELINE.join(", ").toLowerCase()}.</p>
          <p>Next: {NEXT_STEPS.join("; ").toLowerCase()}.</p>
          <p><a href="/analysis">Try the analysis workspace</a> (simulated results, clearly labelled).</p>
          {CONTACT && <p><a href={`mailto:${CONTACT}?subject=${encodeURIComponent("Scoutra pilot")}`}>Email us about a pilot</a></p>}
        </div>
      </section>
    </div>
  );
}

/** leaving for the workspace: ink floods the screen from where you clicked, then the route changes (the workspace drains it) */
function useFloodTo() {
  const router = useRouter();
  return (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;      // new-tab clicks behave normally
    e.preventDefault();
    router.prefetch(href);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { router.push(href); return; }
    const d = document.createElement("div");
    d.className = "sc-flood"; d.style.setProperty("--fx", `${e.clientX}px`); d.style.setProperty("--fy", `${e.clientY}px`);
    document.body.appendChild(d);
    setTimeout(() => { router.push(href); setTimeout(() => d.remove(), 1500); }, 460);
  };
}

export function Scoutra() {
  const flood = useFloodTo();
  // "text" mode: the plain-HTML page, chosen by the reader (or ?text), or forced when WebGL is unavailable
  const [mode, setMode] = useState<"visual" | "text" | "fallback">("visual");

  useEffect(() => {
    if (new URLSearchParams(location.search).has("text")) { setMode("text"); return; }
    const ctrl = new AbortController();
    startPreloader(ctrl.signal);
    import("./engine").then(({ startScoutra }) => {
      // ?nogl exercises the no-WebGL path (the plain-HTML page) for testing
      if (new URLSearchParams(location.search).has("nogl")) throw new Error("WebGL disabled by ?nogl");
      if (!ctrl.signal.aborted) return startScoutra(ctrl.signal);
    }).catch((err: unknown) => {
      console.error("[scoutra]", err);
      if (!ctrl.signal.aborted) { ctrl.abort(); setMode("fallback"); }   // no WebGL: the story as a plain page
    });
    return () => ctrl.abort();
  }, []);

  const openText = () => { setMode("text"); window.scrollTo(0, 0); };
  const pilot = () => { location.href = `mailto:${CONTACT}?subject=${encodeURIComponent("Scoutra pilot")}`; };

  return (
    <div className={`sc-home${mode === "visual" ? "" : " is-text"}`}>
      <link rel="preload" href={`${BASE}/fonts/inter-tight-latin.woff2`} as="font" type="font/woff2" crossOrigin="" />
      <link rel="preload" href={`${BASE}/fonts/jetbrains-mono-latin.woff2`} as="font" type="font/woff2" crossOrigin="" />

      <button type="button" className="sc-skip" onClick={openText}>Read the text version</button>
      <div id="pre" aria-hidden="true"><canvas id="pre-c" /></div>
      <canvas id="gl" aria-hidden="true" />
      <div id="head" aria-hidden="true">
        <div>{BRAND}</div>
        <div>{STRAPLINE}</div>
        <div><span id="h-obj">Overview</span></div>
      </div>
      <main className="sr" id="sr">
        <TextVersion onBack={mode === "text" ? () => location.reload() : null} />
      </main>
      <button id="sound-btn" aria-pressed="false" aria-label="Ambient sound">Sound off</button>
      <a id="analyze-btn" href="/analysis" onClick={flood("/analysis")}>Analyze video</a>
      {/* engine hooks of an unused scene type (the dose switch); kept hidden so the shared engine finds them */}
      <div id="dose-btns" aria-hidden="true" style={{ visibility: "hidden" }}>
        <button id="btn-bottled" tabIndex={-1}>a</button>
        <button id="btn-tap" tabIndex={-1}>b</button>
      </div>
      <section id="outro" aria-label="Scoutra in brief">
        <h2>Scoutra in brief</h2>
        <div className="cols">
          <div>
            <h3>What we demonstrated</h3>
            <ol>{DEMONSTRATED.map((d) => <li key={d}>{d}</li>)}</ol>
          </div>
          <div>
            <h3>The pipeline</h3>
            <ul>{PIPELINE.map((p) => <li key={p}>{p}</li>)}</ul>
            <h3>Next</h3>
            <ul>{NEXT_STEPS.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
          <div>
            <h3>For academies</h3>
            <p>We are looking for youth football academies and coaches to pilot Scoutra on match footage they already record.</p>
            <div className="acts">
              <button id="btn-demo" type="button" onClick={flood("/analysis")}>Try the sample analysis</button>
              {CONTACT && <button id="btn-pilot" type="button" onClick={pilot}>Email us about a pilot</button>}
              <button id="btn-share">Share this page</button>
              <button id="btn-top">Back to the start ↑</button>
            </div>
          </div>
        </div>
      </section>
      <div id="scroll" />
    </div>
  );
}
