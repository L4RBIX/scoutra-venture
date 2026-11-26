import type { Metadata } from "next";
import { InkIn } from "@/components/analysis/Shell";
import "@/components/analysis/analysis.css";

export const metadata: Metadata = {
  title: "Analysis workspace — Scoutra AI",
  description: "Upload football footage and explore a player-level scouting report. Results are simulated until the analysis service is connected.",
  robots: { index: false, follow: false },
};

export default function AnalysisLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="an-root">
      <a href="#main" className="an-skip">Skip to content</a>
      {children}
      <InkIn />
    </div>
  );
}
