import { describe, expect, it } from "vitest";

const baseUrl = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

describe("Phase 8 dashboard end-to-end workflow", () => {
  it("loads the dashboard shell and operational endpoints from the running app", async () => {
    const page = await fetch(`${baseUrl}/dashboard`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("CodeMedic AI");
    const health = await fetch(`${baseUrl}/health`);
    expect([200, 503]).toContain(health.status);
    expect((await health.json()).checks).toBeInstanceOf(Array);
    const metrics = await fetch(`${baseUrl}/metrics`);
    expect(metrics.status).toBe(200);
    const metricBody = await metrics.json();
    expect(metricBody.metrics.pid).toEqual(expect.any(Number));
    expect(metricBody.metrics.uptimeSeconds).toBeGreaterThanOrEqual(0);
  }, 30000);
});
