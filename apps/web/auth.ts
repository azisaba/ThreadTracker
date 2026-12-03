import { workerDatabase } from "./database";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { cookies } from "next/headers";
import { internalDiscordGuildIds, type Actor } from "@threadtracker/core";

export function oauthConfig() {
  const id = process.env.DISCORD_CLIENT_ID;
  const secret = process.env.DISCORD_CLIENT_SECRET;
  const base = process.env.APP_URL;
  const guilds = internalDiscordGuildIds();
  if (!id || !secret || !base || !guilds.length)
    throw new Error("Discord OAuth configuration is incomplete");
  return {
    id,
    secret,
    base,
    guilds,
    callback: new URL("/api/auth/callback", base).href,
  };
}

function sessionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("SESSION_SECRET must have at least 32 characters");
  return createHash("sha256").update(secret).digest();
}

export function seal(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sessionKey(), iv);
  const payload = Buffer.concat([
    cipher.update(
      Buffer.from(
        JSON.stringify({ token, expires: Date.now() + 8 * 3600_000 }),
        "utf8",
      ),
    ),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), payload]).toString(
    "base64url",
  );
}

export async function actor(): Promise<Actor | null> {
  const session = (await cookies()).get("tt_session")?.value;
  if (!session) return null;
  let token: string;
  try {
    const raw = Buffer.from(session, "base64url");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      sessionKey(),
      raw.subarray(0, 12),
    );
    decipher.setAuthTag(raw.subarray(12, 28));
    const sessionData = JSON.parse(
      Buffer.concat([
        decipher.update(raw.subarray(28)),
        decipher.final(),
      ]).toString(),
    );
    if (
      typeof sessionData.token !== "string" ||
      typeof sessionData.expires !== "number" ||
      sessionData.expires <= Date.now()
    )
      return null;
    token = sessionData.token;
  } catch {
    return null;
  }
  return actorFromToken(token);
}

export class DiscordAuthUnavailable extends Error {
  constructor(readonly retryAt = Date.now() + 1_000) {
    super("Discord の所属・ロールを確認できませんでした。");
  }
}

type ActorLookup = {
  result: Promise<Actor | null>;
  expires: number;
};

// Next.js can load separate copies of this module for pages and route handlers.
const processCache = globalThis as typeof globalThis & {
  threadTrackerActorLookups?: Map<string, ActorLookup>;
};
const actorLookups = (processCache.threadTrackerActorLookups ??= new Map());
const maxCachedLookups = 1024;

function discordActorCacheTtlMs() {
  const configured = process.env.DISCORD_ACTOR_CACHE_TTL_SECONDS?.trim();
  const seconds = configured ? Number(configured) : 600;
  return Number.isSafeInteger(seconds) &&
    seconds >= 0 &&
    Number.isSafeInteger(seconds * 1_000)
    ? seconds * 1_000
    : 600_000;
}

export async function actorFromToken(token: string): Promise<Actor | null> {
  const lookups = await Promise.allSettled(
    oauthConfig().guilds.map((guild) => actorInGuild(token, guild)),
  );
  const memberships = lookups.flatMap((lookup) =>
    lookup.status === "fulfilled" && lookup.value ? [lookup.value] : [],
  );
  const first = memberships[0];
  if (!first) {
    const failure = lookups.find((lookup) => lookup.status === "rejected");
    if (failure) throw failure.reason;
    return null;
  }
  return {
    ...first,
    guilds: memberships.map(({ guild }) => guild),
    roles: [...new Set(memberships.flatMap(({ roles }) => roles))],
  };
}

