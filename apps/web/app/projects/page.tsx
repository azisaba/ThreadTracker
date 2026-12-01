import { optionColorStyle } from "../../components/option-color";
import { Field, FieldGroup, FieldLabel } from "../../components/ui/field";
import { CheckboxField } from "../../components/checkbox-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "../../components/ui/native-select";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { Button } from "../../components/ui/button";
import { redirect } from "next/navigation";
import {
  canCreateProject,
  configuration,
  fieldKinds,
  projects,
  type Option,
} from "@threadtracker/core";
import { actor, DiscordAuthUnavailable } from "../../auth";
import { FormDialog } from "../../components/dialog";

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
            readOnly={Boolean(item)}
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
                  <FieldLabel htmlFor="project-roles">運用ロール ID</FieldLabel>
                  <Input
                    id="project-roles"
                    name="roles"
                    placeholder="カンマ区切り"
                    required
                  />
                </Field>
                <Button type="submit">作成</Button>
              </FieldGroup>
            </form>
          </FormDialog>
        )}
      </div>
      <div className="grid gap-4">
        {projects(user).map((project) => {
          const config = configuration(user, project.id);
          return (
            <Card className="gap-0 p-5 space-y-5" key={project.id}>
              <h2 className="text-lg font-semibold">
                {project.name}{" "}
                <span className="text-sm text-muted-foreground">
                  {project.prefix}
                </span>
              </h2>
              <FormDialog title="接頭辞を変更">
                <form action="/api/tracker" method="post">
                  <FieldGroup className="gap-3">
                    <Input
                      type="hidden"
                      name="action"
                      value="rename-project-prefix"
                    />
                    <Input type="hidden" name="project" value={project.id} />
                    <Field>
                      <FieldLabel htmlFor={`rename-prefix-${project.id}`}>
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
              <div className="space-y-2">
                <h3 className="font-medium">Discord 連携先</h3>
                <ul className="space-y-2 text-sm">
                  {config.destinations.map((channel) => (
                    <li
                      className="flex flex-wrap items-center gap-2"
                      key={channel.id}
                    >
                      <span className="break-all">
                        {channel.guild} / {channel.id} ·{" "}
                        {channel.external ? "外部用" : "内部用"}
                        {channel.forum ? " · フォーラム" : ""}
                      </span>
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
                          <Input type="hidden" name="id" value={channel.id} />
                          <p>
                            チャンネル {channel.id}{" "}
                            の登録を削除します。この連携先からの自動起票や、新規チケットの紐づけが停止します。既存チケットの紐づけは維持されます。
                          </p>
                          <Button type="submit" variant="destructive">
                            削除する
                          </Button>
                        </form>
                      </FormDialog>
                    </li>
                  ))}
                </ul>
                <FormDialog title="連携先を追加">
                  <form
                    className="grid gap-3"
                    action="/api/tracker"
                    method="post"
                  >
                    <FieldGroup className="gap-3">
                      <Input type="hidden" name="action" value="destination" />
                      <Input type="hidden" name="project" value={project.id} />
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
              {["status", "priority"].map((kind) => (
                <div
                  className="space-y-2 border-t border-slate-100 pt-3"
                  key={kind}
                >
                  <h3 className="font-medium">
                    {kind === "status" ? "ステータス" : "優先度"}
                  </h3>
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
                          </FormDialog>
                        </li>
                      ))}
                  </ul>
                  <FormDialog title="項目を追加">
                    <OptionForm project={project.id} kind={kind} />
                  </FormDialog>
                </div>
              ))}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <h3 className="font-medium">カスタムフィールド</h3>
                <ul>
                  {config.fields.map((field) => (
                    <li key={field.id}>
                      {field.name} · {field.kind}
                    </li>
                  ))}
                </ul>
                <FormDialog title="フィールドを追加">
                  <form
                    className="grid gap-3"
                    action="/api/tracker"
                    method="post"
                  >
                    <FieldGroup className="gap-3">
                      <Input type="hidden" name="action" value="field" />
                      <Input type="hidden" name="project" value={project.id} />
                      <Field>
                        <FieldLabel htmlFor={`custom-field-name-${project.id}`}>
                          名前
                        </FieldLabel>
                        <Input
                          id={`custom-field-name-${project.id}`}
                          name="name"
                          required
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`custom-field-kind-${project.id}`}>
                          型
                        </FieldLabel>
                        <NativeSelect
                          id={`custom-field-kind-${project.id}`}
                          name="kind"
                        >
                          {fieldKinds.map((kind, index) => (
                            <NativeSelectOption key={kind} value={kind}>
                              {
                                [
                                  "文字列",
                                  "文字列の単一選択",
                                  "文字列の複数選択",
                                  "単一ユーザー選択",
                                  "複数ユーザー選択",
                                  "単一ロール選択",
                                  "複数ロール選択",
                                ][index]
                              }
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Field>
                        <FieldLabel
                          htmlFor={`custom-field-choices-${project.id}`}
                        >
                          文字列の選択肢（1 行に 1 件）
                        </FieldLabel>
                        <Textarea
                          id={`custom-field-choices-${project.id}`}
                          name="choices"
                        />
                      </Field>
                      <Button type="submit">追加</Button>
                    </FieldGroup>
                  </form>
                </FormDialog>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
