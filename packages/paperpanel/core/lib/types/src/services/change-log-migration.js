const E=`
CREATE TABLE IF NOT EXISTS change_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  occurred_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  actor TEXT NOT NULL,
  revision_id TEXT,
  run_id TEXT,
  search_text TEXT NOT NULL,
  json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS change_events_time ON change_events(occurred_at, seq);
CREATE INDEX IF NOT EXISTS change_events_kind ON change_events(kind);
CREATE INDEX IF NOT EXISTS change_events_revision ON change_events(revision_id);
CREATE INDEX IF NOT EXISTS change_events_run ON change_events(run_id);
CREATE TRIGGER IF NOT EXISTS change_events_no_update BEFORE UPDATE ON change_events
  BEGIN SELECT RAISE(ABORT, 'change_events is append-only'); END;
CREATE TRIGGER IF NOT EXISTS change_events_no_delete BEFORE DELETE ON change_events
  BEGIN SELECT RAISE(ABORT, 'change_events is append-only'); END;
CREATE TABLE IF NOT EXISTS change_log_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;export{E as CHANGE_LOG_MIGRATION};
