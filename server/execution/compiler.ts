import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { tmpdir } from "node:os";
import type { LanguageId } from "../../shared/languageCapabilities";
import { RESOURCE_LIMITS } from "../resourceGovernance";

export type CompilerLanguage = LanguageId;
export type CompilerFile = { path: string; content: string };
export type CompilerFailure = { phase: "prepare" | "compile"; message: string; stdout: string; stderr: string; exitCode: number | null; timedOut: boolean };
export type LaunchPlan = { workspace: string; command: string; args: string[]; cleanup: () => Promise<void> };
export type CompileResult = { ok: true; plan: LaunchPlan } | { ok: false; failure: CompilerFailure };

const MAX_FILE_BYTES = 100_000;
const MAX_FILES = 32;
const COMPILE_TIMEOUT_MS = 10_000;
const SANDBOX_MEMORY = String(RESOURCE_LIMITS.memoryBytes);
const SANDBOX_CPU = String(Math.max(1, Math.ceil(RESOURCE_LIMITS.cpuMs / 1000)));
const SANDBOX_FILE_SIZE = String(10 * 1024 * 1024);
const SANDBOX_PROCESSES = String(RESOURCE_LIMITS.processCount);
const NODE_SANDBOX_MEMORY = String(RESOURCE_LIMITS.nodeMemoryBytes);
const JAVA_SANDBOX_MEMORY = String(RESOURCE_LIMITS.javaMemoryBytes);
const NODE_BIN = process.execPath;
const ESBUILD_SCRIPT = join(process.cwd(), "node_modules/esbuild/bin/esbuild");
const PTY_REAPER_SCRIPT = join(process.cwd(), "server", "execution", "pty_reaper.py");

function sandbox(command: string, args: string[], memory = SANDBOX_MEMORY) {
  return { command: "unshare", args: ["--user", "--map-root-user", "--mount", "--pid", "--fork", "--mount-proc", "--net", "prlimit", `--cpu=${SANDBOX_CPU}`, `--as=${memory}`, `--fsize=${SANDBOX_FILE_SIZE}`, `--nproc=${SANDBOX_PROCESSES}`, "--", command, ...args] };
}

function interactiveSandbox(command: string, args: string[], memory = SANDBOX_MEMORY) {
  return sandbox(process.env.PYTHON_BIN ?? "python3", ["-u", PTY_REAPER_SCRIPT, command, ...args], memory);
}

function safePath(path: string) {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(normalized)) throw new Error("Invalid source path");
  return normalized;
}

