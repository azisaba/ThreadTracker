export type DiscordProfile = { id: string; name: string; avatar?: string };
export type DiscordUser = {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
};

export function discordProfile(
  user: DiscordUser,
  nick?: string | null,
): DiscordProfile {
  return {
    id: user.id,
    name: nick ?? user.global_name ?? user.username,
    avatar: user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.webp?size=64`
      : undefined,
  };
}

const cache = new Map<
  string,
  { expires: number; profile: Promise<DiscordProfile> }
>();
let cooldown = 0;

export function getDiscordProfile(id: string): Promise<DiscordProfile> {
  const fallback = { id, name: "Discord ユーザー" };
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token || !/^\d{17,20}$/.test(id)) return Promise.resolve(fallback);
  const cached = cache.get(id);
  if (cached && cached.expires > Date.now()) return cached.profile;
  if (cooldown > Date.now()) return Promise.resolve(fallback);

  cache.delete(id);
  if (cache.size >= 1024) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  const entry = {
    expires: Infinity,
    profile: fetch(`https://discord.com/api/v10/users/${id}`, {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    })
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 429) {
            const seconds = Number(response.headers.get("retry-after")) || 1;
            cooldown = Math.max(cooldown, Date.now() + seconds * 1_000);
          }
          return fallback;
        }
        const user: DiscordUser = await response.json();
        return user.id === id && user.username
          ? discordProfile(user)
          : fallback;
      })
      .catch(() => fallback),
  };
  cache.set(id, entry);
  void entry.profile.then((profile) => {
    entry.expires = Date.now() + (profile === fallback ? 30_000 : 300_000);
  });
  return entry.profile;
}

export async function getDiscordProfiles(ids: string[]) {
  const unique = [...new Set(ids)];
  const profiles = new Map<string, DiscordProfile>();
  for (let offset = 0; offset < unique.length; offset += 4) {
    const batch = await Promise.all(
      unique.slice(offset, offset + 4).map(getDiscordProfile),
    );
    for (const profile of batch) profiles.set(profile.id, profile);
  }
  return profiles;
}
