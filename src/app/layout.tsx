import type { Metadata } from "next";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Muaz AI OS — Productivity, Voice & MCP Task Operating System",
  description:
    "Full-stack AI Productivity & Task OS with OpenRouter, Groq Whisper, Google Gemini, Better Auth, and a 17-tool Remote MCP Server.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#07080d] font-sans text-zinc-100 antialiased selection:bg-blue-500/30">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
