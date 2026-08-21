import { randomUUID } from "node:crypto";
import { runProgram, type ExecutionResult, type RuntimeLanguage, type SourceFile } from "../execution/runner";
import { buildValidationResult, type EvidenceStatus, type ValidationEvidenceItem } from "./contracts";

export type TestType = "FUNCTIONAL" | "REGRESSION" | "EDGE_CASE" | "NEGATIVE" | "SECURITY" | "DIFFERENTIAL";
export type TestPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type TestTrustLevel = "AUTHORITATIVE_TEST" | "LLM_PROPOSED_TEST";
export type Assertion =
  | { type: "EXACT_OUTPUT"; expected: string }
  | { type: "CONTAINS_OUTPUT"; expected: string }
  | { type: "REGEX_OUTPUT"; expected: string }
  | { type: "EXIT_CODE"; expected: number }
  | { type: "STDERR"; expected: string }
  | { type: "TIMEOUT"; expected: boolean };

export type TestCase = {
  testCaseId: string;
  name: string;
  description: string;
  language: RuntimeLanguage;
  sourceContext: SourceFile[];
  input: string;
  expectedOutput: string;
  expectedError: string;
  assertions: Assertion[];
  timeout: number;
  testType: TestType;
  priority: TestPriority;
  trustLevel: TestTrustLevel;
};

export type AssertionResult = { type: Assertion["type"]; passed: boolean; expected: string | number | boolean; actual: string | number | boolean; details: string };
export type TestExecutionStatus = "PASS" | "FAIL" | "TIMEOUT" | "ERROR" | "NOT_RUN";
export type TestExecutionRecord = {
  executionId: string;
  testCaseId: string;
  startTime: number;
  endTime: number;
  duration: number;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timeout: boolean;
  executionStatus: TestExecutionStatus;
};
export type TestResult = TestExecutionRecord & { status: TestExecutionStatus; assertions: AssertionResult[]; trustLevel: TestTrustLevel };
export type TestSuiteResult = {
  suiteId: string;
  totalTests: number;
  passed: number;
  failed: number;
  skipped: number;
  timedOut: number;
  errors: number;
  regressionStatus: "PASS" | "FAIL" | "INCONCLUSIVE";
  testResults: TestResult[];
  duration: number;
};
export type RegressionClassification = "FIX_VERIFIED" | "REGRESSION_DETECTED" | "NO_BEHAVIOR_CHANGE" | "TEST_INCONCLUSIVE" | "EXECUTION_ERROR";
export type RegressionComparison = {
  baselineStatus: TestExecutionStatus;
  repairedStatus: TestExecutionStatus;
  changedBehavior: boolean;
  regressionDetected: boolean;
  classification: RegressionClassification;
  details: string;
};
export type TestExecutor = (test: TestCase) => Promise<ExecutionResult & { executionId?: string }>;

export function createRuntimeExecutor(timeoutMs = 4_000): TestExecutor {
  return async test => {
    const execution = await runProgram(test.language, test.sourceContext, test.input, Math.min(test.timeout, timeoutMs));
    return { ...execution, executionId: `exec_${randomUUID()}` };
  };
}

export async function runTestSuiteWithRuntime(tests: TestCase[], timeoutMs = 4_000) {
  return runTestSuite(tests, createRuntimeExecutor(timeoutMs));
}

const MAX_TEST_TIMEOUT = 120_000;
const MAX_INPUT_BYTES = 64_000;
const MAX_OUTPUT_BYTES = 1_000_000;

