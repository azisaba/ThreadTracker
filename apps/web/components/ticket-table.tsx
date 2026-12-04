"use client";

import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  type ColDef,
  type GridApi,
  type RowSelectionOptions,
} from "ag-grid-community";
import { AgGridReact, type CustomCellRendererProps } from "ag-grid-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { DiscordAvatar } from "./discord-avatar";
import type { DiscordProfile } from "../discord-profiles";
import { Button } from "./ui/button";
import {
  editableFields,
  TicketGridCellEditor,
  TicketGridEditForm,
  type BulkEditField,
  type EditField,
  type ProjectOptions,
} from "./ticket-grid-edit";
import { TicketTypeBadge, ticketTypeLabel } from "./ticket-type-badge";
import { optionColorStyle } from "./option-color";
import { Badge } from "./ui/badge";

ModuleRegistry.registerModules([AllCommunityModule]);

export type Row = {
  id: string;
  project: string;
  status: string;
  priority: string;
  key: string;
  title: string;
  type: string;
  description: string;
  fields: Record<string, string | string[]>;
  assignees: string;
  tags: string[];
  priority_name: string;
  priority_color: string;
  priority_rank: number;
  updated_at: string;
  update_activity_id: number;
  status_name: string;
  status_color: string;
  due: string | null;
  overdue: boolean;
};

const updatedDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo",
  dateStyle: "short",
  timeStyle: "medium",
});

const naturalOrder = new Intl.Collator("ja", { numeric: true });
const defaultColDef: ColDef<Row> = {
  minWidth: 120,
  filter: "agTextColumnFilter",
  sortable: true,
  resizable: true,
};
const rowSelection: RowSelectionOptions<Row> = {
  mode: "multiRow",
  selectAll: "currentPage",
};
const selectionColumnDef = {
  pinned: "left" as const,
  lockPosition: "left" as const,
  width: 48,
};

const theme = themeQuartz.withParams({
  backgroundColor: "var(--background)",
  foregroundColor: "var(--foreground)",
  borderColor: "var(--border)",
  headerBackgroundColor: "var(--muted)",
});
const localeText = {
  noRowsToShow: "チケットはありません。",
  noMatchingRows: "該当するチケットはありません。",
  page: "ページ",
  to: "〜",
  of: "/",
  pageSizeSelectorLabel: "表示件数",
  firstPage: "最初のページ",
  previousPage: "前のページ",
  nextPage: "次のページ",
  lastPage: "最後のページ",
  filterOoo: "絞り込み…",
  contains: "含む",
  notContains: "含まない",
  equals: "一致",
  notEqual: "一致しない",
  startsWith: "で始まる",
  endsWith: "で終わる",
  blank: "空欄",
  notBlank: "空欄以外",
  andCondition: "かつ",
  orCondition: "または",
};

function ticketLink({ data, value }: CustomCellRendererProps<Row>) {
  if (!data) return null;
  return (
    <>
      <Link
        className="font-medium hover:underline"
        href={`/tickets/${data.key}`}
      >
        {value}
      </Link>
    </>
  );
}

function hasChanged(row: Row, field: EditField, value: string) {
  if (field === "due") return (row.due ?? "") !== value.split("T")[0];
  if (field === "assignees") {
    const previous = new Set(JSON.parse(row.assignees) as string[]);
    const next = new Set(value.split(/[ ,]+/).filter(Boolean));
    return (
      previous.size !== next.size || [...next].some((id) => !previous.has(id))
    );
  }
  return row[field] !== value;
}

function restoreColumnOrder(api: GridApi<Row>) {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem("tt_columns") ?? "null",
    );
    if (!Array.isArray(saved)) return;
    const current = api.getColumnState().map(({ colId }) => colId);
    const order = [
      ...new Set(
        saved.filter(
          (id): id is string => typeof id === "string" && current.includes(id),
        ),
      ),
    ];
    api.applyColumnState({
      state: [...order, ...current.filter((id) => !order.includes(id))].map(
        (colId) => ({ colId }),
      ),
      applyOrder: true,
    });
  } catch {
    // Preferences are optional when local storage is unavailable.
  }
}

