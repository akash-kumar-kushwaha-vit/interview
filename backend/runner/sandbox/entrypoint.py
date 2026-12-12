import base64
import json
import os
import resource
import signal
import subprocess
import sys
import tempfile
import time


OUTPUT_LIMIT = 64 * 1024


def _read_limited(path: str) -> tuple[str, bool]:
    with open(path, "rb") as output_file:
        contents = output_file.read(OUTPUT_LIMIT + 1)
    exceeded = len(contents) > OUTPUT_LIMIT
    return contents[:OUTPUT_LIMIT].decode("utf-8", errors="replace"), exceeded


def _drop_candidate_privileges() -> None:
    resource.setrlimit(resource.RLIMIT_FSIZE, (OUTPUT_LIMIT + 1, OUTPUT_LIMIT + 1))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_NOFILE, (32, 32))
    os.setgroups([])
    os.setgid(65534)
    os.setuid(65534)


def _result(status: str, stdout: str = "", stderr: str = "", elapsed_ms: int = 0) -> None:
    print(
        json.dumps(
            {
                "status": status,
                "stdout": stdout,
                "stderr": stderr,
                "duration_ms": elapsed_ms,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )


def main() -> None:
    code = base64.b64decode(os.environ["ASSESSMENT_SOURCE_B64"], validate=True).decode("utf-8")
    stdin = base64.b64decode(os.environ["ASSESSMENT_STDIN_B64"], validate=True)
    timeout_seconds = int(os.environ["ASSESSMENT_TIMEOUT_MS"]) / 1000
    source_path = "/tmp/solution.py"
    stdout_path = "/tmp/candidate.stdout"
    stderr_path = "/tmp/candidate.stderr"

    try:
        compile(code, source_path, "exec")
    except SyntaxError as error:
        _result("syntax_error", stderr=f"{error.__class__.__name__}: {error.msg} (line {error.lineno})")
        return

    with open(source_path, "w", encoding="utf-8", newline="") as source_file:
        source_file.write(code)
    os.chmod(source_path, 0o444)

    with tempfile.NamedTemporaryFile(dir="/tmp", delete=True) as input_file:
        input_file.write(stdin)
        input_file.flush()
        input_file.seek(0)
        start = time.monotonic()
        with open(stdout_path, "wb") as stdout_file, open(stderr_path, "wb") as stderr_file:
            process = subprocess.Popen(
                [sys.executable, "-I", "-X", "utf8", source_path],
                stdin=input_file,
                stdout=stdout_file,
                stderr=stderr_file,
                env={
                    "PATH": "/usr/local/bin:/usr/bin:/bin",
                    "HOME": "/tmp",
                    "TMPDIR": "/tmp",
                    "PYTHONUTF8": "1",
                    "PYTHONIOENCODING": "utf-8",
                },
                start_new_session=True,
                preexec_fn=_drop_candidate_privileges,
            )
            status = "completed"
            try:
                exit_code = process.wait(timeout=timeout_seconds)
                if exit_code != 0:
                    status = "output_limit" if exit_code == -signal.SIGXFSZ else "runtime_error"
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                status = "timeout"

        elapsed_ms = int((time.monotonic() - start) * 1000)
        stdout, stdout_exceeded = _read_limited(stdout_path)
        stderr, stderr_exceeded = _read_limited(stderr_path)
        if stdout_exceeded or stderr_exceeded:
            status = "output_limit"
        _result(status, stdout, stderr, elapsed_ms)


if __name__ == "__main__":
    main()
