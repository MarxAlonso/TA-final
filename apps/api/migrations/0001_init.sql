-- Sesiones de capacitación y eventos por paso
CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,
  trainee_name  TEXT NOT NULL,
  scenario_id   TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('in_progress', 'completed', 'abandoned')),
  score         INTEGER,
  evaluation    TEXT,            -- JSON devuelto por el evaluador IA
  started_at    TEXT NOT NULL,
  finished_at   TEXT
);

CREATE TABLE IF NOT EXISTS session_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id  TEXT NOT NULL REFERENCES sessions(id),
  step_id     TEXT,
  type        TEXT NOT NULL,     -- step_completed | mistake | ai_question | hint
  detail      TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_session ON session_events(session_id);
CREATE INDEX IF NOT EXISTS idx_sessions_scenario ON sessions(scenario_id);
