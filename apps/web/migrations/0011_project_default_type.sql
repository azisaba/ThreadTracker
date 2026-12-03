ALTER TABLE projects ADD COLUMN default_type TEXT CHECK (default_type IN ('bug', 'task', 'proposal'));
