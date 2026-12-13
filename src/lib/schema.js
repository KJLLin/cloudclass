/**
 * 数据库结构（Cloudflare D1 / SQLite）
 * 采用 CREATE TABLE IF NOT EXISTS，首次请求时自动建表，无需手动迁移。
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student',
  class_name    TEXT NOT NULL DEFAULT '',
  avatar        TEXT NOT NULL DEFAULT '',
  bio           TEXT NOT NULL DEFAULT '',
  points        INTEGER NOT NULL DEFAULT 0,
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL,
  last_seen_at  TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider      TEXT NOT NULL,
  provider_id   TEXT NOT NULL,
  user_id       TEXT NOT NULL,
  login         TEXT NOT NULL DEFAULT '',
  display_name  TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (provider, provider_id),
  UNIQUE (provider, user_id)
);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);

CREATE TABLE IF NOT EXISTS api_tokens (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  name        TEXT NOT NULL,
  prefix      TEXT NOT NULL,
  token_hash  TEXT NOT NULL UNIQUE,
  last_used_at TEXT,
  created_at  TEXT NOT NULL,
  revoked_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);

CREATE TABLE IF NOT EXISTS resources (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  summary     TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL DEFAULT 'html',
  category    TEXT NOT NULL DEFAULT 'other',
  tags        TEXT NOT NULL DEFAULT '',
  cover       TEXT NOT NULL DEFAULT 'blue',
  content     BLOB,
  link_url    TEXT,
  size        INTEGER NOT NULL DEFAULT 0,
  author_id   TEXT NOT NULL,
  visibility  TEXT NOT NULL DEFAULT 'public',
  class_name  TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'published',
  allow_download INTEGER NOT NULL DEFAULT 0,
  entry_generated INTEGER NOT NULL DEFAULT 0,
  nested      TEXT NOT NULL DEFAULT '[]',
  views       INTEGER NOT NULL DEFAULT 0,
  likes       INTEGER NOT NULL DEFAULT 0,
  featured    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resources_created ON resources(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resources_author ON resources(author_id);

CREATE TABLE IF NOT EXISTS resource_files (
  id          TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL,
  path        TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size        INTEGER NOT NULL DEFAULT 0,
  data        BLOB NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_resource ON resource_files(resource_id, path);

CREATE TABLE IF NOT EXISTS likes (
  resource_id TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (resource_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id          TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL,
  user_id     TEXT NOT NULL,
  content     TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_resource ON comments(resource_id, created_at);

CREATE TABLE IF NOT EXISTS assignments (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  resource_id TEXT,
  class_name  TEXT NOT NULL DEFAULT '',
  due_at      TEXT,
  points      INTEGER NOT NULL DEFAULT 10,
  created_by  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id            TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL,
  student_id    TEXT NOT NULL,
  content       TEXT NOT NULL DEFAULT '',
  link_url      TEXT,
  status        TEXT NOT NULL DEFAULT 'submitted',
  score         INTEGER,
  feedback      TEXT NOT NULL DEFAULT '',
  submitted_at  TEXT NOT NULL,
  graded_at     TEXT,
  graded_by     TEXT,
  UNIQUE (assignment_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON submissions(student_id);

CREATE TABLE IF NOT EXISTS announcements (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL DEFAULT '',
  author_id  TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  pinned     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  resource_id TEXT,
  action      TEXT NOT NULL,
  seconds     INTEGER NOT NULL DEFAULT 0,
  day         TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id, day);
CREATE INDEX IF NOT EXISTS idx_activities_day ON activities(day);

CREATE TABLE IF NOT EXISTS card_assets (
  user_id  TEXT NOT NULL,
  card_id  TEXT NOT NULL,
  count    INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL,
  last_at  TEXT NOT NULL,
  PRIMARY KEY (user_id, card_id)
);
CREATE INDEX IF NOT EXISTS idx_card_assets_user ON card_assets(user_id);

CREATE TABLE IF NOT EXISTS card_draws (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  card_id    TEXT NOT NULL,
  cost       INTEGER NOT NULL DEFAULT 5,
  day        TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_card_draws_user ON card_draws(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_card_draws_day ON card_draws(user_id, day);

CREATE TABLE IF NOT EXISTS checkins (
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_checkins_user ON checkins(user_id, day);

CREATE TABLE IF NOT EXISTS today_cache (
  day        TEXT PRIMARY KEY,
  payload    TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_prefs (
  user_id    TEXT PRIMARY KEY,
  data       TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
`;

/**
 * D1 的 exec() 要求「每条语句一行」，这里把建表脚本压成单行语句序列。
 */
export const SCHEMA_EXEC_SQL = SCHEMA_SQL.split(";")
  .map((part) => part.replace(/\s+/g, " ").trim())
  .filter(Boolean)
  .join(";\n");
