import base64
import hmac
import json
import logging
import os
import threading
from typing import Any, Optional

import docker
import requests
from docker.errors import DockerException, ImageNotFound
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("intelliview.runner")

RUNNER_API_KEY = os.getenv("RUNNER_API_KEY", "")
SANDBOX_IMAGE = os.getenv("SANDBOX_IMAGE", "intelliview-python-sandbox:latest")
SANDBOX_CONTEXT = os.getenv("SANDBOX_CONTEXT", "/app/sandbox")
MAX_CODE_BYTES = 32 * 1024
MAX_INPUT_BYTES = 64 * 1024
MAX_TIMEOUT_MS = 5000


class ExecuteRequest(BaseModel):
    code: str = Field(max_length=MAX_CODE_BYTES)
    stdin: str = Field(max_length=MAX_INPUT_BYTES)
    timeout_ms: int = Field(default=3000, ge=100, le=MAX_TIMEOUT_MS)


class SandboxManager:
    def __init__(self) -> None:
        self.client = docker.from_env(timeout=15)
        self.ready = False
        self.execution_slots = threading.BoundedSemaphore(2)

    def ensure_image(self) -> None:
        try:
            try:
                self.client.images.get(SANDBOX_IMAGE)
            except ImageNotFound:
                self.client.images.build(
                    path=SANDBOX_CONTEXT,
                    tag=SANDBOX_IMAGE,
                    rm=True,
                    forcerm=True,
                )
            self.ready = True
        except DockerException as error:
            self.ready = False
            logger.warning("Sandbox image is unavailable: %s", error)
            raise

    def execute(self, code: str, stdin: str, timeout_ms: int) -> dict[str, Any]:
        if not self.execution_slots.acquire(blocking=False):
            raise HTTPException(
                status_code=503,
                detail="Isolated runner is busy. Answers are preserved; retry shortly.",
            )
        try:
            return self._execute_container(code, stdin, timeout_ms)
        finally:
            self.execution_slots.release()

    def _execute_container(
        self, code: str, stdin: str, timeout_ms: int
    ) -> dict[str, Any]:
        if not RUNNER_API_KEY:
            raise HTTPException(status_code=503, detail="RUNNER_API_KEY is not configured.")
        if not self.ready:
            try:
                self.ensure_image()
            except DockerException:
                raise HTTPException(
                    status_code=503,
                    detail="Docker sandbox is unavailable. Start Docker Desktop and the runner service.",
                )

        container: Optional[docker.models.containers.Container] = None
        try:
            container = self.client.containers.create(
                SANDBOX_IMAGE,
                detach=True,
                auto_remove=False,
                tty=True,
                environment={
                    "ASSESSMENT_SOURCE_B64": base64.b64encode(code.encode("utf-8")).decode("ascii"),
                    "ASSESSMENT_STDIN_B64": base64.b64encode(stdin.encode("utf-8")).decode("ascii"),
                    "ASSESSMENT_TIMEOUT_MS": str(timeout_ms),
                },
                network_disabled=True,
                read_only=True,
                tmpfs={"/tmp": "rw,noexec,nosuid,nodev,size=16m"},
                # The wrapper drops the candidate child to uid 65534 before execution.
                user="0:0",
                mem_limit="256m",
                memswap_limit="256m",
                nano_cpus=500_000_000,
                pids_limit=32,
                cap_drop=["ALL"],
                cap_add=["SETGID", "SETUID"],
                security_opt=["no-new-privileges:true"],
            )
            container.start()
            try:
                wait_result = container.wait(timeout=timeout_ms / 1000 + 5)
            except requests.exceptions.Timeout:
                container.kill()
                return {
                    "status": "timeout",
                    "stdout": "",
                    "stderr": "Execution exceeded the runner time limit.",
                    "duration_ms": timeout_ms,
                }
            raw_result = container.logs(stdout=True, stderr=False)
            if wait_result.get("StatusCode") == 137:
                return {
                    "status": "runtime_error",
                    "stdout": "",
                    "stderr": "Execution exceeded a memory or process resource limit.",
                    "duration_ms": timeout_ms,
                }
            if wait_result.get("StatusCode") != 0 or not raw_result:
                raise HTTPException(status_code=502, detail="Sandbox returned an invalid execution result.")
            result = json.loads(raw_result.decode("utf-8").strip().splitlines()[-1])
            if result.get("status") not in {
                "completed",
                "syntax_error",
                "runtime_error",
                "timeout",
                "output_limit",
            }:
                raise HTTPException(status_code=502, detail="Sandbox returned an unknown execution status.")
            return result
        except HTTPException:
            raise
        except (DockerException, ValueError, UnicodeDecodeError, KeyError) as error:
            self.ready = False if isinstance(error, DockerException) else self.ready
            logger.error("Sandbox execution failed: %s", error)
            raise HTTPException(
                status_code=503,
                detail="Isolated Docker runner failed. Answers are preserved; retry after the runner is available.",
            ) from error
        finally:
            if container is not None:
                try:
                    container.remove(force=True)
                except DockerException as error:
                    logger.warning("Could not remove short-lived sandbox: %s", error)


manager: Optional[SandboxManager] = None
app = FastAPI(title="IntelliView Isolated Code Runner")


@app.on_event("startup")
def initialize_runner() -> None:
    global manager
    if not RUNNER_API_KEY:
        logger.error("RUNNER_API_KEY is not configured; execution will remain unavailable.")
        return
    try:
        manager = SandboxManager()
        manager.ensure_image()
    except DockerException:
        manager = None
        logger.warning("Docker is not ready; execution endpoints will return 503.")


@app.get("/health")
def runner_health() -> dict[str, str]:
    return {"status": "ready" if manager and manager.ready else "unavailable", "language": "python"}


@app.post("/execute")
def execute_code(
    request: ExecuteRequest,
    runner_key: Optional[str] = Header(default=None, alias="X-Runner-Key"),
) -> dict[str, Any]:
    if not RUNNER_API_KEY or not runner_key or not hmac.compare_digest(runner_key, RUNNER_API_KEY):
        raise HTTPException(status_code=401, detail="Runner authentication failed.")
    if len(request.code.encode("utf-8")) > MAX_CODE_BYTES:
        raise HTTPException(status_code=413, detail="Code exceeds the 32 KiB limit.")
    if len(request.stdin.encode("utf-8")) > MAX_INPUT_BYTES:
        raise HTTPException(status_code=413, detail="Input exceeds the 64 KiB limit.")
    if manager is None:
        raise HTTPException(
            status_code=503,
            detail="Runner is not initialized. Configure RUNNER_API_KEY and start Docker Desktop.",
        )
    return manager.execute(request.code, request.stdin, request.timeout_ms)
