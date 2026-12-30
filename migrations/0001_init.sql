-- A private copy of the sample newsroom. The one called 'public' is what everybody sees.
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX workspaces_by_age ON workspaces (created_at);

-- person_id is null for a visitor inside a workspace.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  person_id TEXT
) WITHOUT ROWID;

CREATE INDEX sessions_by_workspace ON sessions (workspace_id);

CREATE TABLE people (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('reader', 'writer', 'editor', 'admin')),
  covers TEXT NOT NULL DEFAULT '[]',
  premium_until INTEGER,
  asked_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (workspace_id, id)
) WITHOUT ROWID;

CREATE TABLE articles (
  workspace_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  writer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  text TEXT NOT NULL,
  category TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  premium INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('draft', 'waiting', 'needs_changes', 'approved')),
  publish_at INTEGER,
  views INTEGER NOT NULL DEFAULT 0,
  -- The credit of the wire story it was made from, copied so that it outlives the story.
  credit TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id),
  CHECK (status <> 'approved' OR publish_at IS NOT NULL)
) WITHOUT ROWID;

CREATE TABLE history (
  id INTEGER PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  article_id INTEGER NOT NULL,
  person_id TEXT NOT NULL,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);

CREATE INDEX history_by_article ON history (workspace_id, article_id);

CREATE TABLE wire (
  guid TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT NOT NULL,
  category TEXT NOT NULL,
  published_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE INDEX wire_by_time ON wire (published_at);

-- One row: what the last visits to the feed brought.
CREATE TABLE wire_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  etag TEXT,
  read_at INTEGER,
  skipped INTEGER NOT NULL DEFAULT 0,
  problem TEXT
);

INSERT INTO wire_state (id) VALUES (1);
