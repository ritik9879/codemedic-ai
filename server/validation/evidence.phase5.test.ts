import { describe, expect, it } from "vitest";
import { buildValidationEvidence, calculateValidationScore, finalDecision, sanitizeGeneratedTests } from "./evidence";

describe("Final validation report scoring", () => {
  it("applies the exact 10/15/20/15/15/25 weights", () => {
    const score = calculateValidationScore({ syntax: "PASS", execution: "PASS", tests: 1, testCount: 1, statement: 100, branch: 100, function: 100, mutation: 100, stability: "PASS" });
    expect(score).toBe(100);
    expect(finalDecision(score)).toBe("AUTO_APPLY");
  });

  it("maps the exact score thresholds to the requested decisions", () => {
    expect(finalDecision(0)).toBe("REJECT");
    expect(finalDecision(69)).toBe("REJECT");
    expect(finalDecision(70)).toBe("NEEDS_REVIEW");
    expect(finalDecision(89)).toBe("NEEDS_REVIEW");
    expect(finalDecision(90)).toBe("AUTO_APPLY");
    expect(finalDecision(100)).toBe("AUTO_APPLY");
  });

  it("produces the same report score for the same repaired code", async () => {
    const files = [{ path: "main.py", content: "print(\"Hello\")" }];
    const first = await buildValidationEvidence("python", files, "");
    const second = await buildValidationEvidence("python", files, "");
    expect({ score: first.reliabilityScore, decision: first.decision, reasons: first.decisionReasons }).toEqual({ score: second.reliabilityScore, decision: second.decision, reasons: second.decisionReasons });
  });
});

describe("Phase 5 validation evidence", () => {
  it("produces visible syntax, execution, tests, coverage, mutation, differential, and decision evidence", async () => {
    const report = await buildValidationEvidence("python", [{ path: "main.py", content: "name = input()\nprint(\"Hello\", name)" }], "Ada\n");
    expect(report.syntax.status).toBe("PASS");
    expect(report.execution.status).toBe("PASS");
    expect(report.execution.stdout).toContain("Hello Ada");
    expect(report.generatedTests.count).toBeGreaterThan(0);
    expect(report.generatedTests.files[0].content).toContain("subprocess.run");
    expect(report.generatedTests.categories).toEqual(["happy-path", "edge-case", "boundary-value", "invalid-input"]);
    expect(report.generatedTests.count).toBe(4);
    expect(report.generatedTests.files[0].content).toContain("def test_happy_path");
    expect(report.generatedTests.files[0].content).toContain("def test_edge_case");
    expect(report.generatedTests.files[0].content).toContain("def test_boundary_value");
    expect(report.generatedTests.files[0].content).toContain("def test_invalid_input");
    expect(report.testSanitization.status).toBe("PASS");
    expect(report.testExecution.status).toBe("PASS");
    expect(report.testExecution.passed).toBe(4);
    expect(report.testExecution.output).toBeTruthy();
    expect(report.coverage.report).toBeTruthy();
    expect(report.coverage.status).toBe("PASS");
    expect(report.coverage.statement).toBeTypeOf("number");
    expect(report.coverage.branch).toBeTypeOf("number");
    expect(report.coverage.function).toBeTypeOf("number");
    expect(report.coverage.report).toContain("coverage.py");
    expect(report.mutation.report).toBeTruthy();
    expect(report.differential.report).toBeTruthy();
    expect(report.reliabilityScore).toBeGreaterThanOrEqual(0);
    expect(report.validationScore).toBe(report.reliabilityScore);
    expect(report.finalDecision).toBe(report.decision);
    expect(report.validationReport).toContain("Syntax");
    expect(report.validationReport).toContain("Stability");
    expect(report.reliabilityScore).toBeLessThanOrEqual(100);
    expect(report.decisionReasons.length).toBeGreaterThan(0);
    expect(report.securityFindings).toEqual([]);
  });

  it("reports coverage.py branches and functions for a real conditional function", async () => {
    const report = await buildValidationEvidence("python", [{ path: "main.py", content: "def classify(value):\n    if value > 0:\n        return True\n    return False\n\nprint(classify(int(input())))" }], "1\n");
    expect(report.coverage.status).toBe("PASS");
    expect(report.coverage.statement).toBeGreaterThan(0);
    expect(report.coverage.branch).toBeGreaterThanOrEqual(0);
    expect(report.coverage.function).toBeGreaterThan(0);
    expect(report.coverage.report).toContain("coverage.py");
  });

  it("executes deterministic arithmetic, comparison, equality, and boolean mutations", async () => {
    const report = await buildValidationEvidence("python", [{ path: "main.py", content: "print(1 + 2 > 1 == True)" }], "");
    expect(report.mutation.total).toBe(4);
    expect(report.mutation.score).toBeTypeOf("number");
    expect(report.mutation.mutants.join("\\n")).toEqual(expect.stringContaining("+ to -"));
    expect(report.mutation.mutants.join("\\n")).toEqual(expect.stringContaining("> to <"));
    expect(report.mutation.mutants.join("\\n")).toEqual(expect.stringContaining("== to !="));
    expect(report.mutation.mutants.join("\\n")).toEqual(expect.stringContaining("True to False"));
  });

  it("includes actual security findings in evidence and decision reasons", async () => {
    const report = await buildValidationEvidence("python", [{ path: "main.py", content: "eval(input())" }], "1+1\n");
    expect(report.securityFindings[0].rule).toBe("PY-EVAL");
    expect(report.decisionReasons.some(reason => reason.includes("CRITICAL"))).toBe(true);
  });

  it("reports failures and reasons deterministically for invalid syntax", async () => {
    const source = [{ path: "main.py", content: "def broken(:\n    return 1" }];
    const first = await buildValidationEvidence("python", source, "");
    const second = await buildValidationEvidence("python", source, "");
    expect(first).toEqual(second);
    expect(first.syntax.status).toBe("FAIL");
    expect(first.decisionReasons.some(reason => /syntax/i.test(reason))).toBe(true);
  });

  it("sanitizes fences, duplicate tests, and imports outside the standard library", () => {
    const result = sanitizeGeneratedTests("```python\n# Generated tests\nHere is the test suite:\nimport requests\n\ndef test_a():\n    assert 1 == 1\n\ndef test_a():\n    assert 1 == 1\n```\n");
    expect(result.status).toBe("PASS");
    expect(result.content).not.toContain("```");
    expect(result.content).not.toContain("import requests");
    expect(result.content).not.toContain("Here is the test suite:");
    expect(result.removed).toEqual(expect.arrayContaining(["markdown fences", "markdown prose", "duplicate test", "external import"]));
  });
});
