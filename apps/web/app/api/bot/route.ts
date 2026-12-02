import "../../../database";
import { createHash, timingSafeEqual } from "node:crypto";
import * as core from "@threadtracker/core";

const operations = {
  activeNotification: core.activeNotification,
  completeNotification: core.completeNotification,
  configuration: core.configuration,
  projects: core.projects,
  filteredTicketList: core.filteredTicketList,
  createForumTicket: core.createForumTicket,
  createLinkedTicket: core.createLinkedTicket,
  newTicketProjects: core.newTicketProjects,
  createTicket: core.createTicket,
  newTicketProject: core.newTicketProject,
  destination: core.destination,
  forumTagPlan: core.forumTagPlan,
  forumTagSyncError: core.forumTagSyncError,
  ingestForumTags: core.ingestForumTags,
  getTicket: core.getTicket,
  ingestMessage: core.ingestMessage,
  linkTicket: core.linkTicket,
  pending: core.pending,
  publicSummary: core.publicSummary,
  retryNotification: core.retryNotification,
  setTicket: core.setTicket,
  ticketAt: core.ticketAt,
  tickets: core.tickets,
  unlinkTicket: core.unlinkTicket,
};

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  const token = process.env.BOT_API_TOKEN;
  const authorization = request.headers.get("authorization") ?? "";
  if (
    !token ||
    token.length < 32 ||
    !timingSafeEqual(digest(authorization), digest(`Bearer ${token}`))
  ) {
    return new Response(null, { status: 401 });
  }

  try {
    const { operation, args } = await request.json();
    if (
      typeof operation !== "string" ||
      !Object.hasOwn(operations, operation) ||
      !Array.isArray(args)
    ) {
      return Response.json({ error: "無効な操作です" }, { status: 400 });
    }
    const call = operations[operation as keyof typeof operations] as (
      ...args: unknown[]
    ) => Promise<unknown>;
    return Response.json({ result: (await call(...args)) ?? null });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "操作に失敗しました" },
      { status: 400 },
    );
  }
}
