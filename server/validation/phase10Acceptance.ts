import { randomUUID } from "node:crypto";
import type { SourceFile, ExecutionResult } from "../execution/runner";
import { runProgram } from "../execution/runner";
import {
  buildTestCase,
  compareRegression,
  runTestSuiteWithRuntime,
  suiteToValidationEvidence,
  type TestCase,
  type TestResult,
} from "./testEngine";
import { runCoverageEngine, coverageResultToValidationEvidence } from "./coverageEngine";
import { runMutationEngine, mutationResultToValidationEvidence } from "./mutationEngine";
import { analyzeIndependentSecurity, securityResultToValidationEvidence } from "../security/engine";
import { buildValidationDecision, type ValidationDecisionResult } from "./decisionEngine";
import type { ValidationEvidenceItem } from "./contracts";

export type AcceptanceStageStatus = "PASS" | "FAIL" | "NOT_AVAILABLE" | "NOT_CONFIGURED" | "INCONCLUSIVE" | "ERROR";
export type AcceptanceStage = { stage: string; status: AcceptanceStageStatus; details: string; evidenceIds: string[] };
export type RepairProposal = { repairId: string; originalSourceReference: string; repairedSource: SourceFile[]; language: "python"; changedFiles: string[]; changedRegions: number[]; metadata: { kind: "deterministic-fixture"; description: string } };
export type Phase10Scenario = { name: "POSITIVE" | "BAD_REPAIR" | "REGRESSION_REPAIR" | "SECURITY_NEGATIVE"; original: SourceFile[]; repaired: SourceFile[]; proposal: RepairProposal; tests: TestCase[]; result: ValidationDecisionResult; stages: AcceptanceStage[]; originalExecution: ExecutionResult; repairedExecution: ExecutionResult; regressionClassifications: string[] };

const python = (content: string): SourceFile[] => [{ path: "main.py", content, language: "python" }];
const exactTest = (id: string, name: string, sourceContext: SourceFile[], expectedOutput: string, input = ""): TestCase => buildTestCase({ testCaseId: id, name, description: name, language: "python", sourceContext, input, expectedOutput, expectedError: "", assertions: [{ type: "EXACT_OUTPUT", expected: expectedOutput }, { type: "EXIT_CODE", expected: 0 }], timeout: 5_000, testType: "FUNCTIONAL", priority: "CRITICAL", trustLevel: "AUTHORITATIVE_TEST" });

export const PHASE10_FIXTURES = {
  buggy: python('def add(a, b):\n    return a - b\n\nprint(add(2, 3))\n'),
  valid: python('def add(a, b):\n    return a + b\n\nprint(add(2, 3))\n'),
  bad: python('def add(a, b):\n    return a * b\n\nprint(add(2, 3))\n'),
  regressionOriginal: python('import sys\ndef calculate(op, a, b):\n    if op == "add":\n        return a - b\n    return a - b\n\nop, a, b = sys.stdin.read().split()\nprint(calculate(op, int(a), int(b)))\n'),
  regressionRepair: python('import sys\ndef calculate(op, a, b):\n    if op == "add":\n        return a + b\n    return a + b\n\nop, a, b = sys.stdin.read().split()\nprint(calculate(op, int(a), int(b)))\n'),
  securityNegative: python('import os\nos.system("echo isolated-security-fixture")\n'),
} as const;

const positiveTests = [exactTest("phase10-add", "add returns the expected sum", PHASE10_FIXTURES.valid, "5\n")];
const regressionTests = [
  exactTest("phase10-regression-add", "add behavior", PHASE10_FIXTURES.regressionOriginal, "5\n", "add 2 3\n"),
  exactTest("phase10-regression-subtract", "subtract behavior", PHASE10_FIXTURES.regressionOriginal, "3\n", "subtract 5 2\n"),
];

