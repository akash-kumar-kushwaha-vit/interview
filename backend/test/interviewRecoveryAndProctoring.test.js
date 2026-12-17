import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import test, { after, before } from "node:test";

const port = 18089;
const baseUrl = `http://127.0.0.1:${port}`;
const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "intelliview-test-"));
let server;

async function api(route, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  return { status: response.status, data };
}

before(async () => {
  server = spawn(process.execPath, ["src/app.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      INTELLIVIEW_DATA_DIR: tempDataDir,
      GROQ_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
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
});

after(() => {
  if (server && !server.killed) server.kill();
  fs.rmSync(tempDataDir, { recursive: true, force: true });
});

test("candidate recovery, report history isolation, ownership, and closed-book warnings", async () => {
  const regA = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Alice Candidate", email: "alice@example.com", password: "Password1234" },
  });
  assert.equal(regA.status, 200);
  const tokenA = regA.data.access_token;

  const regB = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Bob Candidate", email: "bob@example.com", password: "Password1234" },
  });
  assert.equal(regB.status, 200);
  const tokenB = regB.data.access_token;

  // Create an active closed-book technical interview session for Alice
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

  // Unfinished sessions must NOT appear in Report History
  const reportsWhileInProgress = await api("/api/interview/reports", { token: tokenA });
  assert.equal(reportsWhileInProgress.status, 200);
  assert.deepEqual(reportsWhileInProgress.data, []);

  const authHistoryWhileInProgress = await api("/api/auth/history/alice@example.com", { token: tokenA });
  assert.equal(authHistoryWhileInProgress.status, 200);
  assert.deepEqual(authHistoryWhileInProgress.data, []);

  const reportPremature = await api(`/api/interview/reports/${sessionId}`, { token: tokenA });
  assert.equal(reportPremature.status, 404);

  // Autosave answer draft and code draft + update interview state
  const stateSave = await api(`/api/interview/sessions/${sessionId}/state`, {
    method: "PUT",
    token: tokenA,
    body: {
      phase: "quiz",
      technical_phase: "coding",
      current_question_idx: 0,
      questions: ["Two Sum problem", "Pending...", "Pending..."],
      history: [
        { role: "assistant", content: "Welcome! Let's solve Two Sum." },
      ],
    },
  });
  assert.equal(stateSave.status, 200);

  const draftSave = await api(`/api/interview/sessions/${sessionId}/draft`, {
    method: "PUT",
    token: tokenA,
    body: {
      answer_draft: "I will use a hash map for O(n) lookup.",
      code_draft: "def twoSum(nums, target):\n    seen = {}\n",
      code_language: "python",
      question_key: "q_0",
      remaining_seconds: 1710,
    },
  });
  assert.equal(draftSave.status, 200);

  // Resume session restores latest answer, code draft, question, and phase
  const resumed = await api(`/api/interview/sessions/${sessionId}`, { token: tokenA });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.data.phase, "quiz");
  assert.equal(resumed.data.technical_phase, "coding");
  assert.equal(resumed.data.questions[0], "Two Sum problem");
  assert.equal(resumed.data.answer_draft, "I will use a hash map for O(n) lookup.");
  assert.equal(resumed.data.code_drafts.q_0, "def twoSum(nums, target):\n    seen = {}\n");
  assert.equal(resumed.data.remaining_seconds, 1710);

  // Ownership checks: Bob cannot access or modify Alice's session or history
  assert.equal((await api(`/api/interview/sessions/${sessionId}`, { token: tokenB })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/draft`, { method: "PUT", token: tokenB, body: { answer_draft: "hack" } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/state`, { method: "PUT", token: tokenB, body: { phase: "done" } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/tab-warnings`, { method: "POST", token: tokenB, body: { event_id: "x", hidden_duration_ms: 15000 } })).status, 403);
  assert.equal((await api(`/api/interview/sessions/${sessionId}/complete`, { method: "POST", token: tokenB })).status, 403);
  assert.equal((await api("/api/auth/history/alice@example.com", { token: tokenB })).status, 403);

  // Closed-book tab-switch warnings
  // <= 10s must NOT record a warning
  const underThreshold = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-short", hidden_duration_ms: 10000 },
  });
  assert.equal(underThreshold.status, 422);

  // > 10s records exactly one warning
  const firstWarning = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-1", hidden_duration_ms: 11200 },
  });
  assert.equal(firstWarning.status, 200);
  assert.equal(firstWarning.data.warning_count, 1);
  assert.equal(firstWarning.data.recorded, true);
  assert.equal(firstWarning.data.duplicate, false);

  // Retrying the same event_id is idempotent and does NOT inflate warning_count
  const duplicateRetry = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-1", hidden_duration_ms: 11200 },
  });
  assert.equal(duplicateRetry.status, 200);
  assert.equal(duplicateRetry.data.warning_count, 1);
  assert.equal(duplicateRetry.data.recorded, false);
  assert.equal(duplicateRetry.data.duplicate, true);

  // A separate episode increments warning_count to 2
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
    const languageSave = await api(`/api/interview/sessions/${sessionId}/draft`, {
      method: "PUT",
      token: tokenA,
      body: { code_language: language },
    });
    assert.equal(languageSave.status, 200);
  }
  const restoredLanguage = await api(`/api/interview/sessions/${sessionId}`, { token: tokenA });
  assert.equal(restoredLanguage.data.code_language, "rust");

  // The evaluator accepts every language exposed by the technical editor.
  for (const language of ["python", "javascript", "java", "cpp", "go", "rust"]) {
    const evaluation = await api("/api/technical/submit-code-answer", {
      method: "POST",
      body: { question: "Return the input.", code: "solution", language },
    });
    assert.equal(evaluation.status, 503);
    assert.match(evaluation.data.detail, /temporarily unavailable/i);
  }
  const unsupportedLanguage = await api("/api/technical/submit-code-answer", {
    method: "POST",
    body: { question: "Return the input.", code: "solution", language: "ruby" },
  });
  assert.equal(unsupportedLanguage.status, 422);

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

  // Without an AI provider, completion must fail safely and keep the session recoverable.
  const completionAttempt = await api(`/api/interview/sessions/${sessionId}/complete`, {
    method: "POST",
    token: tokenA,
  });
  assert.equal(completionAttempt.status, 503);
  assert.match(completionAttempt.data.detail, /temporarily unavailable/i);

  const reportsAfterFailedCompletion = await api("/api/interview/reports", { token: tokenA });
  assert.equal(reportsAfterFailedCompletion.status, 200);
  assert.deepEqual(reportsAfterFailedCompletion.data, []);

  // Seed a completed report so the remaining history/ownership assertions do not depend on AI credentials.
  const previousDataDir = process.env.INTELLIVIEW_DATA_DIR;
  process.env.INTELLIVIEW_DATA_DIR = tempDataDir;
  const fixtureReport = {
    overall_score: 84,
    summary: "Completed test report.",
    strengths: ["Clear reasoning"],
    weaknesses: ["Could explain complexity"],
    tab_warning_count: 2,
  };
  try {
    const { connectDatabase } = await import("../src/db.js");
    const fixtureDb = connectDatabase();
    try {
      fixtureDb.prepare(`
        UPDATE interview_sessions
        SET status = 'completed', phase = 'done', technical_phase = 'done',
            closed_book_active = 0, completed_at = ?, report_summary_json = ?
        WHERE id = ?
      `).run(Math.floor(Date.now() / 1000), JSON.stringify(fixtureReport), sessionId);
    } finally {
      fixtureDb.close();
    }
  } finally {
    if (previousDataDir === undefined) delete process.env.INTELLIVIEW_DATA_DIR;
    else process.env.INTELLIVIEW_DATA_DIR = previousDataDir;
  }

  // After completion, warnings and draft writes are rejected (stale/ended session)
  const postCompleteWarning = await api(`/api/interview/sessions/${sessionId}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-3", hidden_duration_ms: 12000 },
  });
  assert.equal(postCompleteWarning.status, 409);

  const postCompleteDraft = await api(`/api/interview/sessions/${sessionId}/draft`, {
    method: "PUT",
    token: tokenA,
    body: { answer_draft: "late edit" },
  });
  assert.equal(postCompleteDraft.status, 409);

  // Create a second unfinished session to verify only completed reports appear in Report History
  const secondUnfinished = await api("/api/interview/sessions", {
    method: "POST",
    token: tokenA,
    body: { interview_type: "hr", job_role: "Product Manager", is_closed_book: false },
  });
  assert.equal(secondUnfinished.status, 201);

  // Standard non-closed-book session must reject tab-switch warnings
  const nonClosedBookWarn = await api(`/api/interview/sessions/${secondUnfinished.data.id}/tab-warnings`, {
    method: "POST",
    token: tokenA,
    body: { event_id: "ep-non-cb", hidden_duration_ms: 15000 },
  });
  assert.equal(nonClosedBookWarn.status, 409);

  // Report history contains ONLY completed final report, with NO raw answers/drafts/history
  const reportsList = await api("/api/interview/reports", { token: tokenA });
  assert.equal(reportsList.status, 200);
  assert.equal(reportsList.data.length, 1);
  assert.equal(reportsList.data[0].id, sessionId);
  assert.equal(reportsList.data[0].tab_warning_count, 3);
  assert.equal(reportsList.data[0].history, undefined);
  assert.equal(reportsList.data[0].answer_draft, undefined);
  assert.equal(reportsList.data[0].code_draft, undefined);
  assert.equal(reportsList.data[0].code_drafts, undefined);
  assert.equal(reportsList.data[0].critiques, undefined);

  // Bob cannot view Alice's completed report either
  const bobReportAccess = await api(`/api/interview/reports/${sessionId}`, { token: tokenB });
  assert.equal(bobReportAccess.status, 403);

  // Existing report & technical endpoints remain compatible
  const legacyReport = await api("/api/report/generate/session_live?interview_type=technical");
  assert.equal(legacyReport.status, 410);

  const nextQuestion = await api("/api/technical/next-question", {
    method: "POST",
    body: { job_role: "Backend Engineer", previous_difficulty: "easy" },
  });
  assert.equal(nextQuestion.status, 503);
  assert.match(nextQuestion.data.detail, /could not be generated/i);
});

