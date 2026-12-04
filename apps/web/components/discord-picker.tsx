"use client";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { DiscordProfile } from "../discord-profiles";
import { DiscordAvatar } from "./discord-avatar";

type Choice = DiscordProfile;

export function DiscordPicker({
  id,
  project,
  kind,
  initial,
  profiles,
  profilesPromise,
  multiple,
  autoSubmit = true,
}: {
  id: string;
  project: string;
  kind: "user" | "role";
  initial: string[];
  profiles?: DiscordProfile[];
  profilesPromise?: Promise<Map<string, DiscordProfile>>;
  multiple: boolean;
  autoSubmit?: boolean;
}) {
  const valueInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Choice[]>(
    initial.map(
      (id) =>
        profiles?.find((profile) => profile.id === id) ?? {
          id,
          name: kind === "user" ? "Discord ユーザー" : id,
        },
    ),
  );
  const [loadedProfiles, setLoadedProfiles] =
    useState<Map<string, DiscordProfile>>();
  useEffect(() => {
    let active = true;
    void profilesPromise?.then(
      (result) => {
        if (active) setLoadedProfiles(result);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [profilesPromise]);
  function choose(next: Choice[]) {
    flushSync(() => setSelected(next));
    if (autoSubmit) valueInput.current?.form?.requestSubmit();
  }
  const [choices, setChoices] = useState<Choice[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  async function search() {
    setMessage("検索中…");
    try {
      const response = await fetch(
        `/api/discord-options?${new URLSearchParams({ project, kind, q: query })}`,
      );
      if (!response.ok) throw new Error("lookup failed");
      const options: Choice[] = await response.json();
      setChoices(options);
      setMessage(options.length ? "" : "候補がありません");
    } catch {
      setChoices([]);
      setMessage("候補を取得できませんでした");
    }
  }
  return (
    <div className="grid gap-2">
      <input
        ref={valueInput}
        type="hidden"
        name="value"
        value={selected.map((option) => option.id).join(",")}
      />
      <div className="flex flex-wrap gap-2">
        {selected.map((option) => {
          const profile =
            kind === "user" && option.name === "Discord ユーザー"
              ? (loadedProfiles?.get(option.id) ?? option)
              : option;
          return (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="rounded bg-muted px-2 py-1 text-xs"
              key={option.id}
              onClick={() =>
                choose(selected.filter((item) => item.id !== option.id))
              }
            >
              {kind === "user" && <DiscordAvatar profile={profile} />}
              {profile.name} ×
            </Button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Input
          id={id}
          className="w-full"
          value={query}
          placeholder={
            kind === "user" ? "ユーザー名または ID" : "ロール名または ID"
          }
          aria-label="Discord の候補を検索"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void search();
            }
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-sm text-blue-700"
          onClick={() => void search()}
        >
          検索
        </Button>
      </div>
      {message && (
        <p className="text-xs text-muted-foreground" role="status">
          {message}
        </p>
      )}
      {choices.length > 0 && (
        <ul className="max-h-36 overflow-auto rounded border border-border">
          {choices.map((option) => (
            <li key={option.id}>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  choose(
                    multiple
                      ? [
                          ...selected.filter((item) => item.id !== option.id),
                          option,
                        ]
                      : [option],
                  );
                  setChoices([]);
                }}
              >
                {kind === "user" && <DiscordAvatar profile={option} />}
                {option.name}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