function executionEvidence(execution: ExecutionResult, source: string): ValidationEvidenceItem[] {
  const status = execution.unsupported ? "NOT_AVAILABLE" : execution.timedOut ? "NOT_AVAILABLE" : execution.exitCode === 0 ? "PASS" : "FAIL";
  const compilationStatus = execution.unsupported ? "NOT_AVAILABLE" : execution.stderr.includes("SyntaxError") ? "FAIL" : "PASS";
  return [
    { evidenceType: "compilation", status: compilationStatus, details: `Real Python compiler/interpreter pipeline for ${source}: exitCode=${execution.exitCode ?? "null"}.`, observedAt: Date.now(), reproducibleId: `phase10_compilation_${source}` },
    { evidenceType: "execution", status, details: JSON.stringify({ source, stdout: execution.stdout, stderr: execution.stderr, exitCode: execution.exitCode, timedOut: execution.timedOut, durationMs: execution.durationMs }), observedAt: Date.now(), reproducibleId: `phase10_execution_${source}` },
  ];
}

function regressionEvidence(classifications: string[]): ValidationEvidenceItem {
  const hasDetected = classifications.includes("REGRESSION_DETECTED");
  const hasFix = classifications.includes("FIX_VERIFIED");
  const status = hasDetected ? "FAIL" : hasFix ? "PASS" : "NOT_AVAILABLE";
  return { evidenceType: "regression", status, details: JSON.stringify({ classifications, originalVsRepaired: true }), observedAt: Date.now(), reproducibleId: `phase10_regression_${classifications.join("_")}` };
}

