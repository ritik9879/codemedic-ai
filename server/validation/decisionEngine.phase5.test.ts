import { describe, expect, it } from "vitest";
import { buildValidationDecision, calculateValidationScore, makeDecision, normalizeEvidence, type DecisionEvidenceState } from "./decisionEngine";
import type { ValidationEvidenceItem } from "./contracts";
import type { SecurityResult } from "../security/engine";

const evidence = (evidenceType: ValidationEvidenceItem["evidenceType"], status: DecisionEvidenceState, details = `${evidenceType} ${status}`): ValidationEvidenceItem => ({ evidenceType, status: status as ValidationEvidenceItem["status"], details, observedAt: 100, reproducibleId: `${evidenceType}_100` });
const completeEvidence: ValidationEvidenceItem[] = [evidence("tests", "PASS"), evidence("compilation", "PASS"), evidence("execution", "PASS"), evidence("regression", "PASS"), evidence("coverage", "PASS", '{"lineCoverage":95}'), evidence("mutation", "PASS", '{"mutationScore":90}'), evidence("security", "PASS")];

function criticalSecurity(): SecurityResult { return { securityRunId: "sec_critical", score: 0, riskLevel: "CRITICAL", findings: [{ severity: "CRITICAL", rule: "PY-EVAL", detail: "main.py:1 dynamic execution" }] }; }

describe("Phase 5 deterministic validation score and risk decision engine", () => {
  it("normalizes supported evidence without losing raw evidence or inventing unavailable values", () => {
    const normalized = normalizeEvidence([evidence("tests", "PASS"), evidence("coverage", "NOT_AVAILABLE"), evidence("mutation", "ERROR")], 200);
    expect(normalized.map(item => item.category)).toEqual(["FUNCTIONAL", "COVERAGE", "MUTATION"]);
    expect(normalized[1].numericContribution).toBeUndefined();
    expect(normalized[2].raw.status).toBe("ERROR");
    expect(normalized.every(item => item.evidenceId && item.timestamp)).toBe(true);
  });

  it("calculates explicit weighted category contributions and missing evidence", () => {
    const score = calculateValidationScore(normalizeEvidence([evidence("tests", "PASS"), evidence("compilation", "PASS"), evidence("execution", "PASS")]));
    expect(score.maxScore).toBe(100);
    expect(score.categoryBreakdown.find(item => item.category === "FUNCTIONAL")?.finalContribution).toBe(20);
    expect(score.missingEvidence).toEqual(expect.arrayContaining(["REGRESSION", "SECURITY"]));
    expect(score.methodologyVersion).toBe("validation-score-v1");
  });

  it("never accepts missing required evidence", () => {
    const result = buildValidationDecision({ validationRunId: "vr_missing", language: "python", evidence: [evidence("tests", "PASS"), evidence("compilation", "PASS")] });
    expect(result.decision).toBe("NEEDS_REVIEW");
    expect(result.acceptanceGates.some(gate => gate.status === "NOT_AVAILABLE")).toBe(true);
    expect(result.riskAssessment.factors.some(factor => factor.factorId.includes("missing"))).toBe(true);
  });

  it("rejects a critical security finding even when functional evidence is strong", () => {
    const result = buildValidationDecision({ validationRunId: "vr_security", language: "python", evidence: completeEvidence, securityResult: criticalSecurity(), timestamp: 300 });
    expect(result.validationScore.normalizedScore).toBeGreaterThanOrEqual(70);
    expect(result.riskAssessment.riskLevel).toBe("CRITICAL");
    expect(result.acceptanceGates.find(gate => gate.gateId === "security")?.status).toBe("BLOCKED");
    expect(result.decision).toBe("REJECT");
  });

  it("blocks compilation, functional, and regression failures deterministically", () => {
    const result = buildValidationDecision({ validationRunId: "vr_fail", language: "python", evidence: [evidence("tests", "FAIL"), evidence("compilation", "FAIL"), evidence("execution", "ERROR"), evidence("regression", "FAIL"), evidence("security", "PASS")] });
    expect(result.decision).toBe("REJECT");
    expect(result.acceptanceGates.filter(gate => gate.status === "BLOCKED").map(gate => gate.gateId)).toEqual(expect.arrayContaining(["compilation", "functional", "regression"]));
  });

  it("is reproducible for identical evidence, policy, methodology, and timestamp", () => {
    const input = { validationRunId: "vr_repro", language: "python" as const, evidence: completeEvidence, timestamp: 500 };
    const first = buildValidationDecision(input);
    const second = buildValidationDecision(input);
    expect(second.validationScore).toEqual(first.validationScore);
    expect(second.riskAssessment).toEqual(first.riskAssessment);
    expect(second.decision).toBe(first.decision);
    expect(second.explanation).toBe(first.explanation);
  });

  it("does not let a caller-supplied legacy score or decision alter the backend result", () => {
    const result = buildValidationDecision({ validationRunId: "vr_tamper", language: "python", evidence: [ ...completeEvidence, { evidenceType: "tests", status: "FAIL", details: "actual failing test", observedAt: 100, reproducibleId: "tests_fail" } ], timestamp: 600 });
    expect(result.validationScore.normalizedScore).toBeLessThan(100);
    expect(result.decision).not.toBe("ACCEPT");
    expect(result).not.toHaveProperty("legacyValidationScore");
  });

  it("enforces decision priority independently of score", () => {
    const score = calculateValidationScore(normalizeEvidence(completeEvidence));
    const risk = { riskScore: 100, riskLevel: "CRITICAL" as const, factors: [], blockingFactors: [], methodologyVersion: "risk-model-v1" };
    const gates = [{ gateId: "security", label: "security", status: "BLOCKED" as const, evidenceIds: ["sec"], reason: "critical" }];
    expect(makeDecision(score, risk, gates)).toBe("REJECT");
  });
});
