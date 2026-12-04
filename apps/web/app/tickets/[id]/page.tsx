import { DeadlineReminders } from "../../../components/deadline-reminders";
import { TicketTypeSelect } from "../../../components/ticket-type-select";
import { TicketAutosave } from "../../../components/ticket-autosave";
import { DiscordAvatar } from "../../../components/discord-avatar";
import { getDiscordProfiles } from "../../../discord-profiles";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { optionColorStyle } from "../../../components/option-color";
import { Field, FieldLabel } from "../../../components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "../../../components/ui/native-select";
import { Card } from "../../../components/ui/card";
import { Input } from "../../../components/ui/input";
import { Textarea } from "../../../components/ui/textarea";
import { Button } from "../../../components/ui/button";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ComponentProps, type ReactNode } from "react";
import {
  activityLabel,
  activityBody,
  deadlineDate,
  ticketDetail,
  projects,
} from "@threadtracker/core";
import { actor } from "../../../auth";
import { DiscordPicker } from "../../../components/discord-picker";
import { CheckboxField } from "../../../components/checkbox-field";
import { FormDialog } from "../../../components/dialog";

const jstDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo",
  dateStyle: "short",
  timeStyle: "medium",
});

function Edit({
  id,
  keyName,
  field,
  label,
  children,
}: {
  id: string;
  keyName: string;
  field?: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <TicketAutosave>
      <Input type="hidden" name="action" value="update" />
      <Input type="hidden" name="id" value={id} />
      <Input type="hidden" name="key" value={keyName} />
      {field && <Input type="hidden" name="field" value={field} />}
      <Field>
        <FieldLabel htmlFor={`edit-${field ?? keyName}`}>{label}</FieldLabel>
        {children}
      </Field>
    </TicketAutosave>
  );
}

type Profiles = ReturnType<typeof getDiscordProfiles>;

async function ProfileName({
  id,
  profiles,
}: {
  id: string;
  profiles: Profiles;
}) {
  const profile = (await profiles).get(id) ?? { id, name: "Discord ユーザー" };
  return (
    <>
      <DiscordAvatar profile={profile} />
      <span>{profile.name}</span>
    </>
  );
}

async function TicketDiscordPicker({
  profiles,
  ...props
}: Omit<ComponentProps<typeof DiscordPicker>, "profiles"> & {
  profiles: Profiles;
}) {
  const resolved = await profiles;
  return (
    <DiscordPicker
      {...props}
      profiles={props.initial.flatMap((id) => resolved.get(id) ?? [])}
    />
  );
}

