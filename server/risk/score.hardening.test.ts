import { describe, expect, it } from "vitest";
import { calculateRisk } from "./score";

const healthy = { syntaxOk: true, executionOk: true, testsOk: true, complete: true, timedOut: false };

describe("independent validation and security scores", () => {
  it("keeps validation score independent from security findings", () => {
    const clean = calculateRisk(healthy, []);
    const highRisk = calculateRisk(healthy, [{ rule: "x", severity: "HIGH", kind: "VULNERABILITY", file: "main.py", line: 1, message: "bad", remediation: "remove" }]);
    expect(highRisk.score).toBe(clean.score);
    expect(highRisk.verdict).toBe("REVIEW");
  });

  it("uses security only as a separate deterministic policy gate", () => {
    const decision = calculateRisk(healthy, [{ rule: "x", severity: "CRITICAL", kind: "VULNERABILITY", file: "main.py", line: 1, message: "bad", remediation: "remove" }]);
    expect(decision.score).toBe(90);
    expect(decision.verdict).toBe("REJECT");
    expect(decision.securityScore).toBe(70);
  });
});
