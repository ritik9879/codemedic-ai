import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import type { RuntimeLanguage, SourceFile } from "../execution/runner";
import type { EvidenceStatus, ValidationEvidenceItem } from "./contracts";

export type CoverageMetric = number | null;
export type CoverageStatus = "PASS" | "LOW" | "NOT_AVAILABLE" | "ERROR";
export type CoverageThresholds = { lineCoverageThreshold?: number; branchCoverageThreshold?: number; functionCoverageThreshold?: number; statementCoverageThreshold?: number };
export type CoverageResult = {
  coverageRunId: string;
  language: RuntimeLanguage;
  lineCoverage: CoverageMetric;
  branchCoverage: CoverageMetric;
  functionCoverage: CoverageMetric;
  statementCoverage: CoverageMetric;
  coveredLines: number[];
  uncoveredLines: number[];
  coveredBranches: number[];
  uncoveredBranches: number[];
  duration: number;
  status: CoverageStatus;
  toolVersion: string;
  details: string;
  thresholdResults: Record<string, "PASS" | "LOW" | "NOT_CONFIGURED" | "NOT_AVAILABLE">;
};

const MAX_RUNTIME_MS = 120_000;
const MAX_OUTPUT_BYTES = 1_000_000;
const MAX_SOURCE_FILES = 20;

type CoverageJson = { files?: Record<string, { executed_lines?: number[]; missing_lines?: number[]; summary?: { covered_lines?: number; num_statements?: number; covered_branches?: number; num_branches?: number; covered_functions?: number; num_functions?: number } }> };

function pct(covered: number | undefined, total: number | undefined): number | null {
  if (typeof covered !== "number" || typeof total !== "number") return null;
  return total === 0 ? 100 : Math.round((covered / total) * 10000) / 100;
}

function runLimited(command: string, args: string[], cwd: string, input: string, timeout: number): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise(resolve => {
    const child = execFile(command, args, { cwd, timeout: Math.min(Math.max(timeout, 100), MAX_RUNTIME_MS), maxBuffer: MAX_OUTPUT_BYTES }, (error, stdout, stderr) => {
      const timedOut = Boolean(error && (error as NodeJS.ErrnoException & { killed?: boolean }).killed);
      resolve({ code: error ? typeof (error as NodeJS.ErrnoException & { code?: number }).code === "number" ? (error as NodeJS.ErrnoException & { code: number }).code : null : 0, stdout: stdout.slice(0, MAX_OUTPUT_BYTES), stderr: stderr.slice(0, MAX_OUTPUT_BYTES), timedOut });
    });
    child.stdin?.end(input);
  });
}

