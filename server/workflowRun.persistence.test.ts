import { describe, expect, it, vi } from "vitest";
import {
  createImmutableReportId,
  persistWorkflowRun,
  getOwnedWorkflowRun,
  compareOwnedWorkflowRuns,
  exportOwnedWorkflowRun,
  canonicalizeAuditReport,
  hashAuditReport,
  exportOwnedWorkflowReport,
  listOwnedWorkflowReportHistory,
} from "./workflow/runs";

const reportFixture = {
  originalFiles: [{ path: "main.py", content: "print('before')", language: "python" }],
  repairedFiles: [{ path: "main.py", content: "print('after')", language: "python" }],
  originalExecution: { stdout: "before\n", stderr: "", exitCode: 0, timedOut: false, durationMs: 4 },
  repairedExecution: { stdout: "after\n", stderr: "", exitCode: 0, timedOut: false, durationMs: 5 },
  validationEvidence: { validationScore: 92, finalDecision: "AUTO_APPLY" },
  securityEvidence: { score: 100, riskLevel: "LOW", findings: [] },
  validationScore: 92,
  securityScore: 100,
  finalDecision: "AUTO_APPLY" as const,
  riskReasons: ["All independent checks passed."],
  finalReport: { finalDecision: "AUTO_APPLY", originalCode: "print('before')", repairedCode: "print('after')" },
  modelName: "openai/gpt-oss-20b",
  language: "python",
  originalError: "NameError",
  stdin: "",
};

function fakeDb() {
  const insertValues = vi.fn().mockResolvedValue([{ insertId: 42 }]);
  const updateSet = vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
  const tx = {
    select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ id: 9, userId: 7 }]), orderBy: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })) })) })),
    insert: vi.fn(() => ({ values: insertValues })),
    delete: vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) })),
    update: vi.fn(() => ({ set: updateSet })),
  };
  return { transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx)), tx, insertValues, updateSet };
}

describe("transactional workflow-run reports", () => {
  it("creates a stable immutable report ID with the expected prefix and entropy", () => {
    const first = createImmutableReportId();
    const second = createImmutableReportId();
    expect(first).toMatch(/^cmr_[A-Za-z0-9_-]{20,}$/);
    expect(second).not.toBe(first);
  });

  it("persists the complete report and workspace state inside one transaction", async () => {
    const db = fakeDb();
    const result = await persistWorkflowRun(db as never, { userId: 7, sessionId: 9, projectId: 3, ...reportFixture });
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.insertValues).toHaveBeenCalledWith(expect.objectContaining({ reportId: result.reportId, userId: 7, sessionId: 9, originalExecution: reportFixture.originalExecution, securityEvidence: reportFixture.securityEvidence }));
    expect(db.updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: "COMPLETE", score: 92, verdict: "PASS" }));
  });

  it("propagates transaction failure so no partial workflow report is claimed", async () => {
    const db = { transaction: vi.fn(async () => { throw new Error("rollback"); }) };
    await expect(persistWorkflowRun(db as never, { userId: 7, sessionId: 9, projectId: null, ...reportFixture })).rejects.toThrow("rollback");
    expect(db.transaction).toHaveBeenCalledTimes(1);
  });

  it("canonicalizes and hashes the immutable audit payload deterministically", () => {
    const first = canonicalizeAuditReport({ b: 2, a: 1 });
    const second = canonicalizeAuditReport({ a: 1, b: 2 });
    expect(first).toBe(second);
    expect(hashAuditReport(first)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("requires audit metadata and supports versioned history plus JSON and PDF export", async () => {
    const owned = { reportId: "cmr_owned", userId: 7, reportVersion: 2, reportHash: "a".repeat(64), finalReport: reportFixture.finalReport };
    const ownedDb = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ orderBy: vi.fn(() => Promise.resolve([owned])), limit: vi.fn().mockResolvedValue([owned]) })) })) })) };
    await expect(listOwnedWorkflowReportHistory(ownedDb as never, 7, "cmr_owned")).resolves.toEqual([owned]);
    await expect(exportOwnedWorkflowReport(ownedDb as never, 7, "cmr_owned", "json")).resolves.toMatchObject({ contentType: "application/json", filename: "cmr_owned.v2.json" });
    await expect(exportOwnedWorkflowReport(ownedDb as never, 7, "cmr_owned", "pdf")).resolves.toMatchObject({ contentType: "application/pdf", filename: "cmr_owned.v2.pdf" });
  });

  it("requires ownership for reopen, compare, and export", async () => {
    const owned = { reportId: "cmr_owned", userId: 7, finalReport: reportFixture.finalReport };
    const ownedDb = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([owned]) })) })) })) };
    const otherUserDb = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })) })) };
    await expect(getOwnedWorkflowRun(ownedDb as never, 7, "cmr_owned")).resolves.toEqual(owned);
    await expect(getOwnedWorkflowRun(otherUserDb as never, 8, "cmr_owned")).resolves.toBeUndefined();
    await expect(compareOwnedWorkflowRuns(otherUserDb as never, 8, "cmr_owned", "cmr_other")).resolves.toBeUndefined();
    const exported = await exportOwnedWorkflowRun(ownedDb as never, 7, "cmr_owned");
    expect(exported?.reportId).toBe("cmr_owned");
    expect(exported?.contentType).toBe("application/json");
  });
});
