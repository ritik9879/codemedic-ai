import { describe, expect, it } from "vitest";
import {
  buildTestCase,
  evaluateAssertions,
  executeTestCase,
  runTestSuite,
  runTestSuiteWithRuntime,
  compareRegression,
  toValidationEvidence,
  suiteToValidationEvidence,
  buildValidationResultWithTestSuite,
  type TestCase,
} from "./testEngine";

describe("Phase 2 independent test-case and regression engine", () => {
  const source = [{ path: "main.py", content: "print('Hello Ritik')", language: "python" }];
  const passingCase = buildTestCase({
    name: "greets the supplied name",
    description: "The repaired program prints the greeting.",
    language: "python",
    sourceContext: source,
    input: "Ritik\n",
    expectedOutput: "Hello Ritik\n",
    expectedError: "",
    assertions: [{ type: "EXACT_OUTPUT", expected: "Hello Ritik\n" }, { type: "EXIT_CODE", expected: 0 }],
    timeout: 1000,
    testType: "FUNCTIONAL",
    priority: "HIGH",
  });

  it("creates a strict authoritative test case and strips authority fields from proposals", () => {
    const test = buildTestCase({ ...passingCase, trustLevel: "LLM_PROPOSED_TEST", validationScore: 100, finalDecision: "ACCEPT" } as typeof passingCase & { validationScore: number; finalDecision: string });
    expect(test.testCaseId).toMatch(/^tc_/);
    expect(test.trustLevel).toBe("LLM_PROPOSED_TEST");
    expect(test).not.toHaveProperty("validationScore");
    expect(test).not.toHaveProperty("finalDecision");
  });

  it("evaluates exact, contains, regex, exit-code, stderr, and timeout assertions deterministically", () => {
    const result = evaluateAssertions([
      { type: "EXACT_OUTPUT", expected: "Hello\n" },
      { type: "CONTAINS_OUTPUT", expected: "ell" },
      { type: "REGEX_OUTPUT", expected: "^Hello\\n$" },
      { type: "EXIT_CODE", expected: 0 },
      { type: "STDERR", expected: "warning" },
      { type: "TIMEOUT", expected: false },
    ], { stdout: "Hello\n", stderr: "warning", exitCode: 0, timedOut: false });
    expect(result.status).toBe("PASS");
    expect(result.failed).toHaveLength(0);
  });

  it("fails exact, stderr, exit-code, and timeout assertions from actual execution", () => {
    const result = evaluateAssertions([
      { type: "EXACT_OUTPUT", expected: "Hello\n" },
      { type: "EXIT_CODE", expected: 0 },
      { type: "STDERR", expected: "warning" },
      { type: "TIMEOUT", expected: true },
    ], { stdout: "Goodbye\n", stderr: "", exitCode: 1, timedOut: false });
    expect(result.status).toBe("FAIL");
    expect(result.failed).toHaveLength(4);
  });

  it("executes a test through an injected existing execution adapter and records metadata", async () => {
    const execution = await executeTestCase(passingCase, async test => ({ stdout: "Hello Ritik\n", stderr: "", exitCode: 0, timedOut: false, durationMs: 3, executionId: `exec_${test.testCaseId}` }));
    expect(execution.status).toBe("PASS");
    expect(execution.executionId).toContain(passingCase.testCaseId);
    expect(execution.testCaseId).toBe(passingCase.testCaseId);
    expect(execution.exitCode).toBe(0);
  });

  it("executes real Python code through the existing runProgram infrastructure", async () => {
    const realTest = buildTestCase({ ...passingCase, sourceContext: [{ path: "main.py", content: `name = input()
print('Hello ' + name)`, language: "python" }] });
    const suite = await runTestSuiteWithRuntime([realTest], 4_000);
    expect(suite.totalTests).toBe(1);
    expect(suite.passed).toBe(1);
    expect(suite.testResults[0].stdout).toContain("Hello Ritik");
    expect(toValidationEvidence(suite).status).toBe("PASS");
  });

  it("does not produce PASS evidence for an unexecuted or LLM-proposed test", async () => {
    const proposed = buildTestCase({ ...passingCase, trustLevel: "LLM_PROPOSED_TEST" });
    const result = await runTestSuite([proposed], async () => { throw new Error("executor should run before evidence"); });
    expect(result.testResults[0].status).toBe("ERROR");
    expect(toValidationEvidence(result).status).toBe("ERROR");
    const unexecuted = toValidationEvidence({ ...result, testResults: [{ ...result.testResults[0], status: "NOT_RUN", assertions: [] }] });
    expect(unexecuted.status).not.toBe("PASS");
  });

  it("runs multiple tests independently and contains one failure", async () => {
    const second = buildTestCase({ ...passingCase, name: "fails independently", expectedOutput: "Never\n", assertions: [{ type: "EXACT_OUTPUT", expected: "Never\n" }] });
    const suite = await runTestSuite([passingCase, second], async test => ({ stdout: test.name === "fails independently" ? "Hello Ritik\n" : "Hello Ritik\n", stderr: "", exitCode: 0, timedOut: false, durationMs: 2 }));
    expect(suite.totalTests).toBe(2);
    expect(suite.passed).toBe(1);
    expect(suite.failed).toBe(1);
    expect(suite.regressionStatus).toBe("FAIL");
    const evidence = suiteToValidationEvidence(suite);
    expect(evidence).toHaveLength(2);
    expect(evidence.map(item => item.status)).toEqual(["PASS", "FAIL"]);
    expect(evidence.every(item => item.evidenceType === "tests" && item.reproducibleId)).toBe(true);
    const validation = buildValidationResultWithTestSuite({ validationRunId: "vr_phase2", language: "python", validatorVersion: "phase2", existingEvidence: [{ evidenceType: "syntax", status: "PASS", details: "syntax ok", observedAt: 1 }], suite, timestamp: 2 });
    expect(validation.evidence.filter(item => item.evidenceType === "tests")).toHaveLength(2);
    expect(validation.validationStatus).toBe("INVALID");
    expect(validation.validationScore).toBe(30);
  });

  it.each([
    ["FAIL", "PASS", "FIX_VERIFIED"],
    ["PASS", "FAIL", "REGRESSION_DETECTED"],
    ["PASS", "PASS", "NO_BEHAVIOR_CHANGE"],
    ["FAIL", "FAIL", "NO_BEHAVIOR_CHANGE"],
  ] as const)("classifies baseline %s to repaired %s as %s", (baseline, repaired, expected) => {
    expect(compareRegression({ status: baseline as "PASS" | "FAIL", assertions: [] }, { status: repaired as "PASS" | "FAIL", assertions: [] }).classification).toBe(expected);
  });

  it("classifies timeout and infrastructure errors as inconclusive or execution error", () => {
    expect(compareRegression({ status: "TIMEOUT", assertions: [] }, { status: "PASS", assertions: [] }).classification).toBe("TEST_INCONCLUSIVE");
    expect(compareRegression({ status: "ERROR", assertions: [] }, { status: "PASS", assertions: [] }).classification).toBe("EXECUTION_ERROR");
  });
});
