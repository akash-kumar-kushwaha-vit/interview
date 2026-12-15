const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const language = process.argv[2] || "python";
const code = process.argv[3] || "";
const stdin = process.argv[4] || "";
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "intelliview-"));
const sourceNames = {
  python: "solution.py",
  cpp: "solution.cpp",
  java: "Main.java",
};

function run(command, args, input, timeout) {
  return spawnSync(command, args, {
    input,
    encoding: "utf8",
    timeout,
    killSignal: "SIGKILL",
    maxBuffer: 64 * 1024,
  });
}

function finish(result, statusCode = result.status ?? 1) {
  const stdout = String(result.stdout || "").slice(0, 64 * 1024);
  const fallbackError = result.error?.code
    ? `Unable to start process (${result.error.code}).`
    : "";
  const stderr = String(result.stderr || fallbackError)
    .replaceAll(tempDir, "<temporary>")
    .slice(0, 64 * 1024);
  if (result.error?.code === "ETIMEDOUT") {
    process.stderr.write("Execution timed out.");
    process.exitCode = 124;
  } else {
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    process.exitCode = statusCode;
  }
}

try {
  const sourcePath = path.join(tempDir, sourceNames[language] || sourceNames.python);
  fs.writeFileSync(sourcePath, code);

  if (language === "cpp") {
    const workDir = fs.mkdtempSync(path.join("/work", "intelliview-"));
    const binaryPath = path.join(workDir, "solution");
    const compileResult = run(
      "g++",
      ["-std=c++17", "-O2", sourcePath, "-o", binaryPath],
      undefined,
      15000,
    );
    if (compileResult.status !== 0 || compileResult.error) {
      finish(compileResult, 2);
    } else {
      finish(run(binaryPath, [], stdin, 3000));
    }
  } else if (language === "java") {
    const compileResult = run(
      "javac",
      ["-J-Xmx128m", "-J-XX:ActiveProcessorCount=1", "-d", tempDir, sourcePath],
      undefined,
      15000,
    );
    if (compileResult.status !== 0 || compileResult.error) {
      finish(compileResult, 2);
    } else {
      finish(run(
        "java",
        ["-Xmx128m", "-XX:ActiveProcessorCount=1", "-cp", tempDir, "Main"],
        stdin,
        3000,
      ));
    }
  } else {
    finish(run("python3", ["-I", sourcePath], stdin, 3000));
  }
} catch {
  process.stderr.write("The isolated code runner could not prepare this program.");
  process.exitCode = 1;
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
