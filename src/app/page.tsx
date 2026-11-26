import type { Metadata } from "next";
import { Scoutra } from "@/components/sites/scoutra/Scoutra";

export const metadata: Metadata = {
  title: "Scoutra AI — player-level football analysis from a single camera",
  description:
    "Scoutra connects single-camera match footage to individual player actions: it tracks players and the ball, proposes passes, and links each one to the players involved and the exact moment in the video.",
  openGraph: {
    type: "website",
    siteName: "Scoutra AI",
    title: "Scoutra AI — every player, every action",
    description: "Player-level football analysis from a single camera, for youth academies and coaches.",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Scoutra AI — every player, every action",
    description: "Player-level football analysis from a single camera, for youth academies and coaches.",
  },
};

export default function Home() {
  return <Scoutra />;
}
