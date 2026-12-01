import type { DiscordProfile } from "../discord-profiles";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";

export function DiscordAvatar({ profile }: { profile: DiscordProfile }) {
  return (
    <Avatar className="size-6 shrink-0" aria-hidden="true">
      {profile.avatar && <AvatarImage src={profile.avatar} alt="" />}
      <AvatarFallback className="text-[10px]">
        {Array.from(profile.name)[0] ?? "?"}
      </AvatarFallback>
    </Avatar>
  );
}
