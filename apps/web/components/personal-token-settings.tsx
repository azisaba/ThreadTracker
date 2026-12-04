"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Token = { id: string; name: string; writable: number; expires_at: number };

export function PersonalTokenSettings({ tokens }: { tokens: Token[] }) {
  const router = useRouter();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(input: object, form?: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/personal-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (typeof result.token === "string") {
        setSecret(result.token);
        form?.reset();
      }
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "操作できませんでした");
    } finally {
      setBusy(false);
    }
  }

  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const expiry = values.get("expiresAt");
    const expiresAt =
      typeof expiry === "string" && expiry
        ? Date.parse(`${expiry}Z`)
        : undefined;
    if (expiresAt !== undefined && !Number.isFinite(expiresAt)) {
      setError("有効期限を正しく入力してください");
      return;
    }
    void submit(
      {
        action: "issue",
        name: values.get("name"),
        expiresAt,
        writable: values.has("writable"),
      },
      event.currentTarget,
    );
  }

  return (
    <div className="grid max-w-2xl gap-5">
      <form onSubmit={issue} className="grid gap-3">
        <label className="grid gap-1 text-sm">
          トークン名
          <Input name="name" required maxLength={80} />
        </label>
        <label className="grid gap-1 text-sm">
          有効期限（UTC）
          <Input type="datetime-local" name="expiresAt" />
          <span className="text-muted-foreground">
            最長10年。空欄なら90日です。
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="writable" />
          チケットの作成・編集・コメントを許可
        </label>
        <Button type="submit" disabled={busy} className="justify-self-start">
          発行
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {secret && (
        <div className="grid gap-2 rounded border border-border p-3">
          <label className="grid gap-1 text-sm">
            トークンは一度だけ表示されます。
            <Input
              readOnly
              value={secret}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => setSecret("")}
          >
            閉じる
          </Button>
        </div>
      )}
      <ul className="divide-y divide-border">
        {tokens.map((token) => (
          <li
            key={token.id}
            className="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            <div className="min-w-0 break-words">
              <p className="font-medium">{token.name}</p>
              <p className="text-sm text-muted-foreground">
                {token.writable ? "読み書き" : "読み取り専用"} · 有効期限{" "}
                {new Date(token.expires_at)
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}
                （UTC）
              </p>
            </div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`「${token.name}」を失効させますか？`))
                  void submit({ action: "revoke", id: token.id });
              }}
            >
              失効
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
