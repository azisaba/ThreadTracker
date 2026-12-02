CREATE TABLE projects (
      id TEXT PRIMARY KEY, guild TEXT NOT NULL, name TEXT NOT NULL, roles TEXT NOT NULL
    , prefix TEXT, ticket_sequence INTEGER NOT NULL DEFAULT 0);
CREATE TABLE destinations (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      external INTEGER NOT NULL, forum INTEGER NOT NULL
    , guild TEXT);
CREATE TABLE options (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      kind TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
      rank INTEGER NOT NULL, color TEXT NOT NULL, done INTEGER NOT NULL,
      UNIQUE(project, kind, slug)
    );
CREATE TABLE milestones (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      name TEXT NOT NULL, due TEXT, description TEXT NOT NULL
    );
CREATE TABLE fields (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      name TEXT NOT NULL, kind TEXT NOT NULL, choices TEXT NOT NULL, UNIQUE(project, name)
    );
CREATE TABLE tickets (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL,
      description TEXT NOT NULL, type TEXT NOT NULL, reporter TEXT NOT NULL,
      status TEXT NOT NULL REFERENCES options(id), priority TEXT NOT NULL REFERENCES options(id),
      due TEXT, milestone TEXT REFERENCES milestones(id), assignees TEXT NOT NULL DEFAULT '[]',
      fields TEXT NOT NULL DEFAULT '{}', channel TEXT UNIQUE, source TEXT UNIQUE,
      link TEXT, external INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    , channel_guild TEXT, number INTEGER);
CREATE TABLE activity (
      id INTEGER PRIMARY KEY, ticket TEXT NOT NULL REFERENCES tickets(id), actor TEXT NOT NULL,
      kind TEXT NOT NULL, body TEXT NOT NULL, source TEXT UNIQUE, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
CREATE TABLE outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ticket TEXT NOT NULL REFERENCES tickets(id),
      link TEXT NOT NULL, channel TEXT NOT NULL, external INTEGER NOT NULL,
      body TEXT NOT NULL, actor TEXT NOT NULL, kind TEXT NOT NULL,
      sent TEXT, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0
    );
CREATE UNIQUE INDEX projects_prefix ON projects(prefix COLLATE NOCASE);
CREATE UNIQUE INDEX tickets_project_number ON tickets(project, number);
CREATE TABLE project_prefixes (
          prefix TEXT PRIMARY KEY COLLATE NOCASE,
          project TEXT NOT NULL REFERENCES projects(id)
        );
CREATE TRIGGER assign_ticket_number AFTER INSERT ON tickets
        WHEN NEW.number IS NULL
        BEGIN
          UPDATE projects SET ticket_sequence = ticket_sequence + 1 WHERE id = NEW.project;
          UPDATE tickets SET number = (SELECT ticket_sequence FROM projects WHERE id = NEW.project)
          WHERE id = NEW.id;
        END;

CREATE TABLE write_revision (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL CONSTRAINT write_conflict CHECK (revision >= 0)
);
INSERT INTO write_revision VALUES (1, 0);

CREATE INDEX outbox_pending_retry ON outbox(retry_at, id) WHERE sent IS NULL;
CREATE INDEX outbox_pending_link ON outbox(link, id) WHERE sent IS NULL;
