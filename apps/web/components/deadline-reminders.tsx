import type { deadlineReminders } from "@threadtracker/core";
import { FormDialog } from "./dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Schedule = Awaited<ReturnType<typeof deadlineReminders>>[number];

function reminderDateTime(runAt: number) {
  return new Date(runAt + 9 * 3600000).toISOString().slice(0, 16);
}

function ReminderForm({
  ticket,
  reminder,
}: {
  ticket: string;
  reminder?: Schedule;
}) {
  return (
    <form action="/api/tracker" method="post" className="grid gap-3">
      <input type="hidden" name="action" value="save-deadline-reminder" />
      <input type="hidden" name="id" value={ticket} />
      {reminder && <input type="hidden" name="reminder" value={reminder.id} />}
      <label className="grid gap-1 text-sm">
        通知日時（JST）
        <Input
          type="datetime-local"
          name="runAt"
          required
          defaultValue={
            reminder ? reminderDateTime(reminder.run_at) : undefined
          }
        />
      </label>
      <Button type="submit">保存</Button>
    </form>
  );
}

export function DeadlineReminders({
  ticket,
  reminders,
}: {
  ticket: string;
  reminders: Schedule[];
}) {
  return (
    <section aria-label="期限通知" className="space-y-2">
      <h3 className="text-sm font-medium">期限通知（JST）</h3>
      <p className="text-xs text-muted-foreground">
        通知は未完了チケットの内部 Discord 連携先に送信されます。
      </p>
      {reminders.length ? (
        <ul className="space-y-2">
          {reminders.map((reminder) => (
            <li
              key={reminder.id}
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              <time dateTime={new Date(reminder.run_at).toISOString()}>
                {reminderDateTime(reminder.run_at).replace("T", " ")}
              </time>
              <FormDialog title="通知日時を編集" triggerLabel="編集">
                <ReminderForm ticket={ticket} reminder={reminder} />
              </FormDialog>
              <form action="/api/tracker" method="post">
                <input
                  type="hidden"
                  name="action"
                  value="delete-deadline-reminder"
                />
                <input type="hidden" name="id" value={ticket} />
                <input type="hidden" name="reminder" value={reminder.id} />
                <Button type="submit" variant="outline" size="sm">
                  削除
                </Button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          予定されている通知はありません。
        </p>
      )}
      <FormDialog title="期限通知を追加">
        <ReminderForm ticket={ticket} />
      </FormDialog>
    </section>
  );
}
