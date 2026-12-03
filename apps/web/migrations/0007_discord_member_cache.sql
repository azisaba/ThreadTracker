CREATE TABLE discord_member_cache (
  cache_key TEXT PRIMARY KEY,
  member TEXT NOT NULL,
  checked_at INTEGER NOT NULL
);
CREATE INDEX discord_member_cache_checked_at ON discord_member_cache(checked_at);
