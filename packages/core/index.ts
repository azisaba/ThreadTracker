import { randomUUID } from "node:crypto";
import { db, transaction } from "@threadtracker/db";
export { db };

export type Actor = {
  id: string;
  guild: string;
  roles: string[];
  guilds?: string[];
};
export type Project = {
  id: string;
  guild: string;
  name: string;
  roles: string;
  operator_roles: string;
  default_type: string | null;
  prefix: string;
};
export type Option = {
  id: string;
  project: string;
  kind: string;
  slug: string;
  name: string;
  rank: number;
  color: string;
  done: number;
};
export type Destination = {
  guild: string;
  id: string;
  project: string;
  external: number;
  forum: number;
};
export type Field = { id: string; name: string; kind: string; choices: string };
export type Ticket = {
  key: string;
  id: string;
  project: string;
  title: string;
  description: string;
  type: string;
  reporter: string;
  status: string;
  priority: string;
  due: string | null;
  milestone: string | null;
  assignees: string;
  tags: string;
  fields: string;
  channel: string | null;
  channel_guild: string | null;
  link: string | null;
  external: number;
};
export type Activity = {
  id: number;
  actor: string;
  kind: string;
  body: string;
  created: string;
};
export type Milestone = {
  id: string;
  name: string;
  due: string | null;
  description: string;
};
export const fieldKinds = [
  "text",
  "choice",
  "choices",
  "user",
  "users",
  "role",
  "roles",
];
const discordId = /^\d{17,20}$/;

export function internalDiscordGuildIds(
  value = process.env.DISCORD_GUILD_ID ?? "",
) {
  const ids = value
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  requireThat(
    ids.every((id) => discordId.test(id)),
    "DISCORD_GUILD_ID に無効な ID が含まれています",
  );
  return [...new Set(ids)];
}

export function discordGuildIds(internalGuild: string) {
  return [
    ...new Set([
      ...internalDiscordGuildIds(),
      internalGuild,
      ...(process.env.DISCORD_EXTERNAL_GUILD_IDS ?? "")
        .split(/[ ,]+/)
        .filter(Boolean),
    ]),
  ];
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function projects(actor: Actor) {
  if (canCreateProject(actor))
    return (await db()
      .prepare("SELECT * FROM projects ORDER BY name")
      .all()) as Project[];
  return (
    (await db()
      .prepare(
        "SELECT * FROM projects WHERE guild IN (SELECT value FROM json_each(?)) ORDER BY name",
      )
      .all(
        JSON.stringify([
          ...new Set([actor.guild, ...internalDiscordGuildIds()]),
        ]),
      )) as Project[]
  ).filter(
    (project) =>
      canAdministerProject(actor, project) ||
      hasProjectRole(actor, project.operator_roles),
  );
}

function hasProjectRole(actor: Actor, roles: string) {
  return (JSON.parse(roles) as string[]).some((role) =>
    actor.roles.includes(role),
  );
}

export function canAdministerProject(actor: Actor, project: Project) {
  return canCreateProject(actor) || hasProjectRole(actor, project.roles);
}

export async function projectAccess(actor: Actor, id: string) {
  const project = (await projects(actor)).find((project) => project.id === id);
  requireThat(project, "プロジェクトへのアクセス権がありません");
  return project;
}

export async function projectAdminAccess(actor: Actor, id: string) {
  const project = await projectAccess(actor, id);
  requireThat(
    canAdministerProject(actor, project),
    "プロジェクトの管理者権限がありません",
  );
  return project;
}

export function canCreateProject(actor: Actor) {
  return (process.env.PROJECT_CREATOR_ROLE_IDS ?? "")
    .split(/[ ,]+/)
    .some((role) => actor.roles.includes(role));
}

async function checkProjectPrefix(prefix: string, project?: string) {
  requireThat(
    /^[A-Z][A-Z0-9]{0,11}$/.test(prefix),
    "接頭辞は英字で始まる12文字以内の英数字にしてください",
  );
  const owner = await db()
    .prepare("SELECT project FROM project_prefixes WHERE prefix = ?")
    .get(prefix);
  requireThat(
    !owner || owner.project === project,
    "この接頭辞はすでに使われています",
  );
}

export async function renameProject(actor: Actor, id: string, name: string) {
  await projectAdminAccess(actor, id);
  const trimmed = name.trim();
  requireThat(trimmed, "プロジェクト名を入力してください");
  await db()
    .prepare("UPDATE projects SET name = ? WHERE id = ?")
    .run(trimmed, id);
}

export async function updateProjectRoles(
  actor: Actor,
  id: string,
  roles: string[],
  operatorRoles: string[],
) {
  requireThat(
    roles.length &&
      [...roles, ...operatorRoles].every((role) => discordId.test(role)),
    "有効な管理者ロール ID を1件以上指定してください",
  );
  await transaction(async () => {
    await projectAdminAccess(actor, id);
    db()
      .prepare("UPDATE projects SET roles = ?, operator_roles = ? WHERE id = ?")
      .queue(
        JSON.stringify([...new Set(roles)]),
        JSON.stringify([...new Set(operatorRoles)]),
        id,
      );
  });
}

export async function renameProjectPrefix(
  actor: Actor,
  id: string,
  requestedPrefix: string,
) {
  const prefix = requestedPrefix.trim().toUpperCase();
  await transaction(async () => {
    await projectAdminAccess(actor, id);
    await checkProjectPrefix(prefix, id);
    db()
      .prepare(
        "INSERT INTO project_prefixes VALUES (?, ?) ON CONFLICT(prefix) DO NOTHING",
      )
      .queue(prefix, id);
    db()
      .prepare("UPDATE projects SET prefix = ? WHERE id = ?")
      .queue(prefix, id);
  });
}

export async function createProject(
  actor: Actor,
  name: string,
  roles: string[],
  requestedPrefix = "",
  operatorRoles: string[] = [],
) {
  requireThat(
    canCreateProject(actor),
    "プロジェクトを作成する権限がありません",
  );
  requireThat(
    name.trim() &&
      roles.length &&
      [...roles, ...operatorRoles].every((role) => discordId.test(role)),
    "名前と管理者ロール ID を指定してください",
  );
  return await transaction(async () => {
    const id = randomUUID();
    const prefix =
      requestedPrefix.trim().toUpperCase() ||
      `P${id.slice(0, 8).toUpperCase()}`;
    await checkProjectPrefix(prefix);
    db()
      .prepare(
        "INSERT INTO projects(id, guild, name, roles, prefix, operator_roles) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .queue(
        id,
        actor.guild,
        name.trim(),
        JSON.stringify([...new Set(roles)]),
        prefix,
        JSON.stringify([...new Set(operatorRoles)]),
      );
    db()
      .prepare("INSERT INTO project_prefixes VALUES (?, ?)")
      .queue(prefix, id);
    const presets = [
      [
        "status",
        [
          ["open", "オープン", "#64748b"],
          ["in-progress", "対応中", "#2563eb"],
          ["more-info-needed", "追加情報が必要", "#d97706"],
          ["confirming-fix", "修正確認待ち", "#7c3aed"],
          ["completed", "対応済み", "#15803d"],
          ["not-planned", "対応なし", "#475569"],
        ],
      ],
      [
        "priority",
        [
          ["lowest", "最低", "#64748b"],
          ["low", "低", "#2563eb"],
          ["medium", "中", "#a3e635"],
          ["high", "高", "#f45132"],
          ["highest", "最高", "#c084fc"],
        ],
      ],
    ] as const;
    for (const [kind, items] of presets) {
      items.forEach(([slug, label, color], index) =>
        db()
          .prepare("INSERT INTO options VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .queue(
            randomUUID(),
            id,
            kind,
            slug,
            label,
            index,
            color,
            Number(kind === "status" && index >= 4),
          ),
      );
    }
    return id;
  });
}

async function milestonesForProjects(ids: string[]) {
  if (!ids.length) return [];
  return (await db()
    .prepare(
      "SELECT * FROM milestones WHERE project IN (SELECT value FROM json_each(?)) ORDER BY due IS NULL, due, name",
    )
    .all(JSON.stringify(ids))) as (Milestone & { project: string })[];
}

export async function projectsWithMilestones(actor: Actor) {
  const allowed = await projects(actor);
  const milestones = await milestonesForProjects(allowed.map(({ id }) => id));
  const byProject = new Map<string, Milestone[]>();
  for (const item of milestones) {
    const items = byProject.get(item.project);
    if (items) items.push(item);
    else byProject.set(item.project, [item]);
  }
  return allowed.map((project) => ({
    ...project,
    milestones: byProject.get(project.id) ?? [],
  }));
}

export async function configuration(actor: Actor, project: string) {
  await projectAccess(actor, project);
  return configurationForProject(project);
}

async function configurationForProject(project: string) {
  const [options, milestones, fields, destinations] = await Promise.all([
    db()
      .prepare("SELECT * FROM options WHERE project = ? ORDER BY rank")
      .all(project),
    milestonesForProjects([project]),
    db()
      .prepare("SELECT * FROM fields WHERE project = ? ORDER BY name")
      .all(project),
    db().prepare("SELECT * FROM destinations WHERE project = ?").all(project),
  ]);
  return {
    options: options as Option[],
    milestones,
    fields: fields as Field[],
    destinations: destinations as Destination[],
  };
}

export async function saveDestination(
  actor: Actor,
  project: string,
  id: string,
  external: boolean,
  forum: boolean,
  guild = actor.guild,
) {
  await projectAdminAccess(actor, project);
  requireThat(
    discordGuildIds(actor.guild).includes(guild),
    "対象外の Discord サーバーです",
  );
  requireThat(
    guild === actor.guild ||
      internalDiscordGuildIds().includes(guild) ||
      external,
    "別サーバーの連携先は外部扱いにしてください",
  );
  requireThat(discordId.test(id), "Discord チャンネル ID が無効です");
  await db()
    .prepare(
      "INSERT INTO destinations(id, project, external, forum, guild) VALUES (?, ?, ?, ?, ?)",
    )
    .run(id, project, Number(external), Number(forum), guild);
}

export async function removeDestination(
  actor: Actor,
  project: string,
  id: string,
) {
  await projectAdminAccess(actor, project);
  requireThat(discordId.test(id), "Discord チャンネル ID が無効です");
  await db()
    .prepare("DELETE FROM destinations WHERE project = ? AND id = ?")
    .run(project, id);
}

export async function destination(channel: string, parent?: string | null) {
  return ((await db()
    .prepare("SELECT * FROM destinations WHERE id = ?")
    .get(channel)) ??
    (parent
      ? await db()
          .prepare("SELECT * FROM destinations WHERE id = ?")
          .get(parent)
      : undefined)) as Destination | undefined;
}

export async function saveOption(
  actor: Actor,
  project: string,
  input: Pick<
    Option,
    "id" | "kind" | "slug" | "name" | "rank" | "color" | "done"
  >,
) {
  await projectAdminAccess(actor, project);
  requireThat(
    ["status", "priority", "tag"].includes(input.kind) &&
      input.name.trim() &&
      /^#[\da-f]{6}$/i.test(input.color) &&
      Number.isSafeInteger(input.rank),
    "項目の設定が無効です",
  );
  if (!input.id || input.kind === "tag")
    requireThat(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug),
      "slug が無効です",
    );
  if (input.id) {
    requireThat(
      (
        await db()
          .prepare(
            "UPDATE options SET name=?, rank=?, color=?, done=?, slug=CASE WHEN kind='tag' THEN ? ELSE slug END WHERE id=? AND project=? AND kind=?",
          )
          .run(
            input.name,
            input.rank,
            input.color,
            Number(input.kind === "status" && Boolean(input.done)),
            input.slug,
            input.id,
            project,
            input.kind,
          )
      ).changes,
      "項目が見つかりません",
    );
    return;
  }
  await db()
    .prepare("INSERT INTO options VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(
      randomUUID(),
      project,
      input.kind,
      input.slug,
      input.name,
      input.rank,
      input.color,
      Number(input.kind === "status" && Boolean(input.done)),
    );
}

