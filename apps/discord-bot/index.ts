import { randomUUID } from "node:crypto";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  escapeMarkdown,
  ComponentType,
  UserSelectMenuBuilder,
  ChannelType,
  Client,
  DiscordAPIError,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type AnyThreadChannel,
  type UserSelectMenuInteraction,
} from "discord.js";
import {
  activityBody,
  deadlineDate,
  discordGuildIds,
  internalDiscordGuildIds,
  ticketTypes,
  projectDefaultTicketType,
  type Actor,
  type Ticket,
} from "@threadtracker/core";

import {
  activeNotification,
  completeNotification,
  configuration,
  filteredTicketList,
  projects,
  createForumTicket,
  forumTagPlan,
  forumTagSyncError,
  ingestForumTags,
  createLinkedTicket,
  newTicketProjects,
  createTicket,
  destination,
  getTicket,
  ingestMessage,
  linkTicket,
  pending,
  publicSummary,
  retryNotification,
  setTicket,
  ticketAt,
  tickets,
  unlinkTicket,
} from "./tracker-api.ts";

const token = process.env.DISCORD_BOT_TOKEN;
const internalGuilds = new Set(internalDiscordGuildIds());
const guildId = [...internalGuilds][0];
if (!token || !guildId)
  throw new Error("DISCORD_BOT_TOKEN and DISCORD_GUILD_ID are required");

