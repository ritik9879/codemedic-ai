import { describe, expect, it } from "vitest";
import { runIntegratedWorkflow } from "./workflow/integrated";

describe("Integrated CodeMedic workflow", () => {
  it("runs compile/output before repair, then validates and analyzes security on the repaired candidate", async () => {
    const events: string[] = [];
    const originalFiles = [{ path: "main.py", content: "print(undefined)", language: "python" }];
    const repairedFiles = [{ path: "main.py", content: "print('ok')", language: "python" }];
    const result = await runIntegratedWorkflow({
      language: "python",
      files: originalFiles,
      stdin: "",
      error: "NameError",
      model: "openai/gpt-oss-20b",
    }, {
      execute: async (_language, files) => { events.push(`execute:${files[0].content}`); return { stdout: "ok", stderr: "", exitCode: 0, timedOut: false, durationMs: 4 }; },
      repair: async () => { events.push("repair"); return { model: "openai/gpt-oss-20b", repairedFiles, explanation: "Define the missing value.", diff: "@@" }; },
      validate: async (_language, files) => { events.push(`validate:${files[0].content}`); return { finalDecision: "AUTO_APPLY", validationScore: 96, decisionReasons: ["All validation stages passed."], generatedTests: { files: [{ path: "test_generated.py", content: "def test_happy(): pass" }] }, testExecution: { output: "1 passed", logs: "pytest", passed: 1, count: 1 }, coverage: { report: "Statement 100%; Branch 100%; Function 100%" }, validationReport: "Validation passed.", execution: { stdout: "ok", stderr: "", exitCode: 0, durationMs: 4, timedOut: false } } as any; },
      security: async files => { events.push(`security:${files[0].content}`); return { riskLevel: "LOW", score: 100, findings: [], report: "Security passed.", recommendedFixes: [] } as any; },
    });

    expect(events).toEqual(["execute:print(undefined)", "repair", "validate:print('ok')", "security:print('ok')"]);
    expect(result.finalDecision).toBe("AUTO_APPLY");
    expect(result.finalReport.originalCode).toContain("print(undefined)");
    expect(result.finalReport.repairedCode).toContain("print('ok')");
    expect(result.finalReport.programOutput.after.stdout).toBe("ok");
    expect(result.finalReport.generatedTests).toContain("test_generated.py");
    expect(result.finalReport.testOutput).toContain("1 passed");
    expect(result.finalReport.validationReport).toContain("Validation passed");
    expect(result.finalReport.coverageReport).toContain("Statement 100%");
    expect(result.finalReport.securityReport).toContain("Security passed");
    expect(result.finalReport.riskReasons).toContain("All validation stages passed.");
  });

  it("lets backend security risk override automatic application", async () => {
    const result = await runIntegratedWorkflow({ language: "python", files: [{ path: "main.py", content: "print('x')", language: "python" }], stdin: "", error: "runtime", model: "openai/gpt-oss-20b" }, {
      execute: async () => ({ stdout: "", stderr: "", exitCode: 0, timedOut: false, durationMs: 1 }),
      repair: async input => ({ model: input.model, repairedFiles: input.files, explanation: "No change.", diff: "" }),
      validate: async () => ({ finalDecision: "AUTO_APPLY", validationScore: 100, decisionReasons: [], generatedTests: { files: [] }, testExecution: { output: "", logs: "", passed: 0, count: 0 }, coverage: { report: "" }, validationReport: "", execution: { stdout: "", stderr: "", exitCode: 0, durationMs: 1, timedOut: false } }) as any,
      security: async () => ({ riskLevel: "CRITICAL", score: 0, findings: [{ rule: "SHELL-COMMAND", remediation: "Remove it." }], report: "Critical security risk.", recommendedFixes: ["Remove it."] }) as any,
    });
    expect(result.finalDecision).toBe("REJECT");
    expect(result.finalReport.riskReasons).toContain("Remove it.");
  });
});

function assertIntegratedWorkflowContract() {
  return runIntegratedWorkflow;
}

expect(assertIntegratedWorkflowContract).toBeTypeOf("function");