export function buildTestCase(input: Omit<TestCase, "testCaseId" | "trustLevel"> & Partial<Pick<TestCase, "testCaseId" | "trustLevel">> & Record<string, unknown>): TestCase {
  const timeout = Math.max(100, Math.min(MAX_TEST_TIMEOUT, Math.floor(input.timeout)));
  if (!input.name.trim() || !input.description.trim()) throw new Error("Test case name and description are required");
  if (Buffer.byteLength(input.input, "utf8") > MAX_INPUT_BYTES) throw new Error("Test input exceeds the resource limit");
  if (input.assertions.length === 0) throw new Error("Test case requires at least one assertion");
  return {
    testCaseId: typeof input.testCaseId === "string" ? input.testCaseId : `tc_${randomUUID()}`,
    name: input.name.trim(),
    description: input.description.trim(),
    language: input.language,
    sourceContext: input.sourceContext.map(file => ({ path: file.path, content: file.content, language: file.language })),
    input: input.input,
    expectedOutput: input.expectedOutput,
    expectedError: input.expectedError,
    assertions: input.assertions.map(assertion => ({ ...assertion })),
    timeout,
    testType: input.testType,
    priority: input.priority,
    trustLevel: input.trustLevel === "LLM_PROPOSED_TEST" ? "LLM_PROPOSED_TEST" : "AUTHORITATIVE_TEST",
  };
}

export function evaluateAssertions(assertions: Assertion[], actual: Pick<ExecutionResult, "stdout" | "stderr" | "exitCode" | "timedOut">): { status: "PASS" | "FAIL"; passed: AssertionResult[]; failed: AssertionResult[] } {
  const results = assertions.map(assertion => {
    let passed = false;
    let actualValue: string | number | boolean = "";
    if (assertion.type === "EXACT_OUTPUT") { actualValue = actual.stdout; passed = actual.stdout === assertion.expected; }
    if (assertion.type === "CONTAINS_OUTPUT") { actualValue = actual.stdout; passed = actual.stdout.includes(assertion.expected); }
    if (assertion.type === "REGEX_OUTPUT") { actualValue = actual.stdout; try { passed = new RegExp(assertion.expected).test(actual.stdout); } catch { passed = false; } }
    if (assertion.type === "EXIT_CODE") { actualValue = actual.exitCode ?? -1; passed = actual.exitCode === assertion.expected; }
    if (assertion.type === "STDERR") { actualValue = actual.stderr; passed = actual.stderr.includes(assertion.expected); }
    if (assertion.type === "TIMEOUT") { actualValue = actual.timedOut; passed = actual.timedOut === assertion.expected; }
    return { type: assertion.type, passed, expected: assertion.expected, actual: actualValue, details: passed ? `${assertion.type} passed.` : `${assertion.type} failed.` };
  });
  return { status: results.every(result => result.passed) ? "PASS" : "FAIL", passed: results.filter(result => result.passed), failed: results.filter(result => !result.passed) };
}

export async function executeTestCase(test: TestCase, executor: TestExecutor): Promise<TestResult> {
  const startTime = Date.now();
  try {
    const execution = await executor(test);
    const endTime = Date.now();
    const stdout = execution.stdout.slice(0, MAX_OUTPUT_BYTES);
    const stderr = execution.stderr.slice(0, MAX_OUTPUT_BYTES);
    const executionStatus: TestExecutionStatus = execution.timedOut ? "TIMEOUT" : execution.exitCode === 0 ? "PASS" : "FAIL";
    const assertions = evaluateAssertions(test.assertions, { stdout, stderr, exitCode: execution.exitCode, timedOut: execution.timedOut });
    const status: TestExecutionStatus = executionStatus === "TIMEOUT" ? "TIMEOUT" : assertions.status === "PASS" && executionStatus === "PASS" ? "PASS" : "FAIL";
    return { executionId: execution.executionId ?? `exec_${randomUUID()}`, testCaseId: test.testCaseId, startTime, endTime, duration: endTime - startTime, exitCode: execution.exitCode, stdout, stderr, timeout: execution.timedOut, executionStatus: status, status, assertions: [...assertions.passed, ...assertions.failed], trustLevel: test.trustLevel };
  } catch {
    const endTime = Date.now();
    return { executionId: `exec_${randomUUID()}`, testCaseId: test.testCaseId, startTime, endTime, duration: endTime - startTime, exitCode: null, stdout: "", stderr: "Test execution failed before a process result was available.", timeout: false, executionStatus: "ERROR", status: "ERROR", assertions: [], trustLevel: test.trustLevel };
  }
}