export async function deleteOption(
  actor: Actor,
  project: string,
  id: string,
  replacementId: string,
) {
  await transaction(async () => {
    await projectAdminAccess(actor, project);
    const option = await db()
      .prepare("SELECT kind FROM options WHERE project = ? AND id = ?")
      .get(project, id);
    requireThat(option, "項目が見つかりません");
    const { kind } = option;
    if (kind === "status" || kind === "priority") {
      const replacement = await db()
        .prepare(
          "SELECT id FROM options WHERE project = ? AND kind = ? AND id = ? AND id <> ?",
        )
        .get(project, kind, replacementId, id);
      requireThat(
        replacement,
        "同じ種類の変更先を指定してください。最後の項目は削除できません。",
      );
      db()
        .prepare(
          `UPDATE tickets SET ${kind} = ? WHERE project = ? AND ${kind} = ?`,
        )
        .queue(replacementId, project, id);
    } else {
      requireThat(kind === "tag", "削除できない項目です");
      db()
        .prepare(
          `UPDATE tickets SET tags = (
        SELECT json_group_array(value) FROM json_each(tickets.tags) WHERE value <> ?
      ) WHERE project = ? AND EXISTS (SELECT 1 FROM json_each(tickets.tags) WHERE value = ?)`,
        )
        .queue(id, project, id);
    }
    db()
      .prepare("DELETE FROM options WHERE project = ? AND id = ?")
      .queue(project, id);
  });
}

function defaultTicketOption(options: Option[], kind: "status" | "priority") {
  const candidates = options
    .filter((option) => option.kind === kind)
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  return (
    candidates.find(
      ({ slug }) => slug === (kind === "status" ? "open" : "medium"),
    ) ??
    (kind === "status" ? candidates.find(({ done }) => !done) : undefined) ??
    candidates[0]
  );
}

const deadlineDateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tokyo",
  dateStyle: "short",
});

export function deadlineDate(iso: string) {
  return deadlineDateFormat.format(new Date(iso));
}

