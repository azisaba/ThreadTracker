import { NextRequest, NextResponse } from "next/server";
import { projectAccess } from "@threadtracker/core";
import { discordProfile, type DiscordUser } from "../../../discord-profiles";
import { actor } from "../../../auth";

type Member = {
  nick?: string;
  user: DiscordUser;
};
type Role = { id: string; name: string };

export async function GET(request: NextRequest) {
  const user = await actor();
  if (!user) return new Response(null, { status: 401 });
  const params = request.nextUrl.searchParams;
  try {
    await projectAccess(user, params.get("project") ?? "");
  } catch {
    return new Response(null, { status: 404 });
  }
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) return new Response(null, { status: 503 });
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const roles = params.get("kind") === "role";
  if (!roles && !query) return NextResponse.json([]);
  const memberId = /^\d{17,20}$/.test(query);
  const path = roles
    ? "roles"
    : memberId
      ? `members/${query}`
      : `members/search?${new URLSearchParams({ query, limit: "25" })}`;
  const response = await fetch(
    `https://discord.com/api/v10/guilds/${user.guild}/${path}`,
    {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
    },
  );
  if (response.status === 404 && !roles && memberId)
    return NextResponse.json([]);
  if (!response.ok) return new Response(null, { status: 502 });
  if (roles) {
    const items: Role[] = await response.json();
    return NextResponse.json(
      items
        .filter(
          (item) =>
            item.id === query ||
            item.name.toLowerCase().includes(query.toLowerCase()),
        )
        .slice(0, 25),
    );
  }
  const body: Member | Member[] = await response.json();
  return NextResponse.json(
    (Array.isArray(body) ? body : [body]).map(({ user: member, nick }) =>
      discordProfile(member, nick),
    ),
  );
}
