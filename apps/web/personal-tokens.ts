import "./database";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { db, internalDiscordGuildIds, type Actor } from "@threadtracker/core";
import { DiscordAuthUnavailable } from "./auth";

const defaultLifetime = 90 * 24 * 60 * 60 * 1000;
const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function personalTokens(owner: string) {
  return db()
    .prepare(
      "SELECT id, name, writable, expires_at FROM personal_access_tokens WHERE owner = ? AND expires_at > ? ORDER BY created_at DESC",
    )
    .all(owner, Date.now()) as Promise<
    { id: string; name: string; writable: number; expires_at: number }[]
  >;
}

export class InvalidTokenExpiry extends Error {
  constructor() {
    super("有効期限は現在より後、発行から10年以内にしてください");
  }
}

export async function issuePersonalToken(
  owner: string,
  name: string,
  writable: boolean,
  expiry?: unknown,
) {
  const token = `tt_pat_${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  const maximum = new Date(now);
  const month = maximum.getUTCMonth();
  maximum.setUTCFullYear(maximum.getUTCFullYear() + 10);
  if (maximum.getUTCMonth() !== month) maximum.setUTCDate(0);
  const expiresAt = expiry === undefined ? now + defaultLifetime : expiry;
  if (
    typeof expiresAt !== "number" ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now ||
    expiresAt > maximum.getTime()
  )
    throw new InvalidTokenExpiry();
  await db()
    .prepare("INSERT INTO personal_access_tokens VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(
      randomUUID(),
      hashToken(token),
      owner,
      name,
      Number(writable),
      now,
      expiresAt,
    );
  return token;
}

export async function revokePersonalToken(owner: string, id: string) {
  await db()
    .prepare("DELETE FROM personal_access_tokens WHERE owner = ? AND id = ?")
    .run(owner, id);
}

export async function authenticatePersonalToken(token: string) {
  if (!/^tt_pat_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const record = await db()
    .prepare(
      "SELECT owner, writable FROM personal_access_tokens WHERE token_hash = ? AND expires_at > ?",
    )
    .get(hashToken(token), Date.now());
  if (!record) return null;

  const botToken = process.env.DISCORD_BOT_TOKEN;
  const guilds = internalDiscordGuildIds();
  if (!botToken || !guilds.length) throw new DiscordAuthUnavailable();
  const owner = String(record.owner);
  const results = await Promise.allSettled(
    guilds.map(async (guild) => {
      const response = await fetch(
        `https://discord.com/api/v10/guilds/${guild}/members/${owner}`,
        {
          headers: { Authorization: `Bot ${botToken}` },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        },
      );
      const member = await response.json().catch(() => null);
      if (response.status === 404 && member?.code === 10007) return null;
      if (
        !response.ok ||
        member?.user?.id !== owner ||
        !Array.isArray(member.roles) ||
        !member.roles.every((role: unknown) => typeof role === "string")
      )
        throw new DiscordAuthUnavailable();
      return { guild, roles: member.roles as string[] };
    }),
  );
  const memberships = results.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
  if (!memberships.length) {
    if (results.some(({ status }) => status === "rejected"))
      throw new DiscordAuthUnavailable();
    return null;
  }
  const actor: Actor = {
    id: owner,
    guild: memberships[0].guild,
    guilds: memberships.map(({ guild }) => guild),
    roles: [...new Set(memberships.flatMap(({ roles }) => roles))],
  };
  return { actor, writable: record.writable === 1 };
}
