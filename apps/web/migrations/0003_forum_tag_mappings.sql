CREATE TABLE forum_tag_mappings (
  forum TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  option_id TEXT NOT NULL REFERENCES options(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (forum, option_id),
  UNIQUE (forum, tag)
);
