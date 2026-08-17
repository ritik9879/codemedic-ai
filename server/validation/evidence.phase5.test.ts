import { describe, expect, it } from "vitest";
import { buildValidationEvidence, sanitizeGeneratedTests } from "./evidence";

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
    expect(report.coverage.statement).toBeTypeOf("number");
    expect(report.mutation.report).toBeTruthy();
    expect(report.differential.report).toBeTruthy();
    expect(report.reliabilityScore).toBeGreaterThanOrEqual(0);
    expect(report.reliabilityScore).toBeLessThanOrEqual(100);
    expect(report.decisionReasons.length).toBeGreaterThan(0);
    expect(report.securityFindings).toEqual([]);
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
