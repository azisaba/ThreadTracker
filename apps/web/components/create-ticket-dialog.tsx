import { projectDefaultTicketType } from "@threadtracker/core";
import { TicketTypeSelect } from "./ticket-type-select";
import { Field, FieldGroup, FieldLabel } from "./ui/field";
import { NativeSelect, NativeSelectOption } from "./ui/native-select";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";
import { FormDialog } from "./dialog";

export function CreateTicketDialog({
  projects,
  defaultProject,
}: {
  projects: { id: string; name: string }[];
  defaultProject?: string;
}) {
  return (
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
              defaultValue={defaultProject}
            >
              {projects.map((project) => (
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
              defaultValue={projectDefaultTicketType}
              projectDefaultValue={projectDefaultTicketType}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="create-ticket-title">タイトル</FieldLabel>
            <Input
              id="create-ticket-title"
              name="title"
              maxLength={256}
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="create-ticket-description">説明</FieldLabel>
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
  );
}