function runCompiler(command: string, args: string[], cwd: string, memory = SANDBOX_MEMORY) {
  return new Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean }>(resolve => {
    const wrapped = sandbox(command, args, memory);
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

function sourceFilesFor(language: CompilerLanguage, files: CompilerFile[], workspace: string) {
  const extensions = language === "python" ? /\.py$/ : language === "c" ? /\.c$/ : language === "cpp" ? /\.(cc|cpp|cxx)$/ : language === "javascript" ? /\.(js|mjs|cjs)$/ : language === "typescript" ? /\.(ts|tsx)$/ : /\.java$/;
  return files.filter(file => extensions.test(file.path)).map(file => join(workspace, safePath(file.path)));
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
    if (language === "python") {
      const launch = interactiveSandbox("python3", ["-u", paths.find(path => /\.py$/.test(path)) ?? paths[0]]);
      return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
    }
    if (language === "javascript") {
      const entry = paths.find(path => /\.(js|mjs|cjs)$/.test(path));
      if (!entry) throw new Error("No JavaScript source file was provided");
      const launch = interactiveSandbox(NODE_BIN, ["--max-old-space-size=256", entry], NODE_SANDBOX_MEMORY);
      return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
    }
    if (language === "java") {
      const sourcePaths = sourceFilesFor(language, files, workspace);
      if (!sourcePaths.length) throw new Error("No Java source file was provided");
      const outputDir = join(workspace, ".codemedic-java-classes");
      await mkdir(outputDir, { recursive: true });
      const compile = await runCompiler("javac", ["-J-Xms8m", "-J-Xmx32m", "-J-Xss256k", "-J-XX:MaxMetaspaceSize=16m", "-J-XX:CompressedClassSpaceSize=8m", "-J-XX:ReservedCodeCacheSize=8m", "-J-XX:+UseSerialGC", "-J-XX:ActiveProcessorCount=1", "-J-XX:CICompilerCount=2", "-encoding", "UTF-8", "-d", outputDir, ...sourcePaths], workspace, JAVA_SANDBOX_MEMORY);
      if (compile.exitCode !== 0 || compile.timedOut) {
        await cleanup();
        return { ok: false, failure: { phase: "compile", message: compile.timedOut ? "Java compilation timed out" : "Java compilation failed", ...compile } };
      }
      const entry = sourcePaths.find(path => /\.java$/.test(path)) ?? sourcePaths[0];
      const className = entry.split("/").pop()?.replace(/\.java$/, "") ?? "Main";
      const launch = interactiveSandbox("java", ["-Xms8m", "-Xmx96m", "-Xss256k", "-XX:MaxMetaspaceSize=32m", "-XX:CompressedClassSpaceSize=8m", "-XX:ReservedCodeCacheSize=16m", "-XX:+UseSerialGC", "-XX:ActiveProcessorCount=1", "-XX:CICompilerCount=2", "-cp", outputDir, className], JAVA_SANDBOX_MEMORY);
      return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
    }
    if (language === "typescript") {
      const sourcePaths = sourceFilesFor(language, files, workspace);
      if (!sourcePaths.length) throw new Error("No TypeScript source file was provided");
      const outputDir = join(workspace, ".codemedic-ts-output");
      await mkdir(outputDir, { recursive: true });
      const compile = await runCompiler(NODE_BIN, ["--max-old-space-size=256", ESBUILD_SCRIPT, "--platform=node", "--format=cjs", "--target=node22", `--outdir=${outputDir}`, ...sourcePaths], workspace, NODE_SANDBOX_MEMORY);
      if (compile.exitCode !== 0 || compile.timedOut) {
        await cleanup();
        return { ok: false, failure: { phase: "compile", message: compile.timedOut ? "TypeScript compilation timed out" : "TypeScript compilation failed", ...compile } };
      }
      const entry = sourcePaths.find(path => /\.(ts|tsx)$/.test(path));
      if (!entry) throw new Error("No TypeScript entrypoint was provided");
      const outputEntry = join(outputDir, relative(workspace, entry).replace(/\.(tsx?|mts|cts)$/, ".js"));
      const launch = interactiveSandbox(NODE_BIN, ["--max-old-space-size=256", outputEntry], NODE_SANDBOX_MEMORY);
      return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
    }
    const sourcePaths = sourceFilesFor(language, files, workspace);
    if (!sourcePaths.length) throw new Error(`No ${language} source file was provided`);
    const executable = join(workspace, "codemedic_program");
    const command = language === "c" ? "gcc" : "g++";
    const args = language === "c" ? ["-std=c17", "-O2", ...sourcePaths, "-o", executable] : ["-std=c++20", "-O2", ...sourcePaths, "-o", executable];
    const result = await runCompiler(command, args, workspace);
    if (result.exitCode !== 0 || result.timedOut) {
      await cleanup();
      return { ok: false, failure: { phase: "compile", message: result.timedOut ? "Compilation timed out" : "Compilation failed", ...result } };
    }
    const launch = interactiveSandbox("stdbuf", ["-o0", "-e0", executable]);
    return { ok: true, plan: { workspace, command: launch.command, args: launch.args, cleanup } };
  } catch (error) {
    if (workspace) await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
    return { ok: false, failure: { phase: "prepare", message: error instanceof Error ? error.message : "Unable to prepare source files", stdout: "", stderr: "", exitCode: null, timedOut: false } };
  }
}
