import crypto from "node:crypto";

const ALLOWED_LANGUAGES = new Set(["python", "javascript", "java", "cpp", "go", "rust"]);
const ALLOWED_PHASES = new Set(["intro", "loading", "quiz", "done"]);
const ALLOWED_TECH_PHASES = new Set(["intro", "coding", "evaluating", "followup1", "followup2", "done"]);
const MAX_DRAFT_BYTES = 32000;

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) throw new Error("The generated report contains an invalid score.");
  return Math.max(0, Math.min(100, Math.round(num)));
}

function isValidScore(score) {
  return typeof score === "number"
    && Number.isFinite(score)
    && score >= 0
    && score <= 100;
}

export function isCompleteFinalReport(generated) {
  return Boolean(
    generated
    && isValidScore(generated.overall_score)
    && typeof generated.summary === "string"
    && generated.summary.trim()
    && Array.isArray(generated.strengths)
    && Array.isArray(generated.weaknesses)
  );
}

function buildFinalReportPayload(session, generated = null) {
  if (!isCompleteFinalReport(generated)) {
    throw new Error("The generated report is incomplete.");
  }
  const results = parseJsonSafe(session.results_json, []).filter(
    (item) => item
      && item.score !== null
      && item.score !== ""
      && Number.isFinite(Number(item.score))
      && Number(item.score) >= 0
      && Number(item.score) <= 100,
  );
  const overallScore = clampScore(generated.overall_score);
  const executiveSummary = generated.executive_summary || {};
  const recommendation = typeof executiveSummary.final_recommendation === "string"
    && executiveSummary.final_recommendation.trim()
    ? executiveSummary.final_recommendation
    : "Not provided by the evaluator.";
  const strengthsList = generated.strengths.map(String);
  const weaknessesList = generated.weaknesses.map(String);
  const performanceSummary = typeof executiveSummary.performance === "string"
    && executiveSummary.performance.trim()
    ? executiveSummary.performance
    : generated.summary;
  const techSteps = Array.isArray(generated.improvement_plan?.technical)
    ? generated.improvement_plan.technical.map(String)
    : [];
  const actionSteps = Array.isArray(generated.improvement_plan?.steps)
    ? generated.improvement_plan.steps.map(String)
    : [];
  const ragEvaluation = generated.rag_evaluation || {};

  const scores = {
    technical: isValidScore(generated.scores?.technical) ? clampScore(generated.scores.technical) : null,
    problem_solving: isValidScore(generated.scores?.problem_solving) ? clampScore(generated.scores.problem_solving) : null,
    communication: isValidScore(generated.scores?.communication) ? clampScore(generated.scores.communication) : null,
    confidence: isValidScore(generated.scores?.confidence) ? clampScore(generated.scores.confidence) : null,
    code_quality: isValidScore(generated.scores?.code_quality) ? clampScore(generated.scores.code_quality) : null,
  };

  return {
    overall_score: overallScore,
    summary: performanceSummary,
    recommendation,
    strengths: strengthsList,
    weaknesses: weaknessesList,
    executive_summary: {
      performance: performanceSummary,
      strengths: String(executiveSummary.strengths || strengthsList.join("; ") || "Not provided by the evaluator."),
      weaknesses: String(executiveSummary.weaknesses || weaknessesList.join("; ") || "Not provided by the evaluator."),
      final_recommendation: recommendation,
    },
    scores,
    rag_evaluation: {
      covered: Array.isArray(ragEvaluation.covered) ? ragEvaluation.covered.map(String) : [],
      missing: Array.isArray(ragEvaluation.missing) ? ragEvaluation.missing.map(String) : [],
      partial: Array.isArray(ragEvaluation.partial) ? ragEvaluation.partial.map(String) : [],
    },
    improvement_plan: {
      technical: techSteps,
      steps: actionSteps,
    },
    question_results: results.map((item) => ({
      verdict: String(item.verdict || ""),
      score: clampScore(item.score),
      feedback: String(item.feedback || ""),
      difficulty: String(item.difficulty || ""),
    })),
    interview_type: session.interview_type,
    job_role: session.job_role,
    is_closed_book: Boolean(session.is_closed_book),
    tab_warning_count: Number(session.tab_warning_count || 0),
    completed_at: session.completed_at || Math.floor(Date.now() / 1000),
  };
}

