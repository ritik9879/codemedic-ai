import { describe, expect, it } from "vitest";
import { runCoverageEngine, coverageResultToValidationEvidence } from "./coverageEngine";
import { buildTestCase } from "./testEngine";
import { generateMutations, mutationResultToValidationEvidence, runMutationEngine } from "./mutationEngine";

const pythonFiles = [{ path: "main.py", content: "name = input()\nif name == 'Ritik':\n    print('Hello ' + name)\nelse:\n    print('Hello stranger')\n", language: "python" as const }];
const pythonTest = buildTestCase({ name: "greeting", description: "Checks the repaired greeting", language: "python", sourceContext: pythonFiles, input: "Ritik\n", expectedOutput: "Hello Ritik\n", expectedError: "", assertions: [{ type: "EXACT_OUTPUT", expected: "Hello Ritik\n" }], timeout: 4_000, testType: "FUNCTIONAL", priority: "HIGH" });

describe("Phase 3 coverage engine", () => {
  it("returns a strict backend-generated result and evidence from real coverage.py execution", async () => {
    const result = await runCoverageEngine("python", pythonFiles, "Ritik\n");
    expect(result.coverageRunId).toMatch(/^cov_/);
    expect(result.toolVersion).toContain("Coverage.py");
    expect(result.status).toBe("PASS");
    expect(result.lineCoverage).toBeTypeOf("number");
    expect(result.coveredLines.length).toBeGreaterThan(0);
    expect(result.uncoveredLines).toEqual(expect.any(Array));
    const evidence = coverageResultToValidationEvidence(result, 123);
    expect(evidence.evidenceType).toBe("coverage");
    expect(evidence.status).toBe("PASS");
    expect(evidence.reproducibleId).toBe(result.coverageRunId);
    expect(evidence.details).toContain("coverageRunId");
  });

  it("reports unsupported coverage explicitly without fabricating a percentage", async () => {
    const result = await runCoverageEngine("c", [{ path: "main.c", content: "int main(){return 0;}", language: "c" }], "");
    expect(result.status).toBe("NOT_AVAILABLE");
    expect(result.lineCoverage).toBeNull();
    expect(result.details).toContain("COVERAGE_NOT_AVAILABLE");
    expect(coverageResultToValidationEvidence(result).status).toBe("NOT_AVAILABLE");
  });

  it("applies configured thresholds as evidence without changing correctness semantics", async () => {
    const result = await runCoverageEngine("python", pythonFiles, "Ritik\n", { lineCoverageThreshold: 101 });
    expect(result.status).toBe("LOW");
    expect(result.thresholdResults.lineCoverage).toBe("LOW");
  });
});

describe("Phase 3 mutation engine", () => {
  it("generates deterministic syntax-safe mutation candidates", () => {
    const first = generateMutations("python", pythonFiles);
    const second = generateMutations("python", pythonFiles);
    expect(first.length).toBeGreaterThan(0);
    expect(first.map(item => `${item.file}:${item.location}:${item.operator}:${item.mutatedCode}`)).toEqual(second.map(item => `${item.file}:${item.location}:${item.operator}:${item.mutatedCode}`));
    expect(first.every(item => item.file === "main.py" && item.location > 0)).toBe(true);
  });

  it("executes selected mutations through the real test execution adapter and reports score fields", async () => {
    const result = await runMutationEngine("python", pythonFiles, [pythonTest], { maxMutations: 4, seed: "fixed" });
    expect(result.totalGenerated).toBeGreaterThanOrEqual(result.selected);
    expect(result.selected).toBeLessThanOrEqual(4);
    expect(result.selectedMutationIds).toHaveLength(result.selected);
    expect(result.mutations).toHaveLength(result.selected);
    expect(result.eligible + result.timeouts + result.executionErrors + result.compileErrors + result.unsupported).toBe(result.selected);
    expect(result.mutationScore === null || typeof result.mutationScore === "number").toBe(true);
    const evidence = mutationResultToValidationEvidence(result, 456);
    expect(evidence.evidenceType).toBe("mutation");
    expect(evidence.reproducibleId).toBe(result.mutationRunId);
    expect(evidence.details).toContain("selectedMutationIds");
  });

  it("returns NOT_AVAILABLE for unsupported languages and never treats that as a kill", async () => {
    const result = await runMutationEngine("cpp", [{ path: "main.cpp", content: "int main(){return 0;}", language: "cpp" }], []);
    expect(result.status).toBe("NOT_AVAILABLE");
    expect(result.mutationScore).toBeNull();
    expect(result.unsupported).toBe(0);
    expect(mutationResultToValidationEvidence(result).status).toBe("NOT_AVAILABLE");
  });

  it("records surviving mutations with deterministic execution context", async () => {
    const source = [{ path: "main.py", content: "print('stable')\n", language: "python" as const }];
    const test = buildTestCase({ name: "stable output", description: "Checks stable output", language: "python", sourceContext: source, input: "", expectedOutput: "stable\n", expectedError: "", assertions: [{ type: "EXACT_OUTPUT", expected: "stable\n" }], timeout: 4_000, testType: "FUNCTIONAL", priority: "MEDIUM" });
    const result = await runMutationEngine("python", source, [test], { maxMutations: 10 });
    const surviving = result.mutations.filter(item => item.status === "SURVIVED");
    if (surviving.length > 0) expect(surviving.every(item => item.testsExecuted.includes(test.testCaseId) && item.reason)).toBe(true);
    expect(result.details).toMatch(/selected of|No supported mutation candidates/);
  });
});
