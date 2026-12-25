import crypto from "node:crypto";
import { getDb, stripMongoIds } from "./db.js";
import {
  buildOtpAuthUri,
  createNotification,
  generateTotpSecret,
  httpError,
  passwordHash,
  recordAuditLog,
  requireAdmin,
  verifyPassword,
  verifyTotpToken,
} from "./auth.js";

function resolveDateRange(query = {}) {
  const now = Math.floor(Date.now() / 1000);
  const range = String(query.range || "30d").toLowerCase();
  if (range === "today") {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    return { since: Math.floor(startOfDay.getTime() / 1000), until: now, range: "today" };
  }
  if (range === "7d") return { since: now - 7 * 86400, until: now, range: "7d" };
  if (range === "30d") return { since: now - 30 * 86400, until: now, range: "30d" };
  if (range === "90d") return { since: now - 90 * 86400, until: now, range: "90d" };
  if (range === "custom") {
    const fromSec = query.from ? Math.floor(Date.parse(query.from) / 1000) : 0;
    const toSec = query.to ? Math.floor(Date.parse(query.to) / 1000) + 86399 : now;
    if (Number.isFinite(fromSec) && Number.isFinite(toSec) && fromSec <= toSec) {
      return { since: Math.max(0, fromSec), until: toSec, range: "custom" };
    }
  }
  return { since: now - 30 * 86400, until: now, range: "30d" };
}

async function buildDailySeries(db, collectionName, timestampField, since, until, extraFilter = {}) {
  const spanDays = Math.max(1, Math.min(90, Math.ceil((until - since) / 86400)));
  const buckets = new Map();
  for (let i = spanDays - 1; i >= 0; i -= 1) {
    const d = new Date((until - i * 86400) * 1000);
    buckets.set(d.toISOString().slice(0, 10), 0);
  }
  const rows = await db.collection(collectionName)
    .find({ ...extraFilter, [timestampField]: { $gte: since, $lte: until } }, { projection: { [timestampField]: 1 } })
    .toArray();
  for (const row of rows) {
    const ts = Number(row[timestampField]);
    if (!Number.isFinite(ts)) continue;
    const key = new Date(ts * 1000).toISOString().slice(0, 10);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }
  return Array.from(buckets.entries()).map(([date, count]) => ({ date: date.slice(5), count }));
}

