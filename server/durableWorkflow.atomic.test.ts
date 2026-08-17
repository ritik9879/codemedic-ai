import { describe, expect, it, vi } from "vitest";
import { persistDurableWorkflowRun, createImmutableReportId } from "./workflow/runs";

const durableFixture = {
  userId: 7,
  sessionId: 9,
  projectId: 3,
  modelName: "openai/gpt-oss-20b",
  language: "python" as const,
  originalError: "NameError",
  stdin: "Ada\n",
  originalFiles: [{ path: "main.py", content: "print(name)", language: "python" }],
  repairedFiles: [{ path: "main.py", content: "name = input()\nprint(name)", language: "python" }],
  originalExecution: { stdout: "", stderr: "NameError", exitCode: 1, timedOut: false, durationMs: 2 },
  repairedExecution: { stdout: "Ada", stderr: "", exitCode: 0, timedOut: false, durationMs: 3 },
  validationEvidence: { validationScore: 94, finalDecision: "AUTO_APPLY" },
  securityEvidence: { score: 100, riskLevel: "LOW", findings: [] },
  validationScore: 94,
  securityScore: 100,
  finalDecision: "AUTO_APPLY" as const,
  riskReasons: [],
  finalReport: { finalDecision: "AUTO_APPLY", originalCode: "print(name)", repairedCode: "name = input()\nprint(name)" },
};

function durableDb() {
  const tx = {
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 9, userId: 7 }]), orderBy: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })) })) })),
    insert: vi.fn(() => ({ values: vi.fn().mockResolvedValue([{ insertId: 44 }]) })),
    delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })) })),
  };
  return { tx, transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)) };
}

describe("durable ACID workflow artifact", () => {
  it("persists the complete workflow and all session/history writes in one transaction", async () => {
    const db = durableDb();
    const result = await persistDurableWorkflowRun(db as never, durableFixture);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(result.workflowRunId).toBe(44);
    expect(result.reportId).toMatch(/^cmr_/);
    expect(db.tx.insert).toHaveBeenCalledTimes(7);
  });

  it("propagates any stage write failure so the transaction rolls back", async () => {
    const db = { transaction: vi.fn(async () => { throw new Error("atomic rollback"); }) };
    await expect(persistDurableWorkflowRun(db as never, durableFixture)).rejects.toThrow("atomic rollback");
  });

  it("generates unique immutable workflow IDs", () => {
    expect(createImmutableReportId()).not.toBe(createImmutableReportId());
  });
});
