import { actor } from "../../../auth";
import {
  issuePersonalToken,
  InvalidTokenExpiry,
  revokePersonalToken,
} from "../../../personal-tokens";

export async function POST(request: Request) {
  const reply = (data: object, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (
    request.headers.get("origin") !==
    new URL(process.env.APP_URL ?? request.url).origin
  )
    return reply({ error: "無効なオリジンです" }, 403);

  try {
    const user = await actor();
    if (!user) return reply({ error: "ログインしてください" }, 401);
    const input = await request.json().catch(() => null);
    if (input?.action === "revoke" && typeof input.id === "string") {
      await revokePersonalToken(user.id, input.id);
      return reply({ ok: true });
    }
    const name = typeof input?.name === "string" ? input.name.trim() : "";
    if (input?.action !== "issue" || !name || name.length > 80)
      return reply({ error: "トークン名を1〜80文字で入力してください" }, 400);
    return reply(
      {
        token: await issuePersonalToken(
          user.id,
          name,
          input.writable === true,
          input.expiresAt,
        ),
      },
      201,
    );
  } catch (error) {
    if (error instanceof InvalidTokenExpiry)
      return reply({ error: error.message }, 400);
    return reply({ error: "トークンの操作に失敗しました" }, 503);
  }
}
