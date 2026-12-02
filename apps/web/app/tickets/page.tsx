import { TicketTypeSelect } from "../../components/ticket-type-select";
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
  configuration,
  deadlineDate,
  projects,
  tickets,
} from "@threadtracker/core";
import { actor } from "../../auth";
import { FormDialog } from "../../components/dialog";
import { TicketTable } from "../../components/ticket-table";

export default async function Tickets({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await actor();
  if (!user) redirect("/");
  const filter = await searchParams;
  const activeOnly =
    filter.active === "1" ||
    (filter.active === undefined && filter.filters !== "1");
  const allowed = await projects(user);
  const query = (filter.q ?? "").toString().toLowerCase();
  const now = new Date().toISOString();
  const rows = (await tickets(user)).filter(
    (item) =>
      (!filter.project || item.project === filter.project) &&
      (!filter.milestone || item.milestone === filter.milestone) &&
      (!filter.mine || JSON.parse(item.assignees).includes(user.id)) &&
      (!filter.unlinked || !item.channel) &&
      (!activeOnly || !item.done) &&
      (!filter.overdue || (!item.done && item.due && item.due < now)) &&
      (!query ||
        [item.key, item.id, item.title, item.description].some((text) =>
          text.toLowerCase().includes(query),
        )),
  );
  const configuredProjects = await Promise.all(
    allowed
      .filter((project) => !filter.project || project.id === filter.project)
      .map(async (project) => ({
        project,
        config: await configuration(user, project.id),
      })),
  );
  const milestones = configuredProjects.flatMap(({ project, config }) =>
    config.milestones.map((item) => ({ ...item, project: project.name })),
  );
  const projectOptions = Object.fromEntries(
    configuredProjects.map(({ project, config }) => [
      project.id,
      config.options.map(({ id, kind, name, color }) => ({
        id,
        kind,
        name,
        color,
      })),
    ]),
  );
  return (
    <>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold">チケット</h1>
        {allowed.length > 0 && (
          <FormDialog title="チケットを作成">
            <form className="grid gap-3" action="/api/tracker" method="post">
              <FieldGroup className="gap-3">
                <Input type="hidden" name="action" value="ticket" />
                <Field>
                  <FieldLabel htmlFor="create-ticket-project">
                    プロジェクト
                  </FieldLabel>
                  <NativeSelect
                    id="create-ticket-project"
                    name="project"
                    required
                    defaultValue={filter.project}
                  >
                    {allowed.map((project) => (
                      <NativeSelectOption key={project.id} value={project.id}>
                        {project.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="create-ticket-type">タイプ</FieldLabel>
                  <TicketTypeSelect
                    id="create-ticket-type"
                    name="type"
                    defaultValue="task"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="create-ticket-title">
                    タイトル
                  </FieldLabel>
                  <Input
                    id="create-ticket-title"
                    name="title"
                    maxLength={256}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="create-ticket-description">
                    説明
                  </FieldLabel>
                  <Textarea
                    id="create-ticket-description"
                    name="description"
                    rows={5}
                  />
                </Field>
                <Button type="submit">作成</Button>
              </FieldGroup>
            </form>
          </FormDialog>
        )}
      </div>
      <Card className="mb-4 border-border p-5">
        <form className="grid gap-4">
          <input type="hidden" name="filters" value="1" />
          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field className="min-w-0">
              <FieldLabel htmlFor="filter-q">チケットを検索</FieldLabel>
              <Input
                name="q"
                id="filter-q"
                placeholder="タイトル・説明・ID"
                defaultValue={filter.q}
              />
            </Field>
            <Field className="min-w-0">
              <FieldLabel htmlFor="filter-project">プロジェクト</FieldLabel>
              <NativeSelect
                name="project"
                id="filter-project"
                defaultValue={filter.project ?? ""}
              >
                <NativeSelectOption value="">
                  すべてのプロジェクト
                </NativeSelectOption>
                {allowed.map((project) => (
                  <NativeSelectOption key={project.id} value={project.id}>
                    {project.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field className="min-w-0">
              <FieldLabel htmlFor="filter-milestone">マイルストーン</FieldLabel>
              <NativeSelect
                name="milestone"
                id="filter-milestone"
                defaultValue={filter.milestone ?? ""}
              >
                <NativeSelectOption value="">
                  すべてのマイルストーン
                </NativeSelectOption>
                {milestones.map((item) => (
                  <NativeSelectOption key={item.id} value={item.id}>
                    {item.project} / {item.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </FieldGroup>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {(
                [
                  ["mine", "自分の担当"],
                  ["active", "未完了"],
                  ["unlinked", "未連携"],
                  ["overdue", "期限超過"],
                ] as const
              ).map(([key, label]) => (
                <CheckboxField
                  key={key}
                  name={key}
                  value="1"
                  defaultChecked={
                    key === "active" ? activeOnly : Boolean(filter[key])
                  }
                >
                  {label}
                </CheckboxField>
              ))}
            </div>
            <Button type="submit">絞り込む</Button>
          </div>
        </form>
      </Card>
      <TicketTable
        options={projectOptions}
        sortByDue={filter.sort === "due"}
        rows={rows.map((item) => ({
          id: item.id,
          project: item.project,
          status: item.status,
          priority: item.priority,
          key: item.key,
          title: item.title,
          type: item.type,
          description: item.description,
          assignees: item.assignees,
          priority_name: item.priority_name,
          priority_rank: item.priority_rank,
          due: item.due ? deadlineDate(item.due) : null,
          priority_color: item.priority_color,
          status_name: item.status_name,
          status_color: item.status_color,
          overdue: Boolean(!item.done && item.due && item.due < now),
        }))}
      />
    </>
  );
}
