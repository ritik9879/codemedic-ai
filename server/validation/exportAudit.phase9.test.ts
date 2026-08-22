import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { validationExportAudits, validationRuns } from "../../drizzle/schema";
import { buildValidationDecision } from "./decisionEngine";
import { createValidationExportAuditId, getDb, listOwnedValidationExportAudits, persistValidationRun, recordValidationExportAudit } from "../db";

describe("Phase 9 export audit contracts", () => {
  it("generates distinct backend audit IDs without frontend metadata", () => {
    const first = createValidationExportAuditId();
    const second = createValidationExportAuditId();
    expect(first).toMatch(/^VEA-\d{4}-[A-Z0-9-]+$/);
    expect(second).toMatch(/^VEA-\d{4}-[A-Z0-9-]+$/);
    expect(first).not.toBe(second);
  });

  it.skipIf(!process.env.DATABASE_URL)("persists authorized JSON/PDF audit records and returns them newest first", async () => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const requesterId = 9_876_544;
    const result = buildValidationDecision({ validationRunId: "vr-audit-fixture", language: "python", evidence: [], timestamp: 1_700_000_000_000 });
    const persisted = await persistValidationRun(db, { userId: requesterId, projectId: null, result });
    const runId = persisted.run?.validationRunId;
    if (!runId) throw new Error("Validation snapshot was not persisted");
    try {
      const jsonAudit = await recordValidationExportAudit(db, { validationRunId: runId, requesterId, projectId: null, format: "JSON", status: "SUCCESS" });
      const pdfAudit = await recordValidationExportAudit(db, { validationRunId: runId, requesterId, projectId: null, format: "PDF", status: "FAILURE", errorCode: "PDF_GENERATION_FAILED" });
      const audits = await listOwnedValidationExportAudits(db, requesterId, runId);
      expect(jsonAudit.auditId).toMatch(/^VEA-/);
      expect(pdfAudit.status).toBe("FAILURE");
      expect(audits.map(audit => audit.format)).toEqual(["PDF", "JSON"]);
      expect(audits.every(audit => audit.requesterId === requesterId && audit.validationRunId === runId)).toBe(true);
      expect(JSON.stringify(audits)).not.toMatch(/api[_-]?key|password|token|secret/i);
    } finally {
      await db.delete(validationExportAudits).where(and(eq(validationExportAudits.requesterId, requesterId), eq(validationExportAudits.validationRunId, runId)));
      await db.delete(validationRuns).where(and(eq(validationRuns.userId, requesterId), eq(validationRuns.validationRunId, runId)));
    }
  });
});
