import crypto from "node:crypto";
import express from "express";
import Docker from "dockerode";

const app = express();
app.use(express.json({ limit: "128kb" }));
const apiKey = process.env.RUNNER_API_KEY || "";
const sandboxImage = process.env.SANDBOX_IMAGE || "intelliview-coding-sandbox:latest";
const supportedLanguages = new Set(["python", "cpp", "java"]);
const docker = new Docker();
let imageReady = false;

function demuxDockerLogs(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { stdout: "", stderr: "" };
  }
  const stdoutChunks = [];
  const stderrChunks = [];
  let offset = 0;

  while (offset + 8 <= buffer.length) {
    const streamType = buffer[offset];
    const zeroPad = buffer[offset + 1] === 0 && buffer[offset + 2] === 0 && buffer[offset + 3] === 0;
    const frameLength = buffer.readUInt32BE(offset + 4);
    if (!zeroPad || (streamType !== 1 && streamType !== 2 && streamType !== 0) || offset + 8 + frameLength > buffer.length) {
      return { stdout: buffer.toString("utf8"), stderr: "" };
    }
    const chunk = buffer.subarray(offset + 8, offset + 8 + frameLength);
    if (streamType === 1) stdoutChunks.push(chunk);
    else if (streamType === 2) stderrChunks.push(chunk);
    offset += 8 + frameLength;
  }

  return {
    stdout: Buffer.concat(stdoutChunks).toString("utf8"),
    stderr: Buffer.concat(stderrChunks).toString("utf8"),
  };
}

function classifyFailure(statusCode, stderrText) {
  if (statusCode === 124) return "timeout";
  if (statusCode === 2) return "compilation_error";
  if (/\b(SyntaxError|IndentationError|TabError)\b/.test(stderrText)) return "syntax_error";
  if (stderrText.includes("Output limit")) return "output_limit";
  return "runtime_error";
}

async function ensureImage() {
  if (!apiKey) return;
  try {
    await docker.getImage(sandboxImage).inspect();
    imageReady = true;
  } catch {
    const buildStream = await docker.buildImage({
      context: process.env.SANDBOX_CONTEXT || "/app/sandbox",
      src: ["Dockerfile", "entrypoint.js"],
    }, { t: sandboxImage });
    await new Promise((resolve, reject) => {
      docker.modem.followProgress(buildStream, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    imageReady = true;
  }
}

app.get("/health", (req, res) => res.json({
  status: imageReady ? "ready" : "unavailable",
  languages: [...supportedLanguages],
}));

app.post("/execute", async (req, res) => {
  const runnerKey = req.headers["x-api-key"] || req.headers["x-runner-key"];
  if (!apiKey || !runnerKey || !crypto.timingSafeEqual(Buffer.from(String(runnerKey)), Buffer.from(apiKey))) {
    return res.status(401).json({ detail: "Runner authentication failed." });
  }
  if (!imageReady) return res.status(503).json({ detail: "Runner is not initialized. Configure RUNNER_API_KEY and start Docker Desktop." });
  const language = String(req.body.language || "python").toLowerCase();
  if (!supportedLanguages.has(language)) {
    return res.status(422).json({ detail: "Supported execution languages are Python, C++, and Java." });
  }
  const code = String(req.body.code || "");
  const stdin = String(req.body.stdin || "");
  if (Buffer.byteLength(code) > 32000) return res.status(413).json({ detail: "Code exceeds the 32 KiB limit." });
  if (Buffer.byteLength(stdin) > 64000) return res.status(413).json({ detail: "Input exceeds the 64 KiB limit." });

  let container;
  const started = process.hrtime.bigint();
  try {
    container = await docker.createContainer({
      Image: sandboxImage,
      AttachStdout: true,
      AttachStderr: true,
      OpenStdin: true,
      Tty: false,
      Cmd: [language, code, stdin],
      HostConfig: {
        NetworkMode: "none",
        ReadonlyRootfs: true,
        Tmpfs: {
          "/tmp": "rw,noexec,nosuid,nodev,size=32m,mode=1777",
          "/work": "rw,exec,nosuid,nodev,size=32m,mode=1777",
        },
        Memory: 256 * 1024 * 1024,
        NanoCpus: 500000000,
        PidsLimit: 32,
      },
    });
    await container.start();
    const waited = await container.wait({ condition: "not-running" });
    const logs = await container.logs({ stdout: true, stderr: true, timestamps: false });
    const { stdout, stderr } = demuxDockerLogs(logs);
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
    const status = waited.StatusCode === 0 ? "completed" : classifyFailure(waited.StatusCode, stderr);
    return res.json({
      status,
      stdout,
      stderr: waited.StatusCode === 0 ? stderr : (stderr.trim() || "Process exited with a non-zero status."),
      duration_ms: Math.round(elapsed),
    });
  } catch (error) {
    return res.status(500).json({ status: "runner_error", stdout: "", stderr: error.message, duration_ms: 0 });
  } finally {
    if (container) {
      try { await container.remove({ force: true }); } catch {}
    }
  }
});

ensureImage().catch((error) => {
  imageReady = false;
  console.error("Sandbox image initialization failed:", error.message);
});
app.listen(8090, "0.0.0.0", () => console.log("IntelliView code runner listening on port 8090"));
