import { describe, expect, it, vi } from "vitest";
import { aggregateDashboardAnalytics, type AnalyticsInput } from "./operations/analytics";
import { buildHealthReport, type HealthCheck } from "./operations/health";
import { collectProcessMetrics, createStructuredLog, withRetry } from "./operations/monitoring";

const input: AnalyticsInput = {
  repairs: [
    { model: "llama-3.3-70b-versatile", verdict: "PASS" },
    { model: "llama-3.3-70b-versatile", verdict: "REJECT" },
    { model: "qwen/qwen3-32b", verdict: "REVIEW" },
  ],
  validations: [
    { decision: "PASS", score: 92, coverage: { statement: 88, branch: 80, function: 100 }, mutation: { score: 75 } },
    { decision: "REJECT", score: 34, coverage: { statement: 40, branch: 20, function: 50 }, mutation: { score: 10 } },
  ],
  security: [
    { score: 90, riskLevel: "LOW", findings: [], categories: { sandbox: { findings: [] } } },
    { score: 30, riskLevel: "CRITICAL", findings: [{ severity: "CRITICAL" }, { severity: "HIGH" }], categories: { sandbox: { findings: [{ severity: "CRITICAL" }] } } },
  ],
  projects: [{ fileCount: 3 }, { fileCount: 2 }],
  executions: [{ exitCode: 0 }, { exitCode: 1 }],
  terminalSessions: [{ status: "EXITED" }, { status: "TERMINATED" }],
};

describe("Phase 8 analytics", () => {
  it("aggregates persisted repair, validation, security, and project facts without inventing values", () => {
    const result = aggregateDashboardAnalytics(input);
    expect(result.repairs).toMatchObject({ total: 3, successful: 1, failed: 1, successRate: 33.3 });
    expect(result.repairs.models).toEqual([{ model: "llama-3.3-70b-versatile", count: 2 }, { model: "qwen/qwen3-32b", count: 1 }]);
    expect(result.validation).toMatchObject({ total: 2, passRate: 50, averageScore: 63, averageCoverage: { statement: 64, branch: 50, function: 75 }, averageMutationScore: 42.5 });
    expect(result.security).toMatchObject({ totalReports: 2, averageScore: 60, riskLevels: { LOW: 1, CRITICAL: 1 }, findings: { total: 2, CRITICAL: 1, HIGH: 1 }, sandboxViolations: 1 });
    expect(result.projects).toEqual({ total: 2, files: 5, executions: 2, terminalSessions: 2, failedExecutions: 1 });
  });
});

describe("Phase 8 operational services", () => {
  it("reports individual health checks and an aggregate degraded status", () => {
    const checks: HealthCheck[] = [{ name: "database", ok: true, latencyMs: 4 }, { name: "llm", ok: false, latencyMs: 20, error: "unavailable" }];
    expect(buildHealthReport(checks)).toMatchObject({ status: "degraded", checks });
  });

  it("collects real process metrics and emits structured log records", () => {
    const metrics = collectProcessMetrics();
    expect(metrics.pid).toBe(process.pid);
    expect(metrics.memory.rssBytes).toBeGreaterThan(0);
    expect(createStructuredLog("INFO", "analytics.refresh", { rows: 3 })).toMatchObject({ level: "INFO", event: "analytics.refresh", context: { rows: 3 } });
  });

  it("retries bounded transient work and stops after the configured attempts", async () => {
    const work = vi.fn().mockRejectedValueOnce(new Error("temporary")).mockResolvedValue("ok");
    await expect(withRetry(work, { attempts: 2, delayMs: 0 })).resolves.toBe("ok");
    expect(work).toHaveBeenCalledTimes(2);
  });
});
