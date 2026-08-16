import { describe, expect, it } from "vitest";
import { getDashboardAnalytics } from "./operations/analyticsService";

describe("Phase 8 analytics service", () => {
  it("returns persisted user-scoped analytics with complete sections", async () => {
    const result = await getDashboardAnalytics(1);
    expect(result.repairs).toHaveProperty("total");
    expect(result.repairs).toHaveProperty("models");
    expect(result.validation).toHaveProperty("averageCoverage");
    expect(result.security).toHaveProperty("riskLevels");
    expect(result.projects).toHaveProperty("executions");
  }, 30000);
});
