import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";

const path = process.argv[2];
if (!path) throw new Error("Usage: node scripts/export-d1.mjs <SQLite backup>");
const db = new DatabaseSync(path, { readOnly: true });

const tables = [
  "projects",
  "project_prefixes",
  "destinations",
  "options",
  "milestones",
  "fields",
  "tickets",
  "activity",
  "outbox",
];

function sqlValue(value) {
  if (value === null) return "NULL";
  if (typeof value === "bigint") return String(value);
  if (typeof value === "string") {
    if (value.includes("\0"))
      return `CAST(X'${Buffer.from(value).toString("hex")}' AS TEXT)`;
    return "'" + value.replaceAll("'", "''") + "'";
  }
  throw new Error("Unexpected SQLite value type");
}

try {
  if (db.prepare("PRAGMA user_version").get().user_version !== 5)
    throw new Error(
      "Expected a ThreadTracker SQLite backup at schema version 5",
    );

  for (const table of tables) {
    const order =
      table === "tickets" ? "number IS NULL, created, rowid" : "rowid";
    const query = db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`);
    query.setReadBigInts(true);
    for (const row of query.iterate()) {
      const columns = Object.keys(row).join(", ");
      const values = Object.values(row).map(sqlValue).join(", ");
      if (
        !process.stdout.write(
          `INSERT INTO ${table} (${columns}) VALUES (${values});\n`,
        )
      )
        await once(process.stdout, "drain");
    }
  }
} finally {
  db.close();
}
