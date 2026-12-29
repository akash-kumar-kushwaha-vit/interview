import crypto from "node:crypto";
import path from "node:path";
import { Binary } from "mongodb";
import { getDb, stripMongoIds } from "./db.js";
import { evaluateAssessmentSchedule, normalizeAssessmentConfiguration } from "./assessmentConfig.js";
import {
  getUserRecordByEmail,
  httpError,
  notifyAllAdmins,
  requireApprovedCompany,
  requireCandidate,
  requireCompany,
  sanitizePublicUser,
} from "./auth.js";

export async function savePrivateVerificationDocument(db, companyId, file, docType = "registration_document") {
  if (!file) return null;
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (![".pdf", ".png", ".jpg", ".jpeg", ".webp", ".docx", ".txt"].includes(ext)) {
    throw httpError(422, "Verification documents must be PDF, PNG, JPG, WEBP, DOCX, or TXT files.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw httpError(422, "Each verification document must be under 10 MB.");
  }
  const docId = crypto.randomUUID();
  const safeRef = `${companyId}_${docId}${ext}`;
  const now = Math.floor(Date.now() / 1000);
  await db.collection("company_verification_documents").insertOne({
    id: docId,
    company_id: companyId,
    document_type: String(docType || "registration_document").slice(0, 64),
    original_filename: path.basename(file.originalname || `document${ext}`).slice(0, 200),
    mime_type: String(file.mimetype || "application/octet-stream").slice(0, 120),
    size_bytes: Number(file.size || file.buffer?.length || 0),
    private_storage_ref: safeRef,
    file_data: new Binary(file.buffer),
    uploaded_at: now,
  });
  return docId;
}

export function registerPortalRoutes(app, uploadMiddleware) {
  // CANDIDATE PORTAL
  app.get("/api/candidate/dashboard", requireCandidate, async (req, res) => {
    const db = await getDb();
    const [assignmentsRaw, completedRows, activeSessions] = await Promise.all([
      db.collection("assignments").find({ candidate_email: req.user.email }).sort({ created_at: -1 }).toArray(),
      db.collection("interview_sessions")
        .find({ candidate_email: req.user.email, status: "completed", report_summary_json: { $ne: null } })
        .sort({ completed_at: -1 })
        .toArray(),
      db.collection("interview_sessions")
        .find(
          { candidate_email: req.user.email, status: "in_progress" },
          { projection: { _id: 0, id: 1, interview_type: 1, job_role: 1, phase: 1, is_closed_book: 1, draft_updated_at: 1, updated_at: 1 } },
        )
        .sort({ updated_at: -1 })
        .toArray(),
    ]);

    const assignments = await Promise.all(assignmentsRaw.map(async (a) => {
      const assessment = await db.collection("assessments").findOne({ id: a.assessment_id });
      const company = assessment ? await db.collection("companies").findOne({ id: assessment.company_id }) : null;
      return {
        id: a.id,
        status: a.status,
        score: a.score,
        created_at: a.created_at,
        submitted_at: a.submitted_at,
        version_id: a.version_id,
        title: assessment?.title || "",
        description: assessment?.description || "",
        duration_minutes: assessment?.duration_minutes || null,
        company: company?.name || "",
      };
    }));

    const completedReports = completedRows.map((row) => {
      let summary = {};
      try { summary = JSON.parse(row.report_summary_json || "{}"); } catch { summary = {}; }
      return {
        id: row.id,
        session_type: row.interview_type,
        job_role: row.job_role,
        overall_score: summary.overall_score ?? null,
        completed_at: row.completed_at,
      };
    });

    const resumeDoc = await db.collection("user_resumes").findOne(
      { email: req.user.email },
      { projection: { _id: 1 } },
    );
    res.json({
      assignments,
      completed_reports: completedReports,
      active_sessions: activeSessions,
      resume_indexed: Boolean(resumeDoc),
    });
  });

  app.get("/api/candidate/assessments", requireCandidate, async (req, res) => {
    const db = await getDb();
    const now = Math.floor(Date.now() / 1000);
    const assignmentsRaw = await db.collection("assignments").find({ candidate_email: req.user.email }).sort({ created_at: -1 }).toArray();
    const rows = await Promise.all(assignmentsRaw.map(async (a) => {
      const assessment = await db.collection("assessments").findOne({ id: a.assessment_id });
      const company = assessment ? await db.collection("companies").findOne({ id: assessment.company_id }) : null;
      const version = a.version_id ? await db.collection("assessment_versions").findOne({ id: a.version_id }) : null;
      let snapshot = null;
      try { snapshot = JSON.parse(version?.snapshot_json || "null"); } catch { snapshot = null; }
      let assessmentCfg = null;
      try { assessmentCfg = JSON.parse(assessment?.configuration_json || "null"); } catch { assessmentCfg = null; }
      const configuration = normalizeAssessmentConfiguration(snapshot?.configuration || assessmentCfg, snapshot || assessment || a);
      const schedule = evaluateAssessmentSchedule(configuration, now);
      return {
        id: a.id,
        status: assessment?.status === "cancelled" && a.status === "assigned" ? "cancelled" : a.status,
        score: a.score,
        created_at: a.created_at,
        submitted_at: a.submitted_at,
        assessment_id: a.assessment_id,
        title: assessment?.title || "",
        description: assessment?.description || "",
        duration_minutes: assessment?.duration_minutes || null,
        company: company?.name || "",
        cancellation_reason: a.cancellation_reason || "",
        ...schedule,
      };
    }));
    res.json(rows);
  });

  app.get("/api/candidate/reports", requireCandidate, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("interview_sessions")
      .find({ candidate_email: req.user.email, status: "completed", report_summary_json: { $ne: null } })
      .sort({ completed_at: -1 })
      .toArray();
    res.json(rows.map((row) => {
      let summary = {};
      try { summary = JSON.parse(row.report_summary_json || "{}"); } catch { summary = {}; }
      return {
        id: row.id,
        session_type: row.interview_type,
        job_role: row.job_role,
        overall_score: summary.overall_score ?? null,
        summary: summary.summary || "",
        tab_warning_count: Number(row.tab_warning_count || 0),
        completed_at: row.completed_at,
        created_at: row.created_at,
      };
    }));
  });

  app.get("/api/candidate/profile", requireCandidate, async (req, res) => {
    const db = await getDb();
    const user = await getUserRecordByEmail(req.user.email, db);
    res.json(sanitizePublicUser(user));
  });

  app.put("/api/candidate/profile", requireCandidate, async (req, res) => {
    if (req.body?.role !== undefined || req.body?.account_status !== undefined || req.body?.company_id !== undefined) {
      throw httpError(403, "Account role, status, and workspace cannot be modified via profile updates.");
    }
    const name = String(req.body?.name || "").trim();
    if (!name || name.length > 120) throw httpError(422, "Name must be between 1 and 120 characters.");
    const now = Math.floor(Date.now() / 1000);
    const db = await getDb();
    await db.collection("users").updateOne(
      { email: req.user.email, role: "candidate" },
      { $set: { name, updated_at: now } },
    );
    res.json(sanitizePublicUser(await getUserRecordByEmail(req.user.email, db)));
  });

  app.put("/api/candidate/settings", requireCandidate, async (req, res) => {
    const theme = ["light", "dark", "system"].includes(req.body?.theme) ? req.body.theme : "system";
    const notificationsEnabled = req.body?.email_notifications !== false;
    const prefs = { theme, email_notifications: notificationsEnabled };
    const db = await getDb();
    await db.collection("users").updateOne(
      { email: req.user.email, role: "candidate" },
      { $set: { preferences_json: JSON.stringify(prefs), updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({ preferences: prefs });
  });

  app.get("/api/candidate/resume", requireCandidate, async (req, res) => {
    const db = await getDb();
    const record = await db.collection("user_resumes").findOne({ email: req.user.email });
    const docs = Array.isArray(record?.chunks) ? record.chunks : [];
    if (!docs.length) {
      return res.json({ uploaded: false, filename: null, chunks: 0, preview: "" });
    }
    return res.json({
      uploaded: true,
      filename: record.filename || docs[0]?.source || "resume",
      chunks: docs.length,
      preview: docs.slice(0, 4).map((d) => d.text).join("\n\n"),
    });
  });

  app.post("/api/candidate/resume", requireCandidate, uploadMiddleware.single("file"), (req, res, next) => {
    req.url = "/upload-resume";
    next();
  });

  // COMPANY PORTAL
  app.get("/api/company/status", requireCompany, async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.user.company_id });
    if (!company) throw httpError(404, "Company profile not found.");
    const [documents, notifications] = await Promise.all([
      db.collection("company_verification_documents")
        .find({ company_id: company.id }, { projection: { file_data: 0 } })
        .sort({ uploaded_at: -1 })
        .toArray(),
      db.collection("notifications").find({ user_email: req.user.email }).sort({ created_at: -1 }).limit(20).toArray(),
    ]);
    res.json({
      company: {
        id: company.id,
        name: company.name,
        official_email: company.official_email,
        recruiter_name: company.recruiter_name,
        contact_number: company.contact_number,
        website: company.website,
        industry: company.industry,
        company_size: company.company_size,
        location: company.location,
        description: company.description,
        logo: company.logo,
        verification_status: company.verification_status,
        rejection_reason: company.rejection_reason,
        suspension_reason: company.suspension_reason,
        approved_at: company.approved_at,
        rejected_at: company.rejected_at,
        created_at: company.created_at,
        updated_at: company.updated_at,
      },
      documents: stripMongoIds(documents),
      notifications: stripMongoIds(notifications),
    });
  });

  app.get("/api/company/verification-documents/:docId", requireCompany, async (req, res) => {
    const db = await getDb();
    const doc = await db.collection("company_verification_documents").findOne({ id: req.params.docId, company_id: req.user.company_id });
    if (!doc || !doc.file_data) throw httpError(404, "Verification document not found.");
    const raw = doc.file_data.buffer ? Buffer.from(doc.file_data.buffer) : Buffer.from(doc.file_data);
    res.setHeader("Content-Type", doc.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${doc.original_filename.replace(/"/g, "")}"`);
    return res.send(raw);
  });

  app.post("/api/company/resubmit", requireCompany, uploadMiddleware.array("verification_documents", 5), async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.user.company_id });
    if (!company) throw httpError(404, "Company profile not found.");
    if (company.verification_status === "APPROVED") throw httpError(409, "Company is already approved.");
    if (company.verification_status === "SUSPENDED" || company.verification_status === "ARCHIVED") {
      throw httpError(403, "Suspended or archived companies cannot resubmit.");
    }

    const name = String(req.body?.company_name ?? company.name).trim();
    const website = String(req.body?.website ?? company.website ?? "").trim();
    const industry = String(req.body?.industry ?? company.industry ?? "").trim();
    const location = String(req.body?.location ?? company.location ?? "").trim();
    const companySize = String(req.body?.company_size ?? company.company_size ?? "").trim();
    const contactNumber = String(req.body?.contact_number ?? company.contact_number ?? "").trim();
    const description = String(req.body?.description ?? company.description ?? "").trim();
    if (!name || name.length > 120) throw httpError(422, "Company name is required.");

    const now = Math.floor(Date.now() / 1000);
    await db.collection("companies").updateOne(
      { id: company.id },
      {
        $set: {
          name,
          website: website.slice(0, 255),
          industry: industry.slice(0, 120),
          location: location.slice(0, 160),
          company_size: companySize.slice(0, 64),
          contact_number: contactNumber.slice(0, 64),
          description: description.slice(0, 4000),
          verification_status: "PENDING",
          rejection_reason: "",
          rejected_by: null,
          rejected_at: null,
          updated_at: now,
        },
      },
    );
    for (const file of req.files || []) {
      await savePrivateVerificationDocument(db, company.id, file, "reapplication_document");
    }
    await notifyAllAdmins(db, {
      title: "Company verification resubmitted",
      message: `${name} (${company.official_email}) resubmitted verification details for review.`,
      type: "info",
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.post("/api/company/support", requireCompany, async (req, res) => {
    const subject = String(req.body?.subject || "").trim();
    const message = String(req.body?.message || "").trim();
    if (!subject || !message) throw httpError(422, "Subject and message are required.");
    const db = await getDb();
    const now = Math.floor(Date.now() / 1000);
    const id = crypto.randomUUID();
    await db.collection("support_requests").insertOne({
      id,
      user_email: req.user.email,
      company_id: req.user.company_id,
      role: "company",
      subject: subject.slice(0, 160),
      message: message.slice(0, 3000),
      status: "open",
      admin_note: "",
      created_at: now,
      updated_at: now,
    });
    await notifyAllAdmins(db, {
      title: "New company support request",
      message: `${req.user.company_name || req.user.email}: ${subject.slice(0, 120)}`,
      type: "info",
    });
    res.status(201).json({ id, status: "open" });
  });

  app.get("/api/company/dashboard", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).sort({ updated_at: -1 }).toArray();
    const assessmentIds = assessments.map((a) => a.id);
    const assessmentMap = new Map(assessments.map((a) => [a.id, a]));

    const allAssignments = assessmentIds.length
      ? await db.collection("assignments").find({ assessment_id: { $in: assessmentIds } }).toArray()
      : [];
    const submittedAssignments = allAssignments
      .filter((a) => a.status === "submitted")
      .sort((a, b) => Number(b.submitted_at || 0) - Number(a.submitted_at || 0));

    const submissions = await Promise.all(submittedAssignments.map(async (a) => {
      const cand = await db.collection("users").findOne({ email: a.candidate_email });
      return {
        id: a.id,
        status: a.status,
        score: a.score,
        submitted_at: a.submitted_at,
        candidate_email: a.candidate_email,
        candidate_name: cand?.name || a.candidate_email,
        assessment_id: a.assessment_id,
        assessment_title: assessmentMap.get(a.assessment_id)?.title || "",
      };
    }));

    res.json({
      assessments: stripMongoIds(assessments),
      submissions,
      stats: {
        total_assessments: assessments.length,
        published_assessments: assessments.filter((a) => a.status === "published").length,
        total_assignments: allAssignments.length,
        completed_submissions: submissions.length,
      },
    });
  });

  app.get("/api/company/assessments", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("assessments").find({ company_id: req.user.company_id }).sort({ updated_at: -1 }).toArray();
    res.json(stripMongoIds(rows));
  });

  app.post("/api/company/assessments", requireApprovedCompany, async (req, res) => {
    const title = String(req.body?.title || "").trim();
    const description = String(req.body?.description || "").trim();
    if (!title || title.length > 200) throw httpError(422, "Assessment title is required (200 characters max).");
    if (!description || description.length > 10000) throw httpError(422, "Assessment description is required.");
    const now = Math.floor(Date.now() / 1000);
    const id = crypto.randomUUID();
    const db = await getDb();
    const doc = {
      id,
      company_id: req.user.company_id,
      title,
      description,
      status: "draft",
      duration_minutes: 60,
      instructions: description,
      language: "python",
      configuration_json: "{}",
      current_version_id: null,
      created_at: now,
      updated_at: now,
    };
    await db.collection("assessments").insertOne(doc);
    res.status(201).json({ ...doc, _id: undefined });
  });

  app.get("/api/company/questions", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).sort({ updated_at: -1 }).toArray();
    const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const assessmentIds = assessments.map((a) => a.id);
    const questions = assessmentIds.length
      ? await db.collection("coding_questions").find({ assessment_id: { $in: assessmentIds } }).sort({ position: 1 }).toArray()
      : [];
    const enriched = await Promise.all(questions.map(async (q) => {
      const [sampleCases, hiddenCases] = await Promise.all([
        db.collection("coding_test_cases").countDocuments({ question_id: q.id, visibility: "sample" }),
        db.collection("coding_test_cases").countDocuments({ question_id: q.id, visibility: "hidden" }),
      ]);
      const assessment = assessmentMap.get(q.assessment_id);
      return {
        id: q.id,
        title: q.title,
        statement: q.statement,
        marks: q.marks,
        assessment_id: q.assessment_id,
        assessment_title: assessment?.title || "",
        language: assessment?.language || "python",
        assessment_status: assessment?.status || "draft",
        sample_cases: sampleCases,
        hidden_cases: hiddenCases,
      };
    }));
    res.json(enriched);
  });

  app.get("/api/company/candidates", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).toArray();
    const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const assessmentIds = assessments.map((a) => a.id);
    const assignments = assessmentIds.length
      ? await db.collection("assignments").find({ assessment_id: { $in: assessmentIds } }).sort({ created_at: -1 }).toArray()
      : [];
    const enriched = await Promise.all(assignments.map(async (a) => {
      const cand = await db.collection("users").findOne({ email: a.candidate_email });
      return {
        assignment_id: a.id,
        candidate_email: a.candidate_email,
        candidate_name: cand?.name || a.candidate_email,
        status: a.status,
        score: a.score,
        created_at: a.created_at,
        submitted_at: a.submitted_at,
        assessment_id: a.assessment_id,
        assessment_title: assessmentMap.get(a.assessment_id)?.title || "",
      };
    }));
    res.json(enriched);
  });

  app.get("/api/company/interviews", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).toArray();
    const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const assessmentIds = assessments.map((a) => a.id);
    const assignments = assessmentIds.length
      ? await db.collection("assignments").find({ assessment_id: { $in: assessmentIds } }).toArray()
      : [];
    const assignmentMap = new Map(assignments.map((a) => [a.id, a]));
    const assignmentIds = assignments.map((a) => a.id);
    const sessions = assignmentIds.length
      ? await db.collection("interview_sessions").find({ assignment_id: { $in: assignmentIds } }).sort({ created_at: -1 }).toArray()
      : [];
    const enriched = await Promise.all(sessions.map(async (s) => {
      const cand = await db.collection("users").findOne({ email: s.candidate_email });
      const assign = assignmentMap.get(s.assignment_id);
      const assess = assign ? assessmentMap.get(assign.assessment_id) : null;
      return {
        id: s.id,
        candidate_email: s.candidate_email,
        candidate_name: cand?.name || s.candidate_email,
        interview_type: s.interview_type,
        job_role: s.job_role,
        status: s.status,
        tab_warning_count: s.tab_warning_count,
        started_at: s.started_at,
        completed_at: s.completed_at,
        assessment_title: assess?.title || "",
      };
    }));
    res.json(enriched);
  });

  app.get("/api/company/reports", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).toArray();
    const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
    const assessmentIds = assessments.map((a) => a.id);
    const assignments = assessmentIds.length
      ? await db.collection("assignments").find({ assessment_id: { $in: assessmentIds }, status: "submitted" }).sort({ submitted_at: -1 }).toArray()
      : [];
    const enriched = await Promise.all(assignments.map(async (a) => {
      const cand = await db.collection("users").findOne({ email: a.candidate_email });
      return {
        id: a.id,
        candidate_email: a.candidate_email,
        candidate_name: cand?.name || a.candidate_email,
        score: a.score,
        submitted_at: a.submitted_at,
        assessment_id: a.assessment_id,
        assessment_title: assessmentMap.get(a.assessment_id)?.title || "",
      };
    }));
    res.json(enriched);
  });

  app.get("/api/company/analytics", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const assessments = await db.collection("assessments").find({ company_id: req.user.company_id }).toArray();
    const assessmentIds = assessments.map((a) => a.id);
    const assignments = assessmentIds.length
      ? await db.collection("assignments").find({ assessment_id: { $in: assessmentIds } }).toArray()
      : [];
    const submittedRows = assignments.filter((a) => a.status === "submitted");
    const scored = submittedRows.filter((r) => Number.isFinite(Number(r.score)));
    const avgScore = scored.length
      ? Number((scored.reduce((s, r) => s + Number(r.score), 0) / scored.length).toFixed(1))
      : null;
    const assignmentIds = assignments.map((a) => a.id);
    const proctoringCount = assignmentIds.length
      ? await db.collection("proctoring_events").countDocuments({ assignment_id: { $in: assignmentIds }, contributes_warning: 1 })
      : 0;
    res.json({
      total_assigned: assignments.length,
      submitted_count: submittedRows.length,
      completion_rate: assignments.length ? Math.round((submittedRows.length / assignments.length) * 100) : 0,
      average_score: avgScore,
      proctoring_warnings: proctoringCount,
    });
  });

  app.get("/api/company/profile", requireApprovedCompany, async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.user.company_id });
    if (!company) throw httpError(404, "Company profile not found.");
    res.json({
      company: { ...company, _id: undefined },
      user: sanitizePublicUser(await getUserRecordByEmail(req.user.email, db)),
    });
  });

  app.put("/api/company/profile", requireApprovedCompany, async (req, res) => {
    if (req.body?.role !== undefined || req.body?.verification_status !== undefined || req.body?.account_status !== undefined) {
      throw httpError(403, "Role, account status, and verification status cannot be modified by company users.");
    }
    const name = String(req.body?.company_name ?? req.body?.name ?? "").trim();
    const recruiterName = String(req.body?.recruiter_name ?? "").trim();
    const website = String(req.body?.website ?? "").trim();
    const location = String(req.body?.location ?? "").trim();
    const industry = String(req.body?.industry ?? "").trim();
    const companySize = String(req.body?.company_size ?? "").trim();
    const contactNumber = String(req.body?.contact_number ?? "").trim();
    const description = String(req.body?.description ?? "").trim();
    if (!name || name.length > 120) throw httpError(422, "Company name is required (120 characters max).");

    const now = Math.floor(Date.now() / 1000);
    const db = await getDb();
    const fields = {
      name,
      website: website.slice(0, 255),
      location: location.slice(0, 160),
      industry: industry.slice(0, 120),
      company_size: companySize.slice(0, 64),
      contact_number: contactNumber.slice(0, 64),
      description: description.slice(0, 4000),
      updated_at: now,
    };
    if (recruiterName) fields.recruiter_name = recruiterName;
    await db.collection("companies").updateOne({ id: req.user.company_id }, { $set: fields });
    if (recruiterName) {
      await db.collection("users").updateOne(
        { email: req.user.email, role: "company" },
        { $set: { name: recruiterName.slice(0, 120), updated_at: now } },
      );
    }
    const updated = await db.collection("companies").findOne({ id: req.user.company_id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.put("/api/company/settings", requireApprovedCompany, async (req, res) => {
    const theme = ["light", "dark", "system"].includes(req.body?.theme) ? req.body.theme : "system";
    const prefs = { theme, email_notifications: req.body?.email_notifications !== false };
    const db = await getDb();
    await db.collection("users").updateOne(
      { email: req.user.email, role: "company" },
      { $set: { preferences_json: JSON.stringify(prefs), updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({ preferences: prefs });
  });
}
