import { CreateTicketDialog } from "../components/create-ticket-dialog";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import Link from "next/link";
import { actor } from "../auth";
import { canCreateProject, projects, tickets } from "@threadtracker/core";

export default async function Home() {
  const user = await actor();
  if (!user)
    return (
      <Card className="gap-0 p-5 mx-auto mt-12 max-w-md space-y-4">
        <h1 className="text-2xl font-bold">ThreadTracker</h1>
        <p>Discord アカウントでログインしてチケットを管理します。</p>
        <Button asChild>
          <a href="/api/auth/login">Discord でログイン</a>
        </Button>
      </Card>
    );
  const allowed = await projects(user);
  if (!allowed.length)
    return (
      <p>
        {canCreateProject(user) ? (
          <Link href="/projects">プロジェクトを作成</Link>
        ) : (
          "閲覧できるプロジェクトがありません。"
        )}
      </p>
    );
  const items = (await tickets(user)).filter((item) => !item.done);
  const groups = [
    {
      name: "優先度の高いチケット",
      href: "/tickets?sort=priority&active=1",
      items,
    },
    {
      name: "自分の担当チケット",
      href: "/tickets?mine=1&active=1",
      items: items.filter((ticket) =>
        JSON.parse(ticket.assignees).includes(user.id),
      ),
    },
  ];
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">ダッシュボード</h1>
        <CreateTicketDialog projects={allowed} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {groups.map((group) => (
          <Card className="gap-0 p-5" key={group.name}>
            <h2 className="mb-3 font-semibold">
              <Link href={group.href}>{group.name}</Link>
            </h2>
            {group.items.length ? (
              <ul className="divide-y divide-slate-100">
                {group.items.slice(0, 10).map((ticket) => (
                  <li
                    key={ticket.id}
                    className="flex justify-between gap-4 py-2"
                  >
                    <Link href={`/tickets/${ticket.key}`}>
                      {ticket.key} · {ticket.title}
                    </Link>
                    <span
                      className="text-sm"
                      style={{ color: ticket.priority_color }}
                    >
                      {ticket.priority_name}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>該当するチケットはありません。</p>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
