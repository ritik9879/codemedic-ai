import { describe, expect, it } from "vitest";
import { analyzeIndependentSecurity, applySecurityPolicy, compareSecurityResults, securityResultToValidationEvidence } from "./engine";

describe("Phase 4 independent security engine", () => {
  it("returns a strict clean result without claiming absolute security", async () => {
    const result = await analyzeIndependentSecurity([{ path: "main.py", content: "def add(a, b):\n    return a + b\n\nprint(add(2, 3))\n" }], "python", 123);
    expect(result.securityRunId).toMatch(/^sec_/);
    expect(result.status).toBe("PASS");
    expect(result.riskLevel).toBe("NONE");
    expect(result.findings).toEqual([]);
    expect(result.scannedFiles).toEqual(["main.py"]);
    expect(result.scannedLines).toBe(5);
    expect(result.scoreBreakdown.finalScore).toBe(100);
    expect(result.summary).toContain("scanned 1 files");
  });

  it("uses AST-aware findings and ignores dangerous keywords in comments and strings", async () => {
    const source = "# eval('not code')\nmessage = 'exec(\\\"not code\\\")'\nvalue = eval(user_input)\n";
    const result = await analyzeIndependentSecurity([{ path: "main.py", content: source }], "python");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].ruleId).toBe("PY-EVAL");
    expect(result.findings[0].state).toBe("CONFIRMED");
    expect(result.findings[0].confidence).toBe("HIGH");
    expect(result.findings[0].line).toBe(3);
  });

  it("detects and redacts potential secrets from findings and evidence", async () => {
    const result = await analyzeIndependentSecurity([{ path: "config.py", content: "api_key = 'sk-THISMUSTNOTBEEXPOSED'\n" }], "python");
    expect(result.status).toBe("FINDINGS");
    expect(result.findings.some(item => item.ruleId === "HARDCODED_SECRET")).toBe(true);
    expect(JSON.stringify(result)).not.toContain("sk-THISMUSTNOTBEEXPOSED");
    expect(result.findings[0].codeSnippet).toContain("[REDACTED]");
  });

  it("separates severity from confidence and converts backend findings to evidence", async () => {
    const result = await analyzeIndependentSecurity([{ path: "main.py", content: "open(user_path)\n" }], "python");
    const finding = result.findings.find(item => item.ruleId === "FILESYSTEM-MUTATION");
    expect(finding?.severity).toBe("HIGH");
    expect(finding?.confidence).toBe("MEDIUM");
    const evidence = securityResultToValidationEvidence(result, 456);
    expect(evidence[0].evidenceType).toBe("security");
    expect(evidence[0].reproducibleId).toBe(result.securityRunId);
    expect(evidence.some(item => item.reproducibleId === finding?.findingId)).toBe(true);
  });

  it("reports unsupported language analysis explicitly", async () => {
    const result = await analyzeIndependentSecurity([{ path: "Main.java", content: "class Main {}" }], "java");
    expect(result.status).toBe("INCONCLUSIVE");
    expect(result.analysisStatus).toBe("ANALYSIS_UNAVAILABLE");
    expect(result.riskLevel).toBe("NONE");
    expect(result.findings).toEqual([]);
    expect(securityResultToValidationEvidence(result)[0].status).toBe("NOT_AVAILABLE");
  });

  it("classifies actual original-versus-repaired security changes deterministically", async () => {
    const original = await analyzeIndependentSecurity([{ path: "main.py", content: "eval(user_input)\n" }], "python");
    const repaired = await analyzeIndependentSecurity([{ path: "main.py", content: "value = user_input\nprint(value)\n" }], "python");
    const fixed = compareSecurityResults(original, repaired);
    expect(fixed.some(item => item.classification === "VULNERABILITY_FIXED" && item.ruleId === "PY-EVAL")).toBe(true);
    const introduced = compareSecurityResults(repaired, original);
    expect(introduced.some(item => item.classification === "NEW_VULNERABILITY" && item.ruleId === "PY-EVAL")).toBe(true);
  });

  it("keeps critical policy separate from detection and produces risk policy output", async () => {
    const result = await analyzeIndependentSecurity([{ path: "main.py", content: "exec(user_input)\n" }], "python");
    expect(applySecurityPolicy(result)).toBe("RISK");
    expect(applySecurityPolicy(result, { critical: "NEEDS_REVIEW", high: "WARNING", medium: "WARNING", low: "WARNING" })).toBe("NEEDS_REVIEW");
  });
});
