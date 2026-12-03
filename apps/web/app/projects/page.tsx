import { cache, Suspense } from "react";
import { ForumTagDialog } from "../../components/forum-tag-dialog";
import { ChevronDown, Plus } from "lucide-react";
import { optionColorStyle } from "../../components/option-color";
import { Field, FieldGroup, FieldLabel } from "../../components/ui/field";
import { CheckboxField } from "../../components/checkbox-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "../../components/ui/native-select";
import { Card } from "../../components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../components/ui/collapsible";
import { Input } from "../../components/ui/input";
import { ProjectFieldDialog } from "../../components/project-field-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { Button } from "../../components/ui/button";
import { redirect } from "next/navigation";
import {
  canCreateProject,
  canAdministerProject,
  configuration,
  fieldKinds,
  projects,
  type Option,
  ticketTypes,
} from "@threadtracker/core";
import { actor, DiscordAuthUnavailable } from "../../auth";
import { FormDialog } from "../../components/dialog";

const discordDestinationName = cache(
  async (kind: "guilds" | "channels", id: string, guild?: string) => {
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token || !/^\d{17,20}$/.test(id)) return id;
    try {
      const response = await fetch(
        `https://discord.com/api/v10/${kind}/${id}`,
        {
          headers: { Authorization: `Bot ${token}` },
          cache: "no-store",
          signal: AbortSignal.timeout(2500),
        },
      );
      if (!response.ok) return id;
      const data = await response.json();
      if (data.id !== id || (guild && data.guild_id !== guild)) return id;
      return typeof data.name === "string" && data.name ? data.name : id;
    } catch {
      return id;
    }
  },
);

async function DiscordDestinationName({
  kind,
  id,
  guild,
}: {
  kind: "guilds" | "channels";
  id: string;
  guild?: string;
}) {
  return (
    <span title={id}>{await discordDestinationName(kind, id, guild)}</span>
  );
}

function OptionForm({
  project,
  kind,
  item,
}: {
  project: string;
  kind: string;
  item?: Option;
}) {
  return (
    <form className="grid gap-3" method="post" action="/api/tracker">
      <FieldGroup className="gap-3">
        <Input type="hidden" name="action" value="option" />
        <Input type="hidden" name="project" value={project} />
        <Input type="hidden" name="kind" value={kind} />
        <Input type="hidden" name="id" value={item?.id ?? ""} />
        <Field>
          <FieldLabel
            htmlFor={`option-name-${project}-${kind}-${item?.id ?? "new"}`}
          >
            表示名
          </FieldLabel>
          <Input
            id={`option-name-${project}-${kind}-${item?.id ?? "new"}`}
            name="name"
            defaultValue={item?.name}
            required
          />
        </Field>
        <Field>
          <FieldLabel
            htmlFor={`option-slug-${project}-${kind}-${item?.id ?? "new"}`}
          >
            slug
          </FieldLabel>
          <Input
            id={`option-slug-${project}-${kind}-${item?.id ?? "new"}`}
            name="slug"
            defaultValue={item?.slug}
            readOnly={Boolean(item) && kind !== "tag"}
            required
          />
        </Field>
        <Field>
          <FieldLabel
            htmlFor={`option-rank-${project}-${kind}-${item?.id ?? "new"}`}
          >
            表示順
          </FieldLabel>
          <Input
            id={`option-rank-${project}-${kind}-${item?.id ?? "new"}`}
            type="number"
            name="rank"
            defaultValue={item?.rank ?? 0}
            required
          />
        </Field>
        <Field>
          <FieldLabel
            htmlFor={`option-color-${project}-${kind}-${item?.id ?? "new"}`}
          >
            色
          </FieldLabel>
          <Input
            id={`option-color-${project}-${kind}-${item?.id ?? "new"}`}
            type="color"
            name="color"
            defaultValue={item?.color ?? "#64748b"}
          />
        </Field>
        {kind === "status" && (
          <CheckboxField name="done" defaultChecked={Boolean(item?.done)}>
            完了扱い
          </CheckboxField>
        )}
        <Button type="submit">保存</Button>
      </FieldGroup>
    </form>
  );
}

