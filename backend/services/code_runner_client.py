import os
from typing import Any

import httpx


class CodeRunnerUnavailable(Exception):
    pass


class CodeRunnerClient:
    def __init__(self) -> None:
        self.base_url = os.getenv("RUNNER_URL", "").rstrip("/")
        self.api_key = os.getenv("RUNNER_API_KEY", "")

    async def execute(self, code: str, stdin: str, timeout_ms: int = 3000) -> dict[str, Any]:
        if not self.base_url or not self.api_key:
            raise CodeRunnerUnavailable(
                "Code runner is not configured. Start the isolated Docker runner and set RUNNER_URL and RUNNER_API_KEY."
            )
        try:
            async with httpx.AsyncClient(timeout=timeout_ms / 1000 + 15) as client:
                response = await client.post(
                    f"{self.base_url}/execute",
                    headers={"X-Runner-Key": self.api_key},
                    json={"code": code, "stdin": stdin, "timeout_ms": timeout_ms},
                )
        except httpx.RequestError as error:
            raise CodeRunnerUnavailable(
                "Code runner is unreachable. Start the runner service and retry; your saved answers are unchanged."
            ) from error
        if response.status_code == 503:
            detail = response.json().get("detail", "Isolated code runner is unavailable.")
            raise CodeRunnerUnavailable(detail)
        if response.status_code >= 400:
            raise CodeRunnerUnavailable(
                "Code runner returned an unexpected error. Your saved answers are unchanged."
            )
        return response.json()


def normalize_output(value: str) -> str:
    return value.replace("\r\n", "\n").replace("\r", "\n")
