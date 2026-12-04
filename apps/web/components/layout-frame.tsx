"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Check, Settings } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "./ui/button";

const themeKey = "tt_theme";
const themes = [
  ["system", "システム"],
  ["light", "ライト"],
  ["dark", "ダーク"],
] as const;
type Theme = (typeof themes)[number][0];

const fullWidthKey = "tt_full_width";

export function LayoutFrame({ children }: { children: ReactNode }) {
  const [fullWidth, setFullWidth] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    try {
      setFullWidth(localStorage.getItem(fullWidthKey) === "true");
      const saved = localStorage.getItem(themeKey);
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      // Keep the default when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark =
        theme === "dark" || (theme === "system" && systemTheme.matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    applyTheme();
    if (theme === "system") {
      systemTheme.addEventListener("change", applyTheme);
      return () => systemTheme.removeEventListener("change", applyTheme);
    }
  }, [theme]);

  function changeTheme(value: string) {
    if (value !== "light" && value !== "dark" && value !== "system") return;
    setTheme(value);
    try {
      localStorage.setItem(themeKey, value);
    } catch {
      // The selected theme still applies until reload.
    }
  }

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
      <header className="border-b border-border bg-background">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center text-sm justify-between">
          <div className="flex items-center gap-5 px-5 py-4">
            <Link className="mr-3 text-lg font-bold" href="/">
              ThreadTracker
            </Link>
            <Link href="/tickets">チケット</Link>
            <Link href="/milestones">マイルストーン</Link>
            <Link href="/projects">プロジェクト</Link>
          </div>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="mr-5 ml-auto"
                aria-label="表示設定"
                title="表示設定"
              >
                <Settings aria-hidden />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={8}
                className="z-50 min-w-40 rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md"
              >
                <DropdownMenu.Label className="px-2 py-1.5 font-medium">
                  テーマ
                </DropdownMenu.Label>
                <DropdownMenu.RadioGroup
                  value={theme}
                  onValueChange={changeTheme}
                >
                  {themes.map(([value, label]) => (
                    <SettingOption key={value} value={value}>
                      {label}
                    </SettingOption>
                  ))}
                </DropdownMenu.RadioGroup>
                <DropdownMenu.Separator className="my-1 border-t border-border" />
                <DropdownMenu.Label className="px-2 py-1.5 font-medium">
                  画面幅
                </DropdownMenu.Label>
                <DropdownMenu.RadioGroup
                  value={fullWidth ? "full" : "standard"}
                  onValueChange={(value) => changeFullWidth(value === "full")}
                >
                  <SettingOption value="standard">標準</SettingOption>
                  <SettingOption value="full">全幅</SettingOption>
                </DropdownMenu.RadioGroup>
                <DropdownMenu.Separator className="my-1 border-t border-border" />
                <DropdownMenu.Item asChild>
                  <Link
                    href="/settings/tokens"
                    className="block rounded-sm px-2 py-1.5 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    個人用 API トークン
                  </Link>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </nav>
      </header>
      <main className={`mx-auto px-5 py-8${fullWidth ? "" : " max-w-7xl"}`}>
        {children}
      </main>
    </>
  );
}

function SettingOption({
  value,
  children,
}: {
  value: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.RadioItem
      value={value}
      className="relative cursor-pointer rounded-sm py-1.5 pl-8 pr-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
    >
      <DropdownMenu.ItemIndicator className="absolute left-2 top-1/2 -translate-y-1/2">
        <Check className="size-4" aria-hidden />
      </DropdownMenu.ItemIndicator>
      {children}
    </DropdownMenu.RadioItem>
  );
}
