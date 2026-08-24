import { describe, expect, it } from "vitest";
import { cancelTestRun, discoverTests, mapSuiteToPhase3, selectTestCase, type Phase3TestCase } from "./testRunner";

describe("Phase 3 TestRunner adapter", () => {
  const files = [
    { path: "tests/main.test.ts", content: "test('hello', () => {})", language: "typescript" },
    { path: "src/main.ts", content: "export const value = 1", language: "typescript" },
    { path: "../escape.test.ts", content: "test('escape', () => {})", language: "typescript" },
  ];

  it("discovers only safe in-workspace test files deterministically", () => {
    expect(discoverTests("typescript", files)).toMatchObject({ status: "SUPPORTED", tests: [{ filePath: "tests/main.test.ts", name: "hello" }] });
    expect(discoverTests("typescript", files).tests.every(test => !test.filePath.includes(".."))).toBe(true);
  });

  it("returns truthful unsupported and no-test states", () => {
    expect(discoverTests("java", [{ path: "src/Main.java", content: "class Main {}", language: "java" }]).status).toBe("NO_TESTS");
    expect(discoverTests("rust", [{ path: "main.rs", content: "", language: "rust" }]).status).toBe("UNSUPPORTED");
  });

  it("maps existing backend suite values without browser-side aggregation", () => {
    const result = mapSuiteToPhase3({ suiteId: "suite-1", totalTests: 2, passed: 1, failed: 1, skipped: 0, timedOut: 0, errors: 0, regressionStatus: "FAIL", duration: 42, testResults: [{ executionId: "e1", testCaseId: "tc1", startTime: 1, endTime: 2, duration: 1, exitCode: 0, stdout: "ok", stderr: "", timeout: false, executionStatus: "PASS", status: "PASS", assertions: [], trustLevel: "AUTHORITATIVE_TEST" }, { executionId: "e2", testCaseId: "tc2", startTime: 1, endTime: 3, duration: 2, exitCode: 1, stdout: "", stderr: "bad", timeout: false, executionStatus: "FAIL", status: "FAIL", assertions: [], trustLevel: "AUTHORITATIVE_TEST" }] });
    expect(result.passed).toBe(1);
  });

  it("selects a real requested test and exposes cancellation state", () => {
    const cases: Phase3TestCase[] = [{ testId: "a", suiteId: "s", name: "one", filePath: "tests/a.test.ts", line: -1, status: "QUEUED", duration: 0, message: "", output: "", error: "" }];
    expect(selectTestCase(cases, "a")).toEqual(cases[0]);
    expect(selectTestCase(cases, "missing")).toBeUndefined();
    expect(cancelTestRun("run-1")).toMatchObject({ runId: "run-1", status: "CANCELLED" });
  });
});
