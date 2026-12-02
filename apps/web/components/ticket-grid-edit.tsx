"use client";

import type { CustomCellEditorProps } from "ag-grid-react";
import type { Option } from "@threadtracker/core";
import {
  useId,
  useLayoutEffect,
  useRef,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Badge } from "./ui/badge";
import { optionColorStyle } from "./option-color";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import type { DiscordProfile } from "../discord-profiles";
import { DiscordPicker } from "./discord-picker";
import { TicketTypeBadge, ticketTypeChoices } from "./ticket-type-badge";
import { TicketTypeSelect } from "./ticket-type-select";
import type { Row } from "./ticket-table";

export const editableFields = {
  priority: "優先度",
  title: "タイトル",
  status: "ステータス",
  assignees: "担当者",
  type: "タイプ",
} as const;

export type BulkEditField = keyof typeof editableFields;
export type EditField = BulkEditField | "due";
export type ProjectOptions = Record<
  string,
  Pick<Option, "id" | "kind" | "name" | "color">[]
>;

export function TicketGridEditForm({
  field,
  row,
  project,
  options,
  assigneeProfiles,
  onSave,
  onCancel,
}: {
  field: BulkEditField;
  row?: Row;
  project: string;
  options: ProjectOptions;
  assigneeProfiles?: Promise<Map<string, DiscordProfile>>;
  onSave: (value: string) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("value");
    if (typeof value === "string") onSave(value);
  }
  return (
    <form className="grid gap-2" onSubmit={submit}>
      <label htmlFor={id} className="text-sm font-medium">
        {editableFields[field]}
      </label>
      {field === "title" ? (
        <Input
          id={id}
          name="value"
          defaultValue={row?.title}
          maxLength={256}
          required
          autoFocus
        />
      ) : field === "type" ? (
        <TicketTypeSelect
          id={id}
          name="value"
          defaultValue={row?.type ?? ""}
          required
          popupClassName="ag-custom-component-popup"
        />
      ) : field === "assignees" ? (
        <DiscordPicker
          id={id}
          project={project}
          kind="user"
          initial={JSON.parse(row?.assignees ?? "[]")}
          multiple
          autoSubmit={false}
          profilesPromise={assigneeProfiles}
        />
      ) : (
        <select
          id={id}
          name="value"
          required
          defaultValue={row?.[field] ?? ""}
          className="rounded border bg-background px-2 py-1"
        >
          <option value="" disabled>
            選択してください
          </option>
          {options[project]
            ?.filter((option) => option.kind === field)
            .map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
        </select>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit">
          保存
        </Button>
        {onCancel && (
          <Button size="sm" type="button" variant="outline" onClick={onCancel}>
            キャンセル
          </Button>
        )}
      </div>
    </form>
  );
}

function ChoiceEditor({
  field,
  row,
  options,
  onSave,
}: {
  field: "priority" | "status" | "type";
  row: Row;
  options: ProjectOptions;
  onSave: (value: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = list.current;
    (
      element?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      element?.querySelector("button")
    )?.focus();
  }, []);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const choices = Array.from(list.current?.querySelectorAll("button") ?? []);
    if (!choices.length) return;
    event.preventDefault();
    const active = choices.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? choices.length - 1
          : (active + (event.key === "ArrowDown" ? 1 : -1) + choices.length) %
            choices.length;
    choices[index].focus();
  }

  const choices =
    field === "type"
      ? ticketTypeChoices.map((id) => ({ id, name: null, color: null }))
      : (options[row.project] ?? []).filter((option) => option.kind === field);
  return (
    <div
      ref={list}
      role="listbox"
      aria-label={editableFields[field]}
      onKeyDown={moveFocus}
      className="max-h-60 min-w-36 overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {choices.map(({ id, name, color }) => (
        <button
          key={id}
          type="button"
          role="option"
          aria-selected={row[field] === id}
          className="flex w-full items-center rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent aria-selected:font-semibold"
          onClick={() => onSave(id)}
        >
          {field === "type" ? (
            <TicketTypeBadge type={id} />
          ) : (
            <Badge style={color ? optionColorStyle(color) : undefined}>
              {name}
            </Badge>
          )}
        </button>
      ))}
    </div>
  );
}

export function TicketGridCellEditor({
  data,
  stopEditing,
  field,
  options,
  assigneeProfiles,
  save,
}: CustomCellEditorProps<Row> & {
  field: EditField;
  options: ProjectOptions;
  assigneeProfiles: Promise<Map<string, DiscordProfile>>;
  save: (rows: Row[], field: EditField, value: string) => Promise<void>;
}) {
  function commit(value: string) {
    stopEditing();
    void save([data], field, value);
  }
  if (field === "type" || field === "status" || field === "priority") {
    return (
      <ChoiceEditor
        field={field}
        row={data}
        options={options}
        onSave={commit}
      />
    );
  }
  if (field === "due") {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-popover p-2 text-popover-foreground shadow-md">
        <Input
          type="date"
          aria-label="期限（JST）"
          defaultValue={data.due ?? ""}
          autoFocus
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (
              /^\d{4}-\d{2}-\d{2}$/.test(value) &&
              event.currentTarget.validity.valid
            )
              commit(`${value}T23:59:59.999+09:00`);
          }}
        />
        {data.due && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => commit("")}
          >
            解除
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="w-[min(22rem,90vw)] rounded-md border bg-background p-3 text-foreground shadow-md">
      <TicketGridEditForm
        field={field}
        row={data}
        project={data.project}
        options={options}
        assigneeProfiles={assigneeProfiles}
        onSave={commit}
        onCancel={() => stopEditing()}
      />
    </div>
  );
}