test("candidate and recruiter APIs enforce workspace roles", async () => {
  const candidate = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Role Test Candidate", email: "role-candidate@example.test", password: "Password1234" },
  });
  assert.equal(candidate.status, 200);
  const candidateToken = candidate.data.access_token;

  const blockedAssessments = await api("/api/workspaces/assessments", { token: candidateToken });
  assert.equal(blockedAssessments.status, 403);
  const candidateAssignments = await api("/api/workspaces/assignments", { token: candidateToken });
  assert.equal(candidateAssignments.status, 200);

  const recruiter = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Role Test Recruiter", email: "role-recruiter@example.test", password: "Password1234" },
  });
  assert.equal(recruiter.status, 200);
  const recruiterToken = recruiter.data.access_token;

  const setup = await api("/api/workspaces/companies", {
    method: "POST",
    token: recruiterToken,
    body: { name: "Role Test Company" },
  });
  assert.equal(setup.status, 200);
  assert.equal(setup.data.role, "recruiter");

  const recruiterAssessments = await api("/api/workspaces/assessments", { token: recruiterToken });
  assert.equal(recruiterAssessments.status, 200);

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

  const rejectUnsupportedLanguage = await api(`/api/workspaces/assessments/${draft.data.id}/builder`, {
    method: "PUT",
    token: recruiterToken,
    body: { title: "Unsupported Assessment", duration_minutes: 30, language: "ruby", questions: [] },
  });
  assert.equal(rejectUnsupportedLanguage.status, 422);

  const combinations = [
    ["hr"],
    ["technical"],
    ["coding"],
    ["hr", "technical"],
    ["technical", "coding"],
    ["hr", "coding"],
    ["hr", "technical", "coding"],
  ];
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
    assert.deepEqual(
      roundDraft.data.assessment.configuration.rounds.filter((round) => round.enabled).map((round) => round.type).sort(),
      [...enabledTypes].sort(),
    );
  }
  const savedConfiguration = (await api(`/api/workspaces/assessments/${draft.data.id}/builder`, { token: recruiterToken })).data.assessment.configuration;
  const hrOnlyConfiguration = {
    ...savedConfiguration,
    rounds: savedConfiguration.rounds.map((round) => ({
      ...round,
      enabled: round.type === "hr",
      weight: round.type === "hr" ? 100 : 0,
    })),
  };
  await api(`/api/workspaces/assessments/${draft.data.id}/builder`, {
    method: "PUT",
    token: recruiterToken,
    body: {
      title: "HR-only assessment",
      description: "HR round without coding configuration.",
      instructions: "Answer the interview questions.",
      duration_minutes: 15,
      configuration: hrOnlyConfiguration,
      questions: [],
    },
  });
  const hrOnlyPublish = await api(`/api/workspaces/assessments/${draft.data.id}/publish`, {
    method: "POST",
    token: recruiterToken,
  });
  assert.equal(hrOnlyPublish.status, 422);
  assert.match(JSON.stringify(hrOnlyPublish.data), /AI provider/i);
  assert.doesNotMatch(JSON.stringify(hrOnlyPublish.data), /coding question/i);

  const previousDataDir = process.env.INTELLIVIEW_DATA_DIR;
  process.env.INTELLIVIEW_DATA_DIR = tempDataDir;
  let assignmentId;
  try {
    const { connectDatabase } = await import("../src/db.js");
    const fixtureDb = connectDatabase();
    try {
      const versionId = crypto.randomUUID();
      assignmentId = crypto.randomUUID();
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
        questions: [{
          id: "fixture-coding-question",
          position: 0,
          title: "Echo",
          statement: "Echo the input.",
          input_format: "",
          output_format: "",
          constraints: "",
          starter_code: "",
          marks: 100,
          test_cases: [],
        }],
      };
      fixtureDb.prepare(`
        INSERT INTO assessment_versions (id, assessment_id, version_number, snapshot_json, created_at)
        VALUES (?, ?, 1, ?, ?)
      `).run(versionId, draft.data.id, JSON.stringify(snapshot), now);
      fixtureDb.prepare(`
        UPDATE assessments SET status = 'published', current_version_id = ? WHERE id = ?
      `).run(versionId, draft.data.id);
      fixtureDb.prepare(`
        INSERT INTO assignments (id, assessment_id, candidate_email, status, version_id, created_at, updated_at)
        VALUES (?, ?, 'role-candidate@example.test', 'assigned', ?, ?, ?)
      `).run(assignmentId, draft.data.id, versionId, now, now);
    } finally {
      fixtureDb.close();
    }
  } finally {
    if (previousDataDir === undefined) delete process.env.INTELLIVIEW_DATA_DIR;
    else process.env.INTELLIVIEW_DATA_DIR = previousDataDir;
  }

  assert.equal((await api(`/api/workspaces/assignments/${assignmentId}/start`, {
    method: "POST",
    token: candidateToken,
  })).status, 200);
  const hrSession = await api("/api/interview/sessions", {
    method: "POST",
    token: candidateToken,
    body: { interview_type: "hr", assignment_id: assignmentId },
  });
  assert.equal(hrSession.status, 201);
  const prematureCodeSave = await api(`/api/workspaces/assignments/${assignmentId}/coding/answers/fixture-coding-question`, {
    method: "PUT",
    token: candidateToken,
    body: { code: "print(input())" },
  });
  assert.equal(prematureCodeSave.status, 409);
  const completeHrRound = () => api(`/api/workspaces/assignments/${assignmentId}/rounds/complete`, {
    method: "POST",
    token: candidateToken,
    body: { session_id: hrSession.data.id },
  });
  const nextRound = await completeHrRound();
  assert.equal(nextRound.status, 200);
  assert.equal(nextRound.data.next_round.type, "coding");
  const duplicateRoundComplete = await completeHrRound();
  assert.equal(duplicateRoundComplete.status, 200);
  assert.equal(duplicateRoundComplete.data.next_round.type, "coding");
  const codingWorkspace = await api(`/api/workspaces/assignments/${assignmentId}/coding`, { token: candidateToken });
  assert.equal(codingWorkspace.status, 200);
  assert.equal(codingWorkspace.data.questions[0].id, "fixture-coding-question");
  const savedCodingAnswer = await api(`/api/workspaces/assignments/${assignmentId}/coding/answers/fixture-coding-question`, {
    method: "PUT",
    token: candidateToken,
    body: { code: "print(input())" },
  });
  assert.equal(savedCodingAnswer.status, 200);

  const blockedAssignments = await api("/api/workspaces/assignments", { token: recruiterToken });
  assert.equal(blockedAssignments.status, 403);
});
