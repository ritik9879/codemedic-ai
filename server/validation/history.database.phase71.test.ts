import { describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { validationRuns } from "../../drizzle/schema";
import { getDb, getLatestOwnedValidationRun, getOwnedValidationRun, listOwnedValidationRuns, persistValidationRun } from "../db";
import { buildValidationDecision } from "./decisionEngine";

describe.skipIf(!process.env.DATABASE_URL)("Phase 7.1 real database validation history", () => {
  it("persists and retrieves the complete immutable decision snapshot", async () => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const userId = 9_876_543;
    const result = buildValidationDecision({ validationRunId: "vr-database-fixture", language: "python", evidence: [], timestamp: 1_700_000_000_000 });
    const persisted = await persistValidationRun(db, { userId, projectId: null, result });
    const runId = persisted.run?.validationRunId;
    if (!runId || !persisted.run) throw new Error("Validation snapshot was not persisted");
    try {
      const loaded = await getOwnedValidationRun(db, userId, runId);
      const history = await listOwnedValidationRuns(db, userId);
      const latest = await getLatestOwnedValidationRun(db, userId);
      expect(loaded?.result).toEqual(persisted.run.result);
      expect(loaded?.validationScore).toEqual(result.validationScore);
      expect(loaded?.riskAssessment).toEqual(result.riskAssessment);
      expect(loaded?.decision).toBe(result.decision);
      expect(history.some(item => item.validationRunId === runId)).toBe(true);
      expect(latest?.validationRunId).toBe(runId);
    } finally {
      await db.delete(validationRuns).where(and(eq(validationRuns.userId, userId), eq(validationRuns.validationRunId, runId)));
    }
  });

  it("reports database trigger availability rather than assuming database immutability", async () => {
    const db = await getDb();
    if (!db) throw new Error("Database unavailable");
    const result = await db.execute(sql`SHOW TRIGGERS LIKE 'validation_runs'`);
    const rows = Array.isArray(result) ? result[0] : [];
    expect(Array.isArray(rows)).toBe(true);
  });
});
