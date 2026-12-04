"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { Field as ProjectField } from "@threadtracker/core";
import { FormDialog } from "./dialog";
import { Field, FieldGroup, FieldLabel } from "./ui/field";
import { Input } from "./ui/input";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";

const kindLabels = [
  "文字列",
  "文字列の単一選択",
  "文字列の複数選択",
  "単一ユーザー選択",
  "複数ユーザー選択",
  "単一ロール選択",
  "複数ロール選択",
];

export function ProjectFieldDialog({
  project,
  kinds,
  field,
  remove = false,
}: {
  project: string;
  kinds: string[];
  field?: ProjectField;
  remove?: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{
    message: string;
    values: Record<string, FormDataEntryValue>;
  }>();
  const title = remove
    ? "カスタムフィールドを削除"
    : field
      ? "カスタムフィールドを編集"
      : "カスタムフィールドを追加";

  async function save(
    values: Record<string, FormDataEntryValue>,
    confirmed = false,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/tracker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          action: remove ? "delete-field" : field ? "edit-field" : "field",
          project,
          id: field?.id,
          expected:
            field && JSON.stringify([field.name, field.kind, field.choices]),
          confirmed,
        }),
      });
      const result = await response.json();
      if (response.status === 409 && typeof result.confirmation === "string") {
        setConfirmation({ message: result.confirmation, values });
      } else if (!response.ok) {
        setError(result.error || "操作に失敗しました。");
      } else {
        setOpen(false);
        setConfirmation(undefined);
        router.refresh();
      }
    } catch {
      setError("操作に失敗しました。");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!busy) void save(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <FormDialog
      title={title}
      triggerIcon={!field ? <Plus aria-hidden /> : undefined}
      triggerLabel={field ? (remove ? "削除" : "編集") : undefined}
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setError("");
        setConfirmation(undefined);
      }}
    >
      <form onSubmit={submit} hidden={!!confirmation}>
        <FieldGroup className="gap-3">
          {remove ? (
            <p>「{field?.name}」を削除しますか？</p>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor={`${id}-name`}>名前</FieldLabel>
                <Input
                  id={`${id}-name`}
                  name="name"
                  defaultValue={field?.name}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-kind`}>型</FieldLabel>
                <NativeSelect
                  id={`${id}-kind`}
                  name="kind"
                  defaultValue={field?.kind}
                >
                  {kinds.map((kind, index) => (
                    <NativeSelectOption key={kind} value={kind}>
                      {kindLabels[index]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-choices`}>
                  文字列の選択肢（1 行に 1 件）
                </FieldLabel>
                <Textarea
                  id={`${id}-choices`}
                  name="choices"
                  defaultValue={
                    field
                      ? (JSON.parse(field.choices) as string[]).join("\n")
                      : undefined
                  }
                />
              </Field>
            </>
          )}
          <Button type="submit" disabled={busy}>
            {remove ? "削除内容を確認" : field ? "保存" : "追加"}
          </Button>
        </FieldGroup>
      </form>
      {confirmation && (
        <div className="space-y-3">
          <p className="font-semibold">データ削除の確認</p>
          <p role="alert">{confirmation.message} この操作は元に戻せません。</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => void save(confirmation.values, true)}
            >
              {remove ? "値とフィールドを削除" : "値を削除して保存"}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmation(undefined)}
            >
              戻る
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </FormDialog>
  );
}
