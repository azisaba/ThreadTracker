import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

let connection: DatabaseSync | undefined;

const initialSchema = `
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, guild TEXT NOT NULL, name TEXT NOT NULL, roles TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS destinations (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      external INTEGER NOT NULL, forum INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS options (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      kind TEXT NOT NULL, slug TEXT NOT NULL, name TEXT NOT NULL,
      rank INTEGER NOT NULL, color TEXT NOT NULL, done INTEGER NOT NULL,
      UNIQUE(project, kind, slug)
    );
    CREATE TABLE IF NOT EXISTS milestones (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      name TEXT NOT NULL, due TEXT, description TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fields (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
      name TEXT NOT NULL, kind TEXT NOT NULL, choices TEXT NOT NULL, UNIQUE(project, name)
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL,
      description TEXT NOT NULL, type TEXT NOT NULL, reporter TEXT NOT NULL,
      status TEXT NOT NULL REFERENCES options(id), priority TEXT NOT NULL REFERENCES options(id),
      due TEXT, milestone TEXT REFERENCES milestones(id), assignees TEXT NOT NULL DEFAULT '[]',
      fields TEXT NOT NULL DEFAULT '{}', channel TEXT UNIQUE, source TEXT UNIQUE,
      link TEXT, external INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY, ticket TEXT NOT NULL REFERENCES tickets(id), actor TEXT NOT NULL,
      kind TEXT NOT NULL, body TEXT NOT NULL, source TEXT UNIQUE, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ticket TEXT NOT NULL REFERENCES tickets(id),
      link TEXT NOT NULL, channel TEXT NOT NULL, external INTEGER NOT NULL,
      body TEXT NOT NULL, actor TEXT NOT NULL, kind TEXT NOT NULL,
      sent TEXT, attempts INTEGER NOT NULL DEFAULT 0, retry_at INTEGER NOT NULL DEFAULT 0
    );
`;

export function db() {
  if (connection) return connection;
  const path = process.env.DATABASE_PATH;
  if (!path || !path.startsWith("/"))
    throw new Error("DATABASE_PATH must be an absolute path");
  const database = new DatabaseSync(resolve(path));
  database.exec(
    "PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON",
  );
  try {
    database.exec("BEGIN IMMEDIATE");
    const version = Number(
      database.prepare("PRAGMA user_version").get()?.user_version,
    );
    if (version > 5) throw new Error("Unsupported database schema version");
    if (version === 0) database.exec(initialSchema);
    if (version < 2)
      database.exec(`
      ALTER TABLE destinations ADD COLUMN guild TEXT;
      UPDATE destinations SET guild = (SELECT guild FROM projects WHERE id = destinations.project);
      ALTER TABLE tickets ADD COLUMN channel_guild TEXT;
      UPDATE tickets SET channel_guild = (SELECT guild FROM projects WHERE id = tickets.project) WHERE channel IS NOT NULL;
      PRAGMA user_version=2;
    `);
    if (version < 3)
      database.exec(`
        ALTER TABLE projects ADD COLUMN prefix TEXT;
        UPDATE projects SET prefix = 'P' || rowid;
        CREATE UNIQUE INDEX projects_prefix ON projects(prefix COLLATE NOCASE);
        ALTER TABLE projects ADD COLUMN ticket_sequence INTEGER NOT NULL DEFAULT 0;

        ALTER TABLE tickets ADD COLUMN number INTEGER;
        WITH numbered AS MATERIALIZED (
          SELECT id, row_number() OVER (PARTITION BY project ORDER BY created, rowid) AS number
          FROM tickets
        )
        UPDATE tickets SET number = (SELECT number FROM numbered WHERE numbered.id = tickets.id);
        CREATE UNIQUE INDEX tickets_project_number ON tickets(project, number);
        UPDATE projects SET ticket_sequence = COALESCE(
          (SELECT MAX(number) FROM tickets WHERE project = projects.id), 0
        );
        PRAGMA user_version=3;
      `);
    if (version < 4)
      database.exec(`
        CREATE TABLE project_prefixes (
          prefix TEXT PRIMARY KEY COLLATE NOCASE,
          project TEXT NOT NULL REFERENCES projects(id)
        );
        INSERT INTO project_prefixes(prefix, project) SELECT prefix, id FROM projects;
        PRAGMA user_version=4;
      `);
    if (version < 5)
      database.exec(`
        UPDATE projects SET ticket_sequence = MAX(ticket_sequence, COALESCE(
          (SELECT MAX(number) FROM tickets WHERE project = projects.id), 0
        ));

        WITH unnumbered AS MATERIALIZED (
          SELECT t.id, p.ticket_sequence + row_number() OVER (
            PARTITION BY t.project ORDER BY t.created, t.rowid
          ) AS number
          FROM tickets t JOIN projects p ON p.id = t.project
          WHERE t.number IS NULL
        )
        UPDATE tickets SET number = (SELECT number FROM unnumbered WHERE unnumbered.id = tickets.id)
        WHERE number IS NULL;

        UPDATE projects SET ticket_sequence = MAX(ticket_sequence, COALESCE(
          (SELECT MAX(number) FROM tickets WHERE project = projects.id), 0
        ));

        CREATE TRIGGER assign_ticket_number AFTER INSERT ON tickets
        WHEN NEW.number IS NULL
        BEGIN
          UPDATE projects SET ticket_sequence = ticket_sequence + 1 WHERE id = NEW.project;
          UPDATE tickets SET number = (SELECT ticket_sequence FROM projects WHERE id = NEW.project)
          WHERE id = NEW.id;
        END;
        PRAGMA user_version=5;
      `);
    database.exec("COMMIT");
  } catch (error) {
    database.close();
    throw error;
  }
  connection = database;
  return database;
}

export function transaction<T>(operation: () => T): T {
  const database = db();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    if (database.isTransaction) database.exec("ROLLBACK");
    throw error;
  }
}
