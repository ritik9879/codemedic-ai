import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

const MAX_OUTPUT = 120_000;
const MAX_FILE_BYTES = 100_000;

export type RuntimeLanguage = "python" | "javascript" | "typescript" | "java" | "cpp";
export type SourceFile = { path: string; content: string; language?: string };
export type ExecutionResult = { stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; durationMs: number; unsupported?: boolean };

const runtimeMap: Record<RuntimeLanguage, { command: string; args: (entry: string, dir: string) => string[] }> = {
  python: { command: "python3", args: entry => [entry] },
  javascript: { command: "node", args: entry => [entry] },
  typescript: { command: "tsx", args: entry => [entry] },
  java: { command: "sh", args: entry => ["-c", `javac "$1" && java -cp "$2" Main`, "runner", entry, "."] },
  cpp: { command: "sh", args: (entry, dir) => ["-c", `g++ -std=c++20 "$1" -O2 -o "$2/program" && "$2/program"`, "runner", entry, dir] },
};

function safeRelativePath(path: string) {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !/^[\w./-]+$/.test(normalized)) throw new Error("Invalid source file path");
  return normalized;
}

function trimOutput(value: string) {
  return value.length > MAX_OUTPUT ? `${value.slice(0, MAX_OUTPUT)}\n[output truncated]` : value;
}

export async function runProgram(language: RuntimeLanguage, files: SourceFile[], stdin = "", timeoutMs = 4000): Promise<ExecutionResult> {
  const runtime = runtimeMap[language];
  if (!runtime) return { stdout: "", stderr: `Unsupported runtime: ${language}`, exitCode: null, timedOut: false, durationMs: 0, unsupported: true };
  if (!files.length) throw new Error("At least one source file is required");
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-"));
  const started = Date.now();
  try {
    for (const file of files) {
      const relative = safeRelativePath(file.path);
      if (Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES) throw new Error(`File too large: ${relative}`);
      const target = join(workspace, relative);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content, "utf8");
    }
    const entry = join(workspace, safeRelativePath(files[0].path));
    const child = spawn(runtime.command, runtime.args(entry, workspace), { cwd: workspace, env: { PATH: process.env.PATH ?? "", HOME: workspace, CODEMEDIC_NETWORK: "disabled" }, stdio: ["pipe", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const collect = (chunk: Buffer, target: "stdout" | "stderr") => {
      if (target === "stdout") stdout += chunk.toString(); else stderr += chunk.toString();
      if (stdout.length > MAX_OUTPUT || stderr.length > MAX_OUTPUT) { try { process.kill(-child.pid!, "SIGKILL"); } catch { child.kill("SIGKILL"); } }
    };
    child.stdout.on("data", chunk => collect(chunk, "stdout"));
    child.stderr.on("data", chunk => collect(chunk, "stderr"));
    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid!, "SIGKILL"); } catch { child.kill("SIGKILL"); } }, timeoutMs);
    const exitCode = await new Promise<number | null>(resolve => {
      child.once("error", error => { stderr += error.message; resolve(null); });
      child.once("close", code => resolve(code));
    });
    clearTimeout(timer);
    return { stdout: trimOutput(stdout), stderr: trimOutput(stderr), exitCode, timedOut, durationMs: Date.now() - started };
  } finally {
    await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
}
