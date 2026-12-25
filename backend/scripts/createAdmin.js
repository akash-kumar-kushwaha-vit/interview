import "dotenv/config";
import crypto from "node:crypto";
import readline from "node:readline";
import { closeDatabase, initializeDatabase } from "../src/db.js";
import { getUserRecordByEmail, passwordHash, safeEmail } from "../src/auth.js";

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, (ans) => resolve(ans.trim())));
}

function askPassword(question) {
  if (!process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => {
      rl.question(question, (ans) => {
        rl.close();
        resolve(ans.trim());
      });
    });
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (ch) => {
      if (ch === "\n" || ch === "\r" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        process.stdout.write("\n");
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        if (value.length > 0) value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const db = await initializeDatabase();
  try {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let name;
    let email;
    try {
      name = await ask(rl, "Admin full name: ");
      email = (await ask(rl, "Admin email address: ")).toLowerCase();
    } finally {
      rl.close();
    }

    if (!name || name.length > 120) {
      console.error("Error: Admin name is required (120 characters max).");
      process.exitCode = 1;
      return;
    }
    if (!safeEmail(email)) {
      console.error("Error: Enter a valid email address.");
      process.exitCode = 1;
      return;
    }

    const existing = await getUserRecordByEmail(email, db);
    if (existing) {
      console.error(`Error: An account with email ${email} already exists with role '${existing.role}'. Admin bootstrap never overwrites or promotes existing users.`);
      process.exitCode = 1;
      return;
    }

    const password = await askPassword("Admin password (minimum 12 characters): ");
    if (password.length < 12) {
      console.error("Error: Admin password must be at least 12 characters.");
      process.exitCode = 1;
      return;
    }
    const confirm = await askPassword("Confirm admin password: ");
    if (password !== confirm) {
      console.error("Error: Passwords do not match.");
      process.exitCode = 1;
      return;
    }

    const creds = passwordHash(password);
    const now = Math.floor(Date.now() / 1000);
    await db.collection("users").insertOne({
      id: crypto.randomUUID(),
      email,
      name,
      picture: "",
      role: "admin",
      account_status: "active",
      session_version: 1,
      company_id: null,
      password_salt: creds.salt,
      password_hash: creds.hash,
      mfa_enabled: 0,
      mfa_secret: "",
      preferences_json: "{}",
      created_at: now,
      updated_at: now,
      last_login_at: null,
    });

    console.log(`Admin account created successfully for ${email}. Sign in at /admin/login.`);
  } finally {
    await closeDatabase();
  }
}

main().catch((err) => {
  console.error("Failed to create admin account:", err?.message || err);
  process.exit(1);
});
