import asyncio
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from routes import auth, coding_assessments, workspaces
from services import workspace_store
from services.code_runner_client import CodeRunnerUnavailable, normalize_output


async def controlled_code_run(self, code, stdin, timeout_ms=3000):
    if "syntax error" in code:
        return {"status": "syntax_error", "stdout": "", "stderr": "invalid syntax", "duration_ms": 1}
    if "runtime error" in code:
        return {"status": "runtime_error", "stdout": "", "stderr": "ValueError", "duration_ms": 1}
    if "timeout" in code:
        return {"status": "timeout", "stdout": "", "stderr": "", "duration_ms": timeout_ms}
    if "wrong" in code:
        stdout = "wrong\n"
    elif code.strip() == "pass":
        stdout = "private-output\n" if stdin == "private-case\n" else ""
    elif not code.strip():
        stdout = ""
    else:
        stdout = {
            "hidden-input-a\n": "hidden-a\n",
            "hidden-input-b\n": "hidden-b\n",
            "private-case\n": "private-output\n",
        }.get(stdin, "ok\n")
    return {"status": "completed", "stdout": stdout, "stderr": "", "duration_ms": 1}


class CodingAssessmentApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        root = Path(self.temp_dir.name)
        workspace_store.DATA_DIR = root
        workspace_store.DATABASE_PATH = root / "workspaces.sqlite3"
        workspace_store.SECRET_PATH = root / ".workspace_auth_secret"
        auth.USER_DB_DIR = str(root / "users")
        workspace_store.initialize_database()
        self.runner_patch = patch(
            "services.code_runner_client.CodeRunnerClient.execute",
            new=controlled_code_run,
        )
        self.runner_patch.start()
        self.app = FastAPI()
        self.app.include_router(auth.router, prefix="/api/auth")
        self.app.include_router(workspaces.router, prefix="/api/workspaces")
        self.app.include_router(coding_assessments.router, prefix="/api/workspaces")

    def tearDown(self):
        self.runner_patch.stop()
        self.temp_dir.cleanup()

    def run_api(self, operations):
        async def exercise():
            transport = httpx.ASGITransport(app=self.app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                return await operations(client)

        return asyncio.run(exercise())

    async def register(self, client, email, name):
        response = await client.post(
            "/api/auth/register",
            json={"email": email, "name": name, "password": "a-secure-test-password"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["access_token"]

    async def create_assessment(self, client, recruiter_token, title="Coding assessment"):
        headers = {"Authorization": f"Bearer {recruiter_token}"}
        created = await client.post(
            "/api/workspaces/assessments",
            json={"title": title, "description": "Complete the coding questions."},
            headers=headers,
        )
        self.assertEqual(created.status_code, 201, created.text)
        assessment_id = created.json()["id"]
        question_template = {
            "input_format": "Standard input",
            "output_format": "Standard output",
            "constraints": "",
            "starter_code": "",
            "reference_solution": "print('ok')",
            "test_cases": [
                {"visibility": "sample", "input_text": "visible-input\n", "expected_output": "ok\n"},
                {"visibility": "hidden", "input_text": "hidden-input-a\n", "expected_output": "hidden-a\n"},
                {"visibility": "hidden", "input_text": "hidden-input-b\n", "expected_output": "hidden-b\n"},
            ],
        }
        questions = [
            {
                **question_template,
                "position": 0,
                "title": "First question",
                "statement": "Print ok for the first test.",
                "marks": 100,
            },
            {
                **question_template,
                "position": 1,
                "title": "Second question",
                "statement": "Print ok for the second test.",
                "marks": 50,
                "reference_solution": "pass",
                "test_cases": [
                    {"visibility": "sample", "input_text": "", "expected_output": ""},
                    {"visibility": "hidden", "input_text": "private-case\n", "expected_output": "private-output\n"},
                ],
            },
        ]
        builder = await client.put(
            f"/api/workspaces/assessments/{assessment_id}/builder",
            json={
                "title": title,
                "instructions": "Use stdin and stdout.",
                "duration_minutes": 30,
                "language": "python",
                "questions": questions,
            },
            headers=headers,
        )
        self.assertEqual(builder.status_code, 200, builder.text)
        persisted = await client.get(
            f"/api/workspaces/assessments/{assessment_id}/builder",
            headers=headers,
        )
        self.assertEqual(persisted.status_code, 200, persisted.text)
        self.assertEqual(len(persisted.json()["questions"]), 2)
        published = await client.post(
            f"/api/workspaces/assessments/{assessment_id}/publish",
            headers=headers,
        )
        self.assertEqual(published.status_code, 200, published.text)
        return assessment_id

    def test_two_question_attempt_scoring_hidden_case_privacy_and_company_isolation(self):
        async def operations(client):
            recruiter_a = await self.register(client, "a@example.com", "Company A")
            company_a = await client.post(
                "/api/workspaces/companies",
                json={"name": "Company A"},
                headers={"Authorization": f"Bearer {recruiter_a}"},
            )
            self.assertEqual(company_a.status_code, 200)
            assessment_id = await self.create_assessment(client, recruiter_a)

            candidate_token = await self.register(client, "candidate@example.com", "Candidate")
            assigned = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/assignments",
                json={"candidate_email": "candidate@example.com"},
                headers={"Authorization": f"Bearer {recruiter_a}"},
            )
            self.assertEqual(assigned.status_code, 201, assigned.text)
            assignment_id = assigned.json()["id"]
            candidate_headers = {"Authorization": f"Bearer {candidate_token}"}
            before_start = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(before_start.status_code, 409)
            started = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/start",
                headers=candidate_headers,
            )
            self.assertEqual(started.status_code, 200)
            self.assertGreater(started.json()["remaining_seconds"], 0)

            workspace = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(workspace.status_code, 200, workspace.text)
            candidate_payload = json.dumps(workspace.json())
            self.assertNotIn("hidden-input", candidate_payload)
            self.assertNotIn("reference_solution", candidate_payload)
            self.assertNotIn("hidden-a", candidate_payload)
            self.assertNotIn("private-output", candidate_payload)
            questions = workspace.json()["questions"]
            first_id = questions[0]["id"]
            second_id = questions[1]["id"]
            self.assertEqual(len(questions[0]["test_cases"]), 1)
            self.assertEqual(questions[1]["test_cases"][0]["input_text"], "")
            self.assertEqual(questions[1]["test_cases"][0]["expected_output"], "")

            good_run = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/run",
                json={"question_id": first_id, "code": "print('ok')", "mode": "samples"},
                headers=candidate_headers,
            )
            self.assertEqual(good_run.json()["results"][0]["status"], "passed")
            wrong_run = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/run",
                json={"question_id": first_id, "code": "print('wrong')", "mode": "samples"},
                headers=candidate_headers,
            )
            self.assertEqual(wrong_run.json()["results"][0]["status"], "wrong_answer")
            for source, expected in (
                ("syntax error", "syntax_error"),
                ("runtime error", "runtime_error"),
                ("timeout", "timeout"),
            ):
                failed_run = await client.post(
                    f"/api/workspaces/assignments/{assignment_id}/coding/run",
                    json={"question_id": first_id, "code": source, "mode": "samples"},
                    headers=candidate_headers,
                )
                self.assertEqual(failed_run.json()["results"][0]["status"], expected)

            saved = await client.put(
                f"/api/workspaces/assignments/{assignment_id}/coding/answers/{first_id}",
                json={"code": "print('ok')"},
                headers=candidate_headers,
            )
            self.assertEqual(saved.json()["status"], "saved")
            refreshed = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(refreshed.json()["questions"][0]["answer"], "print('ok')")

            submitted = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/submit",
                json={"answers": {first_id: "print('ok')", second_id: "print('wrong')"}},
                headers=candidate_headers,
            )
            self.assertEqual(submitted.status_code, 200, submitted.text)
            self.assertEqual(submitted.json()["total_score"], 66.67)
            retry = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/submit",
                json={"answers": {first_id: "print('wrong')"}},
                headers=candidate_headers,
            )
            self.assertEqual(retry.json()["total_score"], 66.67)
            self.assertEqual(retry.json()["submitted_at"], submitted.json()["submitted_at"])

            candidate_summary = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(candidate_summary.json()["submission"]["total_score"], 66.67)
            self.assertNotIn("question_results", json.dumps(candidate_summary.json()))
            self.assertNotIn("hidden-input", json.dumps(candidate_summary.json()))

            recruiter_headers = {"Authorization": f"Bearer {recruiter_a}"}
            submissions = await client.get("/api/workspaces/submissions", headers=recruiter_headers)
            self.assertEqual(len(submissions.json()), 1)
            detail = await client.get(
                f"/api/workspaces/submissions/{assignment_id}",
                headers=recruiter_headers,
            )
            self.assertEqual(detail.status_code, 200, detail.text)
            self.assertEqual(detail.json()["questions"][0]["passed_hidden"], 2)
            self.assertEqual(detail.json()["questions"][1]["score"], 0)
            self.assertIn("hidden-input-a", json.dumps(detail.json()))

            recruiter_b = await self.register(client, "b@example.com", "Company B")
            await client.post(
                "/api/workspaces/companies",
                json={"name": "Company B"},
                headers={"Authorization": f"Bearer {recruiter_b}"},
            )
            headers_b = {"Authorization": f"Bearer {recruiter_b}"}
            self.assertEqual(
                (await client.get(f"/api/workspaces/assessments/{assessment_id}/builder", headers=headers_b)).status_code,
                404,
            )
            self.assertEqual(
                (await client.get(f"/api/workspaces/submissions/{assignment_id}", headers=headers_b)).status_code,
                404,
            )
            self.assertEqual(
                (await client.get("/api/workspaces/submissions", headers=candidate_headers)).status_code,
                403,
            )
            self.assertEqual(
                (await client.get(f"/api/workspaces/assignments/{assignment_id}/coding", headers={"Authorization": f"Bearer {recruiter_a}"})).status_code,
                403,
            )

        self.run_api(operations)

    def test_runner_outage_preserves_saved_answers_and_does_not_finalize(self):
        async def operations(client):
            recruiter = await self.register(client, "owner@example.com", "Owner")
            await client.post(
                "/api/workspaces/companies",
                json={"name": "Runner Outage Co"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            assessment_id = await self.create_assessment(client, recruiter)
            candidate = await self.register(client, "runner-user@example.com", "Runner User")
            candidate_headers = {"Authorization": f"Bearer {candidate}"}
            assigned = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/assignments",
                json={"candidate_email": "runner-user@example.com"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            assignment_id = assigned.json()["id"]
            await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/start",
                headers=candidate_headers,
            )
            workspace = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            question_id = workspace.json()["questions"][0]["id"]
            code = "print('work is preserved')"

            async def runner_down(self, code, stdin, timeout_ms=3000):
                raise CodeRunnerUnavailable("Runner is unreachable.")

            with patch("services.code_runner_client.CodeRunnerClient.execute", new=runner_down):
                response = await client.post(
                    f"/api/workspaces/assignments/{assignment_id}/coding/submit",
                    json={"answers": {question_id: code}},
                    headers=candidate_headers,
                )
            self.assertEqual(response.status_code, 503)
            self.assertEqual(response.json()["detail"]["status"], "runner_unavailable")
            restored = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(restored.json()["questions"][0]["answer"], code)
            self.assertEqual(restored.json()["status"], "in_progress")
            with workspace_store._connect() as connection:
                status = connection.execute(
                    "SELECT status, score FROM assignments WHERE id = ?",
                    (assignment_id,),
                ).fetchone()
            self.assertEqual(status["status"], "in_progress")
            self.assertIsNone(status["score"])

        self.run_api(operations)

    def test_expired_attempt_grades_only_answers_saved_before_the_deadline(self):
        async def operations(client):
            recruiter = await self.register(client, "timer-owner@example.com", "Timer Owner")
            await client.post(
                "/api/workspaces/companies",
                json={"name": "Timer Co"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            assessment_id = await self.create_assessment(client, recruiter)
            candidate = await self.register(client, "timer-user@example.com", "Timer User")
            candidate_headers = {"Authorization": f"Bearer {candidate}"}
            assigned = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/assignments",
                json={"candidate_email": "timer-user@example.com"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            assignment_id = assigned.json()["id"]
            await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/start",
                headers=candidate_headers,
            )
            workspace = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            question_id = workspace.json()["questions"][0]["id"]
            saved_code = "print('ok')"
            await client.put(
                f"/api/workspaces/assignments/{assignment_id}/coding/answers/{question_id}",
                json={"code": saved_code},
                headers=candidate_headers,
            )
            with workspace_store._connect() as connection:
                connection.execute(
                    "UPDATE assignments SET expires_at = ? WHERE id = ?",
                    (int(time.time()) - 1, assignment_id),
                )
            response = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/submit",
                json={"answers": {question_id: "print('wrong')"}},
                headers=candidate_headers,
            )
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["total_score"], 66.67)
            completed = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(completed.json()["questions"][0]["answer"], saved_code)

        self.run_api(operations)

    def test_publish_requires_a_sample_and_hidden_case(self):
        async def operations(client):
            recruiter = await self.register(client, "draft-owner@example.com", "Owner")
            await client.post(
                "/api/workspaces/companies",
                json={"name": "Validation Co"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            created = await client.post(
                "/api/workspaces/assessments",
                json={"title": "Incomplete", "description": "Not ready"},
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            assessment_id = created.json()["id"]
            builder = await client.put(
                f"/api/workspaces/assessments/{assessment_id}/builder",
                json={
                    "title": "Incomplete",
                    "instructions": "",
                    "duration_minutes": 30,
                    "language": "python",
                    "questions": [
                        {
                            "position": 0,
                            "title": "Question",
                            "statement": "A problem",
                            "reference_solution": "print('ok')",
                            "marks": 10,
                            "test_cases": [
                                {"visibility": "sample", "input_text": "", "expected_output": "ok\n"}
                            ],
                        }
                    ],
                },
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            self.assertEqual(builder.status_code, 200, builder.text)
            response = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/publish",
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            self.assertEqual(response.status_code, 422)
            self.assertIn("hidden", response.text)

            valid_cases_but_bad_reference = {
                "title": "Incomplete",
                "instructions": "",
                "duration_minutes": 30,
                "language": "python",
                "questions": [
                    {
                        "position": 0,
                        "title": "Question",
                        "statement": "A problem",
                        "reference_solution": "print('wrong')",
                        "marks": 10,
                        "test_cases": [
                            {"visibility": "sample", "input_text": "", "expected_output": "ok\n"},
                            {"visibility": "hidden", "input_text": "hidden\n", "expected_output": "ok\n"},
                        ],
                    }
                ],
            }
            updated = await client.put(
                f"/api/workspaces/assessments/{assessment_id}/builder",
                json=valid_cases_but_bad_reference,
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            self.assertEqual(updated.status_code, 200, updated.text)
            mismatch = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/publish",
                headers={"Authorization": f"Bearer {recruiter}"},
            )
            self.assertEqual(mismatch.status_code, 422)
            mismatch_detail = mismatch.json()["detail"]
            self.assertEqual(mismatch_detail["case"], 1)
            self.assertEqual(mismatch_detail["visibility"], "sample")
            self.assertEqual(mismatch_detail["expected_output"], "ok\n")
            self.assertEqual(mismatch_detail["actual_output"], "wrong\n")

        self.run_api(operations)

    def test_output_line_endings_normalize_but_trailing_newlines_remain_significant(self):
        self.assertEqual(normalize_output("one\r\ntwo\r"), "one\ntwo\n")
        self.assertNotEqual(normalize_output("result\n"), normalize_output("result"))


if __name__ == "__main__":
    unittest.main()
