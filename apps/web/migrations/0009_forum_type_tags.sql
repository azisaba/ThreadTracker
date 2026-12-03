CREATE TABLE forum_type_tags (
  forum TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('bug', 'task', 'proposal')),
  tag TEXT NOT NULL,
  PRIMARY KEY (forum, type),
  UNIQUE (forum, tag)
);
