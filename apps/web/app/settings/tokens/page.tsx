import { redirect } from "next/navigation";
import { actor } from "../../../auth";
import { PersonalTokenSettings } from "../../../components/personal-token-settings";
import { personalTokens } from "../../../personal-tokens";

export default async function Tokens() {
  const user = await actor();
  if (!user) redirect("/");
  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">個人用 API トークン</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        REST API を自分の権限で利用できます。発行時に有効期限を指定できます。
      </p>
      <PersonalTokenSettings tokens={await personalTokens(user.id)} />
    </>
  );
}
