"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Option } from "@threadtracker/core";
import { FormDialog } from "./dialog";
import { Button } from "./ui/button";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { CheckboxField } from "./checkbox-field";

type Settings = {
  tags: { id: string; name: string }[];
  mappings: { id: string; tag: string }[];
};

export function ForumTagDialog({
  project,
  forum,
  options,
}: {
  project: string;
  forum: string;
  options: Pick<Option, "id" | "name" | "kind">[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<Settings>();
  const [error, setError] = useState("");

  async function load() {
    setSettings(undefined);
    setError("");
    try {
      const response = await fetch(
        `/api/tracker?${new URLSearchParams({ project, forum })}`,
      );
      if (!response.ok) throw new Error();
      setSettings(await response.json());
    } catch {
      setError("タグの一覧を取得できませんでした。");
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/tracker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...Object.fromEntries(values),
          action: "forum-tags",
          project,
          id: forum,
          resync: values.has("resync"),
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "保存できませんでした。");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "保存できませんでした。",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title="フォーラムタグを設定"
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (next) void load();
      }}
    >
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!settings && !error && <p role="status">タグを読み込み中…</p>}
      {settings && (
        <form onSubmit={save} className="grid gap-3">
          {(
            [
              ["status", "ステータス"],
              ["priority", "優先度"],
            ] as const
          ).map(([kind, heading]) => (
            <section
              key={kind}
              aria-label={heading}
              className="grid gap-3 border-border [&+section]:border-t [&+section]:pt-3"
            >
              <h3 className="text-sm font-semibold">{heading}</h3>
              {options
                .filter((option) => option.kind === kind)
                .map((option) => (
                  <label className="grid gap-1 text-sm" key={option.id}>
                    {option.name}
                    <NativeSelect
                      name={`tag:${option.id}`}
                      defaultValue={
                        settings.mappings.find(({ id }) => id === option.id)
                          ?.tag ?? ""
                      }
                    >
                      <NativeSelectOption value="">
                        連携しない
                      </NativeSelectOption>
                      {settings.tags.map(({ id, name }) => (
                        <NativeSelectOption key={id} value={id}>
                          {name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </label>
                ))}
            </section>
          ))}
          <CheckboxField name="resync">
            既存の連携スレッドにも反映
          </CheckboxField>
          <Button type="submit" disabled={busy}>
            保存
          </Button>
        </form>
      )}
    </FormDialog>
  );
}