export function activityBody(kind: string, body: string) {
  if (kind !== "due") return body;
  return body.replace(
    /^(-# 期限が「)(\d{4}-\d{2}-\d{2}T[^」]+)(」に変更されました)$/,
    (original, prefix: string, iso: string, suffix: string) =>
      Number.isNaN(Date.parse(iso))
        ? original
        : prefix + deadlineDate(iso) + suffix,
  );
}

export function deadline(value: string) {
  requireThat(
    /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(
      value,
    ),
    "日付または UTC オフセット付きの日時を入力してください",
  );
  const date = new Date(value.length === 10 ? `${value}T23:59:59.999Z` : value);
  const day = new Date(value.slice(0, 10));
  requireThat(
    !Number.isNaN(date.valueOf()) &&
      day.toISOString().startsWith(value.slice(0, 10)),
    "日付が無効です",
  );
  return date.toISOString();
}

export async function saveMilestone(
  actor: Actor,
  project: string,
  input: Milestone,
) {
  await projectAdminAccess(actor, project);
  requireThat(input.name.trim(), "マイルストーン名を入力してください");
  const due = input.due ? deadline(input.due) : null;
  if (input.id) {
    requireThat(
      (
        await db()
          .prepare(
            "UPDATE milestones SET name=?, due=?, description=? WHERE id=? AND project=?",
          )
          .run(input.name, due, input.description, input.id, project)
      ).changes,
      "マイルストーンが見つかりません",
    );
    return;
  }
  await db()
    .prepare("INSERT INTO milestones VALUES (?, ?, ?, ?, ?)")
    .run(randomUUID(), project, input.name, due, input.description);
}

function validateField(name: string, kind: string, choices: string[]) {
  requireThat(
    name.trim() && fieldKinds.includes(kind),
    "フィールドの定義が無効です",
  );
  requireThat(
    !["choice", "choices"].includes(kind) || choices.length > 0,
    "選択肢が必要です",
  );
}

export class FieldConfirmationRequired extends Error {}

export async function changeField(
  actor: Actor,
  project: string,
  id: string,
  expected: string,
  confirmed: boolean,
  next?: { name: string; kind: string; choices: string[] },
) {
  if (next) validateField(next.name, next.kind, next.choices);
  await transaction(async () => {
    await projectAdminAccess(actor, project);
    const field = (await db()
      .prepare("SELECT * FROM fields WHERE id = ? AND project = ?")
      .get(id, project)) as Field | undefined;
    requireThat(field, "カスタムフィールドが見つかりません");
    requireThat(
      expected === JSON.stringify([field.name, field.kind, field.choices]),
      "フィールドの設定が変更されました。画面を開き直してください。",
    );

    const kindChanged = next?.kind !== field.kind;
    const choices = JSON.stringify([...new Set(next?.choices)]);
    const choicesRemoved =
      next &&
      ["choice", "choices"].includes(field.kind) &&
      (JSON.parse(field.choices) as string[]).some(
        (choice) => !next.choices.includes(choice),
      );
    if (!confirmed && (kindChanged || choicesRemoved)) {
      throw new FieldConfirmationRequired(
        !next
          ? "このフィールドと、チケットに入力済みの値が削除されます。"
          : kindChanged
            ? "型を変更すると、このフィールドに入力済みの値が削除されます。"
            : "削除した選択肢を使っているチケットから、その値が削除されます。",
      );
    }

    const path = `$.${JSON.stringify(id)}`;
    if (kindChanged) {
      db()
        .prepare(
          `UPDATE tickets SET fields = json_remove(fields, ?)
        WHERE project = ? AND json_type(fields, ?) IS NOT NULL`,
        )
        .queue(path, project, path);
    } else if (choicesRemoved && field.kind === "choice") {
      db()
        .prepare(
          `UPDATE tickets SET fields = json_remove(fields, ?)
        WHERE project = ? AND json_extract(fields, ?) NOT IN (SELECT value FROM json_each(?))`,
        )
        .queue(path, project, path, choices);
    } else if (choicesRemoved) {
      db()
        .prepare(
          `UPDATE tickets SET fields = json_set(fields, ?, json((
          SELECT json_group_array(entry.value) FROM json_each(tickets.fields, ?) entry
          WHERE entry.value IN (SELECT value FROM json_each(?))
        )))
        WHERE project = ? AND EXISTS (
          SELECT 1 FROM json_each(tickets.fields, ?) entry
          WHERE entry.value NOT IN (SELECT value FROM json_each(?))
        )`,
        )
        .queue(path, path, choices, project, path, choices);
    }

    if (kindChanged || choicesRemoved) {
      db()
        .prepare(
          "DELETE FROM forum_field_tags WHERE field_id = ? AND (? OR choice NOT IN (SELECT value FROM json_each(?)))",
        )
        .queue(id, Number(kindChanged), choices);
    }
    if (next) {
      db()
        .prepare(
          "UPDATE fields SET name = ?, kind = ?, choices = ? WHERE id = ? AND project = ?",
        )
        .queue(next.name, next.kind, choices, id, project);
    } else {
      db()
        .prepare("DELETE FROM fields WHERE id = ? AND project = ?")
        .queue(id, project);
    }
  });
}

export async function createField(
  actor: Actor,
  project: string,
  name: string,
  kind: string,
  choices: string[],
) {
  await projectAdminAccess(actor, project);
  validateField(name, kind, choices);
  await db()
    .prepare("INSERT INTO fields VALUES (?, ?, ?, ?, ?)")
    .run(
      randomUUID(),
      project,
      name,
      kind,
      JSON.stringify([...new Set(choices)]),
    );
}

const ticketColumns = "t.*, project.prefix || '-' || t.number AS key";
const ticketSource =
  "tickets t JOIN projects project ON project.id = t.project";

export async function tickets(actor: Actor) {
  return ticketsForProjects(
    (await projects(actor)).map((project) => project.id),
  );
}

export async function ticketListData(actor: Actor, selectedProject?: string) {
  const allowed = await projects(actor);
  const ids = allowed
    .filter(({ id }) => !selectedProject || id === selectedProject)
    .map(({ id }) => id);
  const [rows, milestones, options, fields] = await Promise.all([
    ticketsForProjects(ids),
    milestonesForProjects(ids),
    ids.length
      ? (db()
          .prepare(
            `SELECT project, id, kind, name, color FROM options
          WHERE project IN (SELECT value FROM json_each(?)) ORDER BY rank`,
          )
          .all(JSON.stringify(ids)) as Promise<
          Pick<Option, "project" | "id" | "kind" | "name" | "color">[]
        >)
      : [],
    ids.length
      ? (db()
          .prepare(
            "SELECT * FROM fields WHERE project IN (SELECT value FROM json_each(?)) ORDER BY name, id",
          )
          .all(JSON.stringify(ids)) as Promise<(Field & { project: string })[]>)
      : [],
  ]);
  return { allowed, rows, milestones, options, fields };
}

export async function filteredTicketList(
  actor: Actor,
  project: string,
  milestoneQuery: string,
  fieldQuery: string,
  fieldValue: string,
) {
  const { allowed, rows, milestones, fields } = await ticketListData(
    actor,
    project,
  );
  requireThat(
    project && allowed.some(({ id }) => id === project),
    "プロジェクトへのアクセス権がありません",
  );
  const resolve = <T extends { id: string; name: string }>(
    items: T[],
    query: string,
    label: string,
  ) => {
    const term = query.trim();
    if (!term) return undefined;
    const byId = items.find(({ id }) => id === term);
    if (byId) return byId;
    const matches = items.filter(
      ({ name }) => name.toLowerCase() === term.toLowerCase(),
    );
    requireThat(
      matches.length === 1,
      `${label}を特定できません。名前または ID を確認してください。`,
    );
    return matches[0];
  };
  const milestone = resolve(milestones, milestoneQuery, "マイルストーン");
  const field = resolve(fields, fieldQuery, "カスタムフィールド");
  const value = fieldValue.trim().toLowerCase();
  requireThat(field || !value, "カスタムフィールドを指定してください。");
  return rows
    .filter((row) => {
      if (milestone && row.milestone !== milestone.id) return false;
      if (!field) return true;
      const stored = (
        JSON.parse(row.fields) as Record<string, string | string[]>
      )[field.id];
      return [stored ?? []].flat().some((entry) => {
        if (!entry.trim()) return false;
        const candidate = entry.toLowerCase();
        return (
          !value ||
          (field.kind === "text"
            ? candidate.includes(value)
            : candidate === value)
        );
      });
    })
    .map(({ id, key, title, status_name }) => ({
      id,
      key,
      title,
      status: status_name,
    }));
}

async function ticketsForProjects(allowed: string[]) {
  if (!allowed.length) return [];
  return (await db()
    .prepare(
      `SELECT ${ticketColumns}, s.name AS status_name, s.color AS status_color, s.done AS done,
    p.name AS priority_name, p.color AS priority_color, p.rank AS priority_rank,
    COALESCE(latest.created, t.created) AS updated_at, COALESCE(latest.id, 0) AS update_activity_id
    FROM ${ticketSource} JOIN options s ON s.id=t.status JOIN options p ON p.id=t.priority
    LEFT JOIN activity latest ON latest.id = (
      SELECT id FROM activity WHERE ticket = t.id ORDER BY id DESC LIMIT 1
    )
    WHERE t.project IN (SELECT value FROM json_each(?))
    ORDER BY updated_at DESC, update_activity_id DESC, t.id`,
    )
    .all(JSON.stringify(allowed))) as (Ticket & {
    status_name: string;
    status_color: string;
    done: number;
    priority_name: string;
    priority_color: string;
    priority_rank: number;
    updated_at: string;
    update_activity_id: number;
  })[];
}

export async function ticketAt(channel: string) {
  return (await db()
    .prepare(`SELECT ${ticketColumns} FROM ${ticketSource} WHERE t.channel = ?`)
    .get(channel)) as Ticket | undefined;
}

export async function getTicket(actor: Actor, id: string) {
  const ticket = (await db()
    .prepare(`SELECT ${ticketColumns} FROM ${ticketSource} WHERE t.id = ?`)
    .get(id)) as Ticket | undefined;
  requireThat(ticket, "チケットへのアクセス権がありません");
  await projectAccess(actor, ticket.project);
  return ticket;
}

export async function getTicketByReference(actor: Actor, reference: string) {
  const match = /^([A-Z][A-Z0-9]{0,11})-([1-9]\d*)$/i.exec(reference.trim());
  if (!match) return await getTicket(actor, reference);
  const number = Number(match[2]);
  requireThat(
    Number.isSafeInteger(number),
    "チケットへのアクセス権がありません",
  );
  const ticket = (await db()
    .prepare(
      `SELECT ${ticketColumns} FROM ${ticketSource} WHERE t.id = (
        SELECT COALESCE(present.id, moved.ticket)
        FROM project_prefixes alias
        LEFT JOIN tickets present ON present.project = alias.project AND present.number = ?2
        LEFT JOIN ticket_redirects moved ON moved.project = alias.project AND moved.number = ?2
        WHERE alias.prefix = ?1
      )`,
    )
    .get(match[1], number)) as Ticket | undefined;
  requireThat(ticket, "チケットへのアクセス権がありません");
  await projectAccess(actor, ticket.project);
  return ticket;
}

export async function moveTicket(
  actor: Actor,
  id: string,
  source: string,
  destination: string,
  unlinkDiscord = true,
) {
  await transaction(async () => {
    const ticket = await getTicket(actor, id);
    requireThat(
      ticket.project === source,
      "チケットの移動元が変更されています",
    );
    requireThat(source !== destination, "別のプロジェクトを選択してください");
    const target = await projectAccess(actor, destination);
    const [from, to] = await Promise.all([
      configurationForProject(source),
      configurationForProject(destination),
    ]);
    const matchingOption = (id: string, kind: string) => {
      const slug = from.options.find((option) => option.id === id)?.slug;
      return to.options.find(
        (option) => option.kind === kind && option.slug === slug,
      );
    };
    const status =
      matchingOption(ticket.status, "status") ??
      defaultTicketOption(to.options, "status");
    const priority =
      matchingOption(ticket.priority, "priority") ??
      defaultTicketOption(to.options, "priority");
    requireThat(
      status && priority,
      "移動先の初期ステータス・優先度が設定されていません",
    );

    const values = JSON.parse(ticket.fields) as Record<
      string,
      string | string[]
    >;
    const fields: Record<string, string | string[]> = {};
    for (const field of to.fields) {
      const original = from.fields.find(
        ({ name, kind }) => name === field.name && kind === field.kind,
      );
      if (!original || !Object.hasOwn(values, original.id)) continue;
      const value = values[original.id];
      if (field.kind === "choice" || field.kind === "choices") {
        const choices = new Set(JSON.parse(field.choices) as string[]);
        if (Array.isArray(value))
          fields[field.id] = value.filter((item) => choices.has(item));
        else if (choices.has(value)) fields[field.id] = value;
      } else {
        fields[field.id] = value;
      }
    }
    const tags = (JSON.parse(ticket.tags) as string[])
      .map((id) => matchingOption(id, "tag")?.id)
      .filter((id): id is string => Boolean(id));
    db()
      .prepare(
        "INSERT INTO ticket_redirects(project, number, ticket) SELECT project, number, id FROM tickets WHERE id = ?",
      )
      .queue(ticket.id);
    db()
      .prepare(
        "UPDATE projects SET ticket_sequence = ticket_sequence + 1 WHERE id = ?",
      )
      .queue(destination);
    db()
      .prepare(
        `UPDATE tickets SET project = ?, number = (SELECT ticket_sequence FROM projects WHERE id = ?),
        status = ?, priority = ?, fields = ?, tags = ?, milestone = NULL,
        channel = ?, channel_guild = ?, link = ?, external = ?
      WHERE id = ?`,
      )
      .queue(
        destination,
        destination,
        status.id,
        priority.id,
        JSON.stringify(fields),
        JSON.stringify(tags),
        unlinkDiscord ? null : ticket.channel,
        unlinkDiscord ? null : ticket.channel_guild,
        !unlinkDiscord && ticket.channel && ticket.link ? randomUUID() : null,
        unlinkDiscord ? 0 : ticket.external,
        ticket.id,
      );
    log(
      ticket.id,
      actor.id,
      "プロジェクト移動",
      `${ticket.key} を「${target.name}」へ移動しました。`,
    );
  });
  return getTicket(actor, id);
}

function log(
  ticket: string,
  actor: string,
  kind: string,
  body: string,
  source: string | null = null,
) {
  return db()
    .prepare(
      "INSERT OR IGNORE INTO activity(ticket, actor, kind, body, source) VALUES (?, ?, ?, ?, ?)",
    )
    .queue(ticket, actor, kind, body, source);
}

export const ticketTypes: ReadonlyMap<string, string> = new Map([
  ["bug", "バグ"],
  ["task", "タスク"],
  ["proposal", "提案"],
]);

export const projectDefaultTicketType = "project-default";

export async function setProjectDefaultType(
  actor: Actor,
  project: string,
  type: string,
) {
  requireThat(!type || ticketTypes.has(type), "タイプが無効です");
  await transaction(async () => {
    await projectAdminAccess(actor, project);
    db()
      .prepare("UPDATE projects SET default_type = ? WHERE id = ?")
      .queue(type || null, project);
  });
}

type ForumTagMapping = {
  id: string;
  name: string;
  kind: "status" | "priority" | "type" | "tag" | `field:${string}`;
  value: string;
  tag: string;
};
const tagKinds = ["status", "priority"] as const;
const tagSyncKind = "フォーラムタグ同期";

async function forumMappings(forum: string) {
  return (await db()
    .prepare(
      `SELECT o.id, o.name, o.kind, m.tag, o.id AS value
    FROM forum_tag_mappings m JOIN options o ON o.id = m.option_id
    WHERE m.forum = ?
    UNION ALL
    SELECT json_array(f.id, m.choice), f.name, 'field:' || f.id, m.tag, m.choice
    FROM forum_field_tags m JOIN fields f ON f.id = m.field_id
    WHERE m.forum = ? AND f.kind = 'choice'
    UNION ALL
    SELECT 'type:' || type, type, 'type', tag, type
    FROM forum_type_tags WHERE forum = ?`,
    )
    .all(forum, forum, forum)) as ForumTagMapping[];
}

export async function forumTagSettings(
  actor: Actor,
  project: string,
  forum: string,
) {
  await projectAdminAccess(actor, project);
  const target = await destination(forum);
  requireThat(
    target?.forum && target.project === project,
    "連携済みフォーラムが見つかりません",
  );
  return { guild: target.guild, mappings: await forumMappings(forum) };
}

export async function saveForumTags(
  actor: Actor,
  project: string,
  forum: string,
  mappings: { id: string; tag: string }[],
  resync: boolean,
) {
  await transaction(async () => {
    const { guild } = await forumTagSettings(actor, project, forum);
    const options = await db()
      .prepare(
        "SELECT id FROM options WHERE project = ? AND kind IN ('status', 'priority', 'tag')",
      )
      .all(project);
    const fields = await db()
      .prepare(
        "SELECT id, choices FROM fields WHERE project = ? AND kind = 'choice'",
      )
      .all(project);
    const choices = new Map(
      fields.flatMap(({ id, choices }) =>
        (JSON.parse(String(choices)) as string[]).map(
          (choice) =>
            [
              JSON.stringify([id, choice]),
              { field: String(id), choice },
            ] as const,
        ),
      ),
    );
    requireThat(
      mappings.every(
        ({ id, tag }) =>
          (options.some((option) => option.id === id) ||
            choices.has(id) ||
            (id.startsWith("type:") && ticketTypes.has(id.slice(5)))) &&
          discordId.test(tag),
      ) &&
        new Set(mappings.map(({ id }) => id)).size === mappings.length &&
        new Set(mappings.map(({ tag }) => tag)).size === mappings.length,
      "各タグを、このフォーラムの1つの項目にだけ割り当ててください",
    );
    db().prepare("DELETE FROM forum_tag_mappings WHERE forum = ?").queue(forum);
    db().prepare("DELETE FROM forum_field_tags WHERE forum = ?").queue(forum);
    db().prepare("DELETE FROM forum_type_tags WHERE forum = ?").queue(forum);
    for (const { id, tag } of mappings) {
      if (id.startsWith("type:")) {
        db()
          .prepare(
            "INSERT INTO forum_type_tags(forum, type, tag) VALUES (?, ?, ?)",
          )
          .queue(forum, id.slice(5), tag);
        continue;
      }
      const fieldChoice = choices.get(id);
      if (fieldChoice) {
        db()
          .prepare("INSERT INTO forum_field_tags VALUES (?, ?, ?, ?)")
          .queue(forum, fieldChoice.field, fieldChoice.choice, tag);
      } else {
        db()
          .prepare("INSERT INTO forum_tag_mappings VALUES (?, ?, ?)")
          .queue(forum, id, tag);
      }
    }
    if (resync && mappings.length) {
      db()
        .prepare(
          `INSERT INTO outbox(ticket, link, channel, external, body, actor, kind)
        SELECT id, link, channel, external, ?, ?, ? FROM tickets
        WHERE project = ? AND channel_guild = ? AND channel IS NOT NULL AND link IS NOT NULL`,
        )
        .queue(forum, actor.id, tagSyncKind, project, guild);
    }
  });
}

function queueForumTagSync(
  ticket: Pick<Ticket, "id" | "link" | "channel" | "external">,
  actor: string,
  kind: string = "",
) {
  if (!ticket.channel || !ticket.link) return;
  db()
    .prepare(
      `INSERT INTO outbox(ticket, link, channel, external, body, actor, kind)
    SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM tickets t JOIN destinations d ON d.project = t.project
      WHERE t.id = ? AND (
        EXISTS (SELECT 1 FROM forum_tag_mappings m WHERE m.forum = d.id)
        OR EXISTS (SELECT 1 FROM forum_field_tags m WHERE m.forum = d.id)
        OR EXISTS (SELECT 1 FROM forum_type_tags m WHERE m.forum = d.id)
      )
    )`,
    )
    .queue(
      ticket.id,
      ticket.link,
      ticket.channel,
      ticket.external,
      kind,
      actor,
      tagSyncKind,
      ticket.id,
    );
}

async function forumTicket(channel: string, forum: string, guild: string) {
  const target = await destination(forum);
  if (!target?.forum || target.guild !== guild) return;
  const ticket = await ticketAt(channel);
  if (
    ticket?.project === target.project &&
    ticket.channel_guild === guild &&
    ticket.external === target.external &&
    ticket.link
  )
    return ticket;
}

export async function forumTagPlan(
  channel: string,
  forum: string,
  guild: string,
  link: string,
  scope = "",
) {
  const ticket = await forumTicket(channel, forum, guild);
  if (!ticket || ticket.link !== link) return;
  const mappings = await forumMappings(forum);
  const selected = mappings.filter(
    ({ kind }) => !scope || scope === forum || scope === kind,
  );
  const fields = JSON.parse(ticket.fields) as Record<string, unknown>;
  const tags = new Set(JSON.parse(ticket.tags) as string[]);
  return {
    managed: selected.map(({ tag }) => tag),
    desired: selected
      .filter(({ kind, value }) =>
        kind === "tag"
          ? tags.has(value)
          : (kind === "status" || kind === "priority" || kind === "type"
              ? ticket[kind]
              : fields[kind.slice(6)]) === value,
      )
      .map(({ tag }) => tag),
  };
}

export async function ingestForumTags(
  channel: string,
  forum: string,
  guild: string,
  before: string[],
  after: string[],
  bot: string,
) {
  return transaction(async () => {
    const ticket = await forumTicket(channel, forum, guild);
    if (!ticket) return [];
    const mappings = await forumMappings(forum);
    const conflicts: string[] = [];
    for (const kind of new Set(mappings.map(({ kind }) => kind))) {
      const old = mappings.filter(
        (m) => m.kind === kind && before.includes(m.tag),
      );
      const next = mappings.filter(
        (m) => m.kind === kind && after.includes(m.tag),
      );
      if (next.length === old.length && next.every((m) => old.includes(m)))
        continue;
      if (kind === "tag") {
        const current = new Set(JSON.parse(ticket.tags) as string[]);
        const previous = [...current];
        const added = next.filter((entry) => !old.includes(entry));
        const removed = old.filter((entry) => !next.includes(entry));
        for (const { value } of removed) current.delete(value);
        for (const { value } of added) current.add(value);
        if (
          current.size === previous.length &&
          previous.every((id) => current.has(id))
        )
          continue;
        db()
          .prepare("UPDATE tickets SET tags = ? WHERE id = ?")
          .queue(JSON.stringify([...current]), ticket.id);
        const changes = [
          ...added
            .filter(({ value }) => !previous.includes(value))
            .map(({ name }) => `「${name}」を追加`),
          ...removed
            .filter(({ value }) => previous.includes(value))
            .map(({ name }) => `「${name}」を削除`),
        ];
        log(
          ticket.id,
          bot,
          "tags",
          `-# Discord タグから${changes.join("、")}しました`,
        );
        continue;
      }
      const label =
        kind === "status" || kind === "priority" || kind === "type"
          ? activityLabel(kind)
          : (next[0]?.name ?? kind);
      if (next.length > 1) {
        conflicts.push(label);
        continue;
      }
      const option = next[0];
      if (!option) continue;
      if (kind === "status" || kind === "priority" || kind === "type") {
        if (ticket[kind] === option.value) continue;
        db()
          .prepare(`UPDATE tickets SET ${kind} = ? WHERE id = ?`)
          .queue(option.value, ticket.id);
      } else {
        const field = kind.slice(6);
        if (JSON.parse(ticket.fields)[field] === option.value) continue;
        db()
          .prepare(
            "UPDATE tickets SET fields = json_set(fields, ?, ?) WHERE id = ?",
          )
          .queue(`$.${JSON.stringify(field)}`, option.value, ticket.id);
      }
      log(
        ticket.id,
        bot,
        kind.startsWith("field:") ? "fields" : kind,
        `-# Discord タグから${label}を「${kind.startsWith("field:") ? option.value : kind === "type" ? ticketTypes.get(option.value) : option.name}」に変更しました`,
      );
    }
    if (conflicts.length)
      log(
        ticket.id,
        bot,
        "タグ同期エラー",
        `Discord 側のタグが複数あるため更新を保留しました（${conflicts.join("、")}）。`,
      );
    return conflicts;
  });
}

export async function forumTagSyncError(item: Pending, message: string) {
  await transaction(async () => {
    const ticket = await ticketAt(item.channel);
    if (ticket?.id === item.ticket && ticket.link === item.link)
      log(ticket.id, item.actor, "タグ同期エラー", message);
  });
}

async function create(
  project: string,
  reporter: string,
  title: string,
  description: string,
  type: string,
  channel: string | null,
  external: number,
  channelGuild: string | null = null,
  forum?: string,
  tags: string[] = [],
) {
  if (!type || type === projectDefaultTicketType) {
    const settings = await db()
      .prepare("SELECT default_type FROM projects WHERE id = ?")
      .get(project);
    type =
      (settings?.default_type as string | null) ??
      (forum && !type ? "bug" : "task");
  }
  requireThat(
    title.trim() && title.length <= 256 && ticketTypes.has(type),
    "タイトルまたはタイプが無効です",
  );
  const options = (await db()
    .prepare("SELECT * FROM options WHERE project = ?")
    .all(project)) as Option[];
  const mappings = forum ? await forumMappings(forum) : [];
  const initial = (kind: (typeof tagKinds)[number]) => {
    const matches = mappings.filter(
      (m) => m.kind === kind && tags.includes(m.tag),
    );
    if (matches.length === 1) return matches[0].id;
    return defaultTicketOption(options, kind)?.id;
  };
  const status = initial("status");
  const priority = initial("priority");
  requireThat(status && priority, "初期値が設定されていません");
  const initialFields: Record<string, string> = {};
  const tagged = mappings.filter(({ tag }) => tags.includes(tag));
  const matchedTypes = tagged.filter(({ kind }) => kind === "type");
  const initialType = matchedTypes.length === 1 ? matchedTypes[0].value : type;
  const initialTags = tagged
    .filter(({ kind }) => kind === "tag")
    .map(({ value }) => value);
  const groups = new Set(tagged.map(({ kind }) => kind));
  for (const kind of groups) {
    if (!kind.startsWith("field:")) continue;
    const matches = tagged.filter((entry) => entry.kind === kind);
    if (matches.length === 1) initialFields[kind.slice(6)] = matches[0].value;
  }
  const id = randomUUID();
  const link = channel ? randomUUID() : null;
  db()
    .prepare(
      `INSERT INTO tickets(id, project, title, description, type, reporter, status, priority, channel, source, link, external, channel_guild, fields, tags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .queue(
      id,
      project,
      title,
      description,
      initialType,
      reporter,
      status,
      priority,
      channel,
      channel,
      link,
      external,
      channelGuild,
      JSON.stringify(initialFields),
      JSON.stringify(initialTags),
    );
  log(id, reporter, "起票", "チケットを作成");
  if (
    [...groups].some(
      (kind) =>
        kind !== "tag" &&
        tagged.filter((entry) => entry.kind === kind).length > 1,
    )
  ) {
    log(
      id,
      reporter,
      "タグ同期エラー",
      "同じ項目に対応するタグが複数あるため、該当項目のタグを取り込みませんでした。",
    );
  } else if (mappings.length) {
    queueForumTagSync({ id, link, channel, external }, reporter);
  }
  return id;
}

export async function createTicket(
  actor: Actor,
  project: string,
  title: string,
  description: string,
  type: string,
) {
  await projectAccess(actor, project);
  return await transaction(
    async () =>
      await create(project, actor.id, title, description, type, null, 0),
  );
}

export async function newTicketProjects(
  actor: Actor,
  channel: string,
  parent: string | null,
  guild: string,
) {
  const [allowed, config, occupied] = await Promise.all([
    projects(actor),
    destination(channel, parent),
    db()
      .prepare("SELECT id FROM tickets WHERE source = ? OR channel = ?")
      .get(channel, channel),
  ]);
  const choices = allowed.map(({ id, name }) => ({ id, name }));
  const linked = choices.find(
    ({ id }) => config?.guild === guild && config.project === id,
  );
  return {
    choices: linked
      ? [linked, ...choices.filter(({ id }) => id !== linked.id)]
      : choices,
    linkProject: occupied ? null : (linked?.id ?? null),
  };
}

export async function newTicketProject(
  actor: Actor,
  channel: string,
  parent: string | null,
  guild: string,
) {
  const config = await destination(channel, parent);
  requireThat(
    config &&
      config.guild === guild &&
      (config.id !== channel || !config.forum),
    "プロジェクトの連携先として登録されたチャンネルまたはスレッドで実行してください",
  );
  const project = await projectAccess(actor, config.project);
  const occupied = await db()
    .prepare("SELECT id FROM tickets WHERE source = ? OR channel = ?")
    .get(channel, channel);
  requireThat(!occupied, "この場所から起票済みか、チケットが連携されています");
  return { id: project.id, name: project.name, external: config.external };
}

export async function createLinkedTicket(
  actor: Actor,
  channel: string,
  parent: string | null,
  guild: string,
  input: {
    project: string;
    title: string;
    description: string;
    type: string;
    tags?: string[];
  },
) {
  return transaction(async () => {
    const project = await newTicketProject(actor, channel, parent, guild);
    requireThat(
      project.id === input.project,
      "連携先のプロジェクトが変更されています",
    );
    const target = parent ? await destination(parent) : undefined;
    const forum =
      target?.forum && target.project === project.id && target.guild === guild
        ? target.id
        : undefined;
    return create(
      project.id,
      actor.id,
      input.title,
      input.description,
      input.type,
      channel,
      project.external,
      guild,
      forum,
      input.tags,
    );
  });
}

export async function createForumTicket(
  parent: string,
  channel: string,
  reporter: string,
  title: string,
  body: string,
  guild?: string,
  tags: string[] = [],
) {
  return await transaction(async () => {
    const config = await destination(parent);
    if (
      !config?.forum ||
      (guild !== undefined && config.guild !== guild) ||
      (await db()
        .prepare("SELECT id FROM tickets WHERE source=? OR channel=?")
        .get(channel, channel))
    )
      return;
    return await create(
      config.project,
      reporter,
      title,
      body,
      "",
      channel,
      config.external,
      config.guild,
      parent,
      tags,
    );
  });
}

export async function linkTicket(
  actor: Actor,
  id: string,
  channel: string,
  parent: string | null,
  guild = actor.guild,
) {
  await transaction(async () => {
    const ticket = await getTicketByReference(actor, id);
    const config = await destination(channel, parent);
    requireThat(
      config &&
        config.guild === guild &&
        config.project === ticket.project &&
        (config.id !== channel || !config.forum),
      "このプロジェクトの連携先として登録されたチャンネルまたはスレッドで実行してください",
    );
    requireThat(
      !ticket.channel && !(await ticketAt(channel)),
      "チケットまたは連携先はすでに連携されています",
    );
    const link = randomUUID();
    db()
      .prepare(
        "UPDATE tickets SET channel=?, link=?, external=?, channel_guild=? WHERE id=?",
      )
      .queue(channel, link, config.external, guild, ticket.id);
    if (parent)
      queueForumTagSync(
        { ...ticket, channel, link, external: config.external },
        actor.id,
      );
    log(ticket.id, actor.id, "連携", channel);
  });
}

export async function unlinkTicket(
  actor: Actor,
  id: string,
  channel: string,
  expectedLink?: string | null,
) {
  await transaction(async () => {
    const ticket = await getTicket(actor, id);
    requireThat(
      ticket.channel === channel &&
        (expectedLink === undefined || ticket.link === expectedLink),
      "連携先が変更されています",
    );
    db()
      .prepare(
        "UPDATE tickets SET channel=NULL, channel_guild=NULL, link=NULL, external=0 WHERE id=?",
      )
      .queue(id);
    log(id, actor.id, "連携解除", channel);
  });
}

const publicFields = new Set(["status", "priority"]);
export async function publicSummary(ticket: Ticket) {
  const options = (await db()
    .prepare("SELECT * FROM options WHERE id IN (?, ?)")
    .all(ticket.status, ticket.priority)) as Option[];
  return {
    status: options.find((option) => option.kind === "status")?.name ?? "—",
    priority: options.find((option) => option.kind === "priority")?.name ?? "—",
  };
}

function canNotify(external: number, kind: string) {
  return (
    kind !== "description" &&
    (!external || kind === "転送" || publicFields.has(kind))
  );
}

function enqueue(ticket: Ticket, actor: string, kind: string, body: string) {
  if (!ticket.channel || !ticket.link || !canNotify(ticket.external, kind))
    return;
  db()
    .prepare(
      "INSERT INTO outbox(ticket, link, channel, external, body, actor, kind) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .queue(
      ticket.id,
      ticket.link,
      ticket.channel,
      ticket.external,
      body,
      actor,
      kind,
    );
}

const activityLabels = new Map(
  Object.entries({
    status: "ステータス",
    priority: "優先度",
    assignees: "担当者",
    due: "期限",
    milestone: "マイルストーン",
    fields: "カスタムフィールド",
    tags: "タグ",
    title: "タイトル",
    description: "説明",
    type: "タイプ",
  }),
);

export function activityLabel(kind: string) {
  return activityLabels.get(kind) ?? kind;
}

async function updateTicketField(
  actor: Actor,
  id: string,
  key: string,
  input: string | string[],
  fieldId?: string,
  channel?: string,
  expectedLink?: string | null,
) {
  const ticket = await getTicket(actor, id);
  requireThat(
    (!channel || ticket.channel === channel) &&
      (expectedLink === undefined || ticket.link === expectedLink),
    "連携先が変更されています",
  );
  requireThat(
    typeof input === "string" || key === "fields" || key === "tags",
    "更新値が無効です",
  );
  let value = typeof input === "string" ? input : "";
  let display = value;
  let label = activityLabel(key);
  let tagScope = publicFields.has(key) ? key : undefined;
  if (publicFields.has(key)) {
    const option = (await db()
      .prepare(
        "SELECT * FROM options WHERE project=? AND kind=? AND (id=? OR slug=?)",
      )
      .get(ticket.project, key, value, value)) as Option | undefined;
    requireThat(option, "項目が見つかりません");
    value = option.id;
    display = option.name;
  }
  if (key === "tags") {
    requireThat(Array.isArray(input), "タグは一覧で指定してください");
    const ids = [...new Set(input)];
    const tags = await db()
      .prepare(
        "SELECT id, name FROM options WHERE project = ? AND kind = 'tag' AND id IN (SELECT value FROM json_each(?)) ORDER BY rank, id",
      )
      .all(ticket.project, JSON.stringify(ids));
    requireThat(tags.length === ids.length, "選択したタグが見つかりません");
    const previous = new Set(JSON.parse(ticket.tags) as string[]);
    if (previous.size === ids.length && ids.every((id) => previous.has(id)))
      return;
    value = JSON.stringify(tags.map(({ id }) => id));
    display = tags.map(({ name }) => name).join("、");
    tagScope = "tag";
  }
  if (key === "fields") {
    const field = (await configuration(actor, ticket.project)).fields.find(
      (field) => field.id === fieldId,
    );
    requireThat(field, "カスタムフィールドが見つかりません");
    const multiple = ["choices", "users", "roles"].includes(field.kind);
    requireThat(
      multiple || typeof input === "string",
      "単一の値を指定してください",
    );
    const values = multiple
      ? typeof input === "string"
        ? input
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : input
      : [value];
    const choices = JSON.parse(field.choices) as string[];
    requireThat(
      values.every(
        (item) =>
          !item ||
          field.kind === "text" ||
          (["choice", "choices"].includes(field.kind)
            ? choices.includes(item)
            : discordId.test(item)),
      ),
      "選択値が無効です",
    );
    const current = JSON.parse(ticket.fields) as Record<
      string,
      string | string[]
    >;
    current[field.id] = multiple ? [...new Set(values)] : value;
    label = field.name;
    if (field.kind === "choice") tagScope = `field:${field.id}`;
    display = multiple ? values.join(", ") : value;
    value = JSON.stringify(current);
  }
  if (key === "assignees") {
    const ids = value.split(/[ ,]+/).filter(Boolean);
    requireThat(
      ids.every((id) => discordId.test(id)),
      "ユーザー ID が無効です",
    );
    value = JSON.stringify([...new Set(ids)]);
  }
  if (key === "due" && value) {
    value = deadline(
      value.length === 10 ? `${value}T23:59:59.999+09:00` : value,
    );
    display = deadlineDate(value);
  }
  if (key === "milestone" && value) {
    const milestone = (
      await configuration(actor, ticket.project)
    ).milestones.find((item) => item.id === value);
    requireThat(milestone, "マイルストーンが見つかりません");
    display = milestone.name;
  }
  requireThat(
    [
      "status",
      "priority",
      "fields",
      "tags",
      "assignees",
      "due",
      "milestone",
      "title",
      "description",
      "type",
    ].includes(key),
    "更新項目が無効です",
  );
  requireThat(
    key !== "title" || (value.trim() && value.length <= 256),
    "タイトルが無効です",
  );
  if (key === "type") {
    const typeLabel = ticketTypes.get(value);
    requireThat(typeLabel, "タイプが無効です");
    display = typeLabel;
    tagScope = "type";
  }
  const stored = !value && ["due", "milestone"].includes(key) ? null : value;
  if (ticket[key as keyof Ticket] === stored) return;
  db().prepare(`UPDATE tickets SET ${key}=? WHERE id=?`).queue(stored, id);
  if (key === "due") scheduleDefaultDeadlineReminders(ticket, stored);
  const body = `-# ${label}が「${display || "未設定"}」に変更されました`;
  log(id, actor.id, key, body);
  enqueue(ticket, actor.id, key, body);
  if (tagScope) queueForumTagSync(ticket, actor.id, tagScope);
}

function scheduleDefaultDeadlineReminders(ticket: Ticket, due: string | null) {
  if (!due) {
    db()
      .prepare(
        "DELETE FROM deadline_reminders WHERE ticket = ? AND sent IS NULL",
      )
      .queue(ticket.id);
    return;
  }

  // 09:00 JST is midnight UTC on the same calendar date.
  const morning = Date.parse(`${deadlineDate(due)}T00:00:00Z`);
  const now = Date.now();
  if (!ticket.due) {
    db()
      .prepare(
        `INSERT INTO deadline_reminders(ticket, run_at, scheduled_at, default_days)
      VALUES (?, ?, ?, 3), (?, ?, ?, 1)`,
      )
      .queue(
        ticket.id,
        morning - 3 * 86400000,
        now,
        ticket.id,
        morning - 86400000,
        now,
      );
  } else {
    db()
      .prepare(
        `UPDATE deadline_reminders
      SET run_at = ? - default_days * 86400000, scheduled_at = ?, attempts = 0, retry_at = 0
      WHERE ticket = ? AND sent IS NULL AND default_days IS NOT NULL`,
      )
      .queue(morning, now, ticket.id);
  }
}

type DeadlineReminder = { id: number; run_at: number };

export async function deadlineReminders(actor: Actor, id: string) {
  await getTicket(actor, id);
  return remindersForTicket(id);
}

async function remindersForTicket(id: string) {
  return (await db()
    .prepare(
      `SELECT id, run_at FROM deadline_reminders
      WHERE ticket = ? AND sent IS NULL AND run_at > scheduled_at ORDER BY run_at, id`,
    )
    .all(id)) as DeadlineReminder[];
}

export async function saveDeadlineReminder(
  actor: Actor,
  id: string,
  reminder: number | null,
  localTime: string,
) {
  const runAt = Date.parse(`${localTime}:00+09:00`);
  requireThat(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime) &&
      Number.isFinite(runAt) &&
      new Date(runAt + 9 * 3600000).toISOString().slice(0, 16) === localTime,
    "通知日時を正しく入力してください",
  );
  await transaction(async () => {
    requireThat(
      (await getTicket(actor, id)).due,
      "先にチケットの期限を設定してください",
    );
    const now = Date.now();
    requireThat(runAt > now, "未来の通知日時を指定してください");
    if (reminder === null) {
      db()
        .prepare(
          "INSERT INTO deadline_reminders(ticket, run_at, scheduled_at) VALUES (?, ?, ?)",
        )
        .queue(id, runAt, now);
    } else {
      const current = await db()
        .prepare(
          "SELECT run_at FROM deadline_reminders WHERE id = ? AND ticket = ? AND sent IS NULL",
        )
        .get(reminder, id);
      requireThat(current, "変更できる通知が見つかりません");
      if (current.run_at === runAt) return;
      db()
        .prepare(
          `UPDATE deadline_reminders SET run_at = ?, scheduled_at = ?,
        default_days = NULL, attempts = 0, retry_at = 0 WHERE id = ? AND ticket = ? AND sent IS NULL`,
        )
        .queue(runAt, now, reminder, id);
    }
  });
}

export async function deleteDeadlineReminder(
  actor: Actor,
  id: string,
  reminder: number,
) {
  await transaction(async () => {
    await getTicket(actor, id);
    db()
      .prepare(
        "DELETE FROM deadline_reminders WHERE id = ? AND ticket = ? AND sent IS NULL",
      )
      .queue(reminder, id);
  });
}

export async function setTicket(...args: Parameters<typeof updateTicketField>) {
  await transaction(async () => await updateTicketField(...args));
}

export async function editTicketText(
  actor: Actor,
  id: string,
  title: string,
  description: string,
) {
  await transaction(async () => {
    await updateTicketField(actor, id, "title", title);
    await updateTicketField(actor, id, "description", description);
  });
}

export async function activities(actor: Actor, id: string) {
  await getTicket(actor, id);
  return activityForTicket(id);
}

async function activityForTicket(id: string) {
  return (await db()
    .prepare("SELECT * FROM activity WHERE ticket=? ORDER BY id DESC")
    .all(id)) as Activity[];
}

export async function ticketDetail(actor: Actor, reference: string) {
  const ticket = await getTicketByReference(actor, reference).catch(() => null);
  if (!ticket) return null;
  const [config, activity, reminders] = await Promise.all([
    configurationForProject(ticket.project),
    activityForTicket(ticket.id),
    ticket.due ? remindersForTicket(ticket.id) : [],
  ]);
  return { ticket, config, activity, reminders };
}

export async function addComment(actor: Actor, id: string, body: string) {
  requireThat(
    body.trim() && body.length <= 2000,
    "コメントは 1〜2000 文字で入力してください",
  );
  await transaction(async () => {
    const ticket = await getTicket(actor, id);
    log(id, actor.id, "コメント", body);
    enqueue(ticket, actor.id, "コメント", body);
  });
}

export async function ingestMessage(
  channel: string,
  id: string,
  author: string,
  body: string,
) {
  await transaction(async () => {
    const ticket = await ticketAt(channel);
    if (!ticket || ticket.external || !body.trim()) return;
    log(ticket.id, author, "コメント", body, id);
  });
}

export async function forwardComment(
  actor: Actor,
  id: string,
  activity: number,
  link: string,
  body: string,
) {
  await transaction(async () => {
    const ticket = await getTicket(actor, id);
    requireThat(
      ticket.external &&
        ticket.channel &&
        ticket.link === link &&
        JSON.parse(ticket.assignees).includes(actor.id),
      "転送先または担当者が変更されています",
    );
    const comment = (await activities(actor, id)).find(
      (item) => item.id === activity && item.kind === "コメント",
    );
    requireThat(
      comment && comment.body === body && body.length <= 2000,
      "転送するコメントが無効です",
    );
    enqueue(ticket, actor.id, "転送", body);
  });
}

export type Pending = {
  id: number;
  ticket: string;
  link: string;
  channel: string;
  external: number;
  kind: string;
  body: string;
  actor: string;
  attempts: number;
  reminder_at?: number | null;
};
export async function pending() {
  return (await db()
    .prepare(
      `SELECT * FROM (
        SELECT queued.id, queued.ticket, queued.link, queued.channel, queued.external,
          queued.kind, queued.body, queued.actor, queued.attempts, NULL AS reminder_at
        FROM outbox queued
        WHERE queued.sent IS NULL AND queued.retry_at <= ?1
          AND NOT EXISTS (SELECT 1 FROM outbox earlier WHERE earlier.link=queued.link AND earlier.sent IS NULL AND earlier.id<queued.id)
        UNION ALL
        SELECT -r.id, t.id, t.link, t.channel, t.external, '期限リマインダー',
          '🔔 ' || p.prefix || '-' || t.number || '「' || t.title || '」の期限は ' || date(t.due, '+9 hours') || '（JST）です。',
          t.reporter, r.attempts, r.run_at
        FROM deadline_reminders r
        JOIN tickets t ON t.id = r.ticket
        JOIN projects p ON p.id = t.project
        JOIN options status ON status.id = t.status
        WHERE r.sent IS NULL AND r.run_at > r.scheduled_at AND r.run_at <= ?1 AND r.retry_at <= ?1
          AND t.due IS NOT NULL AND t.channel IS NOT NULL AND t.link IS NOT NULL AND t.external = 0 AND status.done = 0
      ) ORDER BY reminder_at IS NULL, reminder_at, id LIMIT 20`,
    )
    .all(Date.now())) as Pending[];
}

export async function activeNotification(item: Pending) {
  const ticket = await ticketAt(item.channel);
  if (item.reminder_at != null) {
    if (
      ticket?.id !== item.ticket ||
      ticket.link !== item.link ||
      ticket.external ||
      !ticket.due
    )
      return false;
    return Boolean(
      await db()
        .prepare(
          `SELECT r.id FROM deadline_reminders r
      JOIN tickets t ON t.id = r.ticket JOIN options status ON status.id = t.status
      WHERE r.id = ? AND r.run_at = ? AND r.sent IS NULL AND r.run_at > r.scheduled_at
        AND t.link = ? AND t.external = 0 AND t.due IS NOT NULL AND status.done = 0`,
        )
        .get(-item.id, item.reminder_at, item.link),
    );
  }
  return (
    ticket?.id === item.ticket &&
    ticket.link === item.link &&
    ticket.external === item.external &&
    (item.kind === tagSyncKind || canNotify(item.external, item.kind))
  );
}

export async function completeNotification(item: Pending, delivered: boolean) {
  if (item.reminder_at != null) {
    if (delivered) {
      await db()
        .prepare(
          "UPDATE deadline_reminders SET sent = CURRENT_TIMESTAMP WHERE id = ? AND run_at = ? AND sent IS NULL",
        )
        .run(-item.id, item.reminder_at);
    }
    return;
  }
  await transaction(async () => {
    if (delivered && item.kind === "転送") {
      db()
        .prepare(
          `INSERT INTO activity(ticket, actor, kind, body)
          SELECT ticket, actor, '外部転送', body FROM outbox WHERE id=? AND sent IS NULL`,
        )
        .queue(item.id);
    }
    db()
      .prepare(
        "UPDATE outbox SET sent=CURRENT_TIMESTAMP WHERE id=? AND sent IS NULL",
      )
      .queue(item.id);
  });
}

export async function retryNotification(item: Pending) {
  const next =
    Date.now() + Math.min(300_000, 1000 * 2 ** Math.min(item.attempts, 8));
  if (item.reminder_at != null) {
    await db()
      .prepare(
        `UPDATE deadline_reminders SET attempts = attempts + 1, retry_at = ?
      WHERE id = ? AND run_at = ? AND sent IS NULL`,
      )
      .run(next, -item.id, item.reminder_at);
    return;
  }
  await db()
    .prepare("UPDATE outbox SET attempts=attempts+1, retry_at=? WHERE id=?")
    .run(next, item.id);
}
