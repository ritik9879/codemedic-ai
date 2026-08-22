import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const home = readFileSync(resolve(process.cwd(), "client/src/pages/Home.tsx"), "utf8");
const repairCenter = readFileSync(resolve(process.cwd(), "client/src/components/RepairCenter.tsx"), "utf8");
const report = readFileSync(resolve(process.cwd(), "client/src/components/ValidationReport.tsx"), "utf8");

describe("Phase 11 direct repair workflow contracts", () => {
  it("keeps original and repaired source separate and provides explicit review/validation actions", () => {
    expect(repairCenter).toContain("Original code read only");
    expect(repairCenter).toContain("Repaired code review");
    expect(repairCenter).toContain("Review Repair");
    expect(repairCenter).toContain("Validate Repair");
    expect(home).toContain("selectedResult?.repairedFiles");
    expect(home).toContain("files: validationFiles");
  });

  it("renders backend-owned report values and uses the real validation run link", () => {
    expect(home).toContain("currentValidationRunId");
    expect(home).toContain("/validation/${runItem.validationRunId}");
    expect(report).toContain("Authoritative source:");
    expect(report).not.toMatch(/validationScore\s*[+*/-]/);
    expect(report).not.toMatch(/riskScore\s*[+*/-]/);
  });

  it("uses an honest loading state instead of fabricated per-stage progress", () => {
    expect(home).toContain("Running backend validation");
    expect(home).toContain("Stage-level progress will appear only when returned by the backend");
    expect(home).not.toContain("Regression validation");
  });

  it("keeps terminal execution on the existing terminal path", () => {
    expect(home).toContain("new WebSocket(`${protocol}://${window.location.host}/api/terminal`");
    expect(home).toContain("TerminalPanel");
    expect(home).toContain("handleTerminate");
  });
});
