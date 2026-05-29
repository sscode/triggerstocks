import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trigger Stock Research Agent",
  description:
    "A durable AI stock research agent built on Trigger.dev with human approval, parallel subtasks, and resumable synthesis.",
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