async function evaluateScenario(name: Phase10Scenario["name"], original: SourceFile[], repaired: SourceFile[], tests: TestCase[], description: string): Promise<Phase10Scenario> {
  const originalExecution = await runProgram("python", original, tests[0]?.input ?? "", 5_000);
  const repairedExecution = await runProgram("python", repaired, tests[0]?.input ?? "", 5_000);
  const repairedTests = tests.map(test => ({ ...test, sourceContext: repaired }));
  const originalTests = tests.map(test => ({ ...test, sourceContext: original }));
  const originalSuite = await runTestSuiteWithRuntime(originalTests, 5_000);
  const repairedSuite = await runTestSuiteWithRuntime(repairedTests, 5_000);
  const comparisons: ReturnType<typeof compareRegression>[] = [];
  for (let index = 0; index < originalSuite.testResults.length; index += 1) comparisons.push(compareRegression(originalSuite.testResults[index] as TestResult, repairedSuite.testResults[index] as TestResult));
  const regressionClassifications = comparisons.map(item => item.classification);
  const coverage = await runCoverageEngine("python", repaired, tests[0]?.input ?? "", { lineCoverageThreshold: 50 }, 10_000);
  const mutation = await runMutationEngine("python", repaired, repairedTests, { maxMutations: 10, perMutationTimeoutMs: 5_000, totalTimeoutMs: 30_000, seed: "phase10-deterministic" });
  const security = await analyzeIndependentSecurity(repaired, "python");
  const evidence: ValidationEvidenceItem[] = [
    ...executionEvidence(repairedExecution, "repaired"),
    ...suiteToValidationEvidence(repairedSuite),
    regressionEvidence(regressionClassifications),
    coverageResultToValidationEvidence(coverage),
    mutationResultToValidationEvidence(mutation),
    ...securityResultToValidationEvidence(security),
  ];
  const result = buildValidationDecision({ validationRunId: `phase10_${randomUUID()}`, language: "python", evidence, securityResult: security, timestamp: Date.now() });
  const proposal: RepairProposal = { repairId: `repair_phase10_${randomUUID()}`, originalSourceReference: "phase10-fixture:original", repairedSource: repaired.map(file => ({ ...file })), language: "python", changedFiles: repaired.map(file => file.path), changedRegions: [1, 2], metadata: { kind: "deterministic-fixture", description } };
  const stages: AcceptanceStage[] = [
    { stage: "repair-isolation", status: original.length > 0 && repaired.length > 0 && original[0]?.content !== repaired[0]?.content ? "PASS" : "FAIL", details: "Original and repaired source are held in separate fixture arrays.", evidenceIds: [] },
    { stage: "compilation", status: repairedExecution.unsupported ? "NOT_AVAILABLE" : repairedExecution.stderr.includes("SyntaxError") ? "FAIL" : "PASS", details: repairedExecution.stderr || "Real Python compilation/interpreter pipeline completed.", evidenceIds: ["phase10_compilation_repaired"] },
    { stage: "execution", status: repairedExecution.exitCode === 0 ? "PASS" : repairedExecution.timedOut ? "INCONCLUSIVE" : "FAIL", details: `stdout=${repairedExecution.stdout.trim()}; stderr=${repairedExecution.stderr.trim()}; exitCode=${repairedExecution.exitCode ?? "null"}.`, evidenceIds: ["phase10_execution_repaired"] },
    { stage: "tests", status: repairedSuite.regressionStatus === "PASS" ? "PASS" : "FAIL", details: `${repairedSuite.passed}/${repairedSuite.totalTests} authoritative tests passed.`, evidenceIds: repairedSuite.testResults.map(item => item.executionId) },
    { stage: "regression", status: regressionClassifications.includes("REGRESSION_DETECTED") ? "FAIL" : "PASS", details: regressionClassifications.join(", "), evidenceIds: [`phase10_regression_${regressionClassifications.join("_")}`] },
    { stage: "coverage", status: coverage.status === "PASS" ? "PASS" : coverage.status === "LOW" ? "FAIL" : coverage.status, details: coverage.details, evidenceIds: [coverage.coverageRunId] },
    { stage: "mutation", status: mutation.status === "PASS" ? "PASS" : mutation.status === "WEAK" ? "FAIL" : mutation.status, details: mutation.details, evidenceIds: [mutation.mutationRunId] },
    { stage: "security", status: security.status === "PASS" ? "PASS" : security.status === "INCONCLUSIVE" ? "INCONCLUSIVE" : "FAIL", details: security.summary, evidenceIds: [security.securityRunId, ...security.findings.map(item => item.findingId)] },
    { stage: "decision", status: result.decision === "ACCEPT" ? "PASS" : result.decision === "NEEDS_REVIEW" ? "INCONCLUSIVE" : "FAIL", details: `${result.decision}: ${result.explanation}`, evidenceIds: result.normalizedEvidence.map(item => item.evidenceId) },
  ];
  return { name, original, repaired, proposal, tests, result, stages, originalExecution, repairedExecution, regressionClassifications };
}

export async function runPhase10PositiveScenario(): Promise<Phase10Scenario> { return evaluateScenario("POSITIVE", PHASE10_FIXTURES.buggy, PHASE10_FIXTURES.valid, positiveTests, "Replace subtraction with addition in deterministic add fixture."); }
export async function runPhase10BadRepairScenario(): Promise<Phase10Scenario> { return evaluateScenario("BAD_REPAIR", PHASE10_FIXTURES.buggy, PHASE10_FIXTURES.bad, positiveTests, "Deliberately incorrect multiplication repair."); }
export async function runPhase10RegressionScenario(): Promise<Phase10Scenario> { return evaluateScenario("REGRESSION_REPAIR", PHASE10_FIXTURES.regressionOriginal, PHASE10_FIXTURES.regressionRepair, regressionTests, "Fix add while intentionally breaking subtract."); }
export async function runPhase10SecurityNegativeScenario(): Promise<Phase10Scenario> { return evaluateScenario("SECURITY_NEGATIVE", PHASE10_FIXTURES.valid, PHASE10_FIXTURES.securityNegative, [exactTest("phase10-security", "security fixture executes", PHASE10_FIXTURES.securityNegative, "isolated-security-fixture\n")], "Introduce os.system only in an isolated security fixture."); }
