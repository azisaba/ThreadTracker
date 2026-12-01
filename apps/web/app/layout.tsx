import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "ThreadTracker",
  description: "Discord チケット管理",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <nav className="mx-auto flex max-w-7xl flex-wrap items-center gap-5 px-5 py-4 text-sm">
            <Link className="mr-3 text-lg font-bold" href="/">
              ThreadTracker
            </Link>
            <Link href="/tickets">チケット</Link>
            <Link href="/milestones">マイルストーン</Link>
            <Link href="/projects">プロジェクト</Link>
          </nav>
        </header>
        <main className="mx-auto max-w-7xl px-5 py-8">{children}</main>
      </body>
    </html>
  );
}
