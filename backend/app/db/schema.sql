-- Math & CS Studio — Local-First SQLite Schema
-- Applied automatically on backend startup (idempotent).

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS topic_progress (
    topic_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (status IN ('not_started', 'in_progress', 'completed')),
    completed_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exercise_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    topic_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    difficulty INTEGER NOT NULL CHECK (difficulty IN (1, 2, 3, 4)),
    mode TEXT NOT NULL,
    passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
    submission_json TEXT NOT NULL,
    feedback_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attempts_topic_exercise
    ON exercise_attempts (topic_id, exercise_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attempts_passed_tier
    ON exercise_attempts (topic_id, difficulty, passed);

CREATE TABLE IF NOT EXISTS scratchpads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL CHECK (scope_type IN ('exercise', 'topic', 'global')),
    scope_id TEXT NOT NULL,
    domain TEXT NOT NULL CHECK (domain IN ('math', 'code', 'lean')),
    language TEXT NOT NULL DEFAULT 'latex',
    content_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (scope_type, scope_id, domain)
);

CREATE INDEX IF NOT EXISTS idx_scratchpads_scope
    ON scratchpads (scope_type, scope_id, domain);
