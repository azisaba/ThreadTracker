CREATE TABLE forum_field_tags (
  forum TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE,
  choice TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (forum, field_id, choice),
  UNIQUE (forum, tag)
);
