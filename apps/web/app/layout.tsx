import { LayoutFrame } from "../components/layout-frame";
import type { ReactNode } from "react";
import "./globals.css";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "ThreadTracker",
  description: "Discord チケット管理",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <LayoutFrame>{children}</LayoutFrame>
      </body>
    </html>
  );
}
