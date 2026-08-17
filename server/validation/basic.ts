import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { transformSync } from "esbuild";
import { runProgram, type RuntimeLanguage, type SourceFile } from "../execution/runner";
import type { LanguageId } from "../../shared/languageCapabilities";

const execFileAsync = promisify(execFile);
const COMMAND_TIMEOUT_MS = 10_000;
type BasicLanguage = LanguageId;
type Status = "PASS" | "FAIL";

export type BasicValidationResult = {
  syntax: { status: Status; report: string; stderr: string };
  execution: { status: Status; stdin: string; stdout: string; stderr: string; returnCode: number | null; durationMs: number; report: string };
  logs: string[];
};

type CommandFailure = Error & { stdout?: string; stderr?: string; code?: number | string; signal?: string };

function commandOutput(error: unknown) {
  const failure = error as CommandFailure;
  return `${failure.stderr ?? ""}${failure.stdout ?? ""}`.trim();
}

async function checkPythonSyntax(files: SourceFile[]) {
  for (const file of files.filter(item => item.path.endsWith(".py"))) {
    try {
      await execFileAsync("python3", ["-c", "import ast,sys; ast.parse(sys.argv[1])", file.content], { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 200_000 });
    } catch (error) {
      return { status: "FAIL" as const, report: "Python ast.parse rejected the source.", stderr: commandOutput(error).slice(0, 2_000) };
    }
  }
  return { status: "PASS" as const, report: "Python ast.parse accepted every Python source file.", stderr: "" };
}

function checkScriptSyntax(language: Exclude<BasicLanguage, "python" | "c" | "cpp">, files: SourceFile[]) {
  const loader = language === "typescript" ? "ts" : "js";
  const sourceFiles = files.filter(item => language === "typescript" ? /\.(ts|tsx)$/.test(item.path) : /\.(js|mjs|cjs)$/.test(item.path));
  if (!sourceFiles.length) return { status: "FAIL" as const, report: `No ${language} source file was supplied.`, stderr: "" };
  try {
    for (const file of sourceFiles) transformSync(file.content, { loader, format: "cjs", target: "node22", sourcefile: file.path });
    return { status: "PASS" as const, report: `${language === "typescript" ? "esbuild" : "JavaScript parser"} accepted every ${language} source file.`, stderr: "" };
  } catch (error) {
    return { status: "FAIL" as const, report: `${language} syntax validation rejected the source.`, stderr: (error instanceof Error ? error.message : "Parser rejected the source.").slice(0, 2_000) };
  }
}

async function checkJavaSyntax(files: SourceFile[]) {
  const sourceFiles = files.filter(item => item.path.endsWith(".java"));
  if (!sourceFiles.length) return { status: "FAIL" as const, report: "No .java source file was supplied.", stderr: "" };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-java-syntax-"));
  try {
    const outputDir = join(workspace, "classes");
    await mkdir(outputDir, { recursive: true });
    const paths: string[] = [];
    for (const file of sourceFiles) {
      const sourcePath = join(workspace, basename(file.path));
      await writeFile(sourcePath, file.content, "utf8");
      paths.push(sourcePath);
    }
    try {
      await execFileAsync("javac", ["-proc:none", "-encoding", "UTF-8", "-d", outputDir, ...paths], { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 200_000 });
    } catch (error) {
      return { status: "FAIL" as const, report: "javac rejected the Java source.", stderr: commandOutput(error).slice(0, 2_000) };
    }
    return { status: "PASS" as const, report: "javac accepted every Java source file.", stderr: "" };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

async function checkClangSyntax(language: Exclude<BasicLanguage, "python" | "javascript" | "typescript" | "java">, files: SourceFile[]) {
  const compiler = language === "cpp" ? "clang++" : "clang";
  const extension = language === "cpp" ? ".cpp" : ".c";
  const sourceFiles = files.filter(item => item.path.endsWith(extension));
  if (!sourceFiles.length) return { status: "FAIL" as const, report: `No ${extension} source file was supplied.`, stderr: "" };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-basic-syntax-"));
  try {
    for (const file of sourceFiles) {
      const sourcePath = join(workspace, basename(file.path));
      await writeFile(sourcePath, file.content, "utf8");
      try {
        await execFileAsync(compiler, ["-fsyntax-only", sourcePath], { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 200_000 });
      } catch (error) {
        return { status: "FAIL" as const, report: `${compiler} rejected ${file.path}.`, stderr: commandOutput(error).slice(0, 2_000) };
      }
    }
    return { status: "PASS" as const, report: `${compiler} accepted every ${extension} source file.`, stderr: "" };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

export async function validateBasic(language: BasicLanguage, files: SourceFile[], stdin: string): Promise<BasicValidationResult> {
  const logs: string[] = [];
  const syntax = language === "python" ? await checkPythonSyntax(files) : language === "javascript" || language === "typescript" ? checkScriptSyntax(language, files) : language === "java" ? await checkJavaSyntax(files) : await checkClangSyntax(language, files);
  logs.push(`Syntax ${syntax.status}: ${syntax.report}`);
  if (syntax.status === "FAIL") {
    const stderr = `Syntax validation failed${syntax.stderr ? `\n${syntax.stderr}` : ""}`;
    logs.push("Execution skipped because syntax validation failed.");
    return { syntax, execution: { status: "FAIL", stdin, stdout: "", stderr, returnCode: null, durationMs: 0, report: "Execution validation failed because syntax validation failed." }, logs };
  }

  const execution = await runProgram(language as RuntimeLanguage, files, stdin);
  const status: Status = execution.exitCode === 0 && !execution.timedOut ? "PASS" : "FAIL";
  const report = status === "PASS" ? "Program exited successfully with return code 0." : execution.timedOut ? "Execution validation failed because the program timed out." : `Program exited with return code ${execution.exitCode ?? "unavailable"}.`;
  logs.push(`Execution ${status}: ${report}`);
  logs.push(`Captured stdin ${stdin.length} bytes, stdout ${execution.stdout.length} bytes, stderr ${execution.stderr.length} bytes, return code ${execution.exitCode ?? "null"}.`);
  return { syntax, execution: { status, stdin, stdout: execution.stdout, stderr: execution.stderr, returnCode: execution.exitCode, durationMs: execution.durationMs, report }, logs };
}