export async function runCoverageEngine(language: RuntimeLanguage, files: SourceFile[], stdin = "", thresholds: CoverageThresholds = {}, timeoutMs = 30_000): Promise<CoverageResult> {
  const started = Date.now();
  const base = { coverageRunId: `cov_${randomUUID()}`, language, lineCoverage: null, branchCoverage: null, functionCoverage: null, statementCoverage: null, coveredLines: [], uncoveredLines: [], coveredBranches: [], uncoveredBranches: [], duration: 0, status: "NOT_AVAILABLE" as CoverageStatus, toolVersion: "unavailable", details: "", thresholdResults: {} };
  if (language !== "python") return { ...base, duration: Date.now() - started, details: "COVERAGE_NOT_AVAILABLE: reliable coverage tooling is not configured for this language." };
  if (files.length === 0 || files.length > MAX_SOURCE_FILES) return { ...base, status: "ERROR", duration: Date.now() - started, details: "Coverage requires between one and twenty source files." };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-coverage-phase3-"));
  try {
    for (const file of files) { const target = join(workspace, file.path); await mkdir(dirname(target), { recursive: true }); await writeFile(target, file.content, "utf8"); }
    const entry = files.find(file => file.path.endsWith(".py"))?.path;
    if (!entry) return { ...base, status: "ERROR", duration: Date.now() - started, details: "Coverage requires a Python entrypoint." };
    const version = await runLimited("python3", ["-m", "coverage", "--version"], workspace, "", 5_000);
    if (version.code !== 0) return { ...base, duration: Date.now() - started, details: "COVERAGE_NOT_AVAILABLE: coverage.py is not installed in the execution environment." };
    const execution = await runLimited("python3", ["-m", "coverage", "run", "--branch", "--source=.", entry], workspace, stdin, timeoutMs);
    if (execution.timedOut) return { ...base, status: "ERROR", toolVersion: version.stdout.trim(), duration: Date.now() - started, details: "Coverage execution exceeded its resource limit." };
    if (execution.code !== 0) return { ...base, status: "ERROR", toolVersion: version.stdout.trim(), duration: Date.now() - started, details: `Coverage execution failed: ${(execution.stderr || execution.stdout || "no output").slice(0, 500)}` };
    const json = await runLimited("python3", ["-m", "coverage", "json", "-o", "coverage.json"], workspace, "", 10_000);
    if (json.code !== 0) return { ...base, status: "ERROR", toolVersion: version.stdout.trim(), duration: Date.now() - started, details: `Coverage report generation failed: ${(json.stderr || json.stdout || "no output").slice(0, 500)}` };
    const report = JSON.parse(await readFile(join(workspace, "coverage.json"), "utf8")) as CoverageJson;
    const source = report.files?.[entry] ?? Object.values(report.files ?? {})[0];
    if (!source?.summary) return { ...base, status: "ERROR", toolVersion: version.stdout.trim(), duration: Date.now() - started, details: "coverage.py returned no source summary." };
    const summary = source.summary;
    const lineCoverage = pct(summary.covered_lines, summary.num_statements);
    const branchCoverage = pct(summary.covered_branches, summary.num_branches);
    const functionCoverage = pct(summary.covered_functions, summary.num_functions);
    const statementCoverage = lineCoverage;
    const values = { lineCoverage, branchCoverage, functionCoverage, statementCoverage };
    const thresholdResults: CoverageResult["thresholdResults"] = {};
    let low = false;
    for (const [metric, value] of Object.entries(values)) {
      const threshold = thresholds[`${metric}Threshold` as keyof CoverageThresholds];
      const result = value === null ? "NOT_AVAILABLE" : typeof threshold !== "number" ? "NOT_CONFIGURED" : value >= threshold ? "PASS" : "LOW";
      thresholdResults[metric] = result;
      if (result === "LOW") low = true;
    }
    return { ...base, lineCoverage, branchCoverage, functionCoverage, statementCoverage, coveredLines: source.executed_lines ?? [], uncoveredLines: source.missing_lines ?? [], duration: Date.now() - started, status: low ? "LOW" : "PASS", toolVersion: version.stdout.trim(), details: `coverage.py measured line ${lineCoverage ?? "unavailable"}%, branch ${branchCoverage ?? "unavailable"}%, function ${functionCoverage ?? "unavailable"}%, and statement ${statementCoverage ?? "unavailable"}%.`, thresholdResults };
  } catch (error) {
    return { ...base, status: "ERROR", duration: Date.now() - started, details: `Coverage engine error: ${error instanceof Error ? error.message.slice(0, 500) : "unknown error"}` };
  } finally { await rm(workspace, { recursive: true, force: true }); }
}

export function coverageResultToValidationEvidence(result: CoverageResult, observedAt = Date.now()): ValidationEvidenceItem {
  const status: EvidenceStatus = result.status === "PASS" ? "PASS" : result.status === "LOW" ? "FAIL" : result.status === "ERROR" ? "ERROR" : "NOT_AVAILABLE";
  return { evidenceType: "coverage", status, details: JSON.stringify({ coverageRunId: result.coverageRunId, language: result.language, lineCoverage: result.lineCoverage, branchCoverage: result.branchCoverage, functionCoverage: result.functionCoverage, statementCoverage: result.statementCoverage, coveredLines: result.coveredLines, uncoveredLines: result.uncoveredLines, coveredBranches: result.coveredBranches, uncoveredBranches: result.uncoveredBranches, thresholdResults: result.thresholdResults, toolVersion: result.toolVersion, details: result.details }), observedAt, reproducibleId: result.coverageRunId };
}