export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await actor();
  if (!user) redirect("/");
  const { id: reference } = await params;
  const detail = await ticketDetail(user, reference);
  if (!detail) notFound();
  const { ticket, config, activity, reminders } = detail;
  if (reference !== ticket.id && reference !== ticket.key)
    redirect(`/tickets/${ticket.key}`);
  const id = ticket.id;
  const moveTargets = (await projects(user)).filter(
    ({ id }) => id !== ticket.project,
  );
  const assignees = JSON.parse(ticket.assignees) as string[];
  const forwardUnavailable =
    !ticket.channel || !ticket.link
      ? "外部 Discord への連携が必要です。"
      : ticket.external !== 1
        ? "現在の Discord 連携先は内部用です。"
        : !assignees.includes(user.id)
          ? "チケットの担当者が転送できます。"
          : null;
  const values = JSON.parse(ticket.fields) as Record<
    string,
    string | string[] | undefined
  >;
  const profiles = getDiscordProfiles([
    ticket.reporter,
    ...assignees,
    ...activity.map((entry) => entry.actor),
    ...config.fields
      .filter((field) => field.kind === "user" || field.kind === "users")
      .flatMap((field) => values[field.id] ?? []),
  ]);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        <Card className="gap-0 p-5 space-y-4">
          <div className="break-all text-xs text-muted-foreground">
            {ticket.key}
          </div>
          <h1 className="break-words text-3xl font-bold">{ticket.title}</h1>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            報告者
            <Suspense fallback={<span>読み込み中…</span>}>
              <ProfileName id={ticket.reporter} profiles={profiles} />
            </Suspense>
          </div>
          <div className="whitespace-pre-wrap break-words">
            {ticket.description || "説明なし"}
          </div>
          <div
            className={`grid w-fit max-w-full gap-2 self-start${moveTargets.length > 0 ? " sm:grid-cols-2" : ""}`}
          >
            {moveTargets.length > 0 && (
              <FormDialog title="プロジェクトを移動">
                <form
                  action="/api/tracker"
                  method="post"
                  className="grid gap-3"
                >
                  <Input type="hidden" name="action" value="move-ticket" />
                  <Input type="hidden" name="id" value={id} />
                  <Input type="hidden" name="source" value={ticket.project} />
                  <Field>
                    <FieldLabel htmlFor="move-project">
                      移動先プロジェクト
                    </FieldLabel>
                    <NativeSelect
                      id="move-project"
                      name="project"
                      defaultValue=""
                      required
                    >
                      <NativeSelectOption value="" disabled>
                        プロジェクトを選択
                      </NativeSelectOption>
                      {moveTargets.map(({ id, name, prefix }) => (
                        <NativeSelectOption key={id} value={id}>
                          {name}（{prefix}）
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                  <p className="text-sm text-muted-foreground">
                    移動先で新しい番号が付き、旧番号からも開けます。移動先のメンバーは既存の履歴を閲覧できます。
                    対応するタグ・カスタムフィールドの値を引き継ぎ、マイルストーンは解除します。
                  </p>
                  {ticket.channel && (
                    <div className="grid gap-1">
                      <Input type="hidden" name="unlinkDiscord" value="off" />
                      <CheckboxField
                        name="unlinkDiscord"
                        value="on"
                        defaultChecked
                      >
                        Discord 連携を解除する
                      </CheckboxField>
                      <p className="text-sm text-muted-foreground">
                        チェックを外すと、移動後も現在の連携先に通知が送られます。
                      </p>
                    </div>
                  )}
                  <Button type="submit">移動する</Button>
                </form>
              </FormDialog>
            )}
            <FormDialog title="タイトル・説明を編集">
              <form className="grid gap-4" action="/api/tracker" method="post">
                <Input type="hidden" name="action" value="edit-ticket-text" />
                <Input type="hidden" name="id" value={id} />
                <Field>
                  <FieldLabel htmlFor="edit-title">タイトル</FieldLabel>
                  <Input
                    id="edit-title"
                    name="title"
                    defaultValue={ticket.title}
                    maxLength={256}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-description">説明</FieldLabel>
                  <Textarea
                    id="edit-description"
                    name="description"
                    defaultValue={ticket.description}
                  />
                </Field>
                <Button type="submit">保存</Button>
              </form>
            </FormDialog>
          </div>
        </Card>
        <Card className="gap-0 p-5 space-y-4">
          <h2 className="text-lg font-semibold">コメントと履歴</h2>
          <form action="/api/tracker" method="post" className="grid gap-2">
            {ticket.external === 0 && ticket.channel && ticket.link && (
              <p className="text-xs text-muted-foreground">
                ここで投稿したコメントは内部用の Discord
                連携先にも送信されます。
              </p>
            )}
            <Input type="hidden" name="action" value="comment" />
            <Input type="hidden" name="id" value={id} />
            <Field>
              <FieldLabel htmlFor="comment-body">内部コメント</FieldLabel>
              <Textarea
                id="comment-body"
                name="body"
                placeholder="内部コメントを書く"
                aria-label="内部コメント"
                maxLength={2000}
                required
              />
            </Field>
            <Button type="submit" className="justify-self-start">
              コメントを追加
            </Button>
          </form>
          {activity.map((entry) => (
            <article
              className="space-y-2 border-t border-border pt-3"
              key={entry.id}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Suspense fallback={<span>読み込み中…</span>}>
                    <ProfileName id={entry.actor} profiles={profiles} />
                  </Suspense>
                </div>
                <span className="whitespace-nowrap">
                  {jstDateTime.format(
                    new Date(entry.created.replace(" ", "T") + "Z"),
                  )}{" "}
                  JST
                </span>
                <span>{activityLabel(entry.kind)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words">
                {activityBody(entry.kind, entry.body)}
              </p>
              {entry.kind === "コメント" &&
                (forwardUnavailable ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="outline" disabled>
                      外部に転送
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {forwardUnavailable}
                    </p>
                  </div>
                ) : (
                  <FormDialog title="外部に転送">
                    <form
                      action="/api/tracker"
                      method="post"
                      className="grid gap-2"
                    >
                      <Input type="hidden" name="action" value="forward" />
                      <Input type="hidden" name="id" value={id} />
                      <Input type="hidden" name="activity" value={entry.id} />
                      <Input
                        type="hidden"
                        name="link"
                        value={ticket.link ?? undefined}
                      />
                      <Input type="hidden" name="body" value={entry.body} />
                      <a
                        href={`https://discord.com/channels/${ticket.channel_guild}/${ticket.channel}`}
                      >
                        転送先を Discord で確認
                      </a>
                      <p className="whitespace-pre-wrap break-words">
                        {entry.body}
                      </p>
                      <Button type="submit">確認して転送する</Button>
                    </form>
                  </FormDialog>
                ))}
            </article>
          ))}
        </Card>
      </div>
      <Card className="gap-0 p-5 space-y-4">
        <h2 className="font-semibold">チケットの項目</h2>
        {(["status", "priority"] as const).map((key) => (
          <Edit
            key={key}
            id={id}
            keyName={key}
            label={key === "status" ? "ステータス" : "優先度"}
          >
            <Select name="value" defaultValue={ticket[key]}>
              <SelectTrigger id={`edit-${key}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {config.options
                  .filter((option) => option.kind === key)
                  .map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      <span
                        className="rounded-sm px-2 py-0.5"
                        style={optionColorStyle(option.color)}
                      >
                        {option.name}
                      </span>
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Edit>
        ))}
        {config.options.some(({ kind }) => kind === "tag") && (
          <form action="/api/tracker" method="post" className="grid gap-2">
            <Input type="hidden" name="action" value="update" />
            <Input type="hidden" name="id" value={id} />
            <Input type="hidden" name="key" value="tags" />
            <Input type="hidden" name="multiple" value="1" />
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">タグ</legend>
              <div className="flex flex-wrap gap-2">
                {config.options
                  .filter(({ kind }) => kind === "tag")
                  .map((tag) => (
                    <label
                      key={tag.id}
                      style={optionColorStyle(tag.color)}
                      className="inline-flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm"
                    >
                      <input
                        type="checkbox"
                        name="value"
                        value={tag.id}
                        defaultChecked={(
                          JSON.parse(ticket.tags) as string[]
                        ).includes(tag.id)}
                      />
                      {tag.name}
                    </label>
                  ))}
              </div>
            </fieldset>
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="justify-self-start"
            >
              タグを保存
            </Button>
          </form>
        )}
        <Edit id={id} keyName="type" label="タイプ">
          <TicketTypeSelect
            id="edit-type"
            name="value"
            defaultValue={ticket.type}
          />
        </Edit>
        <Edit id={id} keyName="assignees" label="担当者">
          <Suspense
            fallback={
              <span className="text-sm text-muted-foreground">読み込み中…</span>
            }
          >
            <TicketDiscordPicker
              id="edit-assignees"
              project={ticket.project}
              kind="user"
              initial={assignees}
              profiles={profiles}
              multiple
            />
          </Suspense>
        </Edit>
        <Edit id={id} keyName="due" label="期限（JST）">
          <Input
            id="edit-due"
            type="text"
            placeholder="YYYY-MM-DD"
            pattern={String.raw`[0-9]{4}-[0-9]{2}-[0-9]{2}`}
            maxLength={10}
            title="年-月-日（YYYY-MM-DD）"
            name="value"
            defaultValue={ticket.due ? deadlineDate(ticket.due) : undefined}
          />
        </Edit>
        {ticket.due && <DeadlineReminders ticket={id} reminders={reminders} />}
        <Edit id={id} keyName="milestone" label="マイルストーン">
          <NativeSelect
            id="edit-milestone"
            name="value"
            defaultValue={ticket.milestone ?? ""}
          >
            <NativeSelectOption value="">未設定</NativeSelectOption>
            {config.milestones.map((item) => (
              <NativeSelectOption key={item.id} value={item.id}>
                {item.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Edit>
        {config.fields.map((field) => {
          const value = values[field.id];
          const choices = JSON.parse(field.choices) as string[];
          return (
            <Edit
              key={field.id}
              id={id}
              keyName="fields"
              field={field.id}
              label={field.name}
            >
              {field.kind === "choice" || field.kind === "choices" ? (
                <>
                  {field.kind === "choices" && (
                    <Input type="hidden" name="multiple" value="1" />
                  )}
                  <NativeSelect
                    id={`edit-${field.id}`}
                    name="value"
                    multiple={field.kind === "choices"}
                    defaultValue={value ?? (field.kind === "choices" ? [] : "")}
                  >
                    {field.kind === "choice" && (
                      <NativeSelectOption value="">未設定</NativeSelectOption>
                    )}
                    {choices.map((choice) => (
                      <NativeSelectOption key={choice}>
                        {choice}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </>
              ) : field.kind === "text" ? (
                <Input
                  id={`edit-${field.id}`}
                  name="value"
                  defaultValue={typeof value === "string" ? value : ""}
                />
              ) : (
                <Suspense
                  fallback={
                    <span className="text-sm text-muted-foreground">
                      読み込み中…
                    </span>
                  }
                >
                  <TicketDiscordPicker
                    id={`edit-${field.id}`}
                    project={ticket.project}
                    kind={field.kind.startsWith("user") ? "user" : "role"}
                    multiple={field.kind === "users" || field.kind === "roles"}
                    initial={
                      Array.isArray(value) ? value : value ? [value] : []
                    }
                    profiles={profiles}
                  />
                </Suspense>
              )}
            </Edit>
          );
        })}
        {ticket.channel && (
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            <a
              className="text-blue-700"
              href={`https://discord.com/channels/${ticket.channel_guild}/${ticket.channel}`}
            >
              Discord の連携先
            </a>
            {ticket.channel_guild && (
              <a
                className="text-blue-700 hover:underline"
                href={`discord://-/channels/${ticket.channel_guild}/${ticket.channel}`}
              >
                (アプリで開く)
              </a>
            )}
            <FormDialog title="Discord の連携を解除">
              <form action="/api/tracker" method="post" className="grid gap-3">
                <input type="hidden" name="action" value="unlink-ticket" />
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="channel" value={ticket.channel} />
                <input type="hidden" name="link" value={ticket.link ?? ""} />
                <p>
                  このチケットと Discord の連携を解除します。チケットと Discord
                  の投稿は残ります。
                </p>
                <Button type="submit" variant="destructive">
                  連携を解除する
                </Button>
              </form>
            </FormDialog>
          </div>
        )}
      </Card>
    </div>
  );
}
