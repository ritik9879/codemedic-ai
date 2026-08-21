import { describe, expect, it } from "vitest";
import {
  buildValidationResult,
  calculateDeterministicValidationScore,
  createDecision,
  createRepairProposal,
  type SecurityResult,
  type ValidationEvidenceItem,
} from "./contracts";
import { runValidationEngine } from "./engine";

describe("independent validation architecture", () => {
  it("keeps an LLM repair response as a proposal without authoritative fields", () => {
    const proposal = createRepairProposal({
      originalCode: "print(user_name)",
      repairedCode: "user_name = input()\nprint(user_name)",
      language: "python",
      repairExplanation: "Define the variable before use.",
      repairMetadata: { model: "llama-3.3-70b-versatile", validationScore: 100, finalDecision: "ACCEPT" },
    });
    expect(proposal).toEqual({
      originalCode: "print(user_name)",
      repairedCode: "user_name = input()\nprint(user_name)",
      language: "python",
      repairExplanation: "Define the variable before use.",
      changedLocations: [],
      repairMetadata: { model: "llama-3.3-70b-versatile" },
    });
    expect("validationScore" in proposal).toBe(false);
    expect("finalDecision" in proposal).toBe(false);
  });

  it("does not award points for unavailable or unconfigured evidence", () => {
    const evidence: ValidationEvidenceItem[] = [
      { evidenceType: "syntax", status: "PASS", details: "Parser accepted source.", observedAt: 1, reproducibleId: "syntax-1" },
      { evidenceType: "compilation", status: "PASS", details: "Compiler accepted source.", observedAt: 1, reproducibleId: "compile-1" },
      { evidenceType: "coverage", status: "NOT_AVAILABLE", details: "Coverage adapter unavailable.", observedAt: 1, reproducibleId: "coverage-1" },
      { evidenceType: "mutation", status: "NOT_CONFIGURED", details: "Mutation is not configured.", observedAt: 1, reproducibleId: "mutation-1" },
    ];
    const score = calculateDeterministicValidationScore(evidence);
    expect(score.finalScore).toBe(20);
    expect(score.missingEvidence).toEqual(expect.arrayContaining(["coverage", "mutation"]));
  });

  it("returns INCONCLUSIVE when required evidence is insufficient", () => {
    const result = buildValidationResult({
      validationRunId: "vr_test_1",
      language: "python",
      validatorVersion: "phase1",
      evidence: [{ evidenceType: "compilation", status: "PASS", details: "Compiled.", observedAt: 1, reproducibleId: "compile-1" }],
    });
    expect(result.validationStatus).toBe("INCONCLUSIVE");
    expect(result.unavailableChecks).toContain("syntax");
    expect(result.unavailableChecks).toContain("execution");
  });

  it("marks compilation failure as INVALID and keeps backend-produced score", () => {
    const result = buildValidationResult({
      validationRunId: "vr_test_2",
      language: "c",
      validatorVersion: "phase1",
      evidence: [
        { evidenceType: "syntax", status: "PASS", details: "Syntax accepted.", observedAt: 1, reproducibleId: "syntax-2" },
        { evidenceType: "compilation", status: "FAIL", details: "clang rejected source.", observedAt: 1, reproducibleId: "compile-2" },
      ],
    });
    expect(result.validationStatus).toBe("INVALID");
    expect(result.validationScore).toBe(10);
    expect(result.failedChecks).toContain("compilation");
  });

  it("keeps security results separate from validation score", () => {
    const validation = buildValidationResult({
      validationRunId: "vr_test_3",
      language: "python",
      validatorVersion: "phase1",
      evidence: [
        { evidenceType: "syntax", status: "PASS", details: "Syntax accepted.", observedAt: 1, reproducibleId: "syntax-3" },
        { evidenceType: "compilation", status: "PASS", details: "Compilation accepted.", observedAt: 1, reproducibleId: "compile-3" },
        { evidenceType: "execution", status: "PASS", details: "Exited zero.", observedAt: 1, reproducibleId: "exec-3" },
      ],
    });
    const security: SecurityResult = { securityRunId: "sr_test_3", score: 5, riskLevel: "CRITICAL", findings: [{ severity: "CRITICAL", rule: "unsafe", detail: "Blocked operation" }] };
    const decision = createDecision(validation, security);
    expect(validation.validationScore).toBe(40);
    expect(decision.validationScore).toBe(40);
    expect(decision.securityScore).toBe(5);
    expect(decision.decision).toBe("REJECT");
  });

  it("builds the authoritative result from backend observations only", async () => {
    const result = await runValidationEngine({ originalCode: "print(1)", repairedCode: "print(1)", language: "python", testConfiguration: {}, executionConfiguration: {}, validationConfiguration: {} }, {
      validatorVersion: "phase1-test",
      now: () => 42,
      observe: async () => ({
        syntax: { status: "PASS", details: "ast.parse passed" },
        compilation: { status: "NOT_CONFIGURED", details: "Python compilation stage is not configured" },
        execution: { status: "PASS", details: "exit 0" },
        tests: { status: "NOT_AVAILABLE", details: "No test oracle" },
      }),
    });
    expect(result.validationStatus).toBe("INCONCLUSIVE");
    expect(result.validationScore).toBe(30);
    expect(result.validatorVersion).toBe("phase1-test");
    expect(result.evidence.every(item => item.observedAt === 42)).toBe(true);
    expect(result.evidence.find(item => item.evidenceType === "tests")?.status).toBe("NOT_AVAILABLE");
  });

  it("does not let a proposed LLM decision override deterministic decision output", () => {
    const validation = buildValidationResult({
      validationRunId: "vr_test_4",
      language: "python",
      validatorVersion: "phase1",
      evidence: [
        { evidenceType: "syntax", status: "FAIL", details: "Syntax failed.", observedAt: 1, reproducibleId: "syntax-4" },
      ],
    });
    const decision = createDecision(validation, { securityRunId: "sr_test_4", score: 100, riskLevel: "LOW", findings: [] });
    expect(decision.decision).toBe("REJECT");
  });
});
