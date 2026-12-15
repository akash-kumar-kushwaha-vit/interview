import assert from "node:assert/strict";
import test from "node:test";
import { buildFinalReportPayload, isCompleteFinalReport } from "../src/interviewRoutes.js";

const completeReport = {
  overall_score: 84,
  summary: "Strong technical reasoning.",
  strengths: [],
  weaknesses: [],
  executive_summary: {
    performance: "Strong technical reasoning.",
    strengths: "",
    weaknesses: "",
    final_recommendation: "Hire",
  },
  scores: {
    technical: 84,
    problem_solving: 82,
    communication: 86,
    confidence: 80,
    code_quality: 85,
  },
  rag_evaluation: { covered: [], missing: [], partial: [] },
  improvement_plan: { technical: [], steps: [] },
};

test("final reports preserve generated empty lists and scores", () => {
  assert.equal(isCompleteFinalReport(completeReport), true);

  const report = buildFinalReportPayload({
    interview_type: "technical",
    job_role: "Backend Engineer",
    results_json: "[]",
    is_closed_book: false,
    tab_warning_count: 0,
  }, completeReport);

  assert.equal(report.overall_score, 84);
  assert.equal(report.recommendation, "Hire");
  assert.deepEqual(report.strengths, []);
  assert.deepEqual(report.weaknesses, []);
  assert.deepEqual(report.scores, completeReport.scores);
  assert.deepEqual(report.rag_evaluation.covered, []);
  assert.deepEqual(report.improvement_plan.steps, []);
});

test("missing optional report sections remain explicitly unscored", () => {
  const partialReport = {
    ...completeReport,
    executive_summary: undefined,
    scores: undefined,
    rag_evaluation: undefined,
    improvement_plan: undefined,
  };

  assert.equal(isCompleteFinalReport(partialReport), true);
  const report = buildFinalReportPayload({ results_json: "[]" }, partialReport);
  assert.equal(report.scores.technical, null);
  assert.equal(report.recommendation, "Not provided by the evaluator.");
  assert.deepEqual(report.rag_evaluation.covered, []);
  assert.deepEqual(report.improvement_plan.technical, []);
  assert.deepEqual(report.improvement_plan.steps, []);
});

test("reports without an overall score are rejected", () => {
  const incompleteReport = { ...completeReport, overall_score: null };
  assert.equal(isCompleteFinalReport(incompleteReport), false);
  assert.throws(
    () => buildFinalReportPayload({ results_json: "[]" }, incompleteReport),
    /incomplete/i,
  );
});
