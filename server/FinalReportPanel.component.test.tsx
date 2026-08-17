// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/TerminalPanel", () => ({ TerminalPanel: () => null }));
import { render, screen } from "@testing-library/react";
import { FinalReportPanel } from "../client/src/pages/Home";

describe("FinalReportPanel", () => {
  it("displays the complete integrated workflow evidence", () => {
    render(<FinalReportPanel result={{ evidence: { validationScore: 92 }, finalReport: {
      originalCode: "print(undefined)",
      repairedCode: "print('ok')",
      programOutput: { before: { stdout: "", stderr: "NameError" }, after: { stdout: "ok", stderr: "" } },
      generatedTests: "test_generated.py",
      testOutput: "1 passed",
      validationReport: "Validation passed",
      coverageReport: "Statement 100%",
      securityReport: "Security passed",
      riskReasons: ["No blocking risks"],
      finalDecision: "AUTO_APPLY",
    } }} />);
    for (const label of ["ORIGINAL CODE", "REPAIRED CODE", "PROGRAM OUTPUT", "GENERATED TESTS", "TEST OUTPUT", "VALIDATION REPORT", "COVERAGE REPORT", "SECURITY REPORT", "RISK REASONS", "FINAL DECISION"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText("AUTO_APPLY").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("print(undefined)")).toBeTruthy();
    expect(screen.getByText("print('ok')")).toBeTruthy();
  });
});