const allowedGuilds = new Set(discordGuildIds(guildId));

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});
const names = [
  ["status", "ステータスを設定", "status"],
  ["priority", "優先度を設定", "priority"],
  ["ticket-type", "チケットのタイプを設定", "type"],
  ["deadline", "期限を設定（YYYY-MM-DD または ISO 8601）", "due"],
  ["milestone", "マイルストーンを設定", "milestone"],
  ["link-ticket", "未連携チケットをこの場所に紐づける", "id"],
] as const;
const commands = [
  ...names.map(([name, description, key]) =>
    new SlashCommandBuilder()
      .setName(name)
      .setDescription(description)
      .addStringOption((option) => {
        option.setName(key).setDescription(description).setRequired(true);
        if (key === "type") {
          return option.addChoices(
            [...ticketTypes].map(([value, name]) => ({ name, value })),
          );
        }
        return option.setAutocomplete(name !== "deadline");
      }),
  ),
  new SlashCommandBuilder()
    .setName("new-ticket")
    .setDescription("チケットを起票する")
    .addStringOption((option) =>
      option
        .setName("project")
        .setDescription("起票先のプロジェクト")
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder().setName("summary").setDescription("チケットの概要"),
  new SlashCommandBuilder()
    .setName("unlink-ticket")
    .setDescription("チケットの連携を解除"),
  new SlashCommandBuilder()
    .setName("assign")
    .setDescription("候補から担当者を選んで上書き")
    .addBooleanOption((option) =>
      option.setName("clear").setDescription("担当者を全員解除"),
    ),
  new SlashCommandBuilder()
    .setName("set")
    .setDescription("カスタムフィールドを設定")
    .addStringOption((option) =>
      option
        .setName("field")
        .setDescription("フィールド")
        .setRequired(true)
        .setAutocomplete(true),
    )
    .addStringOption((option) =>
      option
        .setName("value")
        .setDescription("値。複数指定はカンマ区切り")
        .setRequired(true)
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder()
    .setName("due-tickets")
    .setDescription("閲覧できる連携済みチケットを期限順に表示"),
];

const noMentions = { parse: [] as [] };
const expectedTags = new Map<string, string>();
const tagIntake = new Map<string, Promise<void>>();
const tagSignature = (tags: readonly string[]) => [...tags].sort().join(",");

async function syncForumTags(
  channel: AnyThreadChannel,
  item: Awaited<ReturnType<typeof pending>>[number],
) {
  await tagIntake.get(channel.id);
  const forum =
    channel.parentId && (await client.channels.fetch(channel.parentId));
  if (!forum || forum.type !== ChannelType.GuildForum) return;
  const plan = await forumTagPlan(
    channel.id,
    forum.id,
    channel.guildId,
    item.link,
    item.body,
  );
  if (!plan?.managed.length) return;
  const tags = [
    ...channel.appliedTags.filter((tag) => !plan.managed.includes(tag)),
    ...plan.desired,
  ];
  if (tagSignature(tags) === tagSignature(channel.appliedTags)) return;
  if (
    tags.length > 5 ||
    plan.desired.some(
      (tag) => !forum.availableTags.some(({ id }) => id === tag),
    )
  ) {
    await forumTagSyncError(
      item,
      "タグ上限を超えるか、割り当て済みタグが削除されています。",
    );
    return;
  }
  const expected = tagSignature(tags);
  expectedTags.set(channel.id, expected);
  setTimeout(() => {
    if (expectedTags.get(channel.id) === expected)
      expectedTags.delete(channel.id);
  }, 30_000).unref();
  try {
    await channel.setAppliedTags(tags, "ThreadTracker のタグ同期");
  } catch (error) {
    if (expectedTags.get(channel.id) === expected)
      expectedTags.delete(channel.id);
    throw error;
  }
}

let sending = false;
async function deliver() {
  if (sending) return;
  sending = true;
  try {
    for (const item of await pending()) {
      try {
        const channel = await client.channels.fetch(item.channel, {
          force: item.kind === "フォーラムタグ同期",
        });
        const targetGuild = (await ticketAt(item.channel))?.channel_guild;
        if (
          !targetGuild ||
          !allowedGuilds.has(targetGuild) ||
          (!item.external && !internalGuilds.has(targetGuild)) ||
          !(await activeNotification(item))
        ) {
          await completeNotification(item, false);
          continue;
        }
        if (item.kind === "フォーラムタグ同期") {
          if (channel?.isThread()) await syncForumTags(channel, item);
          await completeNotification(item, true);
          continue;
        }
        if (!channel?.isSendable()) throw new Error("Channel is not sendable");
        const assignees =
          item.kind === "assignees"
            ? /^-# 担当者が「([\d ,]+)」に変更されました$/.exec(item.body)?.[1]
            : undefined;
        const ids = assignees?.split(/[ ,]+/).filter(Boolean) ?? [];
        const body = (
          ids.length && ids.every((id) => /^\d{17,20}$/.test(id))
            ? `-# 担当者が「${[...new Set(ids)].map((id) => `<@${id}>`).join("、")}」に変更されました`
            : activityBody(item.kind, item.body)
        ).slice(0, 2000);
        const sender =
          item.kind === "コメント" || item.kind === "転送"
            ? `-# 送信者 <@${item.actor}>`
            : null;
        const fitsInContent =
          !sender || sender.length + 1 + body.length <= 2000;
        const content = sender
          ? fitsInContent
            ? `${sender}\n${body}`
            : sender
          : body;
        const users = assignees
          ? Array.from(content.matchAll(/<@(\d{17,20})>/g), (match) => match[1])
          : [];
        await channel.send({
          content,
          embeds: fitsInContent ? undefined : [{ description: body }],
          allowedMentions: users.length ? { ...noMentions, users } : noMentions,
          nonce: String(item.id),
          enforceNonce: true,
        });
        await completeNotification(item, true);
      } catch (error) {
        console.error("Delivery failed", item.id, error);
        const tagSync = item.kind === "フォーラムタグ同期";
        const permanent =
          tagSync &&
          error instanceof DiscordAPIError &&
          [400, 403, 404].includes(error.status);
        if (tagSync && (item.attempts === 0 || permanent)) {
          await forumTagSyncError(
            item,
            "Discord のフォーラムタグを更新できませんでした。Bot の権限とタグ設定を確認してください。",
          );
        }
        if (permanent) await completeNotification(item, false);
        else await retryNotification(item);
      }
    }
  } finally {
    sending = false;
  }
}

const ticketListCommand = new SlashCommandBuilder()
  .setName("ticket-list")
  .setDescription(
    "チケットを一覧し、マイルストーンやカスタムフィールドで絞り込む",
  )
  .addStringOption((option) =>
    option
      .setName("project")
      .setDescription("対象プロジェクト")
      .setRequired(true)
      .setAutocomplete(true),
  );

client.once(Events.ClientReady, async (ready) => {
  try {
    const definitions = commands.map((command) => command.toJSON());
    await Promise.allSettled(
      [...allowedGuilds].map(async (id) => {
        try {
          await (
            await ready.guilds.fetch(id)
          ).commands.set(
            internalGuilds.has(id)
              ? [...definitions, ticketListCommand.toJSON()]
              : definitions,
          );
        } catch (error) {
          console.error("Discord command registration failed", id, error);
        }
      }),
    );
    setInterval(() => void deliver().catch(console.error), 1500);
    console.log(`ThreadTracker ready as ${ready.user.tag}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    client.destroy();
  }
});

client.on(Events.ThreadCreate, async (thread, newlyCreated) => {
  if (!newlyCreated || !thread.parentId || !allowedGuilds.has(thread.guild.id))
    return;
  try {
    if (!(await destination(thread.parentId))?.forum) return;
    const starter = await thread.fetchStarterMessage();
    if (starter && !starter.author.bot)
      await createForumTicket(
        thread.parentId,
        thread.id,
        starter.author.id,
        thread.name,
        starter.content,
        thread.guild.id,
        thread.appliedTags,
      );
  } catch (error) {
    console.error("Forum intake failed", thread.id, error);
  }
});

client.on(Events.ThreadUpdate, async (before, after) => {
  const forum = after.parentId;
  if (!forum || !allowedGuilds.has(after.guildId)) return;
  const signature = tagSignature(after.appliedTags);
  if (expectedTags.get(after.id) === signature) {
    expectedTags.delete(after.id);
    return;
  }
  if (tagSignature(before.appliedTags) === signature) return;
  const previousTags = [...before.appliedTags];
  const currentTags = [...after.appliedTags];
  const intake = (tagIntake.get(after.id) ?? Promise.resolve())
    .then(async () => {
      await ingestForumTags(
        after.id,
        forum,
        after.guildId,
        previousTags,
        currentTags,
        client.user!.id,
      );
    })
    .catch((error) =>
      console.error("Forum tag intake failed", after.id, error),
    );
  tagIntake.set(after.id, intake);
  await intake;
  if (tagIntake.get(after.id) === intake) tagIntake.delete(after.id);
});

client.on(Events.MessageCreate, async (message) => {
  if (
    !message.guildId ||
    !allowedGuilds.has(message.guildId) ||
    message.author.bot ||
    message.webhookId
  )
    return;
  try {
    const { channel } = message;
    if (
      channel.isThread() &&
      channel.parentId &&
      (await destination(channel.parentId))?.forum
    ) {
      if (message.id === channel.id) {
        await createForumTicket(
          channel.parentId,
          channel.id,
          message.author.id,
          channel.name,
          message.content,
          message.guildId,
          channel.appliedTags,
        );
        return;
      }
    }
    await ingestMessage(
      message.channelId,
      message.id,
      message.author.id,
      message.content,
    );
  } catch (error) {
    console.error("Comment intake failed", message.id, error);
  }
});

function mention(id: string, role = false) {
  return /^\d{17,20}$/.test(id) ? `<@${role ? "&" : ""}${id}>` : id;
}

function summaryChunks(value: string, limit: number) {
  const chunks: string[] = [];
  let chunk = "";
  // Keep mentions and Unicode characters intact at embed boundaries.
  for (const part of value.match(/<[@#]&?\d{17,20}>|[\s\S]/gu) ?? []) {
    if (chunk.length + part.length > limit) {
      chunks.push(chunk);
      chunk = "";
    }
    chunk += part;
  }
  if (chunk || chunks.length === 0) chunks.push(chunk);
  return chunks;
}

async function internalSummary(actor: Actor, ticket: Ticket) {
  const [summary, config] = await Promise.all([
    publicSummary(ticket),
    configuration(actor, ticket.project),
  ]);
  const custom = JSON.parse(ticket.fields) as Record<string, string | string[]>;
  const fields = [
    { name: "報告者", value: mention(ticket.reporter) },
    { name: "タイプ", value: ticketTypes.get(ticket.type) ?? ticket.type },
    { name: "ステータス", value: summary.status },
    { name: "優先度", value: summary.priority },
    {
      name: "担当者",
      value: (JSON.parse(ticket.assignees) as string[])
        .map((id) => mention(id))
        .join("、"),
    },
    { name: "期限", value: ticket.due ? deadlineDate(ticket.due) : "" },
    {
      name: "マイルストーン",
      value:
        config.milestones.find(({ id }) => id === ticket.milestone)?.name ?? "",
    },
    ...config.fields.map(({ id, name, kind }) => {
      const values = [custom[id] ?? []].flat().filter(Boolean);
      const value = values
        .map((item) => {
          if (kind === "user" || kind === "users") return mention(item);
          if (kind === "role" || kind === "roles") return mention(item, true);
          return item;
        })
        .join("、");
      return { name, value };
    }),
    {
      name: "Discord の連携先",
      value: ticket.channel ? `<#${ticket.channel}>` : "",
    },
  ];

  const title = `${ticket.key} · ${ticket.title}`.slice(0, 256);
  const url = new URL(`/tickets/${ticket.id}`, process.env.APP_URL).href;
  const embeds: {
    title: string;
    url: string;
    description?: string;
    fields: { name: string; value: string }[];
  }[] = summaryChunks(ticket.description.trim(), 4096).map((description) => ({
    title,
    url,
    description: description.trim() ? description : undefined,
    fields: [],
  }));
  let size = title.length + (embeds.at(-1)?.description?.length ?? 0);
  for (const { name, value } of fields) {
    const label = name.slice(0, 256);
    const chunks = summaryChunks(value.trim() ? value : "未設定", 1024);
    for (const value of chunks) {
      const length = label.length + value.length;
      let embed = embeds[embeds.length - 1];
      if (embed.fields.length >= 25 || size + length > 6000) {
        embed = { title, url, fields: [] };
        embeds.push(embed);
        size = title.length;
      }
      embed.fields.push({ name: label, value });
      size += length;
    }
  }
  return embeds;
}

async function actorForInteraction(
  interaction:
    | ChatInputCommandInteraction
    | AutocompleteInteraction
    | ModalSubmitInteraction
    | UserSelectMenuInteraction,
  force = false,
): Promise<Actor> {
  const lookups = await Promise.allSettled(
    [...internalGuilds].map(async (guild) => {
      const member =
        !force && interaction.guildId === guild && interaction.member
          ? interaction.member
          : await (
              await client.guilds.fetch(guild)
            ).members.fetch({ user: interaction.user.id, force: true });
      return {
        guild,
        roles: Array.isArray(member.roles)
          ? member.roles
          : [...member.roles.cache.keys()],
      };
    }),
  );
  const memberships = lookups.flatMap((lookup) =>
    lookup.status === "fulfilled" ? [lookup.value] : [],
  );
  const first =
    memberships.find(({ guild }) => guild === interaction.guildId) ??
    memberships[0];
  if (!first)
    throw new Error("内部 Discord サーバーのメンバー情報を確認できません");
  return {
    id: interaction.user.id,
    guild: first.guild,
    guilds: memberships.map(({ guild }) => guild),
    roles: [...new Set(memberships.flatMap(({ roles }) => roles))],
  };
}

async function showTicketList(
  interaction: ChatInputCommandInteraction,
  internalGuild: string,
) {
  if (!internalGuilds.has(internalGuild))
    throw new Error("このコマンドは内部 Discord サーバーでのみ使えます。");

  const project = interaction.options.getString("project", true);
  const actor = await actorForInteraction(interaction);
  const { fields, milestones } = await configuration(actor, project);
  const customId = `ticket-list:${randomUUID()}`;
  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle("チケット一覧");
  const addText = (id: string, label: string, placeholder: string) => {
    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel(label)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId(id)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(placeholder)
            .setRequired(false),
        ),
    );
  };
  const addFilter = (
    id: string,
    label: string,
    items: { id: string; name: string }[],
  ) => {
    if (items.length > 25) {
      addText(id, label, "名前または ID を入力");
    } else if (items.length) {
      modal.addLabelComponents(
        new LabelBuilder().setLabel(label).setStringSelectMenuComponent(
          new StringSelectMenuBuilder()
            .setCustomId(id)
            .setPlaceholder("すべて")
            .setRequired(false)
            .setMinValues(0)
            .setMaxValues(1)
            .addOptions(
              items.map((item, index) => ({
                label: item.name.slice(0, 100),
                value: item.id,
                description: items.some(
                  (other) => other.id !== item.id && other.name === item.name,
                )
                  ? `候補 ${index + 1}（${item.id}）`
                  : undefined,
              })),
            ),
        ),
      );
    }
  };
  addFilter("milestone", "マイルストーン（任意）", milestones);
  addFilter("field", "カスタムフィールド（任意）", fields);
  addText(
    "value",
    "フィールドの値（任意）",
    "選択肢名・ユーザー／ロールID・テキスト。空欄なら値があるもの",
  );
  const submitted = interaction
    .awaitModalSubmit({
      time: 5 * 60_000,
      filter: (entry) =>
        entry.customId === customId &&
        entry.user.id === interaction.user.id &&
        entry.guildId === internalGuild &&
        entry.channelId === interaction.channelId,
    })
    .catch(() => null);
  await interaction.showModal(modal);
  const form = await submitted;
  if (!form) return;
  await form.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const actor = await actorForInteraction(form);
    const filterValue = (id: string, count: number) =>
      count > 25
        ? (form.fields.getTextInputValue(id) ?? "")
        : count
          ? (form.fields.getStringSelectValues(id)?.[0] ?? "")
          : "";
    const rows = await filteredTicketList(
      actor,
      project,
      filterValue("milestone", milestones.length),
      filterValue("field", fields.length),
      form.fields.getTextInputValue("value") ?? "",
    );
    if (!rows.length) {
      await form.editReply("条件に一致するチケットはありません。");
      return;
    }
    const pageSize = 8;
    const pages = Math.ceil(rows.length / pageSize);
    let page = 0;
    const render = (navigation: boolean) => ({
      embeds: [
        {
          title: "チケット一覧",
          description: rows
            .slice(page * pageSize, (page + 1) * pageSize)
            .map(
              ({ id, key, title, status }) =>
                `[${key}](<${new URL(`/tickets/${id}`, process.env.APP_URL).href}>) ${escapeMarkdown(title.replace(/\s+/g, " ").slice(0, 120))} · ${escapeMarkdown(status.replace(/\s+/g, " ").slice(0, 60))}`,
            )
            .join("\n"),
          footer: { text: `${rows.length} 件 · ${page + 1} / ${pages}` },
        },
      ],
      components:
        navigation && pages > 1
          ? [
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId("ticket-list-prev")
                  .setLabel("前へ")
                  .setStyle(ButtonStyle.Secondary)
                  .setDisabled(page === 0),
                new ButtonBuilder()
                  .setCustomId("ticket-list-next")
                  .setLabel("次へ")
                  .setStyle(ButtonStyle.Secondary)
                  .setDisabled(page + 1 === pages),
              ),
            ]
          : [],
      allowedMentions: noMentions,
    });
    const message = await form.editReply(render(true));
    if (pages === 1) return;
    const collector = message.createMessageComponentCollector({
      componentType: ComponentType.Button,
      filter: (entry) =>
        entry.user.id === actor.id && entry.guildId === internalGuild,
      time: 5 * 60_000,
    });
    collector.on("collect", (entry) => {
      page = Math.max(
        0,
        Math.min(
          pages - 1,
          page + (entry.customId === "ticket-list-next" ? 1 : -1),
        ),
      );
      void entry.update(render(true)).catch(console.error);
    });
    collector.once("end", () => {
      void form.editReply({ components: [] }).catch(console.error);
    });
  } catch (error) {
    await form.editReply({
      content:
        error instanceof Error && !("code" in error)
          ? error.message
          : "一覧の取得に失敗しました。",
      allowedMentions: noMentions,
    });
  }
}

