import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

describe("strict frontend panel architecture", () => {
  it("exports the nine requested typed panel boundaries", () => {
    const source = readFileSync(join(process.cwd(), "client/src/components/WorkspacePanels.tsx"), "utf8");
    for (const name of ["IDEPanel", "TerminalPanel", "CompilerPanel", "RepairPanel", "ValidationPanel", "SecurityPanel", "HistoryPanel", "AnalyticsPanel", "ReportPanel"] as const) {
      expect(source).toContain(`export function ${name}`);
    }
  });

  it("keeps Home orchestration and panel implementations free of any annotations", () => {
    const files = [
      join(process.cwd(), "client/src/pages/Home.tsx"),
      join(process.cwd(), "client/src/components/WorkspacePanels.tsx"),
    ];
    for (const file of files) {
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).not.toMatch(/\bany\b|as any|<any>/);
    }
  });
});