export function TicketTable({
  rows,
  sortBy,
  options,
  customFields,
  assigneeProfiles,
}: {
  rows: Row[];
  sortBy: "due" | "priority" | "updated";
  options: ProjectOptions;
  customFields: { id: string; project: string; name: string }[];
  assigneeProfiles: Promise<Map<string, DiscordProfile>>;
}) {
  const router = useRouter();
  const grid = useRef<AgGridReact<Row>>(null);
  const [profiles, setProfiles] = useState(
    () => new Map<string, DiscordProfile>(),
  );
  useEffect(() => {
    let current = true;
    void assigneeProfiles.then(
      (next) => {
        if (current) setProfiles(next);
      },
      () => {
        if (current) setProfiles(new Map());
      },
    );
    return () => {
      current = false;
    };
  }, [assigneeProfiles]);
  useEffect(() => {
    grid.current?.api?.refreshClientSideRowModel("filter");
  }, [profiles]);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [selected, setSelected] = useState<Row[]>([]);
  const [bulkField, setBulkField] = useState<BulkEditField | "">("");
  const [message, setMessage] = useState("");
  const singleProject = selected.every(
    (row) => row.project === selected[0]?.project,
  );
  const canBulkEdit = (field: EditField) =>
    singleProject || (field !== "priority" && field !== "status");

  const save = useCallback(
    async (targets: Row[], field: EditField, value: string, bulk = false) => {
      if (saving.current || refreshing) return;
      const changed = targets.filter((target) => {
        const row = grid.current?.api.getRowNode(target.id)?.data ?? target;
        if (hasChanged(row, field, value)) return true;
        if (bulk) grid.current?.api.getRowNode(row.id)?.setSelected(false);
        return false;
      });
      if (!changed.length) {
        if (bulk) setBulkField("");
        return;
      }
      saving.current = true;
      setBusy(true);
      setMessage("保存中…");
      const failed: string[] = [];
      let updated = 0;
      try {
        for (const row of changed) {
          try {
            const response = await fetch("/api/tracker", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "update",
                id: row.id,
                key: field,
                value,
              }),
            });
            if (!response.ok) {
              const error = await response.json().catch(() => null);
              throw new Error(error?.error || `HTTP ${response.status}`);
            }
            updated++;
            if (bulk) grid.current?.api.getRowNode(row.id)?.setSelected(false);
          } catch (error) {
            failed.push(
              `${row.key}（${error instanceof Error ? error.message : "通信エラー"}）`,
            );
          }
        }
        setMessage(
          failed.length
            ? `${updated}件を保存しました。保存できなかったチケット ${failed.join("、")}`
            : `${updated}件を保存しました。`,
        );
        if (updated) startTransition(() => router.refresh());
        if (bulk && !failed.length) setBulkField("");
      } finally {
        saving.current = false;
        setBusy(false);
      }
    },
    [refreshing, router],
  );

  const columns = useMemo<ColDef<Row>[]>(() => {
    const tagsForRow = (row?: Row) =>
      row
        ? (options[row.project] ?? []).filter(
            ({ id, kind }) => kind === "tag" && row.tags.includes(id),
          )
        : [];
    const assigneesForRow = (row?: Row) =>
      (JSON.parse(row?.assignees ?? "[]") as string[]).map(
        (id) => profiles.get(id) ?? { id, name: "Discord ユーザー" },
      );
    const edit = (field: EditField): ColDef<Row> => ({
      editable: () => !saving.current && !refreshing,
      cellEditor: TicketGridCellEditor,
      cellEditorPopup: true,
      cellEditorPopupPosition:
        field === "title" || field === "assignees" ? "over" : "under",
      cellEditorParams: { field, options, assigneeProfiles, save },
      suppressKeyboardEvent: ({ editing, event }) =>
        editing && event.key !== "Escape" && event.key !== "Tab",
      cellClass: "cursor-pointer",
    });
    return [
      {
        ...edit("priority"),
        colId: "優先度",
        filter: false,
        field: "priority_name",
        headerName: "優先度",
        width: 72,
        minWidth: 72,
        headerClass: "!px-2",
        cellStyle: { paddingInline: 8 },
        tooltipField: "priority_name",
        initialSort: sortBy === "priority" ? "desc" : null,
        comparator: (_a, _b, a, b) =>
          (a.data?.priority_rank ?? 0) - (b.data?.priority_rank ?? 0),
        cellRenderer: ({ data, value }: CustomCellRendererProps<Row>) => (
          <Badge
            className="max-w-full overflow-hidden"
            style={
              data?.priority_color
                ? optionColorStyle(data.priority_color)
                : undefined
            }
          >
            <span className="truncate">{value}</span>
          </Badge>
        ),
      },
      {
        colId: "ID",
        field: "key",
        headerName: "ID",
        width: 130,
        comparator: naturalOrder.compare,
        cellRenderer: (params: CustomCellRendererProps<Row>) =>
          ticketLink(params),
      },
      {
        ...edit("title"),
        colId: "タイトル",
        field: "title",
        headerName: "タイトル",
        minWidth: 220,
        flex: 2,
        tooltipField: "title",
        cellRenderer: ({ data, value }: CustomCellRendererProps<Row>) => (
          <>
            <span className="font-medium">{value}</span>
            {data?.overdue && (
              <span className="ml-2 text-xs text-destructive">期限超過</span>
            )}
          </>
        ),
      },
      {
        ...edit("status"),
        colId: "ステータス",
        field: "status_name",
        headerName: "ステータス",
        width: 172,
        cellRenderer: ({ data, value }: CustomCellRendererProps<Row>) => (
          <Badge
            style={
              data?.status_color
                ? optionColorStyle(data.status_color)
                : undefined
            }
          >
            {value}
          </Badge>
        ),
      },
      {
        ...edit("assignees"),
        colId: "担当者",
        headerName: "担当者",
        width: 193,
        valueGetter: ({ data }) =>
          assigneesForRow(data)
            .map(({ name }) => name)
            .join("、") || "未設定",
        tooltipValueGetter: ({ value }) => value,
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) => {
          const assignees = assigneesForRow(data);
          return assignees.length ? (
            <div className="flex h-full items-center gap-2 overflow-hidden">
              {assignees.map((profile) => (
                <span
                  key={profile.id}
                  className="inline-flex min-w-0 items-center gap-1"
                >
                  <DiscordAvatar profile={profile} />
                  <span className="truncate">{profile.name}</span>
                </span>
              ))}
            </div>
          ) : (
            "未設定"
          );
        },
      },
      {
        ...edit("type"),
        colId: "タイプ",
        headerName: "タイプ",
        width: 132,
        valueGetter: ({ data }) => (data ? ticketTypeLabel(data.type) : ""),
        cellRenderer: ({ data }: CustomCellRendererProps<Row>) =>
          data ? <TicketTypeBadge type={data.type} /> : null,
      },
      {
        ...edit("due"),
        colId: "期限",
        field: "due",
        headerName: "期限",
        width: 148,
        initialSort: sortBy === "due" ? "asc" : null,
        comparator: (
          a: string | null,
          b: string | null,
          _nodeA,
          _nodeB,
          descending,
        ) => {
          if (!a || !b)
            return (Number(!a) - Number(!b)) * (descending ? -1 : 1);
          return a.localeCompare(b);
        },
      },
      {
        colId: "updated",
        field: "updated_at",
        headerName: "最終更新（JST）",
        width: 190,
        initialSort: sortBy === "updated" ? "desc" : null,
        comparator: (a: string, b: string, left, right) =>
          a.localeCompare(b) ||
          (left.data?.update_activity_id ?? 0) -
            (right.data?.update_activity_id ?? 0),
        valueFormatter: ({ value }) =>
          value
            ? updatedDateTime.format(new Date(value.replace(" ", "T") + "Z"))
            : "",
      },
      {
        colId: "説明",
        field: "description",
        headerName: "説明",
        minWidth: 180,
        flex: 1,
        tooltipField: "description",
      },
      ...(Object.values(options).some((items) =>
        items.some(({ kind }) => kind === "tag"),
      )
        ? [
            {
              colId: "tags",
              headerName: "タグ",
              valueGetter: ({ data }) =>
                tagsForRow(data)
                  .map(({ name }) => name)
                  .join("、"),
              cellRenderer: ({ data }: CustomCellRendererProps<Row>) => (
                <div className="flex h-full items-center gap-1 overflow-hidden">
                  {tagsForRow(data).map(({ id, name, color }) => (
                    <Badge key={id} style={optionColorStyle(color)}>
                      {name}
                    </Badge>
                  ))}
                </div>
              ),
              tooltipValueGetter: ({ value }) => value,
            } satisfies ColDef<Row>,
          ]
        : []),
      ...customFields.map(({ id, project, name }): ColDef<Row> => ({
        colId: `custom:${id}`,
        headerName: name,
        valueGetter: ({ data }) => {
          if (data?.project !== project) return null;
          const value = data.fields[id];
          return Array.isArray(value) ? value.join("、") : value || null;
        },
        tooltipValueGetter: ({ value }) => value,
      })),
    ];
  }, [
    assigneeProfiles,
    customFields,
    options,
    profiles,
    refreshing,
    save,
    sortBy,
  ]);

  return (
    <section aria-label="チケット一覧" className="min-w-0">
      <p className="mb-2 text-sm text-muted-foreground">
        列名で並べ替え、対象のセルをクリックして編集できます。左端のチェックボックスで一括編集するチケットを選べます。
      </p>
      {selected.length > 0 && (
        <div className="mb-3 space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="ticket-bulk-field">
              {selected.length}件を一括編集
            </label>
            <select
              id="ticket-bulk-field"
              className="rounded border bg-background px-2 py-1"
              disabled={busy || refreshing}
              value={bulkField}
              onChange={(event) =>
                setBulkField(event.target.value as BulkEditField | "")
              }
            >
              <option value="">項目を選択</option>
              {(
                Object.entries(editableFields) as [BulkEditField, string][]
              ).map(([field, label]) => (
                <option
                  key={field}
                  value={field}
                  disabled={!canBulkEdit(field)}
                >
                  {label}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || refreshing}
              onClick={() => grid.current?.api.deselectAll()}
            >
              選択を解除
            </Button>
          </div>
          {!singleProject && (
            <p className="text-sm text-muted-foreground">
              優先度・ステータスの一括編集は、同じプロジェクトのチケットを選択してください。
            </p>
          )}
          {bulkField && canBulkEdit(bulkField) && (
            <fieldset disabled={busy || refreshing} className="max-w-sm">
              <TicketGridEditForm
                key={`${bulkField}:${selected[0].project}`}
                field={bulkField}
                project={selected[0].project}
                options={options}
                onSave={(value) => void save(selected, bulkField, value, true)}
              />
            </fieldset>
          )}
        </div>
      )}
      {message && (
        <p role="status" className="mb-2 text-sm">
          {message}
        </p>
      )}
      <div className={rows.length ? "h-[clamp(24rem,65vh,48rem)]" : "h-56"}>
        <AgGridReact<Row>
          ref={grid}
          theme={theme}
          readOnlyEdit
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          maintainColumnOrder
          rowSelection={rowSelection}
          selectionColumnDef={selectionColumnDef}
          onSelectionChanged={({ api }) => setSelected(api.getSelectedRows())}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={defaultColDef}
          localeText={localeText}
          getRowId={({ data }) => data.id}
          pagination
          paginationPageSize={25}
          paginationPageSizeSelector={[25, 50, 100]}
          onGridReady={({ api }) => restoreColumnOrder(api)}
          onColumnMoved={({ api, finished, source }) => {
            if (!finished || source === "api") return;
            try {
              localStorage.setItem(
                "tt_columns",
                JSON.stringify(api.getColumnState().map(({ colId }) => colId)),
              );
            } catch {
              // Column ordering still works without local storage.
            }
          }}
        />
      </div>
    </section>
  );
}
