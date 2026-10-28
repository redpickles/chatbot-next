import type { Metadata } from "next";
import "./globals.css";
import { Share_Tech_Mono } from "next/font/google";

// Logo font for the top-bar wordmark (Latin subset only; single 400 weight).
const shareTechMono = Share_Tech_Mono({ weight: "400", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Chatbot Next",
  description: "A chat UI for your local LLM",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
