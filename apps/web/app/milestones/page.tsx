import { Field, FieldGroup, FieldLabel } from "../../components/ui/field";
import { Card } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { Button } from "../../components/ui/button";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  canAdministerProject,
  projectsWithMilestones,
  type Milestone,
} from "@threadtracker/core";
import { actor } from "../../auth";
import { FormDialog } from "../../components/dialog";

function MilestoneForm({
  project,
  item,
}: {
  project: string;
  item?: Milestone;
}) {
  return (
    <form className="grid gap-3" method="post" action="/api/tracker">
      <FieldGroup className="gap-3">
        <Input type="hidden" name="action" value="milestone" />
        <Input type="hidden" name="project" value={project} />
        <Input type="hidden" name="id" value={item?.id ?? ""} />
        <Field>
          <FieldLabel
            htmlFor={`milestone-name-${project}-${item?.id ?? "new"}`}
          >
            表示名
          </FieldLabel>
          <Input
            id={`milestone-name-${project}-${item?.id ?? "new"}`}
            name="name"
            defaultValue={item?.name}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`milestone-due-${project}-${item?.id ?? "new"}`}>
            目標日
          </FieldLabel>
          <Input
            id={`milestone-due-${project}-${item?.id ?? "new"}`}
            type="text"
            placeholder="YYYY-MM-DD"
            pattern={String.raw`[0-9]{4}-[0-9]{2}-[0-9]{2}`}
            maxLength={10}
            title="年-月-日（YYYY-MM-DD）"
            name="due"
            defaultValue={item?.due?.slice(0, 10)}
          />
        </Field>
        <Field>
          <FieldLabel
            htmlFor={`milestone-description-${project}-${item?.id ?? "new"}`}
          >
            説明
          </FieldLabel>
          <Textarea
            id={`milestone-description-${project}-${item?.id ?? "new"}`}
            name="description"
            defaultValue={item?.description}
          />
        </Field>
        <Button type="submit">保存</Button>
      </FieldGroup>
    </form>
  );
}

export default async function Milestones() {
  const user = await actor();
  if (!user) redirect("/");
  return (
    <>
      <h1 className="mb-5 text-2xl font-bold">マイルストーン</h1>
      <div className="grid gap-4">
        {(await projectsWithMilestones(user)).map((project) => (
          <Card className="gap-0 p-5 space-y-3" key={project.id}>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{project.name}</h2>
              {canAdministerProject(user, project) && (
                <FormDialog title="マイルストーンを作成">
                  <MilestoneForm project={project.id} />
                </FormDialog>
              )}
            </div>
            {project.milestones.map((item) => (
              <div
                className="flex flex-wrap items-center gap-4 border-t border-border py-3"
                key={item.id}
              >
                <span title={item.id} className="text-xs text-muted-foreground">
                  {item.id.slice(0, 8)}
                </span>
                <Link
                  href={`/tickets?milestone=${item.id}&project=${project.id}`}
                >
                  {item.name}
                </Link>
                <span>{item.due?.slice(0, 10) ?? "目標日なし"}</span>
                <span className="flex-1">{item.description}</span>
                {canAdministerProject(user, project) && (
                  <FormDialog title="編集">
                    <MilestoneForm project={project.id} item={item} />
                  </FormDialog>
                )}
              </div>
            ))}
          </Card>
        ))}
      </div>
    </>
  );
}
