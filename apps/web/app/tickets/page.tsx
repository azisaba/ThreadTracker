import { CreateTicketDialog } from "../../components/create-ticket-dialog";
import { Field, FieldGroup, FieldLabel } from "../../components/ui/field";
import { CheckboxField } from "../../components/checkbox-field";
import {
  NativeSelect,
  NativeSelectOption,
} from "../../components/ui/native-select";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Button } from "../../components/ui/button";
import { redirect } from "next/navigation";
import { deadlineDate, ticketListData } from "@threadtracker/core";
import { getDiscordProfiles } from "../../discord-profiles";
import { actor } from "../../auth";
import { TicketTable } from "../../components/ticket-table";

export default async function Tickets({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await actor();
  if (!user) redirect("/");
  const filter = await searchParams;
  const activeOnly = filter.active === "1";
  const {
    allowed,
    rows: candidates,
    milestones,
    options,
    fields,
  } = await ticketListData(user, filter.project);
  const query = (filter.q ?? "").toString().toLowerCase();
  const now = new Date().toISOString();
  const rows = candidates.filter(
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
  const projectNames = new Map(allowed.map(({ id, name }) => [id, name]));
  const projectOptions: Record<string, (typeof options)[number][]> = {};
  for (const option of options)
    (projectOptions[option.project] ??= []).push(option);
  return (
    <>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold">チケット</h1>
        {allowed.length > 0 && (
          <CreateTicketDialog
            projects={allowed}
            defaultProject={filter.project}
          />
        )}
      </div>
      <Card className="mb-4 border-border p-5">
        <form className="grid gap-4">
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
                    {projectNames.get(item.project)} / {item.name}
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
        assigneeProfiles={getDiscordProfiles(
          rows.flatMap(({ assignees }) => JSON.parse(assignees) as string[]),
        )}
        options={projectOptions}
        customFields={fields.map(({ id, project, name }) => ({
          id,
          project,
          name: filter.project
            ? name
            : `${name}（${projectNames.get(project)}）`,
        }))}
        sortBy={
          filter.sort === "due" || filter.sort === "priority"
            ? filter.sort
            : "updated"
        }
        rows={rows.map((item) => ({
          id: item.id,
          project: item.project,
          status: item.status,
          priority: item.priority,
          key: item.key,
          title: item.title,
          type: item.type,
          description: item.description,
          fields: JSON.parse(item.fields) as Record<string, string | string[]>,
          assignees: item.assignees,
          tags: JSON.parse(item.tags) as string[],
          priority_name: item.priority_name,
          priority_rank: item.priority_rank,
          updated_at: item.updated_at,
          update_activity_id: item.update_activity_id,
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