export function serializeReportSummary(row) {
  const report = parseJsonSafe(row.report_summary_json, {});
  return {
    id: row.id,
    session_type: row.interview_type,
    job_role: row.job_role,
    is_closed_book: Boolean(row.is_closed_book),
    tab_warning_count: Number(row.tab_warning_count || 0),
    overall_score: report.overall_score ?? null,
    recommendation: report.recommendation || report.executive_summary?.final_recommendation || "Completed",
    summary: report.summary || report.executive_summary?.performance || "Interview completed.",
    completed_at: row.completed_at,
    created_at: row.created_at,
  };
}

function serializeActiveSessionSummary(row) {
  return {
    id: row.id,
    interview_type: row.interview_type,
    job_role: row.job_role,
    status: row.status,
    phase: row.phase,
    technical_phase: row.technical_phase,
    current_question_idx: Number(row.current_question_idx || 0),
    is_closed_book: Boolean(row.is_closed_book),
    closed_book_active: Boolean(row.closed_book_active),
    tab_warning_count: Number(row.tab_warning_count || 0),
    remaining_seconds: Number(row.remaining_seconds ?? 1800),
    started_at: row.started_at,
    draft_updated_at: row.draft_updated_at,
    updated_at: row.updated_at,
  };
}

function serializeFullSession(row) {
  return {
    id: row.id,
    interview_type: row.interview_type,
    job_role: row.job_role,
    status: row.status,
    phase: row.phase,
    technical_phase: row.technical_phase,
    technical_intro_stage: Number(row.technical_intro_stage || 0),
    current_question_idx: Number(row.current_question_idx || 0),
    questions: parseJsonSafe(row.questions_json, []),
    history: parseJsonSafe(row.history_json, []),
    critiques: parseJsonSafe(row.critiques_json, []),
    results: parseJsonSafe(row.results_json, []),
    follow_ups: parseJsonSafe(row.follow_ups_json, []),
    current_score: Number(row.current_score || 0),
    answer_draft: row.answer_draft || "",
    code_draft: row.code_draft || "",
    code_drafts: parseJsonSafe(row.code_drafts_json, {}),
    code_language: row.code_language || "python",
    submitted_code: row.submitted_code || "",
    is_closed_book: Boolean(row.is_closed_book),
    closed_book_active: Boolean(row.closed_book_active),
    tab_warning_count: Number(row.tab_warning_count || 0),
    assignment_id: row.assignment_id || null,
    duration_seconds: Number(row.duration_seconds || 1800),
    remaining_seconds: Number(row.remaining_seconds ?? 1800),
    started_at: row.started_at,
    completed_at: row.completed_at,
    draft_updated_at: row.draft_updated_at,
    updated_at: row.updated_at,
  };
}

function getOwnedSession(db, sessionId, userEmail, httpError) {
  const row = db.prepare("SELECT * FROM interview_sessions WHERE id = ?").get(sessionId);
  if (!row) throw httpError(404, "Interview session not found.");
  if (row.candidate_email !== userEmail) {
    throw httpError(403, "You can only access your own interview session.");
  }
  return row;
}

function validateLanguage(language, httpError) {
  const value = String(language || "python").trim().toLowerCase();
  if (!ALLOWED_LANGUAGES.has(value)) {
    throw httpError(422, "Unsupported code editor language.");
  }
  return value;
}

function validateDraftPayload(body, httpError) {
  const answerDraft = body.answer_draft === undefined ? undefined : String(body.answer_draft ?? "");
  const codeDraft = body.code_draft === undefined ? undefined : String(body.code_draft ?? "");
  if (answerDraft !== undefined && Buffer.byteLength(answerDraft, "utf8") > MAX_DRAFT_BYTES) {
    throw httpError(422, "Answer draft exceeds the 32,000-byte limit.");
  }
  if (codeDraft !== undefined && Buffer.byteLength(codeDraft, "utf8") > MAX_DRAFT_BYTES) {
    throw httpError(422, "Code draft exceeds the 32,000-byte limit.");
  }
  const codeLanguage = body.code_language !== undefined
    ? validateLanguage(body.code_language, httpError)
    : undefined;
  const questionKey = body.question_key !== undefined
    ? String(body.question_key || "scratch").slice(0, 64)
    : undefined;
  let remainingSeconds;
  if (body.remaining_seconds !== undefined && body.remaining_seconds !== null) {
    const parsed = Number(body.remaining_seconds);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 86400) {
      throw httpError(422, "Remaining time is out of range.");
    }
    remainingSeconds = Math.floor(parsed);
  }
  return { answerDraft, codeDraft, codeLanguage, questionKey, remainingSeconds };
}

