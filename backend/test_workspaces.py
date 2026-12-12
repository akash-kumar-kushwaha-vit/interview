import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from routes import auth, workspaces
from services import workspace_store


async def successful_code_run(self, code, stdin, timeout_ms=3000):
    return {"status": "completed", "stdout": "ok\n", "stderr": "", "duration_ms": 1}


class WorkspaceApiTests(unittest.TestCase):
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
            new=successful_code_run,
        )
        self.runner_patch.start()
        self.app = FastAPI()
        self.app.include_router(auth.router, prefix="/api/auth")
        self.app.include_router(workspaces.router, prefix="/api/workspaces")
        from routes import coding_assessments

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

    async def create_company(self, client, token, name):
        response = await client.post(
            "/api/workspaces/companies",
            json={"name": name},
            headers={"Authorization": f"Bearer {token}"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["role"], "recruiter")

    def test_company_draft_persists_and_isolated_between_companies(self):
        async def operations(client):
            company_a = await self.register(client, "a@example.com", "Company A Owner")
            await self.create_company(client, company_a, "Company A")
            create = await client.post(
                "/api/workspaces/assessments",
                json={"title": "Backend role", "description": "Build an API."},
                headers={"Authorization": f"Bearer {company_a}"},
            )
            self.assertEqual(create.status_code, 201, create.text)
            assessment_id = create.json()["id"]
            self.assertEqual(create.json()["status"], "draft")

            company_b = await self.register(client, "b@example.com", "Company B Owner")
            await self.create_company(client, company_b, "Company B")
            headers_b = {"Authorization": f"Bearer {company_b}"}
            self.assertEqual((await client.get("/api/workspaces/assessments", headers=headers_b)).json(), [])
            self.assertEqual(
                (await client.get(f"/api/workspaces/assessments/{assessment_id}", headers=headers_b)).status_code,
                404,
            )
            self.assertEqual(
                (
                    await client.patch(
                        f"/api/workspaces/assessments/{assessment_id}",
                        json={"title": "Stolen draft"},
                        headers=headers_b,
                    )
                ).status_code,
                404,
            )

            password_login = await client.post(
                "/api/auth/login",
                json={"email": "a@example.com", "password": "a-secure-test-password"},
            )
            self.assertEqual(password_login.status_code, 200)
            refreshed_token = password_login.json()["access_token"]
            refreshed = await client.get(
                "/api/workspaces/assessments",
                headers={"Authorization": f"Bearer {refreshed_token}"},
            )
            self.assertEqual(refreshed.status_code, 200)
            self.assertEqual(refreshed.json()[0]["id"], assessment_id)
            self.assertEqual(refreshed.json()[0]["status"], "draft")

        self.run_api(operations)

    def test_candidate_role_and_assignment_identity_are_enforced(self):
        async def operations(client):
            company = await self.register(client, "recruiter@example.com", "Recruiter")
            await self.create_company(client, company, "Hiring Co")
            assessment = await client.post(
                "/api/workspaces/assessments",
                json={"title": "Candidate test", "description": "Answer the questions."},
                headers={"Authorization": f"Bearer {company}"},
            )
            assessment_id = assessment.json()["id"]
            builder = await client.put(
                f"/api/workspaces/assessments/{assessment_id}/builder",
                json={
                    "title": "Candidate test",
                    "instructions": "Answer the questions.",
                    "duration_minutes": 30,
                    "language": "python",
                    "questions": [
                        {
                            "position": 0,
                            "title": "Print a result",
                            "statement": "Print ok.",
                            "input_format": "",
                            "output_format": "",
                            "constraints": "",
                            "starter_code": "",
                            "reference_solution": "print('ok')",
                            "marks": 100,
                            "test_cases": [
                                {"visibility": "sample", "input_text": "", "expected_output": "ok\n"},
                                {"visibility": "hidden", "input_text": "", "expected_output": "ok\n"},
                            ],
                        }
                    ],
                },
                headers={"Authorization": f"Bearer {company}"},
            )
            self.assertEqual(builder.status_code, 200, builder.text)

            candidate = await self.register(client, "candidate@example.com", "Candidate")
            candidate_login = await client.post(
                "/api/auth/login",
                json={"email": "candidate@example.com", "password": "a-secure-test-password"},
            )
            self.assertEqual(candidate_login.status_code, 200)
            candidate = candidate_login.json()["access_token"]
            candidate_headers = {"Authorization": f"Bearer {candidate}"}
            candidate_me = await client.get("/api/auth/me", headers=candidate_headers)
            self.assertEqual(candidate_me.json()["role"], "candidate")
            denied = await client.post(
                "/api/workspaces/assessments",
                json={"title": "Not allowed", "description": "No recruiter access."},
                headers=candidate_headers,
            )
            self.assertEqual(denied.status_code, 403)
            self.assertEqual((await client.get("/api/workspaces/assignments", headers=candidate_headers)).json(), [])

            await client.post(
                f"/api/workspaces/assessments/{assessment_id}/publish",
                headers={"Authorization": f"Bearer {company}"},
            )
            assigned = await client.post(
                f"/api/workspaces/assessments/{assessment_id}/assignments",
                json={"candidate_email": "candidate@example.com"},
                headers={"Authorization": f"Bearer {company}"},
            )
            self.assertEqual(assigned.status_code, 201, assigned.text)
            assignment_id = assigned.json()["id"]
            self.assertEqual(
                (await client.get(f"/api/workspaces/assignments/{assignment_id}", headers=candidate_headers)).status_code,
                200,
            )

            other_candidate = await self.register(client, "other@example.com", "Other Candidate")
            other_headers = {"Authorization": f"Bearer {other_candidate}"}
            self.assertEqual(
                (await client.get(f"/api/workspaces/assignments/{assignment_id}", headers=other_headers)).status_code,
                404,
            )
            self.assertEqual(
                (await client.get("/api/workspaces/assessments", headers=candidate_headers)).status_code,
                403,
            )
            self.assertEqual(
                (
                    await client.patch(
                        f"/api/workspaces/assessments/{assessment_id}",
                        json={"title": "Changed by candidate"},
                        headers=candidate_headers,
                    )
                ).status_code,
                403,
            )
            unauthenticated = await client.post(
                "/api/workspaces/assessments",
                json={"title": "No auth", "description": "Should be denied."},
            )
            self.assertEqual(unauthenticated.status_code, 401)

            started = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/start",
                headers=candidate_headers,
            )
            self.assertEqual(started.json()["status"], "in_progress")
            coding = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            question_id = coding.json()["questions"][0]["id"]
            submitted = await client.post(
                f"/api/workspaces/assignments/{assignment_id}/coding/submit",
                json={"answers": {question_id: "print('ok')"}},
                headers=candidate_headers,
            )
            self.assertEqual(submitted.json()["status"], "submitted")
            submission_view = await client.get(
                f"/api/workspaces/assignments/{assignment_id}/coding",
                headers=candidate_headers,
            )
            self.assertEqual(submission_view.json()["submission"]["total_score"], 100.0)

        self.run_api(operations)

    def test_existing_company_join_requires_invitation(self):
        async def operations(client):
            owner = await self.register(client, "owner@example.com", "Owner")
            await self.create_company(client, owner, "Invitation Co")
            candidate = await self.register(client, "joiner@example.com", "Joiner")
            candidate_headers = {"Authorization": f"Bearer {candidate}"}
            no_invite = await client.post(
                "/api/workspaces/companies/join",
                json={"token": "not-a-valid-invitation"},
                headers=candidate_headers,
            )
            self.assertEqual(no_invite.status_code, 403)

            invitation = await client.post(
                "/api/workspaces/companies/invitations",
                headers={"Authorization": f"Bearer {owner}"},
            )
            self.assertEqual(invitation.status_code, 200)
            joined = await client.post(
                "/api/workspaces/companies/join",
                json={"token": invitation.json()["token"]},
                headers=candidate_headers,
            )
            self.assertEqual(joined.status_code, 200, joined.text)
            self.assertEqual(joined.json()["role"], "recruiter")

        self.run_api(operations)

    def test_existing_profiles_are_imported_without_changing_sessions(self):
        profile_dir = workspace_store.DATA_DIR / "users" / "legacy_account"
        profile_dir.mkdir(parents=True)
        profile = {"email": "legacy@example.com", "name": "Legacy User", "picture": ""}
        (profile_dir / "profile.json").write_text(json.dumps(profile), encoding="utf-8")
        sessions = [{"id": "existing-session", "report": "keep this"}]
        sessions_path = profile_dir / "sessions.json"
        sessions_path.write_text(json.dumps(sessions), encoding="utf-8")

        workspace_store.initialize_database()

        imported = workspace_store.get_user("legacy@example.com")
        self.assertEqual(imported["role"], "candidate")
        self.assertEqual(imported["name"], "Legacy User")
        self.assertEqual(json.loads(sessions_path.read_text(encoding="utf-8")), sessions)


if __name__ == "__main__":
    unittest.main()