function DeleteOptionForm({
  project,
  item,
  options,
}: {
  project: string;
  item: Option;
  options: Option[];
}) {
  const replacements = options.filter(
    ({ kind, id }) => kind === item.kind && id !== item.id,
  );
  if (item.kind !== "tag" && !replacements.length)
    return (
      <p className="text-sm text-muted-foreground">
        最後の項目は削除できません。
      </p>
    );
  return (
    <FormDialog title={`「${item.name}」を削除`} triggerLabel="削除">
      <form method="post" action="/api/tracker" className="grid gap-3">
        <Input type="hidden" name="action" value="delete-option" />
        <Input type="hidden" name="project" value={project} />
        <Input type="hidden" name="id" value={item.id} />
        {item.kind === "tag" ? (
          <p>このタグは、付いているすべてのチケットから外れます。</p>
        ) : (
          <Field>
            <FieldLabel htmlFor={`replace-${item.id}`}>
              既存チケットの変更先
            </FieldLabel>
            <NativeSelect
              id={`replace-${item.id}`}
              name="replacement"
              defaultValue=""
              required
            >
              <NativeSelectOption value="" disabled>
                変更先を選択
              </NativeSelectOption>
              {replacements.map(({ id, name }) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        <p className="text-sm text-muted-foreground">
          この項目のフォーラムタグ設定も解除されます。
        </p>
        <Button type="submit" variant="destructive">
          削除する
        </Button>
      </form>
    </FormDialog>
  );
}

export default async function Projects() {
  let user;
  try {
    user = await actor();
  } catch (error) {
    if (!(error instanceof DiscordAuthUnavailable)) throw error;
    return (
      <Card className="gap-3 p-5">
        <h1 className="text-lg font-semibold">
          プロジェクトを読み込めませんでした
        </h1>
        <p>
          Discord
          での所属・ロール確認が一時的にできません。時間をおいて再試行してください。
        </p>
        <Button asChild className="self-start">
          <a href="/projects">再試行</a>
        </Button>
      </Card>
    );
  }
  if (!user) redirect("/");
  return (
    <>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold">プロジェクト</h1>
        {canCreateProject(user) && (
          <FormDialog title="プロジェクトを作成">
            <form className="grid gap-3" method="post" action="/api/tracker">
              <FieldGroup className="gap-3">
                <Input type="hidden" name="action" value="project" />
                <Field>
                  <FieldLabel htmlFor="project-name">名前</FieldLabel>
                  <Input id="project-name" name="name" required />
                </Field>
                <Field>
                  <FieldLabel htmlFor="project-prefix">
                    チケット番号の接頭辞
                  </FieldLabel>
                  <Input
                    id="project-prefix"
                    name="prefix"
                    placeholder="WEB"
                    pattern="[A-Za-z][A-Za-z0-9]{0,11}"
                    maxLength={12}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="project-roles">
                    管理者ロール ID
                  </FieldLabel>
                  <Input
                    id="project-roles"
                    name="roles"
                    placeholder="カンマ区切り"
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="project-operator-roles">
                    運用ロール ID（任意）
                  </FieldLabel>
                  <Input
                    id="project-operator-roles"
                    name="operatorRoles"
                    placeholder="カンマ区切り"
                  />
                </Field>
                <Button type="submit">作成</Button>
              </FieldGroup>
            </form>
          </FormDialog>
        )}
      </div>
      <div className="grid gap-4">
        {(await projects(user))
          .filter((project) => canAdministerProject(user, project))
          .map(async (project) => {
            const config = await configuration(user, project.id);
            return (
              <Collapsible key={project.id} asChild>
                <Card className="gap-0 p-5">
                  <h2 className="text-lg font-semibold">
                    <CollapsibleTrigger className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring">
                      <span>
                        {project.name}{" "}
                        <span className="text-sm text-muted-foreground">
                          {project.prefix}
                        </span>
                      </span>
                      <ChevronDown
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
                      />
                    </CollapsibleTrigger>
                  </h2>
                  <CollapsibleContent className="space-y-5 pt-5">
                    <div className="flex flex-wrap gap-2">
                      <FormDialog title="既定のチケットタイプ">
                        <form
                          action="/api/tracker"
                          method="post"
                          className="grid gap-3"
                        >
                          <Input
                            type="hidden"
                            name="action"
                            value="project-default-type"
                          />
                          <Input
                            type="hidden"
                            name="project"
                            value={project.id}
                          />
                          <Field>
                            <FieldLabel htmlFor={`default-type-${project.id}`}>
                              既定タイプ
                            </FieldLabel>
                            <NativeSelect
                              id={`default-type-${project.id}`}
                              name="type"
                              defaultValue={project.default_type ?? ""}
                            >
                              <NativeSelectOption value="">
                                標準（手動はタスク・自動はバグ）
                              </NativeSelectOption>
                              {[...ticketTypes].map(([value, name]) => (
                                <NativeSelectOption key={value} value={value}>
                                  {name}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </Field>
                          <Button type="submit">保存</Button>
                        </form>
                      </FormDialog>
                      <FormDialog title="プロジェクト名を変更">
                        <form action="/api/tracker" method="post">
                          <FieldGroup className="gap-3">
                            <Input
                              type="hidden"
                              name="action"
                              value="rename-project"
                            />
                            <Input
                              type="hidden"
                              name="project"
                              value={project.id}
                            />
                            <Field>
                              <FieldLabel
                                htmlFor={`rename-project-${project.id}`}
                              >
                                プロジェクト名
                              </FieldLabel>
                              <Input
                                id={`rename-project-${project.id}`}
                                name="name"
                                defaultValue={project.name}
                                required
                              />
                            </Field>
                            <Button type="submit">保存</Button>
                          </FieldGroup>
                        </form>
                      </FormDialog>
                      <FormDialog title="プロジェクトのロールを変更">
                        <form action="/api/tracker" method="post">
                          <FieldGroup className="gap-3">
                            <Input
                              type="hidden"
                              name="action"
                              value="update-project-roles"
                            />
                            <Input
                              type="hidden"
                              name="project"
                              value={project.id}
                            />
                            <Field>
                              <FieldLabel
                                htmlFor={`project-roles-${project.id}`}
                              >
                                管理者ロール ID
                              </FieldLabel>
                              <Input
                                id={`project-roles-${project.id}`}
                                name="roles"
                                defaultValue={(
                                  JSON.parse(project.roles) as string[]
                                ).join(", ")}
                                required
                              />
                            </Field>
                            <Field>
                              <FieldLabel
                                htmlFor={`project-operator-roles-${project.id}`}
                              >
                                運用ロール ID（任意）
                              </FieldLabel>
                              <Input
                                id={`project-operator-roles-${project.id}`}
                                name="operatorRoles"
                                defaultValue={(
                                  JSON.parse(project.operator_roles) as string[]
                                ).join(", ")}
                              />
                            </Field>
                            <p className="text-sm text-muted-foreground">
                              管理者はプロジェクト設定とチケットを編集できます。運用ロールはチケットの起票・編集ができます。複数の
                              ID はカンマで区切ってください。
                            </p>
                            <Button type="submit">保存</Button>
                          </FieldGroup>
                        </form>
                      </FormDialog>
                      <FormDialog title="接頭辞を変更">
                        <form action="/api/tracker" method="post">
                          <FieldGroup className="gap-3">
                            <Input
                              type="hidden"
                              name="action"
                              value="rename-project-prefix"
                            />
                            <Input
                              type="hidden"
                              name="project"
                              value={project.id}
                            />
                            <Field>
                              <FieldLabel
                                htmlFor={`rename-prefix-${project.id}`}
                              >
                                チケット番号の接頭辞
                              </FieldLabel>
                              <Input
                                id={`rename-prefix-${project.id}`}
                                name="prefix"
                                defaultValue={project.prefix}
                                pattern="[A-Za-z][A-Za-z0-9]{0,11}"
                                maxLength={12}
                                required
                              />
                            </Field>
                            <Button type="submit">保存</Button>
                          </FieldGroup>
                        </form>
                      </FormDialog>
                    </div>
                    <div className="space-y-2">
                      <h3 className="font-medium">Discord 連携先</h3>
                      <Table aria-label="Discord 連携先">
                        <TableHeader>
                          <TableRow>
                            <TableHead scope="col">サーバー名</TableHead>
                            <TableHead scope="col">チャンネル名</TableHead>
                            <TableHead scope="col">用途</TableHead>
                            <TableHead scope="col">フォーラム</TableHead>
                            <TableHead scope="col">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {config.destinations.map((channel) => (
                            <TableRow key={channel.id}>
                              <TableCell>
                                <Suspense fallback={channel.guild}>
                                  <DiscordDestinationName
                                    kind="guilds"
                                    id={channel.guild}
                                  />
                                </Suspense>
                              </TableCell>
                              <TableCell>
                                <Suspense fallback={channel.id}>
                                  <DiscordDestinationName
                                    kind="channels"
                                    id={channel.id}
                                    guild={channel.guild}
                                  />
                                </Suspense>
                              </TableCell>
                              <TableCell>
                                {channel.external ? "外部用" : "内部用"}
                              </TableCell>
                              <TableCell>
                                {channel.forum ? "はい" : "—"}
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-wrap items-center gap-2">
                                  {Boolean(channel.forum) && (
                                    <ForumTagDialog
                                      project={project.id}
                                      forum={channel.id}
                                      fields={config.fields}
                                      types={[...ticketTypes].map(
                                        ([id, name]) => ({
                                          id: `type:${id}`,
                                          name,
                                        }),
                                      )}
                                      options={config.options.map(
                                        ({ id, kind, name }) => ({
                                          id,
                                          kind,
                                          name,
                                        }),
                                      )}
                                    />
                                  )}
                                  <FormDialog title="連携先を削除">
                                    <form
                                      className="grid gap-3"
                                      action="/api/tracker"
                                      method="post"
                                    >
                                      <Input
                                        type="hidden"
                                        name="action"
                                        value="remove-destination"
                                      />
                                      <Input
                                        type="hidden"
                                        name="project"
                                        value={project.id}
                                      />
                                      <Input
                                        type="hidden"
                                        name="id"
                                        value={channel.id}
                                      />
                                      <p>
                                        チャンネル {channel.id}{" "}
                                        の登録を削除します。この連携先からの自動起票や、新規チケットの紐づけが停止します。既存チケットの紐づけは維持されます。
                                      </p>
                                      <Button
                                        type="submit"
                                        variant="destructive"
                                      >
                                        削除する
                                      </Button>
                                    </form>
                                  </FormDialog>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                          {config.destinations.length === 0 && (
                            <TableRow>
                              <TableCell
                                colSpan={5}
                                className="text-muted-foreground"
                              >
                                Discord 連携先がありません。
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                      <FormDialog title="連携先を追加">
                        <form
                          className="grid gap-3"
                          action="/api/tracker"
                          method="post"
                        >
                          <FieldGroup className="gap-3">
                            <Input
                              type="hidden"
                              name="action"
                              value="destination"
                            />
                            <Input
                              type="hidden"
                              name="project"
                              value={project.id}
                            />
                            <Field>
                              <FieldLabel
                                htmlFor={`destination-channel-${project.id}`}
                              >
                                チャンネル ID
                              </FieldLabel>
                              <Input
                                id={`destination-channel-${project.id}`}
                                name="id"
                                required
                              />
                            </Field>
                            <CheckboxField name="external" defaultChecked>
                              外部用
                            </CheckboxField>
                            <CheckboxField name="forum">
                              フォーラム（新規投稿から自動起票）
                            </CheckboxField>
                            <Button type="submit">追加</Button>
                          </FieldGroup>
                        </form>
                      </FormDialog>
                    </div>
                    {[
                      ["status", "ステータス"],
                      ["priority", "優先度"],
                      ["tag", "タグ"],
                    ].map(([kind, label]) => (
                      <div
                        className="space-y-2 border-t border-slate-100 pt-3"
                        key={kind}
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="font-medium">{label}</h3>
                          <FormDialog
                            title={`${label}を追加`}
                            triggerIcon={<Plus aria-hidden />}
                          >
                            <OptionForm project={project.id} kind={kind} />
                          </FormDialog>
                        </div>
                        <ul className="flex flex-wrap gap-2">
                          {config.options
                            .filter((option) => option.kind === kind)
                            .map((option) => (
                              <li key={option.id}>
                                <FormDialog
                                  title={option.name}
                                  triggerStyle={optionColorStyle(option.color)}
                                >
                                  <OptionForm
                                    project={project.id}
                                    kind={kind}
                                    item={option}
                                  />
                                  <DeleteOptionForm
                                    project={project.id}
                                    item={option}
                                    options={config.options}
                                  />
                                </FormDialog>
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium">カスタムフィールド</h3>
                        <ProjectFieldDialog
                          project={project.id}
                          kinds={fieldKinds}
                        />
                      </div>
                      <Table aria-label="カスタムフィールド">
                        <TableHeader>
                          <TableRow>
                            <TableHead scope="col">名前</TableHead>
                            <TableHead scope="col">型</TableHead>
                            <TableHead scope="col">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {config.fields.map((field) => (
                            <TableRow key={field.id}>
                              <TableCell className="whitespace-normal break-words">
                                {field.name}
                              </TableCell>
                              <TableCell>{field.kind}</TableCell>
                              <TableCell>
                                <div className="flex gap-2">
                                  <ProjectFieldDialog
                                    project={project.id}
                                    kinds={fieldKinds}
                                    field={field}
                                  />
                                  <ProjectFieldDialog
                                    project={project.id}
                                    kinds={fieldKinds}
                                    field={field}
                                    remove
                                  />
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                          {config.fields.length === 0 && (
                            <TableRow>
                              <TableCell
                                colSpan={3}
                                className="text-muted-foreground"
                              >
                                カスタムフィールドがありません。
                              </TableCell>
                            </TableRow>
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Card>
              </Collapsible>
            );
          })}
      </div>
    </>
  );
}
