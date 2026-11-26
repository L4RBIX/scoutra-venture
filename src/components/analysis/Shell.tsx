"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

/** the landing page's header, in DOM: "Scoutra AI / <mode>" · "<center>" · "Back to the story"
 *  mode — sample: generated sample data (with an explanation) · real: real inference · workspace: the upload screen */
export function AnalysisHeader({ onBlue = false, center = "Analysis workspace", mode = "workspace" }: { onBlue?: boolean; center?: string; mode?: "sample" | "real" | "workspace" }) {
  const [open, setOpen] = useState(false);
  const pop = useId(), ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <header className={`an-head${onBlue ? " on-blue" : ""}`}>
      <div>
        <Link href="/analysis">Scoutra AI</Link>
        <span aria-hidden="true">{"  /  "}</span>
        {mode === "real" ? <span>Real analysis</span> : mode === "workspace" ? <span>Workspace</span> : (
          <span ref={ref} style={{ position: "relative" }}>
            <button type="button" className="an-demo" aria-expanded={open} aria-controls={pop} onClick={() => setOpen((v) => !v)}>Sample data</button>
            {open && (
              <span id={pop} role="note" className="an-demo__pop">
                These results are simulated: generated sample data that shows what the report is designed to deliver. They do
                not come from the analysis model and no video was analysed.
              </span>
            )}
          </span>
        )}
      </div>
      <div className="an-head__c">{center}</div>
      <div className="an-head__r"><Link href="/">Back to the story</Link></div>
    </header>
  );
}

/** the ink drains off the screen when the workspace opens (the landing page flooded it on the way in) */
export function InkIn() {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 900); return () => clearTimeout(t); }, []);
  return on ? <div className="an-ink" aria-hidden="true" /> : null;
}
