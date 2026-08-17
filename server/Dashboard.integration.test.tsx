// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardView } from "../client/src/pages/Dashboard";

const analytics = {
  repairs: { total: 3, successful: 1, failed: 1, successRate: 33.3, models: [{ model: "llama-3.3-70b-versatile", count: 2 }] },
  validation: { total: 2, passRate: 50, averageScore: 63, averageCoverage: { statement: 64, branch: 50, function: 75 }, averageMutationScore: 42.5 },
  security: { totalReports: 2, averageScore: 60, riskLevels: { LOW: 1, MEDIUM: 0, HIGH: 0, CRITICAL: 1 }, findings: { total: 2, CRITICAL: 1, HIGH: 1 }, sandboxViolations: 1 },
  projects: { total: 2, files: 5, executions: 2, terminalSessions: 2, failedExecutions: 1 },
};

describe("Phase 8 dashboard", () => {
  it("renders real analytics sections and monitoring signals", () => {
    render(<DashboardView analytics={analytics} monitoring={{ status: "Operational", uptimeSeconds: 120, memoryRssMb: 42, pid: 123 }} />);
    expect(screen.getByRole("heading", { name: "CodeMedic Operations" })).toBeTruthy();
    expect(screen.getByText("33.3%")).toBeTruthy();
    expect(screen.getByText(/Validation Analytics/i)).toBeTruthy();
    expect(screen.getByText(/Security Analytics/i)).toBeTruthy();
    expect(screen.getByText(/5 files/)).toBeTruthy();
    expect(screen.getByText("Operational")).toBeTruthy();
    expect(screen.getAllByText("CRITICAL").length).toBeGreaterThan(0);
  });
});
