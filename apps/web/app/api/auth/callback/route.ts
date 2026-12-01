import { NextRequest, NextResponse } from "next/server";
import { oauthConfig, seal } from "../../../../auth";

export async function GET(request: NextRequest) {
  const config = oauthConfig();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!code || !state || state !== request.cookies.get("tt_state")?.value) {
    return new Response("ログインを最初からやり直してください", {
      status: 400,
    });
  }
  const exchange = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.id,
      client_secret: config.secret,
      grant_type: "authorization_code",
      redirect_uri: config.callback,
      code,
    }),
  });
  if (!exchange.ok)
    return new Response("Discord ログインに失敗しました", { status: 502 });
  const token = await exchange.json();
  const response = NextResponse.redirect(new URL("/", config.base));
  response.cookies.delete("tt_state");
  response.cookies.set("tt_session", seal(token.access_token), {
    httpOnly: true,
    sameSite: "lax",
    secure: config.base.startsWith("https:"),
    path: "/",
    maxAge: 8 * 3600,
  });
  return response;
}
