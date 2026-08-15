import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

export type CompilerLanguage = "python" | "c" | "cpp";
export type CompilerFile = { path: string; content: string };
export type CompilerFailure = { phase: "prepare" | "compile"; message: string; stdout: string; stderr: string; exitCode: number | null; timedOut: boolean };
export type LaunchPlan = { workspace: string; command: string; args: string[]; cleanup: () => Promise<void> };
export type CompileResult = { ok: true; plan: LaunchPlan } | { ok: false; failure: CompilerFailure };

const MAX_FILE_BYTES = 100_000;
const MAX_FILES = 32;
const COMPILE_TIMEOUT_MS = 10_000;
const SANDBOX_MEMORY = "536870912";
const SANDBOX_CPU = "5";
const SANDBOX_FILE_SIZE = "10485760";
const SANDBOX_PROCESSES = "64";

function sandbox(command: string, args: string[]) {
  return { command: "unshare", args: ["--user", "--map-root-user", "--mount", "--pid", "--fork", "--mount-proc", "--net", "prlimit", `--cpu=${SANDBOX_CPU}`, `--as=${SANDBOX_MEMORY}`, `--fsize=${SANDBOX_FILE_SIZE}`, `--nproc=${SANDBOX_PROCESSES}`, "--", command, ...args] };
}

function safePath(path: string) {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(normalized)) throw new Error("Invalid source path");
  return normalized;
}

function runCompiler(command: string, args: string[], cwd: string) {
  return new Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }>(resolve => {
    const wrapped = sandbox(command, args);
    const child = spawn(wrapped.command, wrapped.args, { cwd, env: { PATH: process.env.PATH ?? "", HOME: cwd }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const kill = () => { timedOut = true; try { if (child.pid) process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } };
    const timer = setTimeout(kill, COMPILE_TIMEOUT_MS);
    child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    child.once("error", error => { stderr += error.message; });
    child.once("close", exitCode => { clearTimeout(timer); resolve({ stdout, stderr, exitCode, timedOut }); });
  });
}

export async function compileProject(language: CompilerLanguage, files: CompilerFile[]): Promise<CompileResult> {
  let workspace = "";
  try {
    if (!files.length || files.length > MAX_FILES) throw new Error(`Expected between 1 and ${MAX_FILES} source files`);
    workspace = await mkdtemp(join(tmpdir(), "codemedic-phase1-"));
    for (const file of files) {
      const path = safePath(file.path);
      if (Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES) throw new Error(`File too large: ${path}`);
      const target = join(workspace, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content, "utf8");
    }
    const paths = files.map(file => join(workspace, safePath(file.path)));
    const cleanup = () => rm(workspace, { recursive: true, force: true });
    if (language === "python") { const launch = sandbox("python3", ["-u", paths[0]]); return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } }; }
    const sourcePaths = paths.filter(path => language === "c" ? /\.c$/.test(path) : /\.(cc|cpp|cxx)$/.test(path));
    if (!sourcePaths.length) throw new Error(`No ${language} source file was provided`);
    const executable = join(workspace, "codemedic_program");
    const command = language === "c" ? "gcc" : "g++";
    const args = language === "c" ? ["-std=c17", "-O2", ...sourcePaths, "-o", executable] : ["-std=c++20", "-O2", ...sourcePaths, "-o", executable];
    const result = await runCompiler(command, args, workspace);
    if (result.exitCode !== 0 || result.timedOut) {
      await cleanup();
      return { ok: false, failure: { phase: "compile", message: result.timedOut ? "Compilation timed out" : "Compilation failed", ...result } };
    }
    const launch = sandbox("stdbuf", ["-o0", "-e0", executable]);
    return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
  } catch (error) {
    if (workspace) await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
    return { ok: false, failure: { phase: "prepare", message: error instanceof Error ? error.message : "Unable to prepare source files", stdout: "", stderr: "", exitCode: null, timedOut: false } };
  }
}
