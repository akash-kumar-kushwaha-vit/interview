import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import test, { after, before } from "node:test";

const port = 18093;
const baseUrl = `http://127.0.0.1:${port}`;
const testDbName = `iv_test_rbac_${crypto.randomBytes(4).toString("hex")}`;
let server;

function makeSession() {
  return { cookies: {} };
}

function applyCookies(session, response) {
  if (!session) return;
  const setCookies = response.headers.getSetCookie?.() || [];
  for (const header of setCookies) {
    const first = header.split(";")[0];
    const idx = first.indexOf("=");
    if (idx > 0) {
      const k = first.slice(0, idx).trim();
      const v = first.slice(idx + 1).trim();
      if (!v) delete session.cookies[k];
      else session.cookies[k] = v;
    }
  }
}

async function api(route, { method = "GET", session, token, body, formData } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (session) {
    const pairs = Object.entries(session.cookies).map(([k, v]) => `${k}=${v}`);
    if (pairs.length) headers.Cookie = pairs.join("; ");
    if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && session.cookies.iv_csrf) {
      headers["X-CSRF-Token"] = session.cookies.iv_csrf;
    }
  }
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${route}`, { method, headers, body: payload });
  applyCookies(session, response);
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();
  return { status: response.status, data };
}

before(async () => {
  server = spawn(process.execPath, ["src/app.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      MONGODB_DB_NAME: testDbName,
      GROQ_API_KEY: "",
      DISABLE_AUTH_RATE_LIMIT: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let ready = false;
  for (let i = 0; i < 200; i += 1) {
    try {
      const r = await fetch(`${baseUrl}/`);
      if (r.ok) {
        ready = true;
        break;
      }
    } catch {
      await new Promise((res) => setTimeout(res, 100));
    }
  }
  assert.ok(ready, "RBAC test server did not become ready");

  process.env.MONGODB_DB_NAME = testDbName;
  const { getDb } = await import("../src/db.js");
  const { passwordHash } = await import("../src/auth.js");
  const db = await getDb();
  const creds = passwordHash("AdminSuperSecret123!");
  const now = Math.floor(Date.now() / 1000);
  await db.collection("users").insertOne({
    id: crypto.randomUUID(),
    email: "admin@intelliview.test",
    name: "Platform Admin",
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
});

after(async () => {
  if (server && !server.killed) server.kill();
  try {
    const { getDb, closeDatabase } = await import("../src/db.js");
    const db = await getDb();
    await db.dropDatabase();
    await closeDatabase();
  } catch {
    // ignore cleanup errors
  }
});

test("strict three-role auth, HttpOnly JWT cookies, CSRF protection, company verification, audit logs, and isolation", async () => {
  const candSession = makeSession();
  const candReg = await api("/api/auth/candidate/register", {
    method: "POST",
    body: {
      name: "Strict Candidate",
      email: "cand1@example.test",
      password: "Password1234",
      role: "admin",
    },
  });
  assert.equal(candReg.status, 403);

  const candValidReg = await api("/api/auth/candidate/register", {
    method: "POST",
    session: candSession,
    body: { name: "Strict Candidate", email: "cand1@example.test", password: "Password1234" },
  });
  assert.equal(candValidReg.status, 200);
  assert.equal(candValidReg.data.user.role, "candidate");
  // Security check: JWT is NOT leaked in JSON response; stored strictly in HttpOnly cookie
  assert.equal(candValidReg.data.access_token, undefined);
  assert.ok(candSession.cookies.iv_session);
  assert.ok(candSession.cookies.iv_csrf);

  // Wrong-password login fails
  assert.equal(
    (await api("/api/auth/candidate/login", {
      method: "POST",
      body: { email: "cand1@example.test", password: "WrongPassword1" },
    })).status,
    401,
  );

  // Candidate cannot login via Company or Admin portals
  assert.equal(
    (await api("/api/auth/company/login", {
      method: "POST",
      body: { email: "cand1@example.test", password: "Password1234" },
    })).status,
    403,
  );
  assert.equal(
    (await api("/api/auth/admin/login", {
      method: "POST",
      body: { email: "cand1@example.test", password: "Password1234" },
    })).status,
    403,
  );

  // Unauthenticated access blocked
  assert.equal((await api("/api/candidate/dashboard")).status, 401);
  assert.equal((await api("/api/company/dashboard")).status, 401);
  assert.equal((await api("/api/admin/dashboard")).status, 401);

  // CSRF check: mutating cookie request without X-CSRF-Token fails with 403
  const noCsrfRes = await fetch(`${baseUrl}/api/candidate/profile`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: `iv_session=${candSession.cookies.iv_session}; iv_csrf=${candSession.cookies.iv_csrf}`,
    },
    body: JSON.stringify({ name: "No CSRF" }),
  });
  assert.equal(noCsrfRes.status, 403);

  // Profile update cannot escalate role
  assert.equal(
    (await api("/api/candidate/profile", {
      method: "PUT",
      session: candSession,
      body: { name: "Escalation Try", role: "admin" },
    })).status,
    403,
  );

  // Candidate blocked from company & admin routes
  assert.equal((await api("/api/company/dashboard", { session: candSession })).status, 403);
  assert.equal((await api("/api/admin/dashboard", { session: candSession })).status, 403);

  // Company registers with verification document -> always PENDING
  const companySession = makeSession();
  const fd = new FormData();
  fd.append("company_name", "Acme Hiring Labs");
  fd.append("official_email", "recruiter1@acme.test");
  fd.append("recruiter_name", "Taylor Recruiter");
  fd.append("industry", "Technology");
  fd.append("location", "Bengaluru");
  fd.append("company_size", "51-200");
  fd.append("description", "Technical hiring organization building platform teams.");
  fd.append("password", "CompanyPass1234");
  fd.append("confirm_password", "CompanyPass1234");
  fd.append(
    "verification_documents",
    new Blob(["Certificate of Incorporation #12345"], { type: "text/plain" }),
    "incorporation.txt",
  );

  const compReg = await api("/api/auth/company/register", { method: "POST", session: companySession, formData: fd });
  assert.equal(compReg.status, 201);
  assert.equal(compReg.data.user.role, "company");
  assert.equal(compReg.data.user.verification_status, "PENDING");
  const companyId = compReg.data.user.company_id;

  // Company cannot sign in at Candidate or Admin portals
  assert.equal(
    (await api("/api/auth/candidate/login", {
      method: "POST",
      body: { email: "recruiter1@acme.test", password: "CompanyPass1234" },
    })).status,
    403,
  );
  assert.equal(
    (await api("/api/auth/admin/login", {
      method: "POST",
      body: { email: "recruiter1@acme.test", password: "CompanyPass1234" },
    })).status,
    403,
  );

  // Pending company can read status, CANNOT access dashboard, assessments, or candidates
  const pendingStatus = await api("/api/company/status", { session: companySession });
  assert.equal(pendingStatus.status, 200);
  assert.equal(pendingStatus.data.company.verification_status, "PENDING");
  assert.equal(pendingStatus.data.documents.length, 1);
  const docId = pendingStatus.data.documents[0].id;
  assert.equal((await api("/api/company/dashboard", { session: companySession })).status, 403);
  assert.equal((await api("/api/company/assessments", { method: "POST", session: companySession, body: { title: "Blocked", description: "Blocked" } })).status, 403);
  assert.equal((await api("/api/company/candidates", { session: companySession })).status, 403);
  assert.equal((await api("/api/candidate/dashboard", { session: companySession })).status, 403);
  assert.equal((await api("/api/admin/dashboard", { session: companySession })).status, 403);

  // Verification document protected
  assert.equal((await api(`/api/admin/companies/${companyId}/documents/${docId}`)).status, 401);
  assert.equal((await api(`/api/admin/companies/${companyId}/documents/${docId}`, { session: candSession })).status, 403);
  assert.equal((await api(`/api/company/verification-documents/${docId}`, { session: candSession })).status, 403);

  // Admin login works and enforces isolation
  const adminSession = makeSession();
  assert.equal((await api("/api/auth/admin/login", { method: "POST", body: { email: "admin@intelliview.test", password: "WrongPassword1" } })).status, 401);
  const adminLogin = await api("/api/auth/admin/login", {
    method: "POST",
    session: adminSession,
    body: { email: "admin@intelliview.test", password: "AdminSuperSecret123!" },
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, "admin");

  assert.equal((await api("/api/candidate/dashboard", { session: adminSession })).status, 403);
  assert.equal((await api("/api/company/dashboard", { session: adminSession })).status, 403);
  assert.equal((await api("/api/interview/sessions", { session: adminSession })).status, 403);

  const adminDash = await api("/api/admin/dashboard?range=30d", { session: adminSession });
  assert.equal(adminDash.status, 200);
  assert.equal(adminDash.data.stats.pending_approvals, 1);
  assert.equal((await api(`/api/admin/companies/${companyId}/documents/${docId}`, { session: adminSession })).status, 200);

  // Reject -> Resubmit -> Approve -> Duplicate Approve 409
  assert.equal((await api(`/api/admin/companies/${companyId}/reject`, { method: "PATCH", session: adminSession, body: { reason: "" } })).status, 422);
  const rejectRes = await api(`/api/admin/companies/${companyId}/reject`, {
    method: "PATCH",
    session: adminSession,
    body: { reason: "Please provide official corporate domain verification." },
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.company.verification_status, "REJECTED");

  const rejectedStatus = await api("/api/company/status", { session: companySession });
  assert.equal(rejectedStatus.data.company.verification_status, "REJECTED");
  const resubmit = await api("/api/company/resubmit", {
    method: "POST",
    session: companySession,
    body: { website: "https://acme.example.com", description: "Updated corporate registration details attached." },
  });
  assert.equal(resubmit.status, 200);
  assert.equal(resubmit.data.company.verification_status, "PENDING");

  const approveRes = await api(`/api/admin/companies/${companyId}/approve`, {
    method: "PATCH",
    session: adminSession,
    body: { reason: "Documents verified" },
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.company.verification_status, "APPROVED");
  assert.equal((await api(`/api/admin/companies/${companyId}/approve`, { method: "PATCH", session: adminSession, body: {} })).status, 409);

  // Approved company accesses company dashboard and creates assessment
  assert.equal((await api("/api/company/dashboard", { session: companySession })).status, 200);
  const createdAssessment = await api("/api/company/assessments", {
    method: "POST",
    session: companySession,
    body: { title: "Staff Backend Screen", description: "Architecture + coding" },
  });
  assert.equal(createdAssessment.status, 201);

  // Second company cannot view first company's assessment
  const comp2Session = makeSession();
  const comp2Reg = await api("/api/auth/company/register", {
    method: "POST",
    session: comp2Session,
    body: {
      company_name: "Beta Corp",
      official_email: "beta@beta.test",
      recruiter_name: "Beta Owner",
      industry: "FinTech",
      location: "NYC",
      description: "Financial engineering assessments.",
      password: "CompanyPass1234",
      confirm_password: "CompanyPass1234",
    },
  });
  assert.equal(comp2Reg.status, 201);
  await api(`/api/admin/companies/${comp2Reg.data.user.company_id}/approve`, { method: "PATCH", session: adminSession, body: {} });
  const comp2List = await api("/api/company/assessments", { session: comp2Session });
  assert.equal(comp2List.status, 200);
  assert.equal(comp2List.data.length, 0);
  assert.equal((await api("/api/company/candidates", { session: comp2Session })).data.length, 0);

  // Suspend -> existing session invalidated immediately; Reactivate -> login succeeds
  assert.equal((await api(`/api/admin/companies/${companyId}/suspend`, { method: "PATCH", session: adminSession, body: { reason: "Policy compliance audit" } })).status, 200);
  assert.equal((await api("/api/company/dashboard", { session: companySession })).status, 401);
  assert.equal((await api("/api/auth/company/login", { method: "POST", body: { email: "recruiter1@acme.test", password: "CompanyPass1234" } })).status, 403);
  assert.equal((await api(`/api/admin/companies/${companyId}/reactivate`, { method: "PATCH", session: adminSession, body: {} })).status, 200);
  assert.equal((await api("/api/auth/company/login", { method: "POST", body: { email: "recruiter1@acme.test", password: "CompanyPass1234" } })).status, 200);

  // Admin MFA enrollment + login
  const { generateTotpCode } = await import("../src/auth.js");
  const mfaSetup = await api("/api/admin/security/mfa/setup", { method: "POST", session: adminSession });
  assert.equal(mfaSetup.status, 200);
  const mfaVerify = await api("/api/admin/security/mfa/verify", {
    method: "POST",
    session: adminSession,
    body: { code: generateTotpCode(mfaSetup.data.secret) },
  });
  assert.equal(mfaVerify.status, 200);
  assert.equal(mfaVerify.data.mfa_enabled, true);

  const mfaLoginStep1 = await api("/api/auth/admin/login", {
    method: "POST",
    body: { email: "admin@intelliview.test", password: "AdminSuperSecret123!" },
  });
  assert.equal(mfaLoginStep1.status, 200);
  assert.equal(mfaLoginStep1.data.mfa_required, true);
  assert.equal((await api("/api/admin/dashboard", { token: mfaLoginStep1.data.mfa_token })).status, 401);

  const mfaSession = makeSession();
  const mfaLoginStep2 = await api("/api/auth/admin/login/verify-mfa", {
    method: "POST",
    session: mfaSession,
    body: { mfa_token: mfaLoginStep1.data.mfa_token, code: generateTotpCode(mfaSetup.data.secret) },
  });
  assert.equal(mfaLoginStep2.status, 200);
  assert.equal(mfaLoginStep2.data.user.role, "admin");

  // Audit logs & sanitized candidate list
  const logs = await api("/api/admin/audit-logs", { session: mfaSession });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.length >= 4);
  const candidatesList = await api("/api/admin/candidates", { session: mfaSession });
  assert.equal(candidatesList.status, 200);
  assert.equal(candidatesList.data[0].password_hash, undefined);
  assert.equal(candidatesList.data[0].password_salt, undefined);

  // Logout revokes JWT cookie session permanently (even if old cookie replayed!)
  const replayCookieHeader = `iv_session=${candSession.cookies.iv_session}; iv_csrf=${candSession.cookies.iv_csrf}`;
  const logoutRes = await api("/api/auth/logout", { method: "POST", session: candSession });
  assert.equal(logoutRes.status, 200);
  const replayRes = await fetch(`${baseUrl}/api/candidate/dashboard`, { headers: { Cookie: replayCookieHeader } });
  assert.equal(replayRes.status, 401);
});
