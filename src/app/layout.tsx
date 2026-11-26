import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  // set NEXT_PUBLIC_SITE_URL when deploying so social previews point at the real domain
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Scoutra AI",
  description: "Player-level football analysis from a single camera.",
};

export const viewport: Viewport = {
  themeColor: "#1f3cff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
