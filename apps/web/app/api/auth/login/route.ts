import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { oauthConfig } from "../../../../auth";

export function GET() {
  const config = oauthConfig();
  const state = randomBytes(32).toString("base64url");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: config.id,
    redirect_uri: config.callback,
    response_type: "code",
    scope: "identify guilds.members.read",
    state,
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set("tt_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.base.startsWith("https:"),
    path: "/",
    maxAge: 600,
  });
  return response;
}
