import { afterAll, describe, expect, it } from "vitest";
import { createInstrumentedTestPool } from "./databaseLifecycle.instrumentation";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("disposable database lifecycle instrumentation", () => {
  const harness = testDatabaseUrl ? createInstrumentedTestPool(testDatabaseUrl) : undefined;

  afterAll(async () => {
    if (harness) await harness.close();
  });

  it("records create, acquire, release, query, and deterministic close events", async () => {
    expect(harness).toBeDefined();
    const current = harness!;
    const [rows] = await current.query("SELECT 1 AS ok");
    expect(rows).toEqual([{ ok: 1 }]);
    const connection = await current.getConnection();
    await connection.query("SELECT 1 AS connection_ok");
    connection.release();
    const beforeClose = current.snapshot();
    expect(beforeClose.poolCreated).toBe(1);
    expect(beforeClose.connectionsAcquired).toBeGreaterThanOrEqual(1);
    expect(beforeClose.connectionsReleased).toBeGreaterThanOrEqual(1);
    expect(beforeClose.queriesCompleted).toBeGreaterThanOrEqual(2);
    expect(beforeClose.activeConnections).toBe(0);
    expect(beforeClose.pendingQueries).toBe(0);
    await current.close();
    const afterClose = current.snapshot();
    console.log(`DATABASE_LIFECYCLE_SNAPSHOT=${JSON.stringify(afterClose)}`);
    expect(afterClose.poolCloseRequested).toBe(1);
    expect(afterClose.poolCloseCompleted).toBe(1);
    expect(afterClose.activeConnections).toBe(0);
    expect(afterClose.pendingQueries).toBe(0);
  });
});