export async function runTestSuite(tests: TestCase[], executor: TestExecutor): Promise<TestSuiteResult> {
  const started = Date.now();
  const testResults: TestResult[] = [];
  for (const test of tests) testResults.push(await executeTestCase(test, executor));
  const duration = Date.now() - started;
  const passed = testResults.filter(result => result.status === "PASS").length;
  const failed = testResults.filter(result => result.status === "FAIL").length;
  const timedOut = testResults.filter(result => result.status === "TIMEOUT").length;
  const errors = testResults.filter(result => result.status === "ERROR").length;
  return { suiteId: `suite_${randomUUID()}`, totalTests: testResults.length, passed, failed, skipped: testResults.filter(result => result.status === "NOT_RUN").length, timedOut, errors, regressionStatus: errors || timedOut ? "INCONCLUSIVE" : failed ? "FAIL" : "PASS", testResults, duration };
}

export function compareRegression(baseline: Pick<TestResult, "status" | "assertions">, repaired: Pick<TestResult, "status" | "assertions">): RegressionComparison {
  const baselineStatus = baseline.status;
  const repairedStatus = repaired.status;
  if (baselineStatus === "ERROR" || repairedStatus === "ERROR") return { baselineStatus, repairedStatus, changedBehavior: true, regressionDetected: false, classification: "EXECUTION_ERROR", details: "At least one execution failed before a valid test result was produced." };
  if (baselineStatus === "TIMEOUT" || repairedStatus === "TIMEOUT" || baselineStatus === "NOT_RUN" || repairedStatus === "NOT_RUN") return { baselineStatus, repairedStatus, changedBehavior: true, regressionDetected: false, classification: "TEST_INCONCLUSIVE", details: "At least one comparison side lacks a completed test result." };
  if (baselineStatus === "FAIL" && repairedStatus === "PASS") return { baselineStatus, repairedStatus, changedBehavior: true, regressionDetected: false, classification: "FIX_VERIFIED", details: "The repaired candidate passes a test that failed on the baseline." };
  if (baselineStatus === "PASS" && repairedStatus === "FAIL") return { baselineStatus, repairedStatus, changedBehavior: true, regressionDetected: true, classification: "REGRESSION_DETECTED", details: "The repaired candidate fails a test that passed on the baseline." };
  return { baselineStatus, repairedStatus, changedBehavior: false, regressionDetected: false, classification: "NO_BEHAVIOR_CHANGE", details: "The baseline and repaired candidate have the same deterministic test status." };
}

export function testResultToValidationEvidence(result: TestResult): ValidationEvidenceItem {
  const status: EvidenceStatus = result.status === "PASS" ? "PASS" : result.status === "ERROR" ? "ERROR" : result.status === "TIMEOUT" ? "NOT_AVAILABLE" : result.status === "NOT_RUN" ? "NOT_AVAILABLE" : "FAIL";
  return { evidenceType: "tests", status, details: `Test ${result.testCaseId} ${result.status}: ${result.assertions.filter(assertion => assertion.passed).length}/${result.assertions.length} assertions passed.`, observedAt: result.endTime, reproducibleId: result.executionId };
}

export function suiteToValidationEvidence(suite: TestSuiteResult): ValidationEvidenceItem[] {
  return suite.testResults.map(testResultToValidationEvidence);
}

export function buildValidationResultWithTestSuite(input: { validationRunId: string; language: RuntimeLanguage; validatorVersion: string; existingEvidence: ValidationEvidenceItem[]; suite: TestSuiteResult; timestamp?: number }) {
  return buildValidationResult({ ...input, evidence: [...input.existingEvidence.filter(item => item.evidenceType !== "tests"), ...suiteToValidationEvidence(input.suite)] });
}

export function toValidationEvidence(suite: TestSuiteResult): ValidationEvidenceItem {
  const status: EvidenceStatus = suite.errors > 0 ? "ERROR" : suite.timedOut > 0 ? "NOT_AVAILABLE" : suite.failed > 0 ? "FAIL" : suite.totalTests > 0 && suite.passed === suite.totalTests ? "PASS" : "NOT_AVAILABLE";
  return { evidenceType: "tests", status, details: `Test suite ${suite.suiteId}: ${suite.passed}/${suite.totalTests} passed, ${suite.failed} failed, ${suite.timedOut} timed out, ${suite.errors} errors.`, observedAt: Date.now(), reproducibleId: suite.suiteId };
}
