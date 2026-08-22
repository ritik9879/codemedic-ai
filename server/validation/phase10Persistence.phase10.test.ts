import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { validationExportAudits, validationRuns } from "../../drizzle/schema";
import { exportOwnedValidationRunJson, exportOwnedValidationRunPdf, getDb, getOwnedValidationRun, listOwnedValidationExportAudits, persistValidationRun, recordValidationExportAudit } from "../db";
import { runPhase10PositiveScenario } from "./phase10Acceptance";

describe("Phase 10 persisted acceptance pipeline", () => {
  it.skipIf(!process.env.DATABASE_URL)("persists the real backend decision and exports the same historical snapshot without re-execution", async () => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const requesterId = 9_876_545;
    const scenario = await runPhase10PositiveScenario();
    const persisted = await persistValidationRun(db, { userId: requesterId, projectId: null, repairId: scenario.proposal.repairId, result: scenario.result });
    const runId = persisted.run?.validationRunId;
    if (!runId || !persisted.run) throw new Error("Validation snapshot was not persisted");
    try {
      const reopened = await getOwnedValidationRun(db, requesterId, runId);
      const json = await exportOwnedValidationRunJson(db, requesterId, runId);
      const pdf = await exportOwnedValidationRunPdf(db, requesterId, runId);
      if (!json || !pdf) throw new Error("Historical exports were not generated");
      expect(reopened?.result).toEqual(JSON.parse(JSON.stringify({ ...scenario.result, validationRunId: runId })));
      const expectedSnapshot = JSON.parse(JSON.stringify({ ...scenario.result, validationRunId: runId }));
      expect(JSON.parse(json.content)).toEqual(expect.objectContaining({ validationRunId: runId, decision: expectedSnapshot.decision, validationScore: expectedSnapshot.validationScore, riskAssessment: expectedSnapshot.riskAssessment, normalizedEvidence: expectedSnapshot.normalizedEvidence }));
      expect(Buffer.from(pdf.content, "base64").toString("utf8")).toContain(Buffer.from("IMMUTABLE VALIDATION SNAPSHOT", "utf8").toString("hex"));
      expect(Buffer.from(pdf.content, "base64").toString("utf8")).toContain(Buffer.from(runId, "utf8").toString("hex"));
      const jsonAudit = await recordValidationExportAudit(db, { validationRunId: runId, requesterId, projectId: null, format: "JSON", status: "SUCCESS" });
      const pdfAudit = await recordValidationExportAudit(db, { validationRunId: runId, requesterId, projectId: null, format: "PDF", status: "SUCCESS" });
      const audits = await listOwnedValidationExportAudits(db, requesterId, runId);
      expect(jsonAudit.auditId).toMatch(/^VEA-/);
      expect(pdfAudit.auditId).toMatch(/^VEA-/);
      expect(audits.map(audit => audit.format)).toEqual(["PDF", "JSON"]);
      expect(JSON.stringify(audits)).not.toMatch(/api[_-]?key|password|token|secret/i);
    } finally {
      await db.delete(validationExportAudits).where(and(eq(validationExportAudits.requesterId, requesterId), eq(validationExportAudits.validationRunId, runId)));
      await db.delete(validationRuns).where(and(eq(validationRuns.userId, requesterId), eq(validationRuns.validationRunId, runId)));
    }
  }, 120_000);
});
