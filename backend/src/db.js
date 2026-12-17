import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import Database from "better-sqlite3";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const dataDir = process.env.INTELLIVIEW_DATA_DIR
  ? path.resolve(process.env.INTELLIVIEW_DATA_DIR)
  : path.join(backendDir, "db_data");
export const databasePath = path.join(dataDir, "workspaces.sqlite3");
export const secretPath = path.join(dataDir, ".workspace_auth_secret");
export const usersDir = path.join(dataDir, "users");

fs.mkdirSync(dataDir, { recursive: true });

export function connectDatabase() {
  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  return db;
}

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name);
  if (!columns.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initializeDatabase() {
  const db = connectDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      email TEXT PRIMARY KEY, name TEXT NOT NULL, picture TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate', 'recruiter')),
      company_id TEXT REFERENCES companies(id), password_salt TEXT, password_hash TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id),
      title TEXT NOT NULL, description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
      duration_minutes INTEGER, instructions TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'python',
      current_version_id TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id),
      candidate_email TEXT NOT NULL REFERENCES users(email),
      status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'in_progress', 'submitted')),
      submission_json TEXT, version_id TEXT, started_at INTEGER, expires_at INTEGER,
      submitted_at INTEGER, score REAL, result_json TEXT, interview_session_id TEXT,
      active_round_index INTEGER NOT NULL DEFAULT 0,
      completed_rounds_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      UNIQUE (assessment_id, candidate_email)
    );
    CREATE TABLE IF NOT EXISTS assignment_resumes (
      assignment_id TEXT PRIMARY KEY REFERENCES assignments(id) ON DELETE CASCADE,
      candidate_email TEXT NOT NULL REFERENCES users(email),
      filename TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS company_invitations (
      token_hash TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id),
      expires_at INTEGER NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assessment_versions (
      id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id),
      version_number INTEGER NOT NULL, snapshot_json TEXT NOT NULL, created_at INTEGER NOT NULL,
      UNIQUE (assessment_id, version_number)
    );
    CREATE TABLE IF NOT EXISTS coding_questions (
      id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id),
      position INTEGER NOT NULL, title TEXT NOT NULL, statement TEXT NOT NULL,
      input_format TEXT NOT NULL, output_format TEXT NOT NULL, constraints_text TEXT NOT NULL,
      starter_code TEXT NOT NULL, reference_solution TEXT NOT NULL, marks INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coding_test_cases (
      id TEXT PRIMARY KEY, question_id TEXT NOT NULL REFERENCES coding_questions(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, visibility TEXT NOT NULL CHECK (visibility IN ('sample', 'hidden')),
      input_text TEXT NOT NULL, expected_output TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coding_answers (
      assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL, code TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (assignment_id, question_id)
    );
    CREATE TABLE IF NOT EXISTS interview_sessions (
      id TEXT PRIMARY KEY,
      candidate_email TEXT NOT NULL REFERENCES users(email),
      interview_type TEXT NOT NULL CHECK (interview_type IN ('hr', 'technical')),
      job_role TEXT NOT NULL DEFAULT 'Software Engineer',
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
      phase TEXT NOT NULL DEFAULT 'intro',
      technical_phase TEXT NOT NULL DEFAULT 'intro',
      technical_intro_stage INTEGER NOT NULL DEFAULT 0,
      current_question_idx INTEGER NOT NULL DEFAULT 0,
      questions_json TEXT NOT NULL DEFAULT '[]',
      history_json TEXT NOT NULL DEFAULT '[]',
      critiques_json TEXT NOT NULL DEFAULT '[]',
      results_json TEXT NOT NULL DEFAULT '[]',
      follow_ups_json TEXT NOT NULL DEFAULT '[]',
      current_score REAL NOT NULL DEFAULT 0,
      answer_draft TEXT NOT NULL DEFAULT '',
      code_draft TEXT NOT NULL DEFAULT '',
      code_drafts_json TEXT NOT NULL DEFAULT '{}',
      code_language TEXT NOT NULL DEFAULT 'python',
      submitted_code TEXT NOT NULL DEFAULT '',
      is_closed_book INTEGER NOT NULL DEFAULT 0,
      closed_book_active INTEGER NOT NULL DEFAULT 0,
      tab_warning_count INTEGER NOT NULL DEFAULT 0,
      assignment_id TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 1800,
      remaining_seconds INTEGER NOT NULL DEFAULT 1800,
      started_at INTEGER NOT NULL,
      completed_at INTEGER,
      report_summary_json TEXT,
      draft_updated_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_interview_sessions_candidate_status
      ON interview_sessions (candidate_email, status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS interview_tab_warnings (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
      candidate_email TEXT NOT NULL,
      event_id TEXT NOT NULL,
      hidden_duration_ms INTEGER NOT NULL,
      round_phase TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      UNIQUE (session_id, event_id)
    );
    CREATE TABLE IF NOT EXISTS proctoring_events (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      assignment_id TEXT,
      candidate_email TEXT NOT NULL,
      event_type TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      event_status TEXT NOT NULL DEFAULT 'confirmed',
      review_status TEXT NOT NULL DEFAULT 'pending',
      contributes_warning INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      UNIQUE (session_id, event_type, episode_id),
      UNIQUE (assignment_id, event_type, episode_id)
    );
    CREATE INDEX IF NOT EXISTS idx_proctoring_events_session
      ON proctoring_events (session_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_proctoring_events_assignment
      ON proctoring_events (assignment_id, created_at DESC);
  `);

  ensureColumn(db, "assessments", "instructions", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "assessments", "language", "TEXT NOT NULL DEFAULT 'python'");
  ensureColumn(db, "assessments", "configuration_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, "assessments", "current_version_id", "TEXT");
  ensureColumn(db, "assignments", "version_id", "TEXT");
  ensureColumn(db, "assignments", "started_at", "INTEGER");
  ensureColumn(db, "assignments", "expires_at", "INTEGER");
  ensureColumn(db, "assignments", "submitted_at", "INTEGER");
  ensureColumn(db, "assignments", "score", "REAL");
  ensureColumn(db, "assignments", "result_json", "TEXT");
  ensureColumn(db, "assignments", "interview_session_id", "TEXT");
  ensureColumn(db, "assignments", "active_round_index", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "assignments", "completed_rounds_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "interview_sessions", "code_drafts_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, "interview_sessions", "closed_book_active", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "interview_sessions", "tab_warning_count", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "interview_sessions", "report_summary_json", "TEXT");
  ensureColumn(db, "interview_sessions", "draft_updated_at", "INTEGER NOT NULL DEFAULT 0");

  migrateProfiles(db);
  db.close();
  getSigningSecret();
}

function migrateProfiles(db) {
  if (!fs.existsSync(usersDir)) return;
  for (const dir of fs.readdirSync(usersDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const profilePath = path.join(usersDir, dir.name, "profile.json");
    if (!fs.existsSync(profilePath)) continue;
    try {
      const profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));
      const email = String(profile.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) continue;
      db.prepare(`
        INSERT OR IGNORE INTO users (email, name, picture, role, created_at)
        VALUES (?, ?, ?, 'candidate', ?)
      `).run(email, String(profile.name || "User"), String(profile.picture || ""), Math.floor(Date.now() / 1000));
    } catch {
      throw new Error(`Unable to migrate existing account profile: ${profilePath}`);
    }
  }
}

export function getSigningSecret() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(secretPath)) {
    const secret = fs.readFileSync(secretPath);
    if (secret.length >= 32) return secret;
  }
  const secret = crypto.randomBytes(32);
  fs.writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}

export function getCollectionName(email) {
  if (!email) return "interview_data";
  return `user_${email.replace(/[^a-zA-Z0-9_-]/g, "_")}`.slice(0, 63);
}

export function getUserDir(email) {
  fs.mkdirSync(usersDir, { recursive: true });
  const safeEmail = email.replace(/[^a-zA-Z0-9_-]/g, "_");
  const dir = path.join(usersDir, safeEmail);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