async function lookupDiscordActor(
  token: string,
  guild: string,
  key: string,
  ttl: number,
): Promise<{ member: Actor | null; expires: number }> {
  const binding = ttl
    ? await workerDatabase().catch(() => undefined)
    : undefined;
  if (binding) {
    try {
      const [result] = await binding.batch([
        binding
          .prepare(
            "SELECT member, checked_at FROM discord_member_cache WHERE cache_key = ? AND checked_at > ?",
          )
          .bind(key, Date.now() - ttl),
      ]);
      const row = result.results[0];
      if (row) {
        const expires = Number(row.checked_at) + ttl;
        const member = JSON.parse(String(row.member)) as Actor;
        if (
          expires > Date.now() &&
          member.guild === guild &&
          typeof member.id === "string" &&
          Array.isArray(member.roles)
        ) {
          return { member, expires };
        }
      }
    } catch {
      console.warn("Discord member cache read failed");
    }
  }

  const checkedAt = Date.now();
  const member = await fetchDiscordActor(token, guild);
  if (binding && member) {
    try {
      await binding.batch([
        binding
          .prepare("DELETE FROM discord_member_cache WHERE checked_at <= ?")
          .bind(checkedAt - ttl),
        binding
          .prepare(
            `INSERT INTO discord_member_cache(cache_key, member, checked_at) VALUES (?, ?, ?)
           ON CONFLICT(cache_key) DO UPDATE SET member=excluded.member, checked_at=excluded.checked_at
           WHERE excluded.checked_at > discord_member_cache.checked_at`,
          )
          .bind(key, JSON.stringify(member), checkedAt),
      ]);
    } catch {
      console.warn("Discord member cache write failed");
    }
  }
  return { member, expires: member ? checkedAt + ttl : Date.now() + 5_000 };
}

function actorInGuild(token: string, guild: string): Promise<Actor | null> {
  const key = `${guild}:${createHash("sha256").update(token).digest("hex")}`;
  const cached = actorLookups.get(key);
  if (cached && cached.expires > Date.now()) {
    actorLookups.delete(key);
    actorLookups.set(key, cached);
    return cached.result;
  }
  actorLookups.delete(key);
  if (actorLookups.size >= maxCachedLookups) {
    const oldest = actorLookups.keys().next();
    if (!oldest.done) actorLookups.delete(oldest.value);
  }

  const ttl = discordActorCacheTtlMs();
  const lookup: ActorLookup = {
    expires: Infinity,
    result: lookupDiscordActor(token, guild, key, ttl).then(
      ({ member, expires }) => {
        lookup.expires = expires;
        return member;
      },
      (error: unknown) => {
        lookup.expires =
          error instanceof DiscordAuthUnavailable ? error.retryAt : Date.now();
        throw error;
      },
    ),
  };
  actorLookups.set(key, lookup);
  return lookup.result;
}

async function fetchDiscordActor(
  token: string,
  guild: string,
): Promise<Actor | null> {
  let retryAt: number | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const startedAt = Date.now();
    const signal = AbortSignal.timeout(4_000);
    const response = await fetch(
      `https://discord.com/api/v10/users/@me/guilds/${guild}/member`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
      },
    ).catch(() => null);

    if (response?.ok) {
      const member = await response.json().catch(() => null);
      if (typeof member?.user?.id === "string" && Array.isArray(member.roles)) {
        return { id: member.user.id, guild, roles: member.roles };
      }
    } else if (response && [401, 403, 404].includes(response.status)) {
      return null;
    }

    const retryAfter = response?.headers.get("retry-after");
    const wait = retryAfter == null ? 250 : Number(retryAfter) * 1_000;
    if (response?.status === 429) {
      retryAt = Date.now() + (Number.isFinite(wait) && wait > 0 ? wait : 1_000);
    }
    const reason = response
      ? response.ok
        ? "invalid_member_response"
        : response.status === 429
          ? "rate_limited"
          : "http_error"
      : signal.aborted
        ? "timeout"
        : "network_error";
    console.warn("Discord member lookup failed", {
      reason,
      attempt: attempt + 1,
      status: response?.status ?? null,
      elapsedMs: Date.now() - startedAt,
      retryAfterMs:
        retryAfter !== null && retryAfter !== undefined && Number.isFinite(wait)
          ? wait
          : null,
    });
    if (attempt === 0) {
      if (!Number.isFinite(wait) || wait < 0 || wait > 2_000) break;
      await delay(wait);
    }
  }
  throw new DiscordAuthUnavailable(retryAt);
}
