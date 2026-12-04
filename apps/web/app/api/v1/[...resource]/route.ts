import {
  activities,
  addComment,
  configuration,
  createTicket,
  getTicket,
  getTicketByReference,
  projects,
  setTicket,
  tickets,
  type Ticket,
} from "@threadtracker/core";
import { DiscordAuthUnavailable } from "../../../../auth";
import { authenticatePersonalToken } from "../../../../personal-tokens";

type Context = { params: Promise<{ resource: string[] }> };

function response(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(status === 401 ? { "WWW-Authenticate": "Bearer" } : {}),
    },
  });
}

function ticketResponse(ticket: Ticket) {
  return {
    id: ticket.id,
    key: ticket.key,
    project: ticket.project,
    title: ticket.title,
    description: ticket.description,
    type: ticket.type,
    reporter: ticket.reporter,
    status: ticket.status,
    priority: ticket.priority,
    due: ticket.due,
    milestone: ticket.milestone,
    assignees: JSON.parse(ticket.assignees),
    tags: JSON.parse(ticket.tags),
    fields: JSON.parse(ticket.fields),
  };
}

async function handle(request: Request, { params }: Context) {
  try {
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer (\S+)$/i)?.[1];
    const credential = token ? await authenticatePersonalToken(token) : null;
    if (!credential) return response({ error: "invalid_token" }, 401);
    const { actor, writable } = credential;
    const { resource } = await params;
    const [collection, reference, child] = resource;
    const method = request.method;
    if (method !== "GET" && !writable)
      return response({ error: "read_only_token" }, 403);
    if (method === "GET" && collection === "projects") {
      if (resource.length === 1) {
        return response({
          projects: (await projects(actor)).map(
            ({ id, name, prefix, default_type }) => ({
              id,
              name,
              prefix,
              defaultType: default_type,
            }),
          ),
        });
      }
      if (resource.length === 2) {
        const project = (await projects(actor)).find(
          ({ id }) => id === reference,
        );
        if (!project) return response({ error: "not_found" }, 404);
        const { options, fields, milestones } = await configuration(
          actor,
          reference,
        );
        return response({
          id: project.id,
          name: project.name,
          prefix: project.prefix,
          defaultType: project.default_type,
          options: options.map(
            ({ id, kind, slug, name, rank, color, done }) => ({
              id,
              kind,
              slug,
              name,
              rank,
              color,
              done: Boolean(done),
            }),
          ),
          fields: fields.map(({ choices, ...field }) => ({
            ...field,
            choices: JSON.parse(choices),
          })),
          milestones,
        });
      }
    }
    if (collection !== "tickets") return response({ error: "not_found" }, 404);
    if (resource.length === 1 && method === "GET") {
      const query = new URL(request.url).searchParams;
      const project = query.get("project");
      const limit = Number(query.get("limit") ?? 50);
      const offset = Number(query.get("offset") ?? 0);
      if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      )
        return response({ error: "invalid_pagination" }, 400);
      const rows = (await tickets(actor)).filter(
        (ticket) => !project || ticket.project === project,
      );
      return response({
        tickets: rows.slice(offset, offset + limit).map(ticketResponse),
        nextOffset: offset + limit < rows.length ? offset + limit : null,
      });
    }
    if (resource.length === 1 && method === "POST") {
      const input = await request.json().catch(() => null);
      if (
        typeof input?.project !== "string" ||
        typeof input.title !== "string" ||
        (input.description !== undefined &&
          typeof input.description !== "string") ||
        (input.type !== undefined && typeof input.type !== "string")
      )
        return response({ error: "invalid_ticket" }, 400);
      const id = await createTicket(
        actor,
        input.project,
        input.title,
        input.description ?? "",
        input.type ?? "",
      );
      return response(ticketResponse(await getTicket(actor, id)), 201);
    }
    if (!(
      resource.length === 2 ||
      (resource.length === 3 && child === "comments" && method === "POST")
    ))
      return response({ error: "not_found" }, 404);
    const ticket = await getTicketByReference(actor, reference);
    if (resource.length === 2 && method === "GET")
      return response({
        ticket: ticketResponse(ticket),
        activity: await activities(actor, ticket.id),
      });
    const input = await request.json().catch(() => null);
    if (resource.length === 2 && method === "PATCH") {
      const key = input?.key;
      const value = input?.value;
      if (
        ![
          "status",
          "priority",
          "type",
          "title",
          "description",
          "due",
          "milestone",
          "assignees",
          "tags",
          "fields",
        ].includes(key) ||
        !(
          typeof value === "string" ||
          (Array.isArray(value) &&
            value.every((item) => typeof item === "string"))
        ) ||
        (key === "fields" && typeof input.field !== "string")
      )
        return response({ error: "invalid_update" }, 400);
      await setTicket(actor, ticket.id, key, value, input.field);
      return response(ticketResponse(await getTicket(actor, ticket.id)));
    }
    if (resource.length === 3 && method === "POST") {
      if (typeof input?.body !== "string")
        return response({ error: "invalid_comment" }, 400);
      await addComment(actor, ticket.id, input.body);
      return response({ ok: true }, 201);
    }
    return response({ error: "method_not_allowed" }, 405);
  } catch (error) {
    if (error instanceof DiscordAuthUnavailable)
      return response({ error: "discord_unavailable" }, 503);
    if (
      error instanceof Error &&
      error.message === "チケットへのアクセス権がありません"
    )
      return response({ error: "not_found" }, 404);
    if (
      error instanceof Error &&
      error.message === "プロジェクトへのアクセス権がありません"
    )
      return response({ error: "not_found" }, 404);
    if (
      error instanceof Error &&
      /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(
        error.message,
      )
    )
      return response(
        { error: "invalid_request", message: error.message },
        400,
      );
    console.error("REST API request failed", error);
    return response({ error: "internal_error" }, 500);
  }
}

export { handle as GET, handle as POST, handle as PATCH };
