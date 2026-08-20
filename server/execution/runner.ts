import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { compileProject, type CompilerLanguage, type CompilerFile } from "./compiler";
import type { LanguageId } from "../../shared/languageCapabilities";
import { RESOURCE_LIMITS } from "../resourceGovernance";
import { sandboxEnvironment, applySandboxProcessLimits, killSandboxProcessTree } from "./executionPolicy";

export type RuntimeLanguage = LanguageId | "java";
export type SourceFile = CompilerFile & { language?: string };
export type ExecutionResult = { stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; durationMs: number; unsupported?: boolean; inputRequired?: boolean };
export type InteractiveProcess = { child: ChildProcessWithoutNullStreams; cleanup: () => Promise<void> };

const MAX_OUTPUT = 120_000;
export const DEFAULT_INTERACTIVE_TIMEOUT_MS = 30_000;

function killTree(child: ChildProcessWithoutNullStreams) { killSandboxProcessTree(child); }
function applyProcessLimits(pid: number | undefined) { applySandboxProcessLimits(pid); }
function cap(value: string) { return value.length > MAX_OUTPUT ? `${value.slice(0, MAX_OUTPUT)}\n[output truncated]` : value; }

async function execute(command: string, args: string[], cwd: string, stdin: string, timeoutMs: number): Promise<ExecutionResult> {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, env: sandboxEnvironment(cwd), stdio: ["pipe", "pipe", "pipe"], detached: true });
    applyProcessLimits(child.pid);
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const collect = (stream: "stdout" | "stderr", data: Buffer) => { if (stream === "stdout") stdout += data.toString(); else stderr += data.toString(); if (stdout.length > MAX_OUTPUT || stderr.length > MAX_OUTPUT) killTree(child); };
    child.stdout.on("data", data => collect("stdout", data));
    child.stderr.on("data", data => collect("stderr", data));
    child.once("error", error => { stderr += error.message; });
    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    child.once("close", exitCode => {
      clearTimeout(timer);
      const finalStderr = cap(stderr);
      resolve({ stdout: cap(stdout), stderr: finalStderr, exitCode, timedOut, durationMs: Date.now() - started, inputRequired: !stdin && exitCode !== 0 && /EOFError|end of file|NoSuchElement/i.test(finalStderr) });
    });
  });
}

export async function runProgram(language: RuntimeLanguage, files: SourceFile[], stdin = "", timeoutMs = 4_000): Promise<ExecutionResult> {
  if (!["python", "c", "cpp", "javascript", "typescript", "java"].includes(language)) return { stdout: "", stderr: `Runtime ${language} is not part of the capability matrix`, exitCode: null, timedOut: false, durationMs: 0, unsupported: true };
  const compiled = await compileProject(language as CompilerLanguage, files);
  if (!compiled.ok) return { stdout: compiled.failure.stdout, stderr: `${compiled.failure.message}\n${compiled.failure.stderr}`.trim(), exitCode: compiled.failure.exitCode, timedOut: compiled.failure.timedOut, durationMs: 0 };
  try { return await execute(compiled.plan.command, compiled.plan.args, compiled.plan.workspace, stdin, Math.min(timeoutMs, RESOURCE_LIMITS.workflowTimeoutMs)); } finally { await compiled.plan.cleanup(); }
}

export async function startInteractiveProgram(language: RuntimeLanguage, files: SourceFile[], timeoutMs = DEFAULT_INTERACTIVE_TIMEOUT_MS): Promise<InteractiveProcess> {
  if (!["python", "c", "cpp", "javascript", "typescript", "java"].includes(language)) throw new Error(`Runtime ${language} is not part of the capability matrix`);
  const compiled = await compileProject(language as CompilerLanguage, files);
  if (!compiled.ok) throw new Error(`${compiled.failure.message}\n${compiled.failure.stderr}`.trim());
  const child = spawn(compiled.plan.command, compiled.plan.args, { cwd: compiled.plan.workspace, env: sandboxEnvironment(compiled.plan.workspace), stdio: ["pipe", "pipe", "pipe"], detached: true });
  applyProcessLimits(child.pid);
  return { child, cleanup: async () => { if (!child.killed) killTree(child); await compiled.plan.cleanup(); } };
}

export { killTree };
