"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "./ui/button";

export function TicketAutosave({ children }: { children: ReactNode }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef(Promise.resolve());
  const revision = useRef(0);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const data = new FormData(event.currentTarget);
    const input = Object.fromEntries(data);
    const value = data.has("multiple") ? data.getAll("value") : input.value;
    const current = ++revision.current;
    setState("saving");
    queue.current = queue.current.then(async () => {
      if (current !== revision.current) return;
      try {
        const response = await fetch("/api/tracker", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...input,
            value:
              input.key === "due" && typeof value === "string" && value
                ? `${value}T23:59:59.999+09:00`
                : (value ?? ""),
          }),
        });
        if (!response.ok) throw new Error("Save failed");
        if (current === revision.current) {
          setState("idle");
          router.refresh();
        }
      } catch {
        if (current === revision.current) setState("error");
      }
    });
  }

  return (
    <form
      ref={form}
      action="/api/tracker"
      method="post"
      className="grid gap-1"
      onSubmit={save}
      onChange={(event) => {
        const target = event.target;
        if (
          !(target instanceof HTMLElement) ||
          target.getAttribute("name") !== "value"
        )
          return;
        if (timer.current !== null) clearTimeout(timer.current);
        if (
          target instanceof HTMLTextAreaElement ||
          (target instanceof HTMLInputElement && target.type === "text")
        ) {
          timer.current = setTimeout(() => {
            timer.current = null;
            if (target.validity.valid) form.current?.requestSubmit();
          }, 400);
        } else {
          form.current?.requestSubmit();
        }
      }}
      onBlur={() => {
        if (timer.current === null) return;
        clearTimeout(timer.current);
        timer.current = null;
        form.current?.requestSubmit();
      }}
    >
      {children}
      {state === "saving" && (
        <p role="status" className="text-xs text-muted-foreground">
          保存中…
        </p>
      )}
      {state === "error" && (
        <div
          role="alert"
          className="flex items-center gap-2 text-xs text-destructive"
        >
          保存できませんでした。
          <Button type="submit" variant="outline" size="sm">
            再試行
          </Button>
        </div>
      )}
    </form>
  );
}
