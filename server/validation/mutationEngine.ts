import { randomUUID } from "node:crypto";
import { runTestSuite, type TestCase, type TestSuiteResult } from "./testEngine";
import type { EvidenceStatus, ValidationEvidenceItem } from "./contracts";
import type { SourceFile, RuntimeLanguage } from "../execution/runner";

export type MutationStatus = "KILLED" | "SURVIVED" | "TIMEOUT" | "COMPILE_ERROR" | "EXECUTION_ERROR" | "NOT_SUPPORTED";
export type MutationOperator = "ARITHMETIC_OPERATOR" | "RELATIONAL_OPERATOR" | "BOOLEAN_OPERATOR" | "CONSTANT_REPLACEMENT";
export type MutationRecord = { mutationId: string; file: string; location: number; operator: MutationOperator; originalCode: string; mutatedCode: string; mutationDescription: string; status: MutationStatus; testsExecuted: string[]; reason?: string };
export type MutationLimits = { maxMutations?: number; perMutationTimeoutMs?: number; totalTimeoutMs?: number; maxOutputBytes?: number; seed?: string };
export type MutationResult = { mutationRunId: string; totalGenerated: number; selected: number; eligible: number; killed: number; survived: number; compileErrors: number; timeouts: number; executionErrors: number; unsupported: number; mutationScore: number | null; duration: number; status: "PASS" | "WEAK" | "NOT_AVAILABLE" | "ERROR"; toolVersion: string; seed: string; selectionStrategy: string; selectedMutationIds: string[]; mutations: MutationRecord[]; details: string };

type Candidate = Omit<MutationRecord, "status" | "testsExecuted" | "reason" | "mutationId"> & { sourceIndex: number; offset: number; replacement: string };
const DEFAULTS = { maxMutations: 50, perMutationTimeoutMs: 4_000, totalTimeoutMs: 120_000, maxOutputBytes: 1_000_000 };

function maskNonCode(source: string): string { return source.replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*$)/gm, match => match[0] === "#" ? " ".repeat(match.length) : " ".repeat(match.length)); }
function lineAt(source: string, offset: number): number { return source.slice(0, offset).split("\n").length; }
function candidate(source: string, sourceIndex: number, file: SourceFile, operator: MutationOperator, originalCode: string, replacement: string, description: string, offset: number): Candidate { return { file: file.path, location: lineAt(source, offset), operator, originalCode, mutatedCode: replacement, mutationDescription: description, sourceIndex, offset, replacement }; }

export function generateMutations(language: RuntimeLanguage, files: SourceFile[]): Candidate[] {
  if (language !== "python") return [];
  const candidates: Candidate[] = [];
  files.forEach((file, sourceIndex) => {
    const source = maskNonCode(file.content);
    const patterns: Array<[RegExp, MutationOperator, string, string]> = [
      [/\+/g, "ARITHMETIC_OPERATOR", "-", "replace addition with subtraction"],
      [/-/g, "ARITHMETIC_OPERATOR", "+", "replace subtraction with addition"],
      [/\*/g, "ARITHMETIC_OPERATOR", "/", "replace multiplication with division"],
      [/>=/g, "RELATIONAL_OPERATOR", ">", "replace greater-than-or-equal with greater-than"],
      [/<==?/g, "RELATIONAL_OPERATOR", "<", "replace less-than-or-equal with less-than"],
      [/==/g, "RELATIONAL_OPERATOR", "!=", "replace equality with inequality"],
      [/!=/g, "RELATIONAL_OPERATOR", "==", "replace inequality with equality"],
      [/\band\b/g, "BOOLEAN_OPERATOR", "or", "replace AND with OR"],
      [/\bor\b/g, "BOOLEAN_OPERATOR", "and", "replace OR with AND"],
      [/\bTrue\b/g, "CONSTANT_REPLACEMENT", "False", "replace True with False"],
      [/\bFalse\b/g, "CONSTANT_REPLACEMENT", "True", "replace False with True"],
      [/\b0\b/g, "CONSTANT_REPLACEMENT", "1", "replace zero with one"],
      [/\b1\b/g, "CONSTANT_REPLACEMENT", "0", "replace one with zero"],
    ];
    for (const [pattern, operator, replacement, description] of patterns) { pattern.lastIndex = 0; let match: RegExpExecArray | null; while ((match = pattern.exec(source))) candidates.push(candidate(file.content, sourceIndex, file, operator, match[0], replacement, description, match.index)); }
  });
  return candidates;
}

function applyMutation(files: SourceFile[], mutation: Candidate): SourceFile[] { return files.map((file, index) => index === mutation.sourceIndex ? { ...file, content: `${file.content.slice(0, mutation.offset)}${mutation.replacement}${file.content.slice(mutation.offset + mutation.originalCode.length)}` } : { ...file }); }
function stableId(mutation: Candidate): string { return `mut_${mutation.operator}_${mutation.file}_${mutation.location}_${mutation.offset}`.replace(/[^a-zA-Z0-9_]/g, "_"); }

