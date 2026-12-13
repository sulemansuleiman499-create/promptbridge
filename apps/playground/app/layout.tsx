import type { Metadata } from "next";
import type { ReactNode } from "react";
import "promptbridge-react/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "PromptBridge Playground",
  description:
    "Interactive developer playground for the PromptBridge TypeScript and React SDKs.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
