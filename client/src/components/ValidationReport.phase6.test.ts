import { describe, expect, it } from "vitest";
import { normalizeValidationDecisionResult } from "./ValidationReport";

describe("read-only Validation Report response guard", () => {
  const base = { validationRunId: "vr_1", timestamp: 100, methodologyVersion: "validation-score-v1", policyVersion: "decision-policy-v1", decision: "ACCEPT", explanation: "Backend explanation", validationScore: { score: 92, maxScore: 100, normalizedScore: 92, categoryBreakdown: [{ category: "FUNCTIONAL", status: "PASS", weight: 20, finalContribution: 20 }], missingEvidence: [], blockingEvidence: [] }, riskAssessment: { riskScore: 8, riskLevel: "LOW", factors: [], blockingFactors: [] }, acceptanceGates: [{ gateId: "compilation", label: "Compilation", status: "PASS", reason: "Compiled" }], normalizedEvidence: [{ category: "FUNCTIONAL", status: "PASS", evidenceId: "test_1", details: "Passed" }], securityResult: null };

  it("preserves backend ACCEPT values without calculating them", () => {
    const result = normalizeValidationDecisionResult(base);
    expect(result.decision).toBe("ACCEPT");
    expect(result.score.value).toBe(92);
    expect(result.score.breakdown[0].finalContribution).toBe(20);
  });

  it("preserves NEEDS_REVIEW, REJECT, and blocking security values", () => {
    expect(normalizeValidationDecisionResult({ ...base, decision: "NEEDS_REVIEW", riskAssessment: { riskScore: 65, riskLevel: "HIGH", factors: [{ factorId: "critical_security_finding", blocking: true }], blockingFactors: [{ factorId: "critical_security_finding" }] } }).decision).toBe("NEEDS_REVIEW");
    expect(normalizeValidationDecisionResult({ ...base, decision: "REJECT", acceptanceGates: [{ gateId: "security", status: "BLOCKED", reason: "Critical finding" }] }).decision).toBe("REJECT");
  });

  it("renders unknown and unavailable states safely for partial backend responses", () => {
    const result = normalizeValidationDecisionResult({ decision: "INVALID_ENUM", validationScore: { categoryBreakdown: [{ category: "COVERAGE", status: "NOT_AVAILABLE" }], missingEvidence: ["COVERAGE"] }, riskAssessment: { riskLevel: "INVALID_ENUM" }, normalizedEvidence: null });
    expect(result.decision).toBe("UNKNOWN");
    expect(result.score.value).toBeNull();
    expect(result.risk.level).toBe("UNKNOWN");
    expect(result.score.breakdown[0].status).toBe("NOT_AVAILABLE");
    expect(result.evidence).toEqual([]);
  });

  it("does not replace missing scores with zero or missing risk with LOW", () => {
    const result = normalizeValidationDecisionResult({ decision: null, validationScore: {}, riskAssessment: {} });
    expect(result.score.value).toBeNull();
    expect(result.risk.score).toBeNull();
    expect(result.risk.level).toBe("UNKNOWN");
    expect(result.decision).toBe("UNKNOWN");
  });

  it("keeps redacted security evidence as supplied by the backend", () => {
    const result = normalizeValidationDecisionResult({ ...base, securityResult: { status: "FINDINGS", findings: [{ findingId: "f1", ruleId: "HARDCODED_SECRET", evidence: "[REDACTED]" }] } });
    expect(result.security?.findings).toEqual([{ findingId: "f1", ruleId: "HARDCODED_SECRET", evidence: "[REDACTED]" }]);
  });
});
