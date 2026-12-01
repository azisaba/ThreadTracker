"use client";

import Link from "next/link";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./ui/collapsible";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

const columns = [
  "ID",
  "優先度",
  "ステータス",
  "タイトル",
  "タイプ",
  "担当者",
  "説明",
] as const;
type Column = (typeof columns)[number];
export type Row = {
  id: string;
  key: string;
  title: string;
  type: string;
  description: string;
  assignees: string;
  priority_name: string;
  priority_color: string;
  status_name: string;
  status_color: string;
  overdue: boolean;
};

export function TicketTable({ rows }: { rows: Row[] }) {
  const [order, setOrder] = useState<Column[]>([...columns]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("tt_columns") ?? "null");
      if (
        Array.isArray(saved) &&
        saved.length === columns.length &&
        columns.every((column) => saved.includes(column))
      )
        setOrder(saved);
    } catch {
      /* An invalid preference can be replaced. */
    }
  }, []);
  function move(index: number, offset: number) {
    const next = [...order];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setOrder(next);
    localStorage.setItem("tt_columns", JSON.stringify(next));
  }
  return (
    <>
      <Collapsible className="mb-3 text-sm">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="outline" size="sm">
            列の並び順
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ol className="mt-2 flex flex-wrap gap-2">
            {order.map((column, index) => (
              <li key={column} className="rounded border px-2 py-1">
                {column}{" "}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${column}を左へ`}
                  disabled={!index}
                  onClick={() => move(index, -1)}
                >
                  ←
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${column}を右へ`}
                  disabled={index === order.length - 1}
                  onClick={() => move(index, 1)}
                >
                  →
                </Button>
              </li>
            ))}
          </ol>
        </CollapsibleContent>
      </Collapsible>
      <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
        <Table className="w-full text-left text-sm">
          <TableHeader className="bg-slate-100">
            <TableRow>
              {order.map((column) => (
                <TableHead className="whitespace-nowrap p-3" key={column}>
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const values: Record<Column, ReactNode> = {
                ID: (
                  <Link title={row.key} href={`/tickets/${row.key}`}>
                    {row.key}
                  </Link>
                ),
                優先度: (
                  <Badge
                    variant="outline"
                    style={{ color: row.priority_color }}
                  >
                    {row.priority_name}
                  </Badge>
                ),
                ステータス: (
                  <Badge variant="outline" style={{ color: row.status_color }}>
                    {row.status_name}
                  </Badge>
                ),
                タイトル: (
                  <>
                    <Link className="font-medium" href={`/tickets/${row.key}`}>
                      {row.title}
                    </Link>
                    {row.overdue && (
                      <span className="ml-2 text-xs text-red-700">
                        期限超過
                      </span>
                    )}
                  </>
                ),
                タイプ: row.type === "bug" ? "バグ" : "タスク",
                担当者:
                  (JSON.parse(row.assignees) as string[]).join(", ") ||
                  "未設定",
                説明: (
                  <span className="line-clamp-2 min-w-32">
                    {row.description || "—"}
                  </span>
                ),
              };
              return (
                <TableRow className="border-t border-slate-100" key={row.id}>
                  {order.map((column) => (
                    <TableCell key={column} className="whitespace-normal p-3">
                      {values[column]}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {!rows.length && (
          <p className="p-5 text-slate-600">該当するチケットはありません。</p>
        )}
      </div>
    </>
  );
}