async function showNewTicket(
  interaction: ChatInputCommandInteraction,
  guild: string,
) {
  const [channel, actor] = await Promise.all([
    interaction.channel ?? client.channels.fetch(interaction.channelId),
    actorForInteraction(interaction),
  ]);
  if (
    !channel ||
    channel.isDMBased() ||
    channel.type === ChannelType.GuildForum ||
    !channel.isTextBased()
  )
    throw new Error("テキストチャンネルかスレッドで実行してください");
  const parent = channel.isThread() ? channel.parentId : null;
  const { choices, linkProject } = await newTicketProjects(
    actor,
    channel.id,
    parent,
    guild,
  );
  if (!choices.length) throw new Error("起票できるプロジェクトがありません");
  const selectedId = interaction.options.getString("project");
  const selected = selectedId
    ? choices.find(({ id }) => id === selectedId)
    : choices[0];
  if (!selected) throw new Error("起票できるプロジェクトを選んでください");
  const visibleChoices = [
    selected,
    ...choices.filter(({ id }) => id !== selected.id),
  ].slice(0, 25);
  const customId = `new-ticket:${randomUUID()}`;
  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle("チケットを起票")
    .addLabelComponents(
      new LabelBuilder().setLabel("プロジェクト").setStringSelectMenuComponent(
        new StringSelectMenuBuilder().setCustomId("project").addOptions(
          visibleChoices.map(({ id, name }, index) => ({
            label: name.slice(0, 100),
            value: id,
            default: index === 0,
          })),
        ),
      ),
      new LabelBuilder()
        .setLabel("タイプ")
        .setStringSelectMenuComponent(
          new StringSelectMenuBuilder()
            .setCustomId("type")
            .addOptions(
              {
                value: projectDefaultTicketType,
                label: "プロジェクトの既定値",
                default: true,
              },
              ...[...ticketTypes].map(([value, label]) => ({ value, label })),
            ),
        ),
      new LabelBuilder()
        .setLabel("タイトル")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("title")
            .setStyle(TextInputStyle.Short)
            .setMaxLength(256)
            .setValue(channel.name.slice(0, 256))
            .setRequired(true),
        ),
      new LabelBuilder()
        .setLabel("説明")
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId("description")
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(4_000)
            .setRequired(false),
        ),
    );
  const submitted = interaction
    .awaitModalSubmit({
      time: 5 * 60_000,
      filter: (entry) =>
        entry.customId === customId &&
        entry.user.id === actor.id &&
        entry.guildId === guild &&
        entry.channelId === channel.id,
    })
    .catch(() => null);
  const payload = modal.toJSON();
  // discord.js 14.28 lacks a builder for Discord's native Checkbox.
  const linkField = {
    type: ComponentType.Label,
    label: "チャンネルに紐づける",
    description:
      "連携先のプロジェクトを選ぶと紐づけできます。未連携で起票する場合はチェックを外してください。",
    component: {
      type: 23,
      custom_id: "link-channel",
      default: selected.id === linkProject,
    },
  } as const;
  await interaction.showModal({
    ...payload,
    components: [...payload.components, linkField] as typeof payload.components,
  });
  const form = await submitted;
  if (!form) return;

  await form.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const currentActor = await actorForInteraction(form);
    const link = form.fields.getField("link-channel");
    const checked = "value" in link ? link.value : undefined;
    if (typeof checked !== "boolean")
      throw new Error("連携の選択を確認できません");
    const project = form.fields.getStringSelectValues("project")[0];
    const title = form.fields.getTextInputValue("title");
    const description = form.fields.getTextInputValue("description");
    const type = form.fields.getStringSelectValues("type")[0];
    const id = checked
      ? await createLinkedTicket(currentActor, channel.id, parent, guild, {
          project,
          title,
          description,
          type,
          tags: channel.isThread()
            ? (await channel.fetch(true)).appliedTags
            : [],
        })
      : await createTicket(currentActor, project, title, description, type);
    const url = new URL(`/tickets/${id}`, process.env.APP_URL);
    await form.editReply({
      content: `チケットを起票しました。 <${url.href}>`,
      allowedMentions: noMentions,
    });
  } catch (error) {
    await form.editReply({
      content:
        error instanceof Error && !("code" in error)
          ? error.message
          : "起票に失敗しました",
      allowedMentions: noMentions,
    });
  }
}

