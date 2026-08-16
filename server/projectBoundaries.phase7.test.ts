import { describe, expect, it } from "vitest";
import { buildVersionLineDiff, canRecoverProject, createRecoveryRecord, type ProjectSnapshot } from "./project";

const snapshot: ProjectSnapshot = {
  projectName: "demo",
  files: [{ path: "src/main.py", content: "print(1)", language: "python" }],
  activePath: "src/main.py",
};

describe("Phase 7 project boundaries", () => {
  it("creates a user-scoped recovery record and rejects another user", () => {
    const record = createRecoveryRecord(7, 42, snapshot, "browser-crash");
    expect(record.projectId).toBe(42);
    expect(record.reason).toBe("browser-crash");
    expect(canRecoverProject(record, 7)).toBe(true);
    expect(canRecoverProject(record, 8)).toBe(false);
  });

  it("produces added, removed, unchanged, and modified line evidence", () => {
    const diff = buildVersionLineDiff("old\nkeep", "new\nkeep\nadded");
    expect(diff).toEqual([
      { type: "REMOVED", line: 1, text: "old" },
      { type: "ADDED", line: 1, text: "new" },
      { type: "UNCHANGED", line: 2, text: "keep" },
      { type: "ADDED", line: 3, text: "added" },
    ]);
  });
});