export async function runMutationEngine(language: RuntimeLanguage, files: SourceFile[], tests: TestCase[], limits: MutationLimits = {}): Promise<MutationResult> {
  const started = Date.now();
  const config = { ...DEFAULTS, ...limits, maxMutations: Math.max(0, Math.min(limits.maxMutations ?? DEFAULTS.maxMutations, 500)), perMutationTimeoutMs: Math.max(100, Math.min(limits.perMutationTimeoutMs ?? DEFAULTS.perMutationTimeoutMs, 120_000)), totalTimeoutMs: Math.max(100, Math.min(limits.totalTimeoutMs ?? DEFAULTS.totalTimeoutMs, 300_000)) };
  const seed = limits.seed ?? "phase3-deterministic";
  const generated = generateMutations(language, files);
  const selectedCandidates = generated.slice().sort((a, b) => `${a.file}:${a.offset}:${a.operator}`.localeCompare(`${b.file}:${b.offset}:${b.operator}`)).slice(0, config.maxMutations);
  const base = { mutationRunId: `mut_${randomUUID()}`, totalGenerated: generated.length, selected: selectedCandidates.length, eligible: 0, killed: 0, survived: 0, compileErrors: 0, timeouts: 0, executionErrors: 0, unsupported: 0, mutationScore: null, duration: 0, status: "NOT_AVAILABLE" as MutationResult["status"], toolVersion: "python-safe-token-mutations-v1", seed, selectionStrategy: "lexicographic source-location ordering", selectedMutationIds: selectedCandidates.map(stableId), mutations: [] as MutationRecord[], details: "" };
  if (language !== "python") return { ...base, duration: Date.now() - started, details: "MUTATION_NOT_AVAILABLE: safe mutation operators are not configured for this language." };
  if (selectedCandidates.length === 0) return { ...base, duration: Date.now() - started, details: "No supported mutation candidates were generated; mutation score is NOT_AVAILABLE." };
  const results: MutationRecord[] = [];
  for (const mutation of selectedCandidates) {
    if (Date.now() - started >= config.totalTimeoutMs) { results.push({ ...mutation, mutationId: stableId(mutation), status: "TIMEOUT", testsExecuted: tests.map(test => test.testCaseId), reason: "Total mutation-run timeout reached before execution." }); continue; }
    const mutatedTests = tests.map(test => ({ ...test, sourceContext: applyMutation(files, mutation) }));
    try {
      const suite: TestSuiteResult = await Promise.race([runTestSuite(mutatedTests, async test => { const result = await import("../execution/runner").then(module => module.runProgram(test.language, test.sourceContext, test.input, config.perMutationTimeoutMs)); return result; }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error("mutation timeout")), config.perMutationTimeoutMs))]);
      const killed = suite.testResults.some(result => result.status !== "PASS");
      results.push({ ...mutation, mutationId: stableId(mutation), status: killed ? "KILLED" : "SURVIVED", testsExecuted: tests.map(test => test.testCaseId), reason: killed ? "At least one authoritative test failed against the mutated candidate." : "All executed authoritative tests passed against the mutated candidate." });
    } catch (error) { const message = error instanceof Error ? error.message : "mutation execution error"; results.push({ ...mutation, mutationId: stableId(mutation), status: message.includes("timeout") ? "TIMEOUT" : "EXECUTION_ERROR", testsExecuted: tests.map(test => test.testCaseId), reason: message }); }
  }
  const eligible = results.filter(result => ["KILLED", "SURVIVED"].includes(result.status)).length;
  const killed = results.filter(result => result.status === "KILLED").length;
  const survived = results.filter(result => result.status === "SURVIVED").length;
  const compileErrors = results.filter(result => result.status === "COMPILE_ERROR").length;
  const timeouts = results.filter(result => result.status === "TIMEOUT").length;
  const executionErrors = results.filter(result => result.status === "EXECUTION_ERROR").length;
  const mutationScore = eligible ? Math.round((killed / eligible) * 10000) / 100 : null;
  const status = eligible === 0 ? "NOT_AVAILABLE" : executionErrors || timeouts ? "ERROR" : mutationScore === 100 ? "PASS" : "WEAK";
  return { ...base, eligible, killed, survived, compileErrors, timeouts, executionErrors, mutationScore, duration: Date.now() - started, status, mutations: results, details: `${killed} killed, ${survived} survived, ${compileErrors} compile errors, ${timeouts} timeouts, ${executionErrors} execution errors from ${selectedCandidates.length} selected of ${generated.length} generated mutations.` };
}

export function mutationResultToValidationEvidence(result: MutationResult, observedAt = Date.now()): ValidationEvidenceItem {
  const status: EvidenceStatus = result.status === "PASS" ? "PASS" : result.status === "WEAK" ? "FAIL" : result.status === "ERROR" ? "ERROR" : "NOT_AVAILABLE";
  const surviving = result.mutations.filter(mutation => mutation.status === "SURVIVED").map(mutation => ({ mutationId: mutation.mutationId, location: mutation.location, operator: mutation.operator, originalCode: mutation.originalCode, mutatedCode: mutation.mutatedCode, testsExecuted: mutation.testsExecuted, reason: mutation.reason }));
  return { evidenceType: "mutation", status, details: JSON.stringify({ mutationRunId: result.mutationRunId, totalGenerated: result.totalGenerated, selected: result.selected, eligible: result.eligible, killed: result.killed, survived: result.survived, compileErrors: result.compileErrors, timeouts: result.timeouts, executionErrors: result.executionErrors, unsupported: result.unsupported, mutationScore: result.mutationScore, seed: result.seed, selectionStrategy: result.selectionStrategy, selectedMutationIds: result.selectedMutationIds, survivingMutations: surviving, toolVersion: result.toolVersion, details: result.details }), observedAt, reproducibleId: result.mutationRunId };
}
