import { describe, expect, it } from "vitest";
import { calculateValidationScore, calculateValidationScoreBreakdown, finalDecision } from "./evidence";

describe("architecture-hardening validation scoring", () => {
  it("preserves the exact full-evidence score and records no missing evidence", () => {
    const breakdown = calculateValidationScoreBreakdown({
      syntax: "PASS",
      execution: "PASS",
      tests: 1,
      testCount: 1,
      statement: 100,
      branch: 100,
      function: 100,
      mutation: 100,
      stability: "PASS",
    });
    expect(breakdown.finalScore).toBe(100);
    expect(breakdown.missingEvidence).toEqual([]);
    expect(calculateValidationScore({ syntax: "PASS", execution: "PASS", tests: 1, testCount: 1, statement: 100, branch: 100, function: 100, mutation: 100, stability: "PASS" })).toBe(100);
  });

  it("represents unavailable coverage and mutation without converting them into failures", () => {
    const breakdown = calculateValidationScoreBreakdown({
      syntax: "PASS",
      execution: "PASS",
      tests: 1,
      testCount: 1,
      statement: null,
      branch: null,
      function: null,
      mutation: null,
      stability: "PASS",
      coverageStatus: "ANALYSIS_UNAVAILABLE",
      mutationStatus: "NOT_CONFIGURED",
    });
    expect(breakdown.missingEvidence).toEqual(expect.arrayContaining(["coverage", "mutation"]));
    expect(breakdown.finalDecision).toBe("NEEDS_REVIEW");
    expect(finalDecision(breakdown.finalScore, breakdown.missingEvidence)).toBe("NEEDS_REVIEW");
  });

  it("never produces AUTO_APPLY when evidence is unavailable", () => {
    expect(finalDecision(100, ["coverage"])).toBe("NEEDS_REVIEW");
  });
});
