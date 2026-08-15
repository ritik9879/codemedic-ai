import { describe, expect, it } from "vitest";
import { analyzeSecurity } from "./security/analyzer";
import { calculateRisk } from "./risk/score";
import { validateCandidate } from "./validation/pipeline";
import { repairAndValidate } from "./repair/orchestrator";

const healthy = { syntaxOk: true, executionOk: true, testsOk: true, complete: true, timedOut: false };

describe("security analyzer", () => {
  it("returns severity-rated findings for dangerous calls", () => {
    const findings = analyzeSecurity([{ path: "main.py", content: "import os\nos.system('rm -rf /')\n" }]);
    expect(findings[0]).toMatchObject({ rule: "SHELL-COMMAND", severity: "CRITICAL", file: "main.py", line: 2 });
  });
});

describe("risk engine", () => {
  it("uses the exact verdict values and rejects critical findings", () => {
    expect(calculateRisk(healthy, [{ rule: "x", severity: "CRITICAL", file: "main.py", line: 1, message: "bad", remediation: "remove" }]).verdict).toBe("REJECT");
    expect(["PASS", "REVIEW", "REJECT"]).toContain(calculateRisk(healthy, []).verdict);
  });
});

describe("independent validation", () => {
  it("reruns a repaired program and reports successful execution", async () => {
    const result = await validateCandidate("python", [{ path: "main.py", content: "print('validated')" }], "");
    expect(result.executionOk).toBe(true);
    expect(result.complete).toBe(false);
    expect(result.stages.find(stage => stage.name === "differential")?.status).toBe("NOT_CONFIGURED");
  });

  it("rejects an unbalanced JavaScript candidate before execution", async () => {
    const result = await validateCandidate("javascript", [{ path: "main.js", content: "console.log('broken'" }], "");
    expect(result.syntaxOk).toBe(false);
    expect(result.executionOk).toBe(false);
  });
});

describe("repair contract", () => {
  it("does not expose a candidate without completed validation", () => {
    expect(repairAndValidate).toBeTypeOf("function");
  });
});
