import path from "node:path";
import crypto from "node:crypto";
import dotenv from "dotenv";
import { MongoClient } from "mongodb";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDir, ".env") });

let clientPromise = null;
let cachedClient = null;
let cachedDb = null;
let cachedJwtSecret = null;

function resolveMongoUri() {
  const uri = String(process.env.mongo_db || process.env.MONGO_DB || process.env.MONGODB_URI || "").trim();
  if (!uri) {
    throw new Error("MongoDB connection URI is missing. Set mongo_db or MONGODB_URI in backend/.env.");
  }
  return uri;
}

function resolveDbName() {
  return String(process.env.MONGODB_DB_NAME || "intelliview_pro").trim() || "intelliview_pro";
}

export async function getDb() {
  if (cachedDb) return cachedDb;
  if (!clientPromise) {
    const client = new MongoClient(resolveMongoUri(), {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 8000,
    });
    clientPromise = client.connect().then((connected) => {
      cachedClient = connected;
      cachedDb = connected.db(resolveDbName());
      return cachedDb;
    }).catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

export async function closeDatabase() {
  if (cachedClient) {
    await cachedClient.close();
    cachedClient = null;
    cachedDb = null;
    clientPromise = null;
  }
}

export function stripMongoId(doc) {
  if (!doc) return null;
  const rest = { ...doc };
  delete rest._id;
  return rest;
}

export function stripMongoIds(docs) {
  return Array.isArray(docs) ? docs.map(stripMongoId) : [];
}

async function ensureIndexes(db) {
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("users").createIndex({ id: 1 }, { unique: true }),
    db.collection("users").createIndex({ role: 1, account_status: 1 }),
    db.collection("companies").createIndex({ id: 1 }, { unique: true }),
    db.collection("companies").createIndex({ verification_status: 1, created_at: -1 }),
    db.collection("assessments").createIndex({ id: 1 }, { unique: true }),
    db.collection("assessments").createIndex({ company_id: 1, updated_at: -1 }),
    db.collection("assessment_versions").createIndex({ id: 1 }, { unique: true }),
    db.collection("assessment_versions").createIndex({ assessment_id: 1, version_number: 1 }, { unique: true }),
    db.collection("coding_questions").createIndex({ id: 1 }, { unique: true }),
    db.collection("coding_questions").createIndex({ assessment_id: 1, position: 1 }),
    db.collection("coding_test_cases").createIndex({ id: 1 }, { unique: true }),
    db.collection("coding_test_cases").createIndex({ question_id: 1, position: 1 }),
    db.collection("assignments").createIndex({ id: 1 }, { unique: true }),
    db.collection("assignments").createIndex({ assessment_id: 1, candidate_email: 1 }, { unique: true }),
    db.collection("assignments").createIndex({ candidate_email: 1, created_at: -1 }),
    db.collection("assignment_resumes").createIndex({ assignment_id: 1 }, { unique: true }),
    db.collection("coding_answers").createIndex({ assignment_id: 1, question_id: 1 }, { unique: true }),
    db.collection("company_invitations").createIndex({ token_hash: 1 }, { unique: true }),
    db.collection("company_verification_documents").createIndex({ id: 1 }, { unique: true }),
    db.collection("company_verification_documents").createIndex({ company_id: 1, uploaded_at: -1 }),
    db.collection("admin_audit_logs").createIndex({ id: 1 }, { unique: true }),
    db.collection("admin_audit_logs").createIndex({ created_at: -1 }),
    db.collection("notifications").createIndex({ id: 1 }, { unique: true }),
    db.collection("notifications").createIndex({ user_email: 1, is_read: 1, created_at: -1 }),
    db.collection("password_reset_tokens").createIndex({ token_hash: 1 }, { unique: true }),
    db.collection("support_requests").createIndex({ id: 1 }, { unique: true }),
    db.collection("platform_settings").createIndex({ key: 1 }, { unique: true }),
    db.collection("user_resumes").createIndex({ email: 1 }, { unique: true }),
    db.collection("legacy_user_sessions").createIndex({ user_email: 1, session_id: 1 }, { unique: true }),
    db.collection("interview_sessions").createIndex({ id: 1 }, { unique: true }),
    db.collection("interview_sessions").createIndex({ candidate_email: 1, status: 1, updated_at: -1 }),
    db.collection("interview_tab_warnings").createIndex({ session_id: 1, event_id: 1 }, { unique: true }),
    db.collection("proctoring_events").createIndex(
      { session_id: 1, event_type: 1, episode_id: 1 },
      { unique: true, partialFilterExpression: { session_id: { $type: "string" } } },
    ),
    db.collection("proctoring_events").createIndex(
      { assignment_id: 1, event_type: 1, episode_id: 1 },
      { unique: true, partialFilterExpression: { assignment_id: { $type: "string" } } },
    ),
  ]);
}

async function ensureSigningSecret(db) {
  const envSecret = String(process.env.JWT_SECRET || "").trim();
  if (envSecret.length >= 32) {
    cachedJwtSecret = Buffer.from(envSecret, "utf8");
    return cachedJwtSecret;
  }
  const existing = await db.collection("platform_settings").findOne({ key: "jwt_signing_secret" });
  if (existing?.value_json) {
    try {
      const hex = JSON.parse(existing.value_json);
      if (typeof hex === "string" && hex.length >= 64) {
        cachedJwtSecret = Buffer.from(hex, "hex");
        return cachedJwtSecret;
      }
    } catch {
      // ignore invalid stored value and rotate
    }
  }
  const secretHex = crypto.randomBytes(32).toString("hex");
  await db.collection("platform_settings").updateOne(
    { key: "jwt_signing_secret" },
    {
      $setOnInsert: {
        key: "jwt_signing_secret",
        value_json: JSON.stringify(secretHex),
        updated_by: "system",
        updated_at: Math.floor(Date.now() / 1000),
      },
    },
    { upsert: true },
  );
  const stored = await db.collection("platform_settings").findOne({ key: "jwt_signing_secret" });
  const finalHex = JSON.parse(stored.value_json);
  cachedJwtSecret = Buffer.from(finalHex, "hex");
  return cachedJwtSecret;
}

export async function initializeDatabase() {
  const db = await getDb();
  await ensureIndexes(db);
  await ensureSigningSecret(db);
  return db;
}

export function getSigningSecret() {
  const envSecret = String(process.env.JWT_SECRET || "").trim();
  if (envSecret.length >= 32) return Buffer.from(envSecret, "utf8");
  if (cachedJwtSecret && cachedJwtSecret.length >= 32) return cachedJwtSecret;
  cachedJwtSecret = crypto.randomBytes(32);
  return cachedJwtSecret;
}
