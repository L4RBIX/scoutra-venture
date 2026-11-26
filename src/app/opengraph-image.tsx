import { ImageResponse } from "next/og";

export const alt = "Scoutra AI — every player, every action. Player-level football analysis from a single camera.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// the social card: the hero's two-tone language, white on Scoutra blue
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#1f3cff", color: "#fff", padding: "48px 56px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26 }}>
          <span>Scoutra AI</span>
          <span>Player-level football analysis</span>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 128, lineHeight: 0.88, letterSpacing: "-0.055em", fontWeight: 600 }}>
            <span>Every player.</span>
            <span>Every action.</span>
          </div>
          <div style={{ display: "flex", width: 150, height: 150, borderRadius: 999, border: "10px solid #fff", alignItems: "center", justifyContent: "center", marginBottom: 12 }}>
            <div style={{ width: 30, height: 30, borderRadius: 999, background: "#fff" }} />
          </div>
        </div>
      </div>
    ),
    size,
  );
}
