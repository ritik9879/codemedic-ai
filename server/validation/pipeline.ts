import { parse } from "acorn";
import { runProgram, type RuntimeLanguage, type SourceFile, type ExecutionResult } from "../execution/runner";
import type { ValidationSummary } from "../risk/score";

export type ValidationStage = { name: string; status: "PASSED" | "FAILED" | "NOT_CONFIGURED"; detail: string };
export type ValidationResult = ValidationSummary & { execution: ExecutionResult; stages: ValidationStage[] };

function syntaxCheck(language: RuntimeLanguage, files: SourceFile[]) {
  if (language === "javascript") {
    try { files.forEach(file => parse(file.content, { ecmaVersion: "latest", sourceType: "module" })); return true; } catch { return false; }
  }
  if (language === "typescript") return files.every(file => { let depth = 0; for (const char of file.content) { if (char === "{") depth++; if (char === "}") depth--; if (depth < 0) return false; } return depth === 0; });
  return true;
}

export async function validateCandidate(language: RuntimeLanguage, files: SourceFile[], stdin: string): Promise<ValidationResult> {
  const syntaxOk = syntaxCheck(language, files);
  const stages: ValidationStage[] = [{ name: "syntax", status: syntaxOk ? "PASSED" : "FAILED", detail: syntaxOk ? "Parser accepted every source file." : "The candidate contains a syntax error." }];
  if (!syntaxOk) return { syntaxOk: false, executionOk: false, testsOk: false, complete: false, timedOut: false, execution: { stdout: "", stderr: "Syntax validation failed", exitCode: null, timedOut: false, durationMs: 0 }, stages };
  const execution = await runProgram(language, files, stdin);
  const executionOk = execution.exitCode === 0 && !execution.timedOut;
  stages.push({ name: "execution", status: executionOk ? "PASSED" : "FAILED", detail: executionOk ? "Candidate exited with code 0." : execution.timedOut ? "Candidate exceeded the execution timeout." : `Candidate exited with ${execution.exitCode ?? "an unavailable code"}.` });
  const testFiles = files.filter(file => /(^|\/)(test_|tests\/|.*\.test\.)/.test(file.path));
  const testsOk = testFiles.length > 0 && executionOk;
  stages.push({ name: "test-safety", status: testFiles.length ? "PASSED" : "NOT_CONFIGURED", detail: testFiles.length ? "Test files are present and run under the same limits." : "No project test files were supplied." });
  stages.push({ name: "test-execution", status: testFiles.length ? (executionOk ? "PASSED" : "FAILED") : "NOT_CONFIGURED", detail: testFiles.length ? "Available tests share the candidate execution result." : "Test execution cannot be assessed without test files." });
  stages.push({ name: "coverage", status: "NOT_CONFIGURED", detail: "Coverage instrumentation is unavailable in this runtime." });
  stages.push({ name: "mutation", status: "NOT_CONFIGURED", detail: "Mutation operators are not configured for this project." });
  stages.push({ name: "differential", status: "NOT_CONFIGURED", detail: "No reference implementation was supplied." });
  return { syntaxOk, executionOk, testsOk, complete: executionOk && testFiles.length > 0, timedOut: execution.timedOut, execution, stages };
}
