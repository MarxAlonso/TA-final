-- Reportes automáticos (cron) y manuales generados por IA
CREATE TABLE IF NOT EXISTS reports (
  id           TEXT PRIMARY KEY,
  created_at   TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('cron', 'manual')),
  period_days  INTEGER NOT NULL,
  summary      TEXT NOT NULL,
  stats        TEXT NOT NULL,      -- JSON con las métricas usadas
  delivered    INTEGER NOT NULL DEFAULT 0  -- 1 si se envió por Telegram
);

CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
CREATE INDEX IF NOT EXISTS idx_events_type_created ON session_events(type, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at);
