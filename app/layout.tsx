import type { Metadata } from "next";
import "./globals.css";
import { Share_Tech_Mono } from "next/font/google";

// Logo font for the top-bar wordmark (Latin subset only; single 400 weight).
const shareTechMono = Share_Tech_Mono({ weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Chatbot Next",
  description: "A chat UI for your local LLM",
};

/* KaTeX's stylesheet for math rendering (components/Markdown renders $…$ and
   $$…$$ with it). It is vendored under the repo-root public/katex — the static
   folder this dev server serves at "/", so the app renders math with no CDN —
   and its 20 woff2 fonts sit beside it, reached as /katex/fonts/ by the url()
   inside that stylesheet. The stylesheet is linked (not in Tailwind's @import
   chain) on purpose: @font-face src urls are relative to the CSS file, and the
   chain's base path differs, which sent the browser hunting for the fonts at
   /fonts/* and 404ing them. Linked at the root, the urls resolve correctly. */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/katex/katex.min.css" />
      </head>
      <body>{children}</body>
    </html>
  )
}
