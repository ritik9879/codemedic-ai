import { describe, expect, it } from "vitest";
import {
  PHASE10_FIXTURES,
  runPhase10BadRepairScenario,
  runPhase10PositiveScenario,
  runPhase10RegressionScenario,
  runPhase10SecurityNegativeScenario,
} from "./phase10Acceptance";

describe("Phase 10 end-to-end acceptance pipeline", () => {
  it("runs a real valid repair through execution, tests, coverage, mutation, security, and backend decision", async () => {
    const scenario = await runPhase10PositiveScenario();
    expect(scenario.originalExecution.stdout).toContain("-1");
    expect(scenario.repairedExecution.stdout).toContain("5");
    expect(scenario.repairedExecution.exitCode).toBe(0);
    expect(scenario.result.decision).toBe("ACCEPT");
    expect(scenario.stages.every(stage => stage.status !== "ERROR")).toBe(true);
    expect(scenario.original[0]?.content).toBe(PHASE10_FIXTURES.buggy[0].content);
    expect(scenario.proposal.repairedSource[0]?.content).toBe(PHASE10_FIXTURES.valid[0].content);
  }, 120_000);

  it("rejects a bad repair that compiles but fails the authoritative test", async () => {
    const scenario = await runPhase10BadRepairScenario();
    expect(scenario.repairedExecution.exitCode).toBe(0);
    expect(scenario.result.decision).not.toBe("ACCEPT");
    expect(scenario.result.validationScore.blockingEvidence).toContain("FUNCTIONAL");
    expect(scenario.result.explanation).toContain("Decision:");
  }, 120_000);

  it("detects a repair that fixes one behavior while breaking another", async () => {
    const scenario = await runPhase10RegressionScenario();
    expect(scenario.regressionClassifications).toContain("REGRESSION_DETECTED");
    expect(scenario.result.decision).not.toBe("ACCEPT");
    expect(scenario.result.normalizedEvidence.some(item => item.category === "REGRESSION" && item.status === "FAIL")).toBe(true);
  }, 120_000);

  it("blocks or reviews a security-negative isolated repair and keeps the original separate", async () => {
    const scenario = await runPhase10SecurityNegativeScenario();
    expect(scenario.original[0]?.content).toBe(PHASE10_FIXTURES.valid[0].content);
    expect(scenario.repaired[0]?.content).toBe(PHASE10_FIXTURES.securityNegative[0].content);
    expect(scenario.result.decision).not.toBe("ACCEPT");
    expect(scenario.result.securityResult?.findings.some(finding => finding.ruleId === "SHELL-COMMAND" || finding.ruleId === "SANDBOX-ESCAPE")).toBe(true);
  }, 120_000);
});