export function registerAdminRoutes(app) {
  app.get("/api/admin/dashboard", requireAdmin, async (req, res) => {
    const { since, until, range } = resolveDateRange(req.query);
    const db = await getDb();

    const [
      totalCandidates,
      totalCompanies,
      approvedCompanies,
      pendingApprovals,
      rejectedCompanies,
      suspendedCompanies,
      suspendedAccounts,
      activeAssessments,
      totalInterviews,
      completedInterviews,
      codingSubmissions,
      proctoringViolations,
      candidateGrowth,
      companyGrowth,
      interviewActivity,
      assessmentCompletions,
      pendingRequests,
      recentCompanies,
      recentActivity,
      securityAlerts,
      unreadNotifications,
    ] = await Promise.all([
      db.collection("users").countDocuments({ role: "candidate" }),
      db.collection("companies").countDocuments({ verification_status: { $ne: "ARCHIVED" } }),
      db.collection("companies").countDocuments({ verification_status: "APPROVED" }),
      db.collection("companies").countDocuments({ verification_status: "PENDING" }),
      db.collection("companies").countDocuments({ verification_status: "REJECTED" }),
      db.collection("companies").countDocuments({ verification_status: "SUSPENDED" }),
      db.collection("users").countDocuments({ account_status: "suspended" }),
      db.collection("assessments").countDocuments({ status: "published" }),
      db.collection("interview_sessions").countDocuments({ created_at: { $gte: since, $lte: until } }),
      db.collection("interview_sessions").countDocuments({ status: "completed", completed_at: { $gte: since, $lte: until } }),
      db.collection("assignments").countDocuments({ status: "submitted", submitted_at: { $gte: since, $lte: until } }),
      db.collection("proctoring_events").countDocuments({ contributes_warning: 1, created_at: { $gte: since, $lte: until } }),
      buildDailySeries(db, "users", "created_at", since, until, { role: "candidate" }),
      buildDailySeries(db, "companies", "created_at", since, until),
      buildDailySeries(db, "interview_sessions", "created_at", since, until),
      buildDailySeries(db, "assignments", "submitted_at", since, until, { status: "submitted" }),
      db.collection("companies").find({ verification_status: "PENDING" }).sort({ created_at: 1 }).limit(8).toArray(),
      db.collection("companies").find().sort({ created_at: -1 }).limit(8).toArray(),
      db.collection("admin_audit_logs").find().sort({ created_at: -1 }).limit(10).toArray(),
      db.collection("proctoring_events").find({ contributes_warning: 1 }).sort({ created_at: -1 }).limit(8).toArray(),
      db.collection("notifications").countDocuments({ user_email: req.user.email, is_read: 0 }),
    ]);

    res.json({
      range,
      since,
      until,
      stats: {
        total_candidates: totalCandidates,
        total_companies: totalCompanies,
        approved_companies: approvedCompanies,
        pending_approvals: pendingApprovals,
        rejected_companies: rejectedCompanies,
        suspended_accounts: suspendedAccounts,
        active_assessments: activeAssessments,
        total_interviews: totalInterviews,
        completed_interviews: completedInterviews,
        coding_submissions: codingSubmissions,
        proctoring_violations: proctoringViolations,
      },
      charts: {
        candidate_growth: candidateGrowth,
        company_growth: companyGrowth,
        interview_activity: interviewActivity,
        assessment_completions: assessmentCompletions,
        approval_distribution: [
          { label: "Approved", count: approvedCompanies, status: "APPROVED" },
          { label: "Pending", count: pendingApprovals, status: "PENDING" },
          { label: "Rejected", count: rejectedCompanies, status: "REJECTED" },
          { label: "Suspended", count: suspendedCompanies, status: "SUSPENDED" },
        ],
      },
      pending_requests: stripMongoIds(pendingRequests),
      recent_companies: stripMongoIds(recentCompanies),
      recent_activity: stripMongoIds(recentActivity),
      security_alerts: stripMongoIds(securityAlerts),
      unread_notifications: unreadNotifications,
    });
  });

  app.get("/api/admin/analytics", requireAdmin, async (req, res) => {
    const { since, until, range } = resolveDateRange(req.query);
    const db = await getDb();
    const [
      candidateCount,
      companyCount,
      totalAssignments,
      submittedDocs,
      violationBreakdown,
      candidateGrowth,
      companyGrowth,
      interviewActivity,
    ] = await Promise.all([
      db.collection("users").countDocuments({ role: "candidate" }),
      db.collection("companies").countDocuments(),
      db.collection("assignments").countDocuments(),
      db.collection("assignments").find({ status: "submitted" }, { projection: { score: 1 } }).toArray(),
      db.collection("proctoring_events").aggregate([
        { $match: { created_at: { $gte: since, $lte: until } } },
        { $group: { _id: "$event_type", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]).toArray(),
      buildDailySeries(db, "users", "created_at", since, until, { role: "candidate" }),
      buildDailySeries(db, "companies", "created_at", since, until),
      buildDailySeries(db, "interview_sessions", "created_at", since, until),
    ]);

    const scored = submittedDocs.map((d) => Number(d.score)).filter(Number.isFinite);
    const avgScore = scored.length ? Number((scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1)) : null;

    res.json({
      range,
      summary: {
        candidate_count: candidateCount,
        company_count: companyCount,
        completion_rate: totalAssignments ? Math.round((submittedDocs.length / totalAssignments) * 100) : 0,
        average_assignment_score: avgScore,
      },
      violation_breakdown: violationBreakdown.map((v) => ({ event_type: v._id, count: v.count })),
      candidate_growth: candidateGrowth,
      company_growth: companyGrowth,
      interview_activity: interviewActivity,
    });
  });

  app.get("/api/admin/companies", requireAdmin, async (req, res) => {
    const status = String(req.query.status || "").toUpperCase();
    const search = String(req.query.search || "").trim();
    const db = await getDb();

    const filter = {};
    if (["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "ARCHIVED"].includes(status)) {
      filter.verification_status = status;
    }
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: rx }, { official_email: rx }, { recruiter_name: rx }];
    }

    const companies = await db.collection("companies").find(filter).sort({ created_at: -1 }).toArray();
    const enriched = await Promise.all(companies.map(async (c) => {
      const [owner, totalAssessments, documentCount] = await Promise.all([
        db.collection("users").findOne({ email: c.created_by }, { projection: { account_status: 1 } }),
        db.collection("assessments").countDocuments({ company_id: c.id }),
        db.collection("company_verification_documents").countDocuments({ company_id: c.id }),
      ]);
      return {
        ...c,
        _id: undefined,
        account_status: owner?.account_status || "active",
        total_assessments: totalAssessments,
        document_count: documentCount,
      };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/companies/pending", requireAdmin, async (req, res) => {
    const db = await getDb();
    const companies = await db.collection("companies").find({ verification_status: "PENDING" }).sort({ created_at: 1 }).toArray();
    const enriched = await Promise.all(companies.map(async (c) => {
      const [owner, documents] = await Promise.all([
        db.collection("users").findOne({ email: c.created_by }, { projection: { account_status: 1 } }),
        db.collection("company_verification_documents").find({ company_id: c.id }).toArray(),
      ]);
      return {
        ...c,
        _id: undefined,
        account_status: owner?.account_status || "active",
        documents: stripMongoIds(documents),
      };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/companies/:id", requireAdmin, async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    const [owner, documents, assessments, activity] = await Promise.all([
      db.collection("users").findOne({ email: company.created_by }, { projection: { account_status: 1, last_login_at: 1 } }),
      db.collection("company_verification_documents").find({ company_id: company.id }, { projection: { file_data: 0 } }).sort({ uploaded_at: -1 }).toArray(),
      db.collection("assessments").find({ company_id: company.id }).sort({ updated_at: -1 }).toArray(),
      db.collection("admin_audit_logs").find({ target_type: "company", target_id: company.id }).sort({ created_at: -1 }).limit(30).toArray(),
    ]);
    res.json({
      company: { ...company, _id: undefined, account_status: owner?.account_status || "active", last_login_at: owner?.last_login_at || null },
      documents: stripMongoIds(documents),
      assessments: stripMongoIds(assessments),
      activity: stripMongoIds(activity),
    });
  });

  app.get("/api/admin/companies/:id/documents/:docId", requireAdmin, async (req, res) => {
    const db = await getDb();
    const doc = await db.collection("company_verification_documents").findOne({ id: req.params.docId, company_id: req.params.id });
    if (!doc || !doc.file_data) throw httpError(404, "Verification document not found.");
    const raw = doc.file_data.buffer ? Buffer.from(doc.file_data.buffer) : Buffer.from(doc.file_data);
    res.setHeader("Content-Type", doc.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${doc.original_filename.replace(/"/g, "")}"`);
    return res.send(raw);
  });

  app.patch("/api/admin/companies/:id/approve", requireAdmin, async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    if (company.verification_status === "APPROVED") throw httpError(409, "This company has already been approved.");
    if (company.verification_status === "ARCHIVED") throw httpError(409, "Archived companies cannot be approved.");

    const now = Math.floor(Date.now() / 1000);
    const update = await db.collection("companies").updateOne(
      { id: company.id, verification_status: company.verification_status },
      {
        $set: {
          verification_status: "APPROVED",
          approved_by: req.user.email,
          approved_at: now,
          rejected_by: null,
          rejected_at: null,
          rejection_reason: "",
          suspension_reason: "",
          updated_at: now,
        },
      },
    );
    if (update.modifiedCount !== 1) {
      throw httpError(409, "Company status changed concurrently. Refresh and try again.");
    }
    await db.collection("users").updateMany({ company_id: company.id }, { $set: { account_status: "active", updated_at: now } });
    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_APPROVED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: "APPROVED",
      reason: String(req.body?.reason || "Verified by administrator"),
    });
    await createNotification(db, {
      userEmail: company.created_by,
      title: "Company workspace approved",
      message: `Your company "${company.name}" has been verified and activated.`,
      type: "success",
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.patch("/api/admin/companies/:id/reject", requireAdmin, async (req, res) => {
    const reason = String(req.body?.reason || "").trim();
    if (!reason || reason.length < 5) throw httpError(422, "Provide a rejection reason (at least 5 characters).");
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    if (company.verification_status === "REJECTED") throw httpError(409, "This company application is already rejected.");

    const now = Math.floor(Date.now() / 1000);
    await db.collection("companies").updateOne(
      { id: company.id },
      {
        $set: {
          verification_status: "REJECTED",
          rejected_by: req.user.email,
          rejected_at: now,
          rejection_reason: reason.slice(0, 500),
          updated_at: now,
        },
      },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_REJECTED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: "REJECTED",
      reason,
    });
    await createNotification(db, {
      userEmail: company.created_by,
      title: "Verification update required",
      message: `Your application for "${company.name}" was rejected: ${reason}`,
      type: "error",
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.patch("/api/admin/companies/:id/request-info", requireAdmin, async (req, res) => {
    const note = String(req.body?.reason || req.body?.note || "").trim();
    if (!note || note.length < 5) throw httpError(422, "Enter the additional information requested.");
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");

    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_INFO_REQUESTED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: company.verification_status,
      reason: note,
    });
    await createNotification(db, {
      userEmail: company.created_by,
      title: "Additional verification details requested",
      message: note,
      type: "warning",
    });
    res.json({ status: "sent" });
  });

  app.patch("/api/admin/companies/:id/suspend", requireAdmin, async (req, res) => {
    const reason = String(req.body?.reason || "").trim();
    if (!reason || reason.length < 5) throw httpError(422, "Provide a suspension reason (at least 5 characters).");
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    if (company.verification_status === "SUSPENDED") throw httpError(409, "Company is already suspended.");

    const now = Math.floor(Date.now() / 1000);
    await db.collection("companies").updateOne(
      { id: company.id },
      { $set: { verification_status: "SUSPENDED", suspension_reason: reason.slice(0, 500), updated_at: now } },
    );
    await db.collection("users").updateMany(
      { company_id: company.id },
      { $set: { account_status: "suspended", updated_at: now }, $inc: { session_version: 1 } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_SUSPENDED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: "SUSPENDED",
      reason,
    });
    await createNotification(db, {
      userEmail: company.created_by,
      title: "Company account suspended",
      message: `Your company workspace has been suspended: ${reason}`,
      type: "error",
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.patch("/api/admin/companies/:id/reactivate", requireAdmin, async (req, res) => {
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    if (company.verification_status !== "SUSPENDED" && company.verification_status !== "ARCHIVED") {
      throw httpError(409, "Only suspended or archived companies can be reactivated.");
    }
    const restoredStatus = company.approved_at ? "APPROVED" : "PENDING";
    const now = Math.floor(Date.now() / 1000);
    await db.collection("companies").updateOne(
      { id: company.id },
      { $set: { verification_status: restoredStatus, suspension_reason: "", updated_at: now } },
    );
    await db.collection("users").updateMany(
      { company_id: company.id },
      { $set: { account_status: "active", updated_at: now } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_REACTIVATED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: restoredStatus,
      reason: String(req.body?.reason || "Reactivated by administrator"),
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.patch("/api/admin/companies/:id/archive", requireAdmin, async (req, res) => {
    const reason = String(req.body?.reason || "Archived by administrator").trim();
    const db = await getDb();
    const company = await db.collection("companies").findOne({ id: req.params.id });
    if (!company) throw httpError(404, "Company not found.");
    const now = Math.floor(Date.now() / 1000);
    await db.collection("companies").updateOne({ id: company.id }, { $set: { verification_status: "ARCHIVED", updated_at: now } });
    await db.collection("users").updateMany(
      { company_id: company.id },
      { $set: { account_status: "archived", updated_at: now }, $inc: { session_version: 1 } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "COMPANY_ARCHIVED",
      targetType: "company",
      targetId: company.id,
      previousStatus: company.verification_status,
      newStatus: "ARCHIVED",
      reason,
    });
    const updated = await db.collection("companies").findOne({ id: company.id });
    res.json({ company: { ...updated, _id: undefined } });
  });

  app.get("/api/admin/candidates", requireAdmin, async (req, res) => {
    const status = String(req.query.status || "").toLowerCase();
    const search = String(req.query.search || "").trim();
    const db = await getDb();
    const filter = { role: "candidate" };
    if (["active", "suspended", "archived"].includes(status)) {
      filter.account_status = status;
    }
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: rx }, { email: rx }];
    }
    const candidates = await db.collection("users")
      .find(filter, { projection: { _id: 0, id: 1, name: 1, email: 1, account_status: 1, created_at: 1, last_login_at: 1 } })
      .sort({ created_at: -1 })
      .toArray();
    const enriched = await Promise.all(candidates.map(async (u) => {
      const [interviewsCompleted, assessmentsAttempted] = await Promise.all([
        db.collection("interview_sessions").countDocuments({ candidate_email: u.email, status: "completed" }),
        db.collection("assignments").countDocuments({ candidate_email: u.email }),
      ]);
      return { ...u, interviews_completed: interviewsCompleted, assessments_attempted: assessmentsAttempted };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/candidates/:id", requireAdmin, async (req, res) => {
    const db = await getDb();
    const candidate = await db.collection("users").findOne(
      { role: "candidate", $or: [{ id: req.params.id }, { email: req.params.id.toLowerCase() }] },
      { projection: { _id: 0, id: 1, name: 1, email: 1, role: 1, account_status: 1, created_at: 1, updated_at: 1, last_login_at: 1 } },
    );
    if (!candidate) throw httpError(404, "Candidate not found.");

    const [interviews, assignmentsRaw, incidents] = await Promise.all([
      db.collection("interview_sessions").find({ candidate_email: candidate.email }).sort({ created_at: -1 }).limit(30).toArray(),
      db.collection("assignments").find({ candidate_email: candidate.email }).sort({ created_at: -1 }).toArray(),
      db.collection("proctoring_events").find({ candidate_email: candidate.email }).sort({ created_at: -1 }).limit(30).toArray(),
    ]);

    const assignments = await Promise.all(assignmentsRaw.map(async (a) => {
      const assessment = await db.collection("assessments").findOne({ id: a.assessment_id });
      const company = assessment ? await db.collection("companies").findOne({ id: assessment.company_id }) : null;
      return {
        id: a.id,
        status: a.status,
        score: a.score,
        submitted_at: a.submitted_at,
        assessment_title: assessment?.title || "",
        company_name: company?.name || "",
      };
    }));

    res.json({
      candidate,
      interviews: stripMongoIds(interviews),
      assignments,
      incidents: stripMongoIds(incidents),
    });
  });

  app.patch("/api/admin/candidates/:id/suspend", requireAdmin, async (req, res) => {
    const reason = String(req.body?.reason || "").trim();
    if (!reason || reason.length < 5) throw httpError(422, "Provide a suspension reason (at least 5 characters).");
    const db = await getDb();
    const candidate = await db.collection("users").findOne(
      { role: "candidate", $or: [{ id: req.params.id }, { email: req.params.id.toLowerCase() }] },
    );
    if (!candidate) throw httpError(404, "Candidate not found.");
    if (candidate.account_status === "suspended") throw httpError(409, "Candidate account is already suspended.");

    const now = Math.floor(Date.now() / 1000);
    await db.collection("users").updateOne(
      { email: candidate.email, role: "candidate" },
      { $set: { account_status: "suspended", updated_at: now }, $inc: { session_version: 1 } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "CANDIDATE_SUSPENDED",
      targetType: "candidate",
      targetId: candidate.id,
      previousStatus: candidate.account_status,
      newStatus: "suspended",
      reason,
    });
    const updated = await db.collection("users").findOne(
      { email: candidate.email },
      { projection: { _id: 0, id: 1, name: 1, email: 1, role: 1, account_status: 1 } },
    );
    res.json({ candidate: updated });
  });

  app.patch("/api/admin/candidates/:id/reactivate", requireAdmin, async (req, res) => {
    const db = await getDb();
    const candidate = await db.collection("users").findOne(
      { role: "candidate", $or: [{ id: req.params.id }, { email: req.params.id.toLowerCase() }] },
    );
    if (!candidate) throw httpError(404, "Candidate not found.");
    const now = Math.floor(Date.now() / 1000);
    await db.collection("users").updateOne(
      { email: candidate.email, role: "candidate" },
      { $set: { account_status: "active", updated_at: now } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "CANDIDATE_REACTIVATED",
      targetType: "candidate",
      targetId: candidate.id,
      previousStatus: candidate.account_status,
      newStatus: "active",
      reason: String(req.body?.reason || "Reactivated by administrator"),
    });
    const updated = await db.collection("users").findOne(
      { email: candidate.email },
      { projection: { _id: 0, id: 1, name: 1, email: 1, role: 1, account_status: 1 } },
    );
    res.json({ candidate: updated });
  });

  app.patch("/api/admin/candidates/:id/archive", requireAdmin, async (req, res) => {
    const db = await getDb();
    const candidate = await db.collection("users").findOne(
      { role: "candidate", $or: [{ id: req.params.id }, { email: req.params.id.toLowerCase() }] },
    );
    if (!candidate) throw httpError(404, "Candidate not found.");
    const now = Math.floor(Date.now() / 1000);
    await db.collection("users").updateOne(
      { email: candidate.email, role: "candidate" },
      { $set: { account_status: "archived", updated_at: now }, $inc: { session_version: 1 } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "CANDIDATE_ARCHIVED",
      targetType: "candidate",
      targetId: candidate.id,
      previousStatus: candidate.account_status,
      newStatus: "archived",
      reason: String(req.body?.reason || "Archived by administrator"),
    });
    const updated = await db.collection("users").findOne(
      { email: candidate.email },
      { projection: { _id: 0, id: 1, name: 1, email: 1, role: 1, account_status: 1 } },
    );
    res.json({ candidate: updated });
  });

  app.get("/api/admin/assessments", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("assessments").find().sort({ updated_at: -1 }).toArray();
    const enriched = await Promise.all(rows.map(async (a) => {
      const [comp, questionCount, assignedCount] = await Promise.all([
        db.collection("companies").findOne({ id: a.company_id }),
        db.collection("coding_questions").countDocuments({ assessment_id: a.id }),
        db.collection("assignments").countDocuments({ assessment_id: a.id }),
      ]);
      return {
        id: a.id,
        title: a.title,
        status: a.status,
        duration_minutes: a.duration_minutes,
        language: a.language,
        created_at: a.created_at,
        updated_at: a.updated_at,
        company_name: comp?.name || "",
        company_status: comp?.verification_status || "",
        question_count: questionCount,
        assigned_count: assignedCount,
      };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/interviews", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("interview_sessions")
      .find({}, { projection: { _id: 0, id: 1, candidate_email: 1, interview_type: 1, job_role: 1, status: 1, is_closed_book: 1, tab_warning_count: 1, started_at: 1, completed_at: 1, created_at: 1 } })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    res.json(rows);
  });

  app.get("/api/admin/questions", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("coding_questions").find().limit(150).toArray();
    const enriched = await Promise.all(rows.map(async (q) => {
      const assessment = await db.collection("assessments").findOne({ id: q.assessment_id });
      const company = assessment ? await db.collection("companies").findOne({ id: assessment.company_id }) : null;
      const testCaseCount = await db.collection("coding_test_cases").countDocuments({ question_id: q.id });
      return {
        id: q.id,
        title: q.title,
        marks: q.marks,
        assessment_title: assessment?.title || "",
        company_name: company?.name || "",
        test_case_count: testCaseCount,
      };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/submissions", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("assignments")
      .find({ status: "submitted" })
      .sort({ submitted_at: -1 })
      .limit(100)
      .toArray();
    const enriched = await Promise.all(rows.map(async (a) => {
      const [assessment, candidate] = await Promise.all([
        db.collection("assessments").findOne({ id: a.assessment_id }),
        db.collection("users").findOne({ email: a.candidate_email }),
      ]);
      const company = assessment ? await db.collection("companies").findOne({ id: assessment.company_id }) : null;
      return {
        id: a.id,
        candidate_email: a.candidate_email,
        candidate_name: candidate?.name || a.candidate_email,
        status: a.status,
        score: a.score,
        submitted_at: a.submitted_at,
        assessment_title: assessment?.title || "",
        company_name: company?.name || "",
      };
    }));
    res.json(enriched);
  });

  app.get("/api/admin/reports", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("interview_sessions")
      .find({ status: "completed", report_summary_json: { $ne: null } })
      .sort({ completed_at: -1, created_at: -1 })
      .limit(200)
      .toArray();
    res.json(rows.map((row) => {
      let report = {};
      try { report = JSON.parse(row.report_summary_json || "{}"); } catch { report = {}; }
      return {
        id: row.id,
        candidate_email: row.candidate_email,
        interview_type: row.interview_type || "hr",
        job_role: row.job_role || "Interview",
        status: row.status,
        overall_score: report.overall_score ?? null,
        recommendation: report.recommendation || report.executive_summary?.final_recommendation || "Completed",
        tab_warning_count: Number(row.tab_warning_count || 0),
        completed_at: row.completed_at || row.updated_at || row.created_at,
        created_at: row.created_at,
      };
    }));
  });

  app.patch("/api/admin/assessments/:id/archive", requireAdmin, async (req, res) => {
    const reason = String(req.body?.reason || "").trim();
    if (reason.length < 5) throw httpError(422, "Provide an archival reason (at least 5 characters).");
    const db = await getDb();
    const assessment = await db.collection("assessments").findOne({ id: req.params.id });
    if (!assessment) throw httpError(404, "Assessment not found.");
    if (assessment.status === "archived") throw httpError(409, "Assessment is already archived.");
    const now = Math.floor(Date.now() / 1000);
    await db.collection("assessments").updateOne(
      { id: assessment.id },
      { $set: { status: "archived", archived_reason: reason.slice(0, 500), archived_at: now, archived_by: req.user.email, updated_at: now } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "ASSESSMENT_ARCHIVED",
      targetType: "assessment",
      targetId: assessment.id,
      previousStatus: assessment.status,
      newStatus: "archived",
      reason,
    });
    res.json({ status: "archived", assessment_id: assessment.id });
  });

  app.get("/api/admin/proctoring", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("proctoring_events").find().sort({ created_at: -1 }).limit(150).toArray();
    res.json(stripMongoIds(rows));
  });

  app.get("/api/admin/audit-logs", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("admin_audit_logs").find().sort({ created_at: -1 }).limit(200).toArray();
    res.json(stripMongoIds(rows));
  });

  app.get("/api/admin/notifications", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("notifications")
      .find({ user_email: req.user.email })
      .sort({ created_at: -1 })
      .limit(100)
      .toArray();
    res.json(stripMongoIds(rows));
  });

  app.patch("/api/admin/notifications/:id/read", requireAdmin, async (req, res) => {
    const db = await getDb();
    await db.collection("notifications").updateOne({ id: req.params.id, user_email: req.user.email }, { $set: { is_read: 1 } });
    res.json({ status: "ok" });
  });

  app.get("/api/admin/support", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("support_requests").find().sort({ created_at: -1 }).limit(100).toArray();
    const enriched = await Promise.all(rows.map(async (r) => {
      const comp = r.company_id ? await db.collection("companies").findOne({ id: r.company_id }) : null;
      return { ...r, _id: undefined, company_name: comp?.name || "" };
    }));
    res.json(enriched);
  });

  app.patch("/api/admin/support/:id", requireAdmin, async (req, res) => {
    const status = ["open", "in_review", "resolved"].includes(req.body?.status) ? req.body.status : "resolved";
    const note = String(req.body?.admin_note || "").trim().slice(0, 1000);
    const db = await getDb();
    await db.collection("support_requests").updateOne(
      { id: req.params.id },
      { $set: { status, admin_note: note, updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({ status: "updated" });
  });

  app.get("/api/admin/settings", requireAdmin, async (req, res) => {
    const db = await getDb();
    const rows = await db.collection("platform_settings").find().toArray();
    const settings = {};
    for (const row of rows) {
      if (row.key === "sqlite_imported_v1" || row.key === "jwt_signing_secret") continue;
      try { settings[row.key] = JSON.parse(row.value_json); } catch { settings[row.key] = null; }
    }
    res.json(settings);
  });

  app.put("/api/admin/settings", requireAdmin, async (req, res) => {
    const allowedKeys = ["company_auto_notification", "maintenance_notice", "support_email"];
    const db = await getDb();
    const now = Math.floor(Date.now() / 1000);
    for (const key of allowedKeys) {
      if (req.body?.[key] !== undefined) {
        await db.collection("platform_settings").updateOne(
          { key },
          { $set: { key, value_json: JSON.stringify(req.body[key]), updated_by: req.user.email, updated_at: now } },
          { upsert: true },
        );
      }
    }
    await recordAuditLog(db, {
      admin: req.user,
      action: "PLATFORM_SETTINGS_UPDATED",
      targetType: "platform",
      targetId: "settings",
      reason: "Platform configuration updated",
    });
    res.json({ status: "saved" });
  });

  app.put("/api/admin/profile", requireAdmin, async (req, res) => {
    const name = String(req.body?.name || "").trim();
    if (!name || name.length > 120) throw httpError(422, "Enter a valid name (120 characters max).");
    const db = await getDb();
    await db.collection("users").updateOne(
      { email: req.user.email, role: "admin" },
      { $set: { name, updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({ status: "updated", name });
  });

  app.post("/api/admin/security/change-password", requireAdmin, async (req, res) => {
    const currentPassword = String(req.body?.current_password || "");
    const newPassword = String(req.body?.new_password || "");
    if (newPassword.length < 12) throw httpError(422, "Admin password must be at least 12 characters.");
    const db = await getDb();
    const row = await db.collection("users").findOne({ email: req.user.email, role: "admin" });
    if (!row || !verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
      throw httpError(401, "Current password is incorrect.");
    }
    const next = passwordHash(newPassword);
    await db.collection("users").updateOne(
      { email: req.user.email, role: "admin" },
      {
        $set: { password_salt: next.salt, password_hash: next.hash, updated_at: Math.floor(Date.now() / 1000) },
        $inc: { session_version: 1 },
      },
    );
    res.json({ status: "password_updated" });
  });

  app.post("/api/admin/security/mfa/setup", requireAdmin, async (req, res) => {
    const secret = generateTotpSecret();
    const db = await getDb();
    await db.collection("users").updateOne(
      { email: req.user.email, role: "admin" },
      { $set: { mfa_secret: secret, updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({
      secret,
      otpauth_uri: buildOtpAuthUri(req.user.email, secret),
    });
  });

  app.post("/api/admin/security/mfa/verify", requireAdmin, async (req, res) => {
    const code = String(req.body?.code || "");
    const db = await getDb();
    const row = await db.collection("users").findOne({ email: req.user.email, role: "admin" });
    if (!row?.mfa_secret) throw httpError(409, "Start MFA setup before verifying.");
    if (!verifyTotpToken(row.mfa_secret, code)) throw httpError(422, "Invalid 6-digit verification code.");
    await db.collection("users").updateOne(
      { email: req.user.email, role: "admin" },
      { $set: { mfa_enabled: 1, updated_at: Math.floor(Date.now() / 1000) } },
    );
    await recordAuditLog(db, {
      admin: req.user,
      action: "ADMIN_MFA_ENABLED",
      targetType: "admin",
      targetId: req.user.id || req.user.email,
    });
    res.json({ mfa_enabled: true });
  });

  app.post("/api/admin/security/mfa/disable", requireAdmin, async (req, res) => {
    const code = String(req.body?.code || "");
    const db = await getDb();
    const row = await db.collection("users").findOne({ email: req.user.email, role: "admin" });
    if (!row?.mfa_enabled) return res.json({ mfa_enabled: false });
    if (!verifyTotpToken(row.mfa_secret, code)) throw httpError(422, "Enter your current 6-digit MFA code to disable MFA.");
    await db.collection("users").updateOne(
      { email: req.user.email, role: "admin" },
      { $set: { mfa_enabled: 0, mfa_secret: "", updated_at: Math.floor(Date.now() / 1000) } },
    );
    res.json({ mfa_enabled: false });
  });
}