client.on(Events.InteractionCreate, async (interaction) => {
  if (!(interaction.isChatInputCommand() || interaction.isAutocomplete()))
    return;
  try {
    if (
      !interaction.guildId ||
      !allowedGuilds.has(interaction.guildId) ||
      !interaction.member
    )
      throw new Error("対象のサーバー内で実行してください");
    const name = interaction.commandName;
    if (interaction.isAutocomplete() && name === "ticket-list") {
      if (!internalGuilds.has(interaction.guildId)) {
        await interaction.respond([]);
        return;
      }
      const actor = await actorForInteraction(interaction);
      const query = interaction.options.getFocused().toLowerCase();
      await interaction.respond(
        (await projects(actor))
          .filter(({ name, prefix }) =>
            `${prefix} ${name}`.toLowerCase().includes(query),
          )
          .slice(0, 25)
          .map(({ id, name, prefix }) => ({
            name: `${prefix} · ${name}`.slice(0, 100),
            value: id,
          })),
      );
      return;
    }
    if (interaction.isAutocomplete() && name === "new-ticket") {
      const actor = await actorForInteraction(interaction);
      const current = interaction.channel;
      const { choices } = await newTicketProjects(
        actor,
        interaction.channelId,
        current?.isThread() ? current.parentId : null,
        interaction.guildId,
      );
      const query = interaction.options.getFocused().toLowerCase();
      await interaction.respond(
        choices
          .filter(({ name }) => name.toLowerCase().includes(query))
          .slice(0, 25)
          .map(({ id, name }) => ({ name: name.slice(0, 100), value: id })),
      );
      return;
    }
    if (interaction.isChatInputCommand() && name === "ticket-list") {
      await showTicketList(interaction, interaction.guildId);
      return;
    }
    if (interaction.isChatInputCommand() && name === "new-ticket") {
      await showNewTicket(interaction, interaction.guildId);
      return;
    }
    if (interaction.isChatInputCommand() && name !== "summary")
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const linked = await ticketAt(interaction.channelId);
    const ticket =
      linked?.channel_guild === interaction.guildId ? linked : undefined;
    if (interaction.isChatInputCommand() && name === "summary") {
      if (
        ticket &&
        (ticket.external || !internalGuilds.has(interaction.guildId))
      ) {
        const summary = await publicSummary(ticket);
        await interaction.reply({
          embeds: [
            {
              title: "チケット概要",
              fields: [
                { name: "ステータス", value: summary.status.slice(0, 1024) },
                { name: "優先度", value: summary.priority.slice(0, 1024) },
              ],
            },
          ],
          allowedMentions: noMentions,
        });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }
    const actor = await actorForInteraction(interaction);
    if (interaction.isAutocomplete()) {
      const focused = interaction.options.getFocused(true);
      const query = focused.value.toLowerCase();
      if (name === "link-ticket") {
        const channel =
          interaction.channel ??
          (await client.channels.fetch(interaction.channelId));
        if (
          ticket ||
          !channel ||
          channel.type === ChannelType.GuildForum ||
          !channel.isTextBased()
        ) {
          await interaction.respond([]);
          return;
        }
        const target = await destination(
          channel.id,
          channel.isThread() ? channel.parentId : null,
        );
        const candidates =
          target?.guild === interaction.guildId
            ? (await tickets(actor)).filter(
                (item) =>
                  item.project === target.project &&
                  !item.channel &&
                  (item.title.toLowerCase().includes(query) ||
                    item.key.toLowerCase().includes(query) ||
                    item.id.toLowerCase().includes(query)),
              )
            : [];
        await interaction.respond(
          candidates.slice(0, 25).map((item) => ({
            name: `${item.key} · ${item.title.slice(0, 97 - item.key.length)}`,
            value: item.key,
          })),
        );
        return;
      }
      const config = ticket ? await configuration(actor, ticket.project) : null;
      let choices: { name: string; value: string }[] = [];
      if (config && (name === "status" || name === "priority")) {
        choices = config.options
          .filter((option) => option.kind === name)
          .map((option) => ({ name: option.name, value: option.slug }));
      }
      if (config && name === "milestone")
        choices = config.milestones.map((item) => ({
          name: item.name,
          value: item.id,
        }));
      if (config && name === "set" && focused.name === "field")
        choices = config.fields.map((field) => ({
          name: field.name,
          value: field.id,
        }));
      if (config && name === "set" && focused.name === "value") {
        const field = config.fields.find(
          (item) => item.id === interaction.options.getString("field"),
        );
        if (field) {
          const multiple = ["choices", "users", "roles"].includes(field.kind);
          const raw = focused.value;
          const prefix = multiple ? raw.slice(0, raw.lastIndexOf(",") + 1) : "";
          const needle = raw.slice(prefix.length).trim();
          const guild = interaction.guild;
          if (field.kind.startsWith("role") && guild) {
            const roles = await guild.roles.fetch();
            choices = [...roles.values()]
              .filter(
                (role) =>
                  role.name.toLowerCase().includes(needle.toLowerCase()) ||
                  role.id === needle,
              )
              .map((role) => ({ name: role.name, value: prefix + role.id }));
          } else if (field.kind.startsWith("user") && guild && needle) {
            const members = /^\d{17,20}$/.test(needle)
              ? [await guild.members.fetch(needle)]
              : [
                  ...(
                    await guild.members.search({ query: needle, limit: 25 })
                  ).values(),
                ];
            choices = members.map((member) => ({
              name: member.displayName,
              value: prefix + member.id,
            }));
          } else if (field.kind === "choice" || field.kind === "choices") {
            choices = (JSON.parse(field.choices) as string[])
              .filter((value) =>
                value.toLowerCase().includes(needle.toLowerCase()),
              )
              .map((value) => ({
                name: value,
                value:
                  prefix +
                  (multiple ? JSON.stringify([value]).slice(1, -1) : value),
              }));
          }
        }
      }
      await interaction.respond(
        choices
          .filter(
            (choice) =>
              choice.value.length <= 100 &&
              ((name === "set" && focused.name === "value") ||
                choice.name.toLowerCase().includes(query) ||
                choice.value.toLowerCase().includes(query)),
          )
          .slice(0, 25)
          .map((choice) => ({ ...choice, name: choice.name.slice(0, 100) })),
      );
      return;
    }
    if (name === "due-tickets") {
      const lines = (await tickets(actor))
        .filter((item) => item.channel && item.due && !item.done)
        .sort((left, right) => left.due!.localeCompare(right.due!))
        .slice(0, 10)
        .map(
          (item) =>
            `${item.due! < new Date().toISOString() ? "期限超過 " : ""}${deadlineDate(item.due!)} ${item.key} · ${item.title.slice(0, 120)}`,
        );
      await interaction.editReply({
        content: lines.join("\n") || "期限のあるチケットはありません",
        allowedMentions: noMentions,
      });
      return;
    }
    if (name === "link-ticket") {
      const channel =
        interaction.channel ??
        (await client.channels.fetch(interaction.channelId));
      if (
        !channel ||
        channel.type === ChannelType.GuildForum ||
        !channel.isTextBased()
      )
        throw new Error("テキストチャンネルかスレッドを指定してください");
      await linkTicket(
        actor,
        interaction.options.getString("id", true),
        channel.id,
        channel.isThread() ? channel.parentId : null,
        interaction.guildId,
      );
    } else {
      if (!ticket)
        throw new Error("連携済みのチャンネルまたはスレッドで実行してください");
      const current = await getTicket(actor, ticket.id);
      if (name === "summary") {
        const [first, ...rest] = await internalSummary(actor, current);
        await interaction.editReply({
          embeds: [first],
          allowedMentions: noMentions,
        });
        for (const embed of rest) {
          await interaction.followUp({
            embeds: [embed],
            flags: MessageFlags.Ephemeral,
            allowedMentions: noMentions,
          });
        }
        return;
      }
      if (name === "unlink-ticket")
        await unlinkTicket(actor, current.id, interaction.channelId);
      else if (name === "assign") {
        if (interaction.options.getBoolean("clear")) {
          await setTicket(
            actor,
            current.id,
            "assignees",
            "",
            undefined,
            interaction.channelId,
            current.link,
          );
          await interaction.editReply("担当者を解除しました。");
          return;
        }
        const select = new UserSelectMenuBuilder()
          .setCustomId("assign-users")
          .setPlaceholder("担当者を選択")
          .setMinValues(1)
          .setMaxValues(25);
        const message = await interaction.editReply({
          content:
            "担当者を選択してください。選択したユーザーで担当者を上書きします。",
          components: [
            new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(select),
          ],
        });
        const selection = await message
          .awaitMessageComponent({
            componentType: ComponentType.UserSelect,
            filter: (choice) =>
              choice.customId === "assign-users" && choice.user.id === actor.id,
            time: 120_000,
          })
          .catch(() => null);
        if (!selection) {
          await interaction.editReply({
            content: "担当者の選択がタイムアウトしました。",
            components: [],
          });
          return;
        }
        await selection.deferUpdate();
        try {
          const updatedActor = await actorForInteraction(selection, true);
          await setTicket(
            updatedActor,
            current.id,
            "assignees",
            selection.values.join(","),
            undefined,
            interaction.channelId,
            current.link,
          );
          await selection.editReply({
            content: "担当者を更新しました。",
            components: [],
          });
        } catch (error) {
          const content =
            error instanceof Error && !("code" in error)
              ? error.message
              : "担当者の更新に失敗しました。";
          await selection.editReply({
            content,
            components: [],
            allowedMentions: noMentions,
          });
        }
        return;
      } else if (name === "set") {
        const fieldId = interaction.options.getString("field", true);
        const field = (await configuration(actor, current.project)).fields.find(
          (item) => item.id === fieldId,
        );
        const raw = interaction.options.getString("value", true);
        let value: string | string[] = raw;
        if (field?.kind === "choices" && raw.startsWith('"')) {
          const parsed: unknown = JSON.parse(`[${raw}]`);
          if (
            !Array.isArray(parsed) ||
            !parsed.every((item) => typeof item === "string")
          )
            throw new Error("選択値が無効です");
          value = parsed;
        }
        await setTicket(
          actor,
          current.id,
          "fields",
          value,
          fieldId,
          interaction.channelId,
        );
      } else {
        const key = names.find(([command]) => command === name)?.[2];
        if (!key) throw new Error("不明なコマンド");
        await setTicket(
          actor,
          current.id,
          key,
          interaction.options.getString(key, true),
          undefined,
          interaction.channelId,
        );
      }
    }
    await interaction.editReply("更新しました");
  } catch (error) {
    if (interaction.isAutocomplete()) {
      if (!interaction.responded)
        await interaction.respond([]).catch(console.error);
    } else {
      const content =
        error instanceof Error && !("code" in error)
          ? error.message
          : "操作に失敗しました";
      if (interaction.deferred)
        await interaction
          .editReply({ content, allowedMentions: noMentions })
          .catch(console.error);
      else if (!interaction.replied)
        await interaction
          .reply({
            content,
            flags: MessageFlags.Ephemeral,
            allowedMentions: noMentions,
          })
          .catch(console.error);
    }
  }
});

await client.login(token);
