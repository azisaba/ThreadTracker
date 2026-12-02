CREATE TABLE deadline_reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  run_at INTEGER NOT NULL,
  scheduled_at INTEGER NOT NULL,
  default_days INTEGER CHECK (default_days IN (1, 3)),
  sent TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX deadline_reminders_ticket ON deadline_reminders(ticket, run_at);
CREATE INDEX deadline_reminders_pending ON deadline_reminders(run_at) WHERE sent IS NULL;

INSERT INTO deadline_reminders(ticket, run_at, scheduled_at, default_days)
SELECT tickets.id,
       unixepoch(date(tickets.due, '+9 hours')) * 1000 - defaults.days * 86400000,
       unixepoch() * 1000,
       defaults.days
FROM tickets
CROSS JOIN (SELECT 3 AS days UNION ALL SELECT 1) defaults
WHERE tickets.due IS NOT NULL AND date(tickets.due, '+9 hours') IS NOT NULL;