export function registerInterviewRoutes(app, deps) {
  const { connectDatabase, httpError, requireUser, queryGroq, parseJson } = deps;

  app.get("/api/interview/sessions", requireUser, (req, res) => {
    const db = connectDatabase();
    try {
      const rows = db.prepare(`
        SELECT * FROM interview_sessions
        WHERE candidate_email = ? AND status = 'in_progress'
        ORDER BY updated_at DESC
      `).all(req.user.email);
      res.json(rows.map(serializeActiveSessionSummary));
    } finally {
      db.close();
    }
  });

  app.post("/api/interview/sessions", requireUser, (req, res) => {
    const interviewType = String(req.body?.interview_type || "hr").trim().toLowerCase();
    if (interviewType !== "hr" && interviewType !== "technical") {
      throw httpError(422, "Interview type must be 'hr' or 'technical'.");
    }
    let jobRole = String(req.body?.job_role || "Software Engineer").trim();
    if (!jobRole || jobRole.length > 120) {
      throw httpError(422, "Target job role must be between 1 and 120 characters.");
    }
    let isClosedBook = req.body?.is_closed_book ? 1 : 0;
    const codeLanguage = validateLanguage(req.body?.code_language || "python", httpError);
    const assignmentId = req.body?.assignment_id ? String(req.body.assignment_id).trim() : null;
    const now = Math.floor(Date.now() / 1000);
    const id = crypto.randomUUID();
    const initialTechnicalPhase = interviewType === "technical" ? "intro" : "coding";
    let durationSeconds = 1800;

    const db = connectDatabase();
    try {
      if (assignmentId) {
        const assignment = db.prepare(`
          SELECT assignments.id, assignments.candidate_email, assignments.status,
                 assignments.interview_session_id, assignments.active_round_index,
                 assessment_versions.snapshot_json
          FROM assignments LEFT JOIN assessment_versions ON assessment_versions.id = assignments.version_id
          WHERE assignments.id = ?
        `).get(assignmentId);
        if (!assignment) throw httpError(404, "Assignment not found.");
        if (assignment.candidate_email !== req.user.email) {
          throw httpError(403, "You can only start sessions for your own assignments.");
        }
        if (assignment.status !== "in_progress") throw httpError(409, "Start the assigned assessment from its preparation page first.");
        const snapshot = parseJsonSafe(assignment.snapshot_json, {});
        const configuration = snapshot.configuration || {};
        const enabledRounds = Array.isArray(configuration.rounds)
          ? configuration.rounds.filter((round) => round.enabled).sort((a, b) => a.order - b.order)
          : [];
        const activeRound = enabledRounds[Number(assignment.active_round_index || 0)];
        if (activeRound && activeRound.type !== interviewType) {
          throw httpError(409, `The active assessment round is ${activeRound.type}; complete rounds in the configured order.`);
        }
        if (!activeRound || !["hr", "technical"].includes(activeRound.type)) {
          throw httpError(409, "The active assessment round is not an AI interview.");
        }
        jobRole = String(configuration.job_role || snapshot.job_role || jobRole).slice(0, 120);
        durationSeconds = Math.max(60, Number(activeRound.duration_minutes || 30) * 60);
        isClosedBook = configuration.policy?.tab_monitoring ? 1 : isClosedBook;
        if (assignment.interview_session_id) {
          const existingSession = db.prepare("SELECT * FROM interview_sessions WHERE id = ? AND candidate_email = ?")
            .get(assignment.interview_session_id, req.user.email);
          if (existingSession?.status === "in_progress") {
            return res.json(serializeFullSession(existingSession));
          }
          throw httpError(409, "The assigned interview session has already been completed.");
        }
      }

      const createSession = db.transaction(() => {
        db.prepare(`
          INSERT INTO interview_sessions (
          id, candidate_email, interview_type, job_role, status, phase, technical_phase,
          technical_intro_stage, current_question_idx, questions_json, history_json,
          critiques_json, results_json, follow_ups_json, current_score, answer_draft,
          code_draft, code_drafts_json, code_language, submitted_code, is_closed_book,
          closed_book_active, tab_warning_count, assignment_id, duration_seconds,
          remaining_seconds, started_at, draft_updated_at, created_at, updated_at
          ) VALUES (
          ?, ?, ?, ?, 'in_progress', 'intro', ?,
          0, 0, '[]', '[]',
          '[]', '[]', '[]', 0, '',
          '', '{}', ?, '', ?,
          ?, 0, ?, ?,
          ?, ?, ?, ?, ?
          )
        `).run(
          id,
          req.user.email,
          interviewType,
          jobRole,
          initialTechnicalPhase,
          codeLanguage,
          isClosedBook,
          isClosedBook,
          assignmentId,
          durationSeconds,
          durationSeconds,
          now,
          now,
          now,
          now,
        );
        if (assignmentId) {
          db.prepare(`
            UPDATE assignments SET interview_session_id = ?, updated_at = ?
            WHERE id = ? AND candidate_email = ? AND status = 'in_progress' AND interview_session_id IS NULL
          `).run(id, now, assignmentId, req.user.email);
        }
      });
      createSession();
      const created = db.prepare("SELECT * FROM interview_sessions WHERE id = ?").get(id);
      res.status(201).json(serializeFullSession(created));
    } finally {
      db.close();
    }
  });

  app.get("/api/interview/sessions/:sessionId", requireUser, (req, res) => {
    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      res.json(serializeFullSession(row));
    } finally {
      db.close();
    }
  });

  app.put("/api/interview/sessions/:sessionId/draft", requireUser, (req, res) => {
    const { answerDraft, codeDraft, codeLanguage, questionKey, remainingSeconds } = validateDraftPayload(
      req.body || {},
      httpError,
    );
    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status !== "in_progress") {
        throw httpError(409, "This interview session has already been completed.");
      }

      const now = Math.floor(Date.now() / 1000);
      const existingDrafts = parseJsonSafe(row.code_drafts_json, {});
      const nextDrafts = { ...existingDrafts };
      if (codeDraft !== undefined) {
        const key = questionKey || (row.interview_type === "technical" ? `q_${row.current_question_idx}` : "scratch");
        nextDrafts[key] = codeDraft;
      }

      db.prepare(`
        UPDATE interview_sessions
        SET answer_draft = ?,
            code_draft = ?,
            code_drafts_json = ?,
            code_language = ?,
            remaining_seconds = ?,
            draft_updated_at = ?,
            updated_at = ?
        WHERE id = ? AND candidate_email = ?
      `).run(
        answerDraft !== undefined ? answerDraft : row.answer_draft,
        codeDraft !== undefined ? codeDraft : row.code_draft,
        JSON.stringify(nextDrafts),
        codeLanguage !== undefined ? codeLanguage : row.code_language,
        remainingSeconds !== undefined ? remainingSeconds : row.remaining_seconds,
        now,
        now,
        row.id,
        req.user.email,
      );
      res.json({ id: row.id, status: "saved", draft_updated_at: now });
    } finally {
      db.close();
    }
  });

  app.put("/api/interview/sessions/:sessionId/state", requireUser, (req, res) => {
    const body = req.body || {};
    const { answerDraft, codeDraft, codeLanguage, questionKey, remainingSeconds } = validateDraftPayload(
      body,
      httpError,
    );

    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status !== "in_progress") {
        throw httpError(409, "This interview session has already been completed.");
      }

      const nextPhase = body.phase !== undefined ? String(body.phase) : row.phase;
      if (!ALLOWED_PHASES.has(nextPhase)) throw httpError(422, "Invalid interview phase.");
      const nextTechPhase = body.technical_phase !== undefined ? String(body.technical_phase) : row.technical_phase;
      if (!ALLOWED_TECH_PHASES.has(nextTechPhase)) throw httpError(422, "Invalid technical phase.");

      const nextIntroStage = body.technical_intro_stage !== undefined
        ? Math.max(0, Math.min(20, Math.floor(Number(body.technical_intro_stage) || 0)))
        : row.technical_intro_stage;
      const nextQuestionIdx = body.current_question_idx !== undefined
        ? Math.max(0, Math.min(50, Math.floor(Number(body.current_question_idx) || 0)))
        : row.current_question_idx;

      const questionsJson = body.questions !== undefined
        ? JSON.stringify(Array.isArray(body.questions) ? body.questions : [])
        : row.questions_json;
      const historyJson = body.history !== undefined
        ? JSON.stringify(Array.isArray(body.history) ? body.history : [])
        : row.history_json;
      const critiquesJson = body.critiques !== undefined
        ? JSON.stringify(Array.isArray(body.critiques) ? body.critiques : [])
        : row.critiques_json;
      const resultsJson = body.results !== undefined
        ? JSON.stringify(Array.isArray(body.results) ? body.results : [])
        : row.results_json;
      const followUpsJson = body.follow_ups !== undefined
        ? JSON.stringify(Array.isArray(body.follow_ups) ? body.follow_ups : [])
        : row.follow_ups_json;
      const currentScore = body.current_score !== undefined
        ? Number(body.current_score) || 0
        : row.current_score;
      const submittedCode = body.submitted_code !== undefined
        ? String(body.submitted_code || "")
        : row.submitted_code;
      if (Buffer.byteLength(submittedCode, "utf8") > MAX_DRAFT_BYTES) {
        throw httpError(422, "Submitted code exceeds the 32,000-byte limit.");
      }

      const existingDrafts = parseJsonSafe(row.code_drafts_json, {});
      let nextDrafts = existingDrafts;
      if (body.code_drafts && typeof body.code_drafts === "object" && !Array.isArray(body.code_drafts)) {
        nextDrafts = {};
        for (const [k, v] of Object.entries(body.code_drafts)) {
          const text = String(v ?? "");
          if (Buffer.byteLength(text, "utf8") > MAX_DRAFT_BYTES) {
            throw httpError(422, "Code draft exceeds the 32,000-byte limit.");
          }
          nextDrafts[String(k).slice(0, 64)] = text;
        }
      }
      if (codeDraft !== undefined) {
        const key = questionKey || (row.interview_type === "technical" ? `q_${nextQuestionIdx}` : "scratch");
        nextDrafts = { ...nextDrafts, [key]: codeDraft };
      }

      const roundEnded = nextPhase === "done" || nextTechPhase === "done";
      const nextClosedBookActive = row.is_closed_book
        ? (roundEnded ? 0 : (body.closed_book_active !== undefined ? (body.closed_book_active ? 1 : 0) : row.closed_book_active))
        : 0;

      const now = Math.floor(Date.now() / 1000);
      db.prepare(`
        UPDATE interview_sessions
        SET phase = ?,
            technical_phase = ?,
            technical_intro_stage = ?,
            current_question_idx = ?,
            questions_json = ?,
            history_json = ?,
            critiques_json = ?,
            results_json = ?,
            follow_ups_json = ?,
            current_score = ?,
            answer_draft = ?,
            code_draft = ?,
            code_drafts_json = ?,
            code_language = ?,
            submitted_code = ?,
            closed_book_active = ?,
            remaining_seconds = ?,
            draft_updated_at = ?,
            updated_at = ?
        WHERE id = ? AND candidate_email = ?
      `).run(
        nextPhase,
        nextTechPhase,
        nextIntroStage,
        nextQuestionIdx,
        questionsJson,
        historyJson,
        critiquesJson,
        resultsJson,
        followUpsJson,
        currentScore,
        answerDraft !== undefined ? answerDraft : row.answer_draft,
        codeDraft !== undefined ? codeDraft : row.code_draft,
        JSON.stringify(nextDrafts),
        codeLanguage !== undefined ? codeLanguage : row.code_language,
        submittedCode,
        nextClosedBookActive,
        remainingSeconds !== undefined ? remainingSeconds : row.remaining_seconds,
        now,
        now,
        row.id,
        req.user.email,
      );

      res.json({
        id: row.id,
        status: row.status,
        closed_book_active: Boolean(nextClosedBookActive),
        updated_at: now,
      });
    } finally {
      db.close();
    }
  });

  app.post("/api/interview/sessions/:sessionId/tab-warnings", requireUser, (req, res) => {
    const eventId = String(req.body?.event_id || "").trim();
    if (!eventId || eventId.length > 120) {
      throw httpError(422, "A valid event_id is required.");
    }
    const hiddenDurationMs = Number(req.body?.hidden_duration_ms);
    if (!Number.isFinite(hiddenDurationMs) || hiddenDurationMs <= 10000) {
      throw httpError(422, "Warning only triggers after more than 10 continuous seconds hidden.");
    }

    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status !== "in_progress") {
        throw httpError(409, "Interview session is no longer active.");
      }
      if (!row.is_closed_book || !row.closed_book_active || row.phase === "done" || row.technical_phase === "done") {
        throw httpError(409, "Tab-switch warnings apply only during an active closed-book round.");
      }

      const now = Math.floor(Date.now() / 1000);
      const outcome = db.transaction(() => {
        const insertResult = db.prepare(`
          INSERT OR IGNORE INTO interview_tab_warnings
          (id, session_id, candidate_email, event_id, hidden_duration_ms, round_phase, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          crypto.randomUUID(),
          row.id,
          req.user.email,
          eventId,
          Math.floor(hiddenDurationMs),
          `${row.phase}:${row.technical_phase}`,
          now,
        );

        if (insertResult.changes === 1) {
          db.prepare(`
            INSERT OR IGNORE INTO proctoring_events
            (id, session_id, assignment_id, candidate_email, event_type, episode_id,
             event_status, review_status, contributes_warning, duration_ms, metadata_json, created_at)
            VALUES (?, ?, ?, ?, 'TAB_SWITCH', ?, 'confirmed', 'pending', 1, ?, ?, ?)
          `).run(
            crypto.randomUUID(),
            row.id,
            row.assignment_id || null,
            req.user.email,
            eventId,
            Math.floor(hiddenDurationMs),
            JSON.stringify({ round_phase: `${row.phase}:${row.technical_phase}` }),
            now,
          );
          db.prepare(`
            UPDATE interview_sessions
            SET tab_warning_count = tab_warning_count + 1, updated_at = ?
            WHERE id = ? AND candidate_email = ?
          `).run(now, row.id, req.user.email);
        }

        const updated = db.prepare("SELECT tab_warning_count FROM interview_sessions WHERE id = ?").get(row.id);
        return {
          session_id: row.id,
          warning_count: Number(updated?.tab_warning_count || 0),
          recorded: insertResult.changes === 1,
          duplicate: insertResult.changes === 0,
        };
      })();

      res.json(outcome);
    } finally {
      db.close();
    }
  });

  app.post("/api/interview/sessions/:sessionId/proctoring-events", requireUser, (req, res) => {
    const allowedTypes = new Set([
      "FACE_MISSING",
      "MULTIPLE_FACES",
      "TAB_SWITCH",
      "SCREENSHOT_ATTEMPT",
      "CLIPBOARD_ATTEMPT",
      "CAMERA_UNAVAILABLE",
      "DETECTION_UNAVAILABLE",
    ]);
    const eventType = String(req.body?.event_type || "").trim();
    const episodeId = String(req.body?.episode_id || "").trim();
    const eventId = String(req.body?.event_id || episodeId || "").trim();
    if (!allowedTypes.has(eventType)) throw httpError(422, "Unsupported proctoring event type.");
    if (!episodeId || episodeId.length > 120) throw httpError(422, "A valid episode_id is required.");
    if (!eventId || eventId.length > 120) throw httpError(422, "A valid event_id is required.");

    const durationMs = Number(req.body?.duration_ms || 0);
    if (!Number.isFinite(durationMs) || durationMs < 0 || durationMs > 86400000) {
      throw httpError(422, "Duration is out of range.");
    }

    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status !== "in_progress") throw httpError(409, "Interview session is no longer active.");
      if (!row.is_closed_book || !row.closed_book_active || row.phase === "done" || row.technical_phase === "done") {
        throw httpError(409, "Proctoring events apply only during an active closed-book round.");
      }

      const contributes = eventType === "CLIPBOARD_ATTEMPT" || eventType === "CAMERA_UNAVAILABLE" || eventType === "DETECTION_UNAVAILABLE"
        ? 0
        : (req.body?.contributes_warning === false ? 0 : 1);
      const now = Math.floor(Date.now() / 1000);
      const outcome = db.transaction(() => {
        let metadata = {};
        try {
          metadata = req.body?.metadata && typeof req.body.metadata === "object"
            ? req.body.metadata
            : {};
        } catch {
          metadata = {};
        }
        const insert = db.prepare(`
          INSERT OR IGNORE INTO proctoring_events
          (id, session_id, assignment_id, candidate_email, event_type, episode_id,
           event_status, review_status, contributes_warning, duration_ms, metadata_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)
        `).run(
          eventId,
          row.id,
          row.assignment_id || null,
          req.user.email,
          eventType,
          episodeId,
          String(req.body?.event_status || "confirmed").slice(0, 32),
          contributes,
          Math.floor(durationMs),
          JSON.stringify(metadata),
          now,
        );
        if (insert.changes === 1 && contributes === 1) {
          db.prepare(`
            UPDATE interview_sessions
            SET tab_warning_count = tab_warning_count + 1, updated_at = ?
            WHERE id = ? AND candidate_email = ?
          `).run(now, row.id, req.user.email);
        }
        const updated = db.prepare("SELECT tab_warning_count FROM interview_sessions WHERE id = ?").get(row.id);
        return {
          session_id: row.id,
          warning_count: Number(updated?.tab_warning_count || 0),
          recorded: insert.changes === 1,
          duplicate: insert.changes === 0,
        };
      })();
      res.json(outcome);
    } finally {
      db.close();
    }
  });

  app.get("/api/interview/sessions/:sessionId/proctoring-events", requireUser, (req, res) => {
    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      const events = db.prepare(`
        SELECT id, event_type, episode_id, event_status, review_status,
               contributes_warning, duration_ms, metadata_json, created_at
        FROM proctoring_events
        WHERE session_id = ? AND candidate_email = ?
        ORDER BY created_at DESC, id DESC
      `).all(row.id, req.user.email);
      res.json({
        warning_count: Number(row.tab_warning_count || 0),
        events: events.map((event) => ({
          ...event,
          metadata: parseJsonSafe(event.metadata_json, {}),
          metadata_json: undefined,
        })),
      });
    } finally {
      db.close();
    }
  });

  app.post("/api/interview/sessions/:sessionId/complete", requireUser, async (req, res) => {
    const db = connectDatabase();
    let row;
    try {
      row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status === "completed" && row.report_summary_json) {
        return res.json({
          id: row.id,
          status: "completed",
          completed_at: row.completed_at,
          report: parseJsonSafe(row.report_summary_json, {}),
        });
      }
    } finally {
      db.close();
    }

    let generated;
    try {
      const history = parseJsonSafe(row.history_json, []);
      const critiques = parseJsonSafe(row.critiques_json, []);
      const results = parseJsonSafe(row.results_json, []);
      const prompt = `Generate a structured interview evaluation report. Return valid JSON with keys: overall_score (0-100), summary, strengths (array), weaknesses (array), executive_summary ({performance, strengths, weaknesses, final_recommendation}), scores ({technical, problem_solving, communication, confidence, code_quality}), rag_evaluation ({covered, missing, partial}), improvement_plan ({technical, steps}).\nContext: ${JSON.stringify({
        interview_type: row.interview_type,
        job_role: row.job_role,
        transcript: history.slice(-16),
        technical_critiques: critiques,
        question_results: results,
      })}`;
      const completion = await queryGroq(
        [{ role: "system", content: "Return only valid JSON." }, { role: "user", content: prompt }],
        { maxTokens: 1400 },
      );
      generated = parseJson(completion.choices[0].message.content);
      if (
        !generated
        || !isCompleteFinalReport(generated)
      ) {
        throw new Error("The generated report is incomplete.");
      }
    } catch {
      throw httpError(503, "Report generation is temporarily unavailable. Your interview is saved; please retry.");
    }

    const now = Math.floor(Date.now() / 1000);
    const report = buildFinalReportPayload({ ...row, completed_at: now }, generated);

    const writeDb = connectDatabase();
    try {
      const fresh = getOwnedSession(writeDb, req.params.sessionId, req.user.email, httpError);
      if (fresh.status === "completed" && fresh.report_summary_json) {
        return res.json({
          id: fresh.id,
          status: "completed",
          completed_at: fresh.completed_at,
          report: parseJsonSafe(fresh.report_summary_json, {}),
        });
      }

      writeDb.prepare(`
        UPDATE interview_sessions
        SET status = 'completed',
            phase = 'done',
            technical_phase = 'done',
            closed_book_active = 0,
            completed_at = ?,
            report_summary_json = ?,
            updated_at = ?
        WHERE id = ? AND candidate_email = ?
      `).run(now, JSON.stringify(report), now, fresh.id, req.user.email);
      if (fresh.assignment_id) {
        const assignment = writeDb.prepare(`
          SELECT assignments.version_id, assignments.active_round_index, assessment_versions.snapshot_json
          FROM assignments LEFT JOIN assessment_versions ON assessment_versions.id = assignments.version_id
          WHERE assignments.id = ? AND assignments.candidate_email = ?
        `).get(fresh.assignment_id, req.user.email);
        const configuredRounds = parseJsonSafe(assignment?.snapshot_json, {})?.configuration?.rounds;
        const enabledRoundCount = Array.isArray(configuredRounds)
          ? configuredRounds.filter((round) => round.enabled).length
          : 1;
        const enabledRounds = Array.isArray(configuredRounds)
          ? configuredRounds.filter((round) => round.enabled).sort((a, b) => a.order - b.order)
          : [];
        const completedRounds = parseJsonSafe(
          writeDb.prepare("SELECT completed_rounds_json FROM assignments WHERE id = ?").get(fresh.assignment_id)?.completed_rounds_json,
          [],
        );
        const currentRound = enabledRounds[Number(assignment?.active_round_index || 0) - 1];
        const scoredRounds = completedRounds.map((item) => (
          item.type === currentRound?.type && item.session_id === fresh.id
            ? { ...item, score: Number(report.overall_score) }
            : item
        ));
        const weightedScore = scoredRounds.length === enabledRoundCount
          && scoredRounds.every((item) => Number.isFinite(Number(item.score)))
          ? Number(scoredRounds.reduce((sum, item) => {
            const round = enabledRounds.find((enabled) => enabled.type === item.type);
            return sum + Number(item.score) * Number(round?.weight || 0) / 100;
          }, 0).toFixed(2))
          : null;
        writeDb.prepare(`
          UPDATE assignments
          SET status = 'submitted', submitted_at = ?, score = ?, submission_json = ?,
              updated_at = ?
          WHERE id = ? AND candidate_email = ? AND interview_session_id = ?
            AND active_round_index >= ?
        `).run(
          now,
          weightedScore,
          JSON.stringify(report),
          now,
          fresh.assignment_id,
          req.user.email,
          fresh.id,
          enabledRoundCount,
        );
      }

      res.json({
        id: fresh.id,
        status: "completed",
        completed_at: now,
        report,
      });
    } finally {
      writeDb.close();
    }
  });

  app.get("/api/interview/reports", requireUser, (req, res) => {
    const db = connectDatabase();
    try {
      const rows = db.prepare(`
        SELECT id, interview_type, job_role, is_closed_book, tab_warning_count,
               report_summary_json, completed_at, created_at
        FROM interview_sessions
        WHERE candidate_email = ? AND status = 'completed' AND report_summary_json IS NOT NULL
        ORDER BY completed_at DESC, created_at DESC
      `).all(req.user.email);
      res.json(rows.map(serializeReportSummary));
    } finally {
      db.close();
    }
  });

  app.get("/api/interview/reports/:sessionId", requireUser, (req, res) => {
    const db = connectDatabase();
    try {
      const row = getOwnedSession(db, req.params.sessionId, req.user.email, httpError);
      if (row.status !== "completed" || !row.report_summary_json) {
        throw httpError(404, "Final report is not available until the interview is completed.");
      }
      res.json({
        id: row.id,
        status: "completed",
        completed_at: row.completed_at,
        report: parseJsonSafe(row.report_summary_json, {}),
      });
    } finally {
      db.close();
    }
  });
}

export { buildFinalReportPayload };
