import { describe, expect, it } from "vitest";
import { renderValidationRunPdf, validationExportPayload, type PersistedValidationRunView } from "../db";
import { buildValidationDecision } from "./decisionEngine";

describe("immutable validation report exports", () => {
  const result = buildValidationDecision({
    validationRunId: "VR-2026-FIXTURE-EXPORT1",
    language: "python",
    evidence: [],
    timestamp: 1_700_000_000_000,
  });
  const run = {
    validationRunId: result.validationRunId,
    projectId: null,
    repairId: null,
    status: "COMPLETED",
    validationScore: result.validationScore,
    riskAssessment: result.riskAssessment,
    decision: result.decision,
    categoryBreakdown: result.validationScore.categoryBreakdown,
    acceptanceGates: result.acceptanceGates,
    blockingFactors: result.riskAssessment.blockingFactors,
    securityResult: null,
    regressionResult: [],
    testResult: [],
    coverageResult: [],
    mutationResult: [],
    compilationResult: [],
    executionResult: [],
    normalizedEvidence: result.normalizedEvidence,
    explanation: `${result.explanation}\nUnicode: ✓`,
    methodologyVersion: result.methodologyVersion,
    policyVersion: result.policyVersion,
    engineVersion: "phase8-test",
    snapshot: result,
    createdAt: new Date(1_700_000_000_000),
    completedAt: new Date(1_700_000_000_001),
    result,
  } as unknown as PersistedValidationRunView;

  it("exports the complete stored authoritative snapshot without recalculation", () => {
    const payload = validationExportPayload(run);
    expect(payload.validationRunId).toBe(result.validationRunId);
    expect(payload.validationScore).toEqual(result.validationScore);
    expect(payload.riskAssessment).toEqual(result.riskAssessment);
    expect(payload.decision).toBe(result.decision);
    expect(payload.categoryBreakdown).toEqual(result.validationScore.categoryBreakdown);
    expect(payload.acceptanceGates).toEqual(result.acceptanceGates);
    expect(payload.normalizedEvidence).toEqual(result.normalizedEvidence);
    expect(payload.methodologyVersion).toBe(result.methodologyVersion);
    expect(payload.policyVersion).toBe(result.policyVersion);
    expect(JSON.stringify(payload)).not.toMatch(/api[_-]?key|password|access[_-]?token/i);
  });

  it("keeps repeated JSON and PDF content stable and produces a valid PDF envelope", () => {
    const jsonA = JSON.stringify(validationExportPayload(run), null, 2);
    const jsonB = JSON.stringify(validationExportPayload(run), null, 2);
    const pdfA = renderValidationRunPdf(run);
    const pdfB = renderValidationRunPdf(run);
    expect(jsonA).toBe(jsonB);
    expect(pdfA.equals(pdfB)).toBe(true);
    expect(pdfA.subarray(0, 8).toString("ascii")).toBe("%PDF-1.4");
    expect(pdfA.toString("ascii")).toContain(Buffer.from("IMMUTABLE VALIDATION SNAPSHOT", "utf8").toString("hex"));
  });
});
