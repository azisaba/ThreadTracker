CREATE TABLE ticket_redirects (
  project TEXT NOT NULL REFERENCES projects(id),
  number INTEGER NOT NULL,
  ticket TEXT NOT NULL REFERENCES tickets(id),
  PRIMARY KEY (project, number)
);
