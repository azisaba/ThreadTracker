"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";

const fullWidthKey = "tt_full_width";

export function LayoutFrame({ children }: { children: ReactNode }) {
  const [fullWidth, setFullWidth] = useState(false);
  useEffect(() => {
    try {
      setFullWidth(localStorage.getItem(fullWidthKey) === "true");
    } catch {
      // Keep the default when browser storage is unavailable.
    }
  }, []);

  function changeFullWidth(checked: boolean) {
    setFullWidth(checked);
    try {
      localStorage.setItem(fullWidthKey, String(checked));
    } catch {
      // The switch still works for the current page.
    }
  }

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center text-sm justify-between">
          <div className="flex items-center gap-5 px-5 py-4">
            <Link className="mr-3 text-lg font-bold" href="/">
              ThreadTracker
            </Link>
            <Link href="/tickets">チケット</Link>
            <Link href="/milestones">マイルストーン</Link>
            <Link href="/projects">プロジェクト</Link>
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <Switch
                id="full-width"
                checked={fullWidth}
                onCheckedChange={changeFullWidth}
              />
              <Label htmlFor="full-width">画面全体を使う</Label>
            </div>
          </div>
        </nav>
      </header>
      <main className={`mx-auto px-5 py-8${fullWidth ? "" : " max-w-7xl"}`}>
        {children}
      </main>
    </>
  );
}
