import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import test, { after, before } from "node:test";

const port = 18089;
const baseUrl = `http://127.0.0.1:${port}`;
const testDbName = `iv_test_recovery_${crypto.randomBytes(4).toString("hex")}`;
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

async function api(route, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token && typeof token === "object" && token.cookies) {
    const pairs = Object.entries(token.cookies).map(([k, v]) => `${k}=${v}`);
    if (pairs.length) headers.Cookie = pairs.join("; ");
    if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && token.cookies.iv_csrf) {
      headers["X-CSRF-Token"] = token.cookies.iv_csrf;
    }
  } else if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (token && typeof token === "object" && token.cookies) {
    applyCookies(token, response);
  }
  const data = await response.json();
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
  assert.ok(ready, "Test backend server did not become ready");
  process.env.MONGODB_DB_NAME = testDbName;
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

test("candidate recovery, report history isolation, ownership, and closed-book warnings", async () => {
  const tokenA = makeSession();
  const regA = await api("/api/auth/register", {
    method: "POST",
    token: tokenA,
    body: { name: "Alice Candidate", email: "alice@example.com", password: "Password1234" },
  });
  assert.equal(regA.status, 200);

  const tokenB = makeSession();
  const regB = await api("/api/auth/register", {
    method: "POST",
    token: tokenB,
    body: { name: "Bob Candidate", email: "bob@example.com", password: "Password1234" },
  });
  assert.equal(regB.status, 200);

  const created = await api("/api/interview/sessions", {
    method: "POST",
    token: tokenA,
    body: {
      interview_type: "technical",
      job_role: "Backend Engineer",
      is_closed_book: true,
    },
  });
  assert.equal(created.status, 201);
  const sessionId = created.data.id;
  assert.equal(created.data.is_closed_book, true);
  assert.equal(created.data.closed_book_active, true);
  assert.equal(created.data.tab_warning_count, 0);

  const reportsWhileInProgress = await api("/api/interview/reports", { token: tokenA });
  assert.equal(reportsWhileInProgress.status, 200);
  assert.deepEqual(reportsWhileInProgress.data, []);

  const authHistoryWhileInProgress = await api("/api/auth/history/alice@example.com", { token: tokenA });
  assert.equal(authHistoryWhileInProgress.status, 200);
  assert.deepEqual(authHistoryWhileInProgress.data, []);

  assert.equal((await api(`/api/interview/reports/${sessionId}`, { token: tokenA })).status, 404);

  assert.equal(
    (await api(`/api/interview/sessions/${sessionId}/state`, {
      method: "PUT",
      token: tokenA,
      body: {
        phase: "quiz",
        technical_phase: "coding",
        current_question_idx: 0,
        questions: ["Two Sum problem", "Pending...", "Pending..."],
        history: [{ role: "assistant", content: "Welcome! Let's solve Two Sum." }],
      },
    })).status,
    200,
  );

  assert.equal(
    (await api(`/api/interview/sessions/${sessionId}/draft`, {
      method: "PUT",
      token: tokenA,
      body: {
        answer_draft: "I will use a hash map for O(n) lookup.",
        code_draft: "def twoSum(nums, target):\n    seen = {}\n",
        code_language: "python",
        question_key: "q_0",
        remaining_seconds: 1710,
      },
    })).status,
    200,
  );

  const resumed = await api(`/api/interview/sessions/${sessionId}`, { token: tokenA });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.data.phase, "quiz");
  assert.equal(resumed.data.technical_phase, "coding");
  assert.equal(resumed.data.questions[0], "Two Sum problem");
  assert.equal(resumed.data.answer_draft, "I will use a hash map for O(n) lookup.");
  assert.equal(resumed.data.code_drafts.q_0, "def twoSum(nums, target):\n    seen = {}\n");
  assert.equal(resumed.data.remaining_seconds, 1710);

  // Ownership checks
  assert.equal((await api(`/api/interview/sessions/${sessionId}`, { token: tokenB })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/draft`, { method: "PUT", token: tokenB, body: { answer_draft: "hack" } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/state`, { method: "PUT", token: tokenB, body: { phase: "done" } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/tab-warnings`, { method: "POST", token: tokenB, body: { event_id: "x", hidden_duration_ms: 15000 } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/complete`, { method: "POST", token: tokenB })).status, 403);
  assert.equal((await api("/api/auth/history/alice@example.com", { token: tokenB })).status, 403);

  // Tab warnings
  assert.equal((await api(`/api/interview/sessions/${sessionId}/tab-warnings`, { method: "POST", token: tokenA, body: { event_id: "ep-short", hidden_duration_ms: 10000 } })).status, 422);

  const firstWarning = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-1", hidden_duration_ms: 11200 },
  });
  assert.equal(firstWarning.status, 200);
  assert.equal(firstWarning.data.warning_count, 1);
  assert.equal(firstWarning.data.recorded, true);
  assert.equal(firstWarning.data.duplicate, false);

  const duplicateRetry = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-1", hidden_duration_ms: 11200 },
  });
  assert.equal(duplicateRetry.status, 200);
  assert.equal(duplicateRetry.data.warning_count, 1);
  assert.equal(duplicateRetry.data.recorded, false);
  assert.equal(duplicateRetry.data.duplicate, true);

  const secondWarning = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-2", hidden_duration_ms: 14500 },
  });
  assert.equal(secondWarning.status, 200);
  assert.equal(secondWarning.data.warning_count, 2);
  assert.equal(secondWarning.data.recorded, true);

  const savedProctorEvents = await api(`/api/interview/sessions/${sessionId}/proctoring-events`, { token: tokenA });
  assert.equal(savedProctorEvents.status, 200);
  assert.equal(savedProctorEvents.data.warning_count, 2);
  assert.equal(savedProctorEvents.data.events.filter((event) => event.event_type === "TAB_SWITCH").length, 2);

  for (const language of ["python", "javascript", "java", "cpp", "go", "rust"]) {
    assert.equal((await api(`/api/interview/sessions/${sessionId}/draft`, { method: "PUT", token: tokenA, body: { code_language: language } })).status, 200);
  }
  const restoredLanguage = await api(`/api/interview/sessions/${sessionId}`, { token: tokenA });
  assert.equal(restoredLanguage.data.code_language, "rust");

  for (const language of ["python", "javascript", "java", "cpp", "go", "rust"]) {
    const evaluation = await api("/api/technical/submit-code-answer", {
      method: "POST",
      body: { question: "Return the input.", code: "solution", language },
    });
    assert.equal(evaluation.status, 503);
    assert.match(evaluation.data.detail, /temporarily unavailable/i);
  }
  assert.equal((await api("/api/technical/submit-code-answer", { method: "POST", body: { question: "Return the input.", code: "solution", language: "ruby" } })).status, 422);

  const screenshotEvent = await api(`/api/interview/sessions/${sessionId}/proctoring-events`, {
    method: "POST",
    token: tokenA,
    body: {
      event_id: "screenshot-attempt-1",
      episode_id: "screenshot-episode-1",
      event_type: "SCREENSHOT_ATTEMPT",
      contributes_warning: true,
      event_status: "reviewable",
    },
  });
  assert.equal(screenshotEvent.status, 200);
  assert.equal(screenshotEvent.data.warning_count, 3);
  const screenshotRetry = await api(`/api/interview/sessions/${sessionId}/proctoring-events`, {
    method: "POST",
    token: tokenA,
    body: {
      event_id: "screenshot-attempt-1",
      episode_id: "screenshot-episode-1",
      event_type: "SCREENSHOT_ATTEMPT",
      contributes_warning: true,
      event_status: "reviewable",
    },
  });
  assert.equal(screenshotRetry.data.warning_count, 3);
  assert.equal(screenshotRetry.data.duplicate, true);

  const completionAttempt = await api(`/api/interview/sessions/${sessionId}/complete`, { method: "POST", token: tokenA });
  assert.equal(completionAttempt.status, 503);
  assert.match(completionAttempt.data.detail, /temporarily unavailable/i);

  assert.deepEqual((await api("/api/interview/reports", { token: tokenA })).data, []);

  // Seed completed report directly in MongoDB test DB
  const fixtureReport = {
    overall_score: 84,
    summary: "Completed test report.",
    strengths: ["Clear reasoning"],
    weaknesses: ["Could explain complexity"],
    tab_warning_count: 2,
  };
  const { getDb } = await import("../src/db.js");
  const fixtureDb = await getDb();
  await fixtureDb.collection("interview_sessions").updateOne(
    { id: sessionId },
    {
      $set: {
        status: "completed",
        phase: "done",
        technical_phase: "done",
        closed_book_active: 0,
        completed_at: Math.floor(Date.now() / 1000),
        report_summary_json: JSON.stringify(fixtureReport),
      },
    },
  );

  assert.equal((await api(`/api/interview/sessions/${sessionId}/tab-warnings`, { method: "POST", token: tokenA, body: { event_id: "ep-3", hidden_duration_ms: 12000 } })).status, 409);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/draft`, { method: "PUT", token: tokenA, body: { answer_draft: "late edit" } })).status, 409);

  const secondUnfinished = await api("/api/interview/sessions", {
    method: "POST",
    token: tokenA,
    body: { interview_type: "hr", job_role: "Product Manager", is_closed_book: false },
  });
  assert.equal(secondUnfinished.status, 201);
  assert.equal((await api(`/api/interview/sessions/${secondUnfinished.data.id}/tab-warnings`, { method: "POST", token: tokenA, body: { event_id: "ep-non-cb", hidden_duration_ms: 15000 } })).status, 409);

  const reportsList = await api("/api/interview/reports", { token: tokenA });
  assert.equal(reportsList.status, 200);
  assert.equal(reportsList.data.length, 1);
  assert.equal(reportsList.data[0].id, sessionId);
  assert.equal(reportsList.data[0].tab_warning_count, 3);
  assert.equal(reportsList.data[0].history, undefined);
  assert.equal(reportsList.data[0].answer_draft, undefined);

  assert.equal((await api(`/api/interview/reports/${sessionId}`, { token: tokenB })).status, 403);
  assert.equal((await api("/api/report/generate/session_live?interview_type=technical")).status, 410);
  const nextQuestion = await api("/api/technical/next-question", {
    method: "POST",
    body: { job_role: "Backend Engineer", previous_difficulty: "easy" },
  });
  assert.equal(nextQuestion.status, 503);
  assert.match(nextQuestion.data.detail, /could not be generated/i);
});

test("candidate and recruiter APIs enforce workspace roles", async () => {
  const candidateToken = makeSession();
  const candidate = await api("/api/auth/register", {
    method: "POST",
    token: candidateToken,
    body: { name: "Role Test Candidate", email: "role-candidate@example.test", password: "Password1234" },
  });
  assert.equal(candidate.status, 200);

  assert.equal((await api("/api/workspaces/assessments", { token: candidateToken })).status, 403);
  assert.equal((await api("/api/workspaces/assignments", { token: candidateToken })).status, 200);
  assert.equal((await api("/api/workspaces/companies", { method: "POST", token: candidateToken, body: { name: "Blocked Conversion" } })).status, 403);
  assert.equal((await api("/api/workspaces/companies/join", { method: "POST", token: candidateToken, body: { token: "blocked-invite" } })).status, 403);

  const recruiterToken = makeSession();
  const companyReg = await api("/api/auth/company/register", {
    method: "POST",
    token: recruiterToken,
    body: {
      company_name: "Role Test Company",
      official_email: "role-recruiter@example.test",
      recruiter_name: "Role Test Recruiter",
      industry: "Software",
      location: "Remote",
      description: "Engineering assessment workspace.",
      password: "Password1234",
      confirm_password: "Password1234",
    },
  });
  assert.equal(companyReg.status, 201);
  assert.equal(companyReg.data.user.role, "company");
  assert.equal(companyReg.data.user.verification_status, "PENDING");
  assert.equal((await api("/api/workspaces/assessments", { token: recruiterToken })).status, 403);

  const { getDb } = await import("../src/db.js");
  const db = await getDb();
  await db.collection("companies").updateOne(
    { id: companyReg.data.user.company_id },
    { $set: { verification_status: "APPROVED", approved_at: Math.floor(Date.now() / 1000) } },
  );

  assert.equal((await api("/api/workspaces/assessments", { token: recruiterToken })).status, 200);
  const draft = await api("/api/workspaces/assessments", {
    method: "POST",
    token: recruiterToken,
    body: { title: "Language Selection", description: "Test supported coding languages." },
  });
  assert.equal(draft.status, 201);

  const saveCpp = await api(`/api/workspaces/assessments/${draft.data.id}/builder`, {
    method: "PUT",
    token: recruiterToken,
    body: { title: "C++ Assessment", duration_minutes: 30, language: "cpp", questions: [] },
  });
  assert.equal(saveCpp.status, 200);
  assert.equal(saveCpp.data.assessment.language, "cpp");
  assert.equal((await api(`/api/workspaces/assessments/${draft.data.id}/builder`, { method: "PUT", token: recruiterToken, body: { title: "Unsupported Assessment", duration_minutes: 30, language: "ruby", questions: [] } })).status, 422);

  const combinations = [["hr"], ["technical"], ["coding"], ["hr", "technical"], ["technical", "coding"], ["hr", "coding"], ["hr", "technical", "coding"]];
  for (const [index, enabledTypes] of combinations.entries()) {
    const config = {
      job_role: "Backend Developer",
      experience_level: "Intern",
      required_skills: ["Node.js"],
      preferred_skills: [],
      instructions: "Complete each enabled assessment round.",
      rounds: ["hr", "technical", "coding"].map((type, order) => ({
        type,
        enabled: enabledTypes.includes(type),
        order,
        duration_minutes: 15,
        weight: enabledTypes.includes(type) ? 100 / enabledTypes.length : 0,
      })),
      ai: {
        interviewer_name: "IntelliView",
        interviewer_role: "Recruiter",
        language: "English",
        communication_style: "Professional",
        difficulty: "Adaptive",
        question_count: 5,
        max_followups: 2,
        resume_personalization: false,
        adaptive_questioning: true,
        hr: { prompt: "Ask behavioral interview questions.", question_mode: "ai", questions: [] },
        technical: { prompt: "Ask technical interview questions.", question_mode: "ai", questions: [], technologies: ["Node.js"] },
      },
      policy: { resume_required: false },
    };
    const roundDraft = await api(`/api/workspaces/assessments/${draft.data.id}/builder`, {
      method: "PUT",
      token: recruiterToken,
      body: {
        title: `Round combination ${index + 1}`,
        description: "Multi-round assessment test.",
        instructions: config.instructions,
        duration_minutes: 60,
        language: "python",
        configuration: config,
        questions: [],
      },
    });
    assert.equal(roundDraft.status, 200);
    assert.deepEqual(roundDraft.data.assessment.configuration.rounds.filter((round) => round.enabled).map((round) => round.type).sort(), [...enabledTypes].sort());
  }

  const savedConfiguration = (await api(`/api/workspaces/assessments/${draft.data.id}/builder`, { token: recruiterToken })).data.assessment.configuration;
  const hrOnlyConfiguration = {
    ...savedConfiguration,
    rounds: savedConfiguration.rounds.map((round) => ({ ...round, enabled: round.type === "hr", weight: round.type === "hr" ? 100 : 0 })),
  };
  await api(`/api/workspaces/assessments/${draft.data.id}/builder`, {
    method: "PUT",
    token: recruiterToken,
    body: { title: "HR-only assessment", description: "HR round without coding configuration.", instructions: "Answer the interview questions.", duration_minutes: 15, configuration: hrOnlyConfiguration, questions: [] },
  });
  const hrOnlyPublish = await api(`/api/workspaces/assessments/${draft.data.id}/publish`, { method: "POST", token: recruiterToken });
  assert.equal(hrOnlyPublish.status, 422);
  assert.match(JSON.stringify(hrOnlyPublish.data), /AI provider/i);

  const versionId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const snapshot = {
    title: "Round progression",
    description: "Test assignment progression.",
    instructions: "Complete each round in order.",
    duration_minutes: 30,
    language: "python",
    configuration: {
      job_role: "Backend Developer",
      instructions: "Complete each round in order.",
      rounds: [
        { type: "hr", enabled: true, order: 0, duration_minutes: 15, weight: 50 },
        { type: "coding", enabled: true, order: 1, duration_minutes: 15, weight: 50 },
      ],
      ai: { hr: { prompt: "Keep it behavioral.", question_mode: "ai", questions: [] } },
      policy: { resume_required: false, tab_monitoring: false },
    },
    questions: [{ id: "fixture-coding-question", position: 0, title: "Echo", statement: "Echo the input.", input_format: "", output_format: "", constraints: "", starter_code: "", marks: 100, test_cases: [] }],
  };
  await db.collection("assessment_versions").insertOne({ id: versionId, assessment_id: draft.data.id, version_number: 1, snapshot_json: JSON.stringify(snapshot), created_at: now });
  await db.collection("assessments").updateOne({ id: draft.data.id }, { $set: { status: "published", current_version_id: versionId } });
  await db.collection("assignments").insertOne({
    id: assignmentId,
    assessment_id: draft.data.id,
    candidate_email: "role-candidate@example.test",
    status: "assigned",
    submission_json: null,
    version_id: versionId,
    started_at: null,
    expires_at: null,
    submitted_at: null,
    score: null,
    result_json: null,
    interview_session_id: null,
    active_round_index: 0,
    completed_rounds_json: "[]",
    created_at: now,
    updated_at: now,
  });

  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/start`, { method: "POST", token: candidateToken })).status, 200);
  const hrSession = await api("/api/interview/sessions", { method: "POST", token: candidateToken, body: { interview_type: "hr", assignment_id: assignmentId } });
  assert.equal(hrSession.status, 201);
  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/coding/answers/fixture-coding-question`, { method: "PUT", token: candidateToken, body: { code: "print(input())" } })).status, 409);

  const completeHrRound = () => api(`/api/workspaces/assignments/${assignmentId}/rounds/complete`, { method: "POST", token: candidateToken, body: { session_id: hrSession.data.id } });
  const nextRound = await completeHrRound();
  assert.equal(nextRound.status, 200);
  assert.equal(nextRound.data.next_round.type, "coding");
  assert.equal((await completeHrRound()).data.next_round.type, "coding");
  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/coding`, { token: candidateToken })).data.questions[0].id, "fixture-coding-question");
  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/coding/answers/fixture-coding-question`, { method: "PUT", token: candidateToken, body: { code: "print(input())" } })).status, 200);
  assert.equal((await api("/api/workspaces/assignments", { token: recruiterToken })).status, 403);
});

test("5-warning proctoring termination, UTC assignment scheduling enforcement, and session reuse", async () => {
  const candSession = makeSession();
  await api("/api/auth/candidate/register", {
    method: "POST",
    token: candSession,
    body: { name: "Schedule Candidate", email: "sched-cand@example.test", password: "Password1234" },
  });

  // Session reuse_existing avoids duplicate active mock sessions
  const s1 = await api("/api/interview/sessions", {
    method: "POST",
    token: candSession,
    body: { interview_type: "hr", job_role: "Backend Engineer", is_closed_book: true },
  });
  assert.equal(s1.status, 201);
  assert.equal(s1.data.warning_limit, 5);
  assert.ok(Number.isFinite(s1.data.server_now));

  const s1Reused = await api("/api/interview/sessions", {
    method: "POST",
    token: candSession,
    body: { interview_type: "hr", job_role: "Backend Engineer", is_closed_book: true, reuse_existing: true },
  });
  assert.equal(s1Reused.data.id, s1.data.id);

  // Reach 5 warnings across tab-switch, face_missing, multiple_faces, and devtools_shortcut
  await api(`/api/interview/sessions/${s1.data.id}/tab-warnings`, {
    method: "POST",
    token: candSession,
    body: { event_id: "warn-tab-1", hidden_duration_ms: 12000 },
  });
  await api(`/api/interview/sessions/${s1.data.id}/proctoring-events`, {
    method: "POST",
    token: candSession,
    body: { event_id: "warn-face-2", episode_id: "warn-face-ep-2", event_type: "FACE_MISSING", duration_ms: 61000, contributes_warning: true },
  });
  await api(`/api/interview/sessions/${s1.data.id}/proctoring-events`, {
    method: "POST",
    token: candSession,
    body: { event_id: "warn-multi-3", episode_id: "warn-multi-ep-3", event_type: "MULTIPLE_FACES", duration_ms: 0, contributes_warning: true },
  });
  // Window blur logs telemetry without incrementing warning count
  const blurEvt = await api(`/api/interview/sessions/${s1.data.id}/proctoring-events`, {
    method: "POST",
    token: candSession,
    body: { event_id: "blur-log-1", episode_id: "blur-log-ep-1", event_type: "WINDOW_BLUR", duration_ms: 0 },
  });
  assert.equal(blurEvt.data.warning_count, 3);
  assert.equal(blurEvt.data.cancelled, false);

  await api(`/api/interview/sessions/${s1.data.id}/proctoring-events`, {
    method: "POST",
    token: candSession,
    body: { event_id: "warn-dev-4", episode_id: "warn-dev-ep-4", event_type: "DEVTOOLS_SHORTCUT", contributes_warning: true },
  });
  const fifthWarning = await api(`/api/interview/sessions/${s1.data.id}/tab-warnings`, {
    method: "POST",
    token: candSession,
    body: { event_id: "warn-tab-5", hidden_duration_ms: 15000 },
  });
  assert.equal(fifthWarning.status, 200);
  assert.equal(fifthWarning.data.warning_count, 5);
  assert.equal(fifthWarning.data.warning_limit, 5);
  assert.equal(fifthWarning.data.cancelled, true);

  const terminatedSession = await api(`/api/interview/sessions/${s1.data.id}`, { token: candSession });
  assert.equal(terminatedSession.data.status, "cancelled");
  assert.equal((await api(`/api/interview/sessions/${s1.data.id}/draft`, {
    method: "PUT",
    token: candSession,
    body: { answer_draft: "post-termination edit" },
  })).status, 409);

  // Assessment Scheduling enforcement on backend
  const compSession = makeSession();
  const compReg = await api("/api/auth/company/register", {
    method: "POST",
    token: compSession,
    body: {
      company_name: "Schedule Co",
      official_email: "sched-comp@example.test",
      recruiter_name: "Sched Recruiter",
      industry: "Tech",
      location: "UTC",
      description: "Testing UTC schedules.",
      password: "Password1234",
      confirm_password: "Password1234",
    },
  });
  assert.equal(compReg.status, 201);
  const { getDb } = await import("../src/db.js");
  const db = await getDb();
  await db.collection("companies").updateOne({ id: compReg.data.user.company_id }, { $set: { verification_status: "APPROVED" } });

  const draft = await api("/api/workspaces/assessments", {
    method: "POST",
    token: compSession,
    body: { title: "Scheduled Coding Exam", description: "UTC window validation test" },
  });
  const nowSec = Math.floor(Date.now() / 1000);
  const futureStartIso = new Date((nowSec + 3600) * 1000).toISOString();
  const futureEndIso = new Date((nowSec + 7200) * 1000).toISOString();
  const versionId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const snapshot = {
    title: "Scheduled Coding Exam",
    description: "UTC window validation test",
    instructions: "Stay within the scheduled window.",
    duration_minutes: 60,
    language: "python",
    configuration: {
      job_role: "Software Engineer",
      start_at: futureStartIso,
      expires_at: futureEndIso,
      rounds: [{ type: "coding", enabled: true, order: 0, duration_minutes: 60, weight: 100 }],
      policy: { resume_required: false, tab_monitoring: true, warning_threshold: 5 },
    },
    questions: [{ id: "sched-q1", position: 0, title: "Sum", statement: "Add two numbers.", input_format: "", output_format: "", constraints: "", starter_code: "", marks: 100, test_cases: [] }],
  };
  await db.collection("assessments").updateOne(
    { id: draft.data.id },
    { $set: { status: "published", current_version_id: versionId, configuration_json: JSON.stringify(snapshot.configuration) } },
  );
  await db.collection("assessment_versions").insertOne({
    id: versionId,
    assessment_id: draft.data.id,
    version_number: 1,
    snapshot_json: JSON.stringify(snapshot),
    created_at: nowSec,
  });
  await db.collection("assignments").insertOne({
    id: assignmentId,
    assessment_id: draft.data.id,
    candidate_email: "sched-cand@example.test",
    status: "assigned",
    submission_json: null,
    version_id: versionId,
    started_at: null,
    expires_at: null,
    submitted_at: null,
    score: null,
    result_json: null,
    interview_session_id: null,
    active_round_index: 0,
    completed_rounds_json: "[]",
    created_at: nowSec,
    updated_at: nowSec,
  });

  // Candidate cannot start upcoming assessment before start_at
  const upcomingList = await api("/api/workspaces/assignments", { token: candSession });
  assert.equal(upcomingList.data[0].schedule_status, "upcoming");
  assert.equal(upcomingList.data[0].can_start, false);
  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/start`, { method: "POST", token: candSession })).status, 409);

  // Candidate cannot edit company schedule
  assert.equal((await api(`/api/workspaces/assessments/${draft.data.id}/schedule`, {
    method: "PATCH",
    token: candSession,
    body: { start_at: new Date((nowSec - 60) * 1000).toISOString(), expires_at: futureEndIso },
  })).status, 403);

  // Company cannot save inverted schedule (expiry <= start)
  assert.equal((await api(`/api/workspaces/assessments/${draft.data.id}/schedule`, {
    method: "PATCH",
    token: compSession,
    body: { start_at: futureEndIso, expires_at: futureStartIso },
  })).status, 422);

  // Company updates schedule to currently open window closing in 15 minutes
  const openStartIso = new Date((nowSec - 60) * 1000).toISOString();
  const shortEndSec = nowSec + 900;
  const openEndIso = new Date(shortEndSec * 1000).toISOString();
  const reschedOpen = await api(`/api/workspaces/assessments/${draft.data.id}/schedule`, {
    method: "PATCH",
    token: compSession,
    body: { start_at: openStartIso, expires_at: openEndIso },
  });
  assert.equal(reschedOpen.status, 200);
  assert.equal(reschedOpen.data.schedule_status, "open");

  // Starting 60m assessment inside window closing in 15m caps attempt deadline at schedule expiry
  const started = await api(`/api/workspaces/assignments/${assignmentId}/start`, { method: "POST", token: candSession });
  assert.equal(started.status, 200);
  assert.ok(started.data.expires_at <= shortEndSec + 1);

  // Company cancels assessment & blocks unassigned/expired starts
  const cancelledResp = await api(`/api/workspaces/assessments/${draft.data.id}/cancel`, {
    method: "POST",
    token: compSession,
  });
  assert.equal(cancelledResp.status, 200);
  assert.equal(cancelledResp.data.status, "cancelled");
});
