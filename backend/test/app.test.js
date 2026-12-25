import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import test, { after, before } from "node:test";

const port = 18080;
const baseUrl = `http://127.0.0.1:${port}`;
const testDbName = `iv_test_app_${crypto.randomBytes(4).toString("hex")}`;
let server;

before(async () => {
  server = spawn(process.execPath, ["src/app.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      MONGODB_DB_NAME: testDbName,
      GOOGLE_CLIENT_ID: " ",
      DISABLE_AUTH_RATE_LIMIT: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let ready = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/`);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.ok(ready, "Backend server did not become ready");
});

after(async () => {
  if (server && !server.killed) server.kill();
  process.env.MONGODB_DB_NAME = testDbName;
  try {
    const { getDb, closeDatabase } = await import("../src/db.js");
    const db = await getDb();
    await db.dropDatabase();
    await closeDatabase();
  } catch {
    // ignore cleanup errors
  }
});

test("GET / returns an online health response", async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "online",
    message: "IntelliView Pro Backend is running.",
    active_modules: ["RAG", "NLP", "Voice", "Technical Evaluation"],
  });
});

test("GET /api/auth/me rejects missing authentication", async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(response.status, 401);
  assert.equal((await response.json()).detail, "A valid sign-in is required.");
});

test("Google sign-in reports missing configuration without contacting Google", async () => {
  const response = await fetch(`${baseUrl}/api/auth/google-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential: "unused" }),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).detail, "Google sign-in is not configured.");
});

test("interview generation rejects an invalid identity before using claimed resume context", async () => {
  const response = await fetch(`${baseUrl}/api/interview/start-or-followup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer invalid-token",
    },
    body: JSON.stringify({
      interview_type: "hr",
      job_role: "Engineer",
      user_email: "another-candidate@example.test",
    }),
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).detail, "A valid sign-in is required.");
});
