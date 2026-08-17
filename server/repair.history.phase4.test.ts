import { describe, expect, it } from "vitest";
import { createRepairHistoryRecord, assertRepairHistoryOwner, restoreRepairHistoryFiles } from "./repair/history";

describe("Phase 4 repair history", () => {
  it("stores original code, repaired code, model, explanation, diff, and timestamp", () => {
    const record = createRepairHistoryRecord({
      userId: 7,
      sessionId: 14,
      model: "openai/gpt-oss-20b",
      originalFiles: [{ path: "main.py", content: "print(1)" }],
      repairedFiles: [{ path: "main.py", content: "print(2)" }],
      explanation: "Updated the literal.",
      diff: "-print(1)\n+print(2)",
    });
    expect(record.userId).toBe(7);
    expect(record.sessionId).toBe(14);
    expect(record.model).toBe("openai/gpt-oss-20b");
    expect(record.originalFiles).toEqual([{ path: "main.py", content: "print(1)" }]);
    expect(record.repairedFiles).toEqual([{ path: "main.py", content: "print(2)" }]);
    expect(record.explanation).toBe("Updated the literal.");
    expect(record.diff).toContain("+print(2)");
    expect(record.createdAt).toBeInstanceOf(Date);
  });

  it("maps repaired history files into the workspace restore payload", () => {
    const restored = restoreRepairHistoryFiles({
      repairedFiles: [{ path: "main.py", content: "print(2)" }, { path: "util.py", content: "VALUE = 2" }],
      language: "python",
    });
    expect(restored).toEqual([
      { path: "main.py", content: "print(2)", language: "python", isActive: 1 },
      { path: "util.py", content: "VALUE = 2", language: "python", isActive: 0 },
    ]);
  });

  it("rejects history access when the session owner differs from the authenticated user", () => {
    expect(() => assertRepairHistoryOwner({ userId: 7 }, 8)).toThrow("Repair history not found");
    expect(() => assertRepairHistoryOwner({ userId: 7 }, 7)).not.toThrow();
  });
});
