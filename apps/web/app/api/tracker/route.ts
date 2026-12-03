import { NextRequest, NextResponse } from "next/server";
import { actor, actorFromToken } from "../../../auth";
import {
  activities,
  addComment,
  changeField,
  configuration,
  createField,
  createProject,
  createTicket,
  deleteDeadlineReminder,
  saveDeadlineReminder,
  editTicketText,
  FieldConfirmationRequired,
  forwardComment,
  forumTagSettings,
  saveForumTags,
  getTicketByReference,
  moveTicket,
  projects,
  projectAdminAccess,
  saveDestination,
  removeDestination,
  renameProject,
  renameProjectPrefix,
  saveMilestone,
  saveOption,
  setProjectDefaultType,
  deleteOption,
  setTicket,
  unlinkTicket,
  tickets,
  updateProjectRoles,
} from "@threadtracker/core";

function bearer(request: NextRequest) {
  return request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
}

async function availableForumTags(forum: string, guild: string) {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token || !/^\d{17,20}$/.test(forum))
    throw new Error("フォーラムタグを取得できません");
  const response = await fetch(
    `https://discord.com/api/v10/channels/${forum}`,
    {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new Error("Discord からフォーラムタグを取得できません");
  const channel = await response.json();
  if (
    channel.type !== 15 ||
    channel.guild_id !== guild ||
    !Array.isArray(channel.available_tags)
  )
    throw new Error("指定された連携先は Discord フォーラムではありません");
  return channel.available_tags as { id: string; name: string }[];
}

export async function GET(request: NextRequest) {
  const token = bearer(request);
  const user = token ? await actorFromToken(token) : await actor();
  if (!user) return new Response(null, { status: 401 });
  const { searchParams } = request.nextUrl;
  try {
    const id = searchParams.get("ticket");
    if (id) {
      const ticket = await getTicketByReference(user, id);
      return NextResponse.json({
        ticket,
        activity: await activities(user, ticket.id),
      });
    }
    const project = searchParams.get("project");
    const forum = searchParams.get("forum");
    if (project && forum) {
      const { guild, mappings } = await forumTagSettings(user, project, forum);
      return NextResponse.json({
        mappings,
        tags: await availableForumTags(forum, guild),
      });
    }
    if (project) return NextResponse.json(await configuration(user, project));
    return NextResponse.json({
      projects: await projects(user),
      tickets: await tickets(user),
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const token = bearer(request);
  if (!token && origin !== new URL(process.env.APP_URL ?? request.url).origin)
    return new Response(null, { status: 403 });
  const user = token ? await actorFromToken(token) : await actor();
  if (!user) return new Response(null, { status: 401 });
  const json = request.headers
    .get("content-type")
    ?.startsWith("application/json");
  let input: Record<string, unknown>;
  try {
    if (json) {
      input = await request.json();
      if (!input || typeof input !== "object" || Array.isArray(input))
        throw new Error();
    } else {
      const form = await request.formData();
      input = Object.fromEntries(form);
      if (form.has("multiple")) input.value = form.getAll("value");
    }
  } catch {
    return new Response("無効なリクエストです", { status: 400 });
  }
  const value = (key: string) =>
    typeof input?.[key] === "string" ? (input[key] as string) : "";
  const project = value("project");
  const id = value("id");
  let path = "/tickets";
  let created: string | undefined;
  let ticketKey: string | undefined;
  try {
    switch (value("action")) {
      case "project":
        created = await createProject(
          user,
          value("name"),
          value("roles").split(/[ ,]+/).filter(Boolean),
          value("prefix"),
          value("operatorRoles")
            .split(/[\s,]+/)
            .filter(Boolean),
        );
        path = "/projects";
        break;
      case "project-default-type":
        await setProjectDefaultType(user, project, value("type"));
        path = "/projects";
        break;
      case "rename-project":
        await renameProject(user, project, value("name"));
        path = "/projects";
        break;
      case "update-project-roles":
        await updateProjectRoles(
          user,
          project,
          value("roles")
            .split(/[\s,]+/)
            .filter(Boolean),
          value("operatorRoles")
            .split(/[\s,]+/)
            .filter(Boolean),
        );
        path = "/projects";
        break;
      case "rename-project-prefix":
        await renameProjectPrefix(user, project, value("prefix"));
        path = "/projects";
        break;
      case "destination": {
        await projectAdminAccess(user, project);
        const token = process.env.DISCORD_BOT_TOKEN;
        if (!token || !/^\d{17,20}$/.test(id))
          throw new Error("Discord チャンネルを確認できません");
        const response = await fetch(
          `https://discord.com/api/v10/channels/${id}`,
          {
            headers: { Authorization: `Bot ${token}` },
            cache: "no-store",
          },
        );
        if (!response.ok) throw new Error("Discord チャンネルを確認できません");
        const channel = await response.json();
        if (typeof channel.guild_id !== "string")
          throw new Error("サーバー内のチャンネルを指定してください");

        await saveDestination(
          user,
          project,
          id,
          value("external") === "on",
          value("forum") === "on",
          channel.guild_id,
        );
        path = "/projects";
        break;
      }
      case "forum-tags": {
        const { guild } = await forumTagSettings(user, project, id);
        const tags = await availableForumTags(id, guild);
        const mappings = Object.entries(input)
          .filter(
            ([key, tag]) =>
              key.startsWith("tag:") && typeof tag === "string" && tag,
          )
          .map(([key, tag]) => ({ id: key.slice(4), tag: tag as string }));
        if (mappings.some(({ tag }) => !tags.some((entry) => entry.id === tag)))
          throw new Error("利用できないフォーラムタグが指定されています");
        await saveForumTags(user, project, id, mappings, input.resync === true);
        path = "/projects";
        break;
      }
      case "remove-destination":
        await removeDestination(user, project, id);
        path = "/projects";
        break;
      case "delete-option":
        await deleteOption(user, project, id, value("replacement"));
        path = "/projects";
        break;
      case "option":
        await saveOption(user, project, {
          id,
          kind: value("kind"),
          slug: value("slug"),
          name: value("name"),
          color: value("color"),
          rank: Number(value("rank")),
          done: Number(value("done") === "on"),
        });
        path = "/projects";
        break;
      case "field":
        await createField(
          user,
          project,
          value("name"),
          value("kind"),
          value("choices")
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
        );
        path = "/projects";
        break;
      case "edit-field":
      case "delete-field":
        await changeField(
          user,
          project,
          id,
          value("expected"),
          input.confirmed === true,
          value("action") === "edit-field"
            ? {
                name: value("name"),
                kind: value("kind"),
                choices: value("choices")
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
              }
            : undefined,
        );
        path = "/projects";
        break;
      case "milestone":
        await saveMilestone(user, project, {
          id,
          name: value("name"),
          due: value("due"),
          description: value("description"),
        });
        path = "/milestones";
        break;
      case "ticket":
        created = await createTicket(
          user,
          project,
          value("title"),
          value("description"),
          value("type"),
        );
        ticketKey = (await getTicketByReference(user, created)).key;
        path = `/tickets/${ticketKey}`;
        break;
      case "move-ticket": {
        const moved = await moveTicket(
          user,
          id,
          value("source"),
          project,
          input.unlinkDiscord !== false && input.unlinkDiscord !== "off",
        );
        ticketKey = moved.key;
        path = `/tickets/${moved.key}`;
        break;
      }
      case "edit-ticket-text": {
        const ticket = await getTicketByReference(user, id);
        await editTicketText(
          user,
          ticket.id,
          value("title"),
          value("description"),
        );
        path = `/tickets/${ticket.key}`;
        break;
      }
      case "update": {
        const ticket = await getTicketByReference(user, id);
        const key = value("key");
        const raw = value("value");
        const localDue =
          !json && key === "due" && /^\d{4}-\d{2}-\d{2}$/.test(raw);
        const fieldValue = localDue ? `${raw}T23:59:59.999+09:00` : raw;
        await setTicket(
          user,
          ticket.id,
          key,
          Array.isArray(input.value)
            ? input.value.map((item) => {
                if (typeof item !== "string") throw new Error("無効な値です");
                return item;
              })
            : fieldValue,
          value("field"),
        );
        path = `/tickets/${ticket.key}`;
        break;
      }
      case "save-deadline-reminder":
      case "delete-deadline-reminder": {
        const ticket = await getTicketByReference(user, id);
        const reminder = value("reminder");
        const reminderId = reminder ? Number(reminder) : null;
        if (
          reminderId !== null &&
          (!Number.isSafeInteger(reminderId) || reminderId <= 0)
        )
          throw new Error("通知 ID が無効です");
        if (value("action") === "delete-deadline-reminder") {
          if (reminderId === null) throw new Error("通知 ID が必要です");
          await deleteDeadlineReminder(user, ticket.id, reminderId);
        } else {
          await saveDeadlineReminder(
            user,
            ticket.id,
            reminderId,
            value("runAt"),
          );
        }
        path = `/tickets/${ticket.key}`;
        break;
      }
      case "unlink-ticket": {
        const ticket = await getTicketByReference(user, id);
        await unlinkTicket(
          user,
          ticket.id,
          value("channel"),
          value("link") || null,
        );
        path = `/tickets/${ticket.key}`;
        break;
      }
      case "comment": {
        const ticket = await getTicketByReference(user, id);
        await addComment(user, ticket.id, value("body"));
        path = `/tickets/${ticket.key}`;
        break;
      }
      case "forward": {
        const ticket = await getTicketByReference(user, id);
        await forwardComment(
          user,
          ticket.id,
          Number(value("activity")),
          value("link"),
          value("body"),
        );
        path = `/tickets/${ticket.key}`;
        break;
      }
      default:
        return new Response("無効な操作です", { status: 400 });
    }
  } catch (error) {
    if (json && error instanceof FieldConfirmationRequired)
      return NextResponse.json(
        { confirmation: error.message },
        { status: 409 },
      );
    const message =
      error instanceof Error && !("code" in error)
        ? error.message
        : "操作に失敗しました";
    return json
      ? NextResponse.json({ error: message }, { status: 400 })
      : new Response(message, { status: 400 });
  }
  return json
    ? NextResponse.json({ ok: true, id: created, key: ticketKey })
    : NextResponse.redirect(
        new URL(path, process.env.APP_URL ?? request.url),
        303,
      );
}
