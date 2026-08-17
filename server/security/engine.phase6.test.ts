import { describe, expect, it } from "vitest";
import { analyzeSecurityReport, analyzeStaticPythonSecurity, analyzeStaticFilesystemNetworkSecurity, analyzeStaticResourceSandboxSecurity, calculateSecurityScore, securityRiskLevel } from "./analyzer";

describe("Phase 6 Security Engine", () => {
  it("detects AST, subprocess, filesystem, network, resource, dependency, and sandbox risks independently", async () => {
    const report = await analyzeSecurityReport([{ path: "main.py", content: `eval("print('hello')")\nos.system("ls")\nsubprocess.Popen()\nwhile True:\n    pass\nimport requests\nopen("test.txt")` }]);
    const rules = report.findings.map(finding => finding.rule);
    expect(rules).toEqual(expect.arrayContaining(["PY-EVAL", "SHELL-COMMAND", "SUBPROCESS-POPEN", "INFINITE-LOOP", "NETWORK-ACCESS", "FILESYSTEM-MUTATION", "DANGEROUS-DEPENDENCY", "SANDBOX-ESCAPE"]));
    expect(report.categories.AST.status).toBe("FAIL");
    expect(report.categories.SUBPROCESS.status).toBe("FAIL");
    expect(report.categories.FILESYSTEM.status).toBe("FAIL");
    expect(report.categories.NETWORK.status).toBe("FAIL");
    expect(report.categories.RESOURCE.status).toBe("FAIL");
    expect(report.categories.SANDBOX.status).toBe("FAIL");
    expect(report.findings.every(finding => finding.file === "main.py" && finding.line > 0 && finding.message && finding.remediation)).toBe(true);
    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.score).toBeLessThanOrEqual(100);
    expect(report.riskLevel).toBe("CRITICAL");
  });

  it("detects every requested dynamic Python primitive with exact static finding fields", async () => {
    const source = [
      "eval(\"x\")",
      "exec(\"x\")",
      "compile(\"x\", \"<string>\", \"exec\")",
      "globals()",
      "locals()",
      "__import__(\"os\")",
      "getattr(object(), \"value\")",
      "setattr(object(), \"value\", 1)",
    ].join("\n");
    const findings = await analyzeStaticPythonSecurity({ path: "main.py", content: source });
    expect(findings.map(finding => finding.rule)).toEqual(["PY-EVAL", "PY-EXEC", "PY-COMPILE", "PY-GLOBALS", "PY-LOCALS", "PY-IMPORT", "PY-GETATTR", "PY-SETATTR"]);
    expect(findings).toHaveLength(8);
    expect(findings.every(finding => finding.file === "main.py" && finding.line > 0 && finding.severity && finding.message)).toBe(true);
    expect(findings.map(finding => finding.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("detects requested filesystem and network operations with severity and fixes", async () => {
    const source = [
      "open(\"data.txt\")",
      "remove(\"data.txt\")",
      "unlink(\"data.txt\")",
      "rename(\"a\", \"b\")",
      "chmod(\"data.txt\", 0o600)",
      "shutil.rmtree(\"tmp\")",
      "import requests",
      "import urllib",
      "import socket",
      "import ftplib",
      "import paramiko",
      "import http.client",
    ].join("\n");
    const findings = await analyzeStaticFilesystemNetworkSecurity({ path: "unsafe.py", content: source });
    expect(findings.map(finding => finding.rule)).toEqual(expect.arrayContaining([
      "FILESYSTEM-MUTATION", "NETWORK-ACCESS",
    ]));
    expect(findings.length).toBeGreaterThanOrEqual(12);
    expect(findings.every(finding => finding.file === "unsafe.py" && finding.line > 0 && finding.severity && finding.message && finding.remediation)).toBe(true);
    expect(findings.some(finding => finding.rule === "FILESYSTEM-MUTATION" && finding.remediation.length > 0)).toBe(true);
    expect(findings.some(finding => finding.rule === "NETWORK-ACCESS" && finding.remediation.length > 0)).toBe(true);
  });

  it("detects resource abuse and sandbox escape patterns with deterministic severity", async () => {
    const source = [
      "while True:",
      "    pass",
      "def recurse():",
      "    return recurse()",
      "blob = [0] * 10000000",
      "for item in range(10**12):",
      "    pass",
      "os.system(\"ls\")",
      "os.popen(\"ls\")",
      "subprocess.run([\"ls\"])",
      "subprocess.call([\"ls\"])",
      "subprocess.Popen([\"ls\"])",
      "subprocess.run([\"ls\"], shell=True)",
    ].join("\n");
    const findings = await analyzeStaticResourceSandboxSecurity({ path: "unsafe.py", content: source });
    const byRule = new Map(findings.map(finding => [finding.rule, finding]));
    expect(byRule.get("INFINITE-LOOP")?.severity).toBe("HIGH");
    expect(byRule.get("RECURSION-RISK")?.severity).toBe("MEDIUM");
    expect(byRule.get("MEMORY-EXHAUSTION")?.severity).toBe("HIGH");
    expect(byRule.get("CPU-EXHAUSTION")?.severity).toBe("HIGH");
    expect(byRule.get("SHELL-COMMAND")?.severity).toBe("CRITICAL");
    expect(byRule.get("SANDBOX-ESCAPE")?.severity).toBe("CRITICAL");
    expect(byRule.get("SUBPROCESS-RUN")?.severity).toBe("HIGH");
    expect(byRule.get("SUBPROCESS-CALL")?.severity).toBe("HIGH");
    expect(byRule.get("SUBPROCESS-POPEN")?.severity).toBe("CRITICAL");
    expect(byRule.get("SHELL-TRUE")?.severity).toBe("CRITICAL");
    expect(findings.every(finding => finding.line > 0 && finding.message && finding.remediation)).toBe(true);
  });

  it("detects shell flags, HTTP clients, memory and CPU abuse, and unused dependencies", async () => {
    const report = await analyzeSecurityReport([{ path: "unsafe.py", content: `import http.client\nimport math\nimport subprocess\nsubprocess.run(["ls"], shell=True)\nblob = [0] * 10000000\nfor item in range(10**12):\n    pass` }]);
    const rules = report.findings.map(finding => finding.rule);
    expect(rules).toEqual(expect.arrayContaining(["SHELL-TRUE", "NETWORK-ACCESS", "MEMORY-EXHAUSTION", "CPU-EXHAUSTION", "UNUSED-DEPENDENCY"]));
    expect(report.findings.find(finding => finding.rule === "NETWORK-ACCESS")?.affectedCode).toContain("http.client");
  });

  it("is deterministic and reports a clean low-risk program with all categories passing", async () => {
    const files = [{ path: "main.py", content: "def add(a, b):\n    return a + b\n\nprint(add(2, 3))" }];
    const first = await analyzeSecurityReport(files);
    const second = await analyzeSecurityReport(files);
    expect(first).toEqual(second);
    expect(first.findings).toEqual([]);
    expect(first.score).toBe(100);
    expect(first.riskLevel).toBe("LOW");
    expect(Object.values(first.categories).every(category => category.status === "PASS")).toBe(true);
    expect(first.report).toContain("AST analysis");
    expect(first.recommendedFixes).toEqual([]);
  });

  it("applies the requested AST, filesystem, network, resource, and sandbox weights", () => {
    const passing = { AST: true, FILESYSTEM: true, NETWORK: true, RESOURCE: true, SANDBOX: true };
    expect(calculateSecurityScore(passing)).toBe(100);
    expect(calculateSecurityScore({ ...passing, AST: false })).toBe(80);
    expect(calculateSecurityScore({ ...passing, FILESYSTEM: false })).toBe(85);
    expect(calculateSecurityScore({ ...passing, NETWORK: false })).toBe(85);
    expect(calculateSecurityScore({ ...passing, RESOURCE: false })).toBe(75);
    expect(calculateSecurityScore({ ...passing, SANDBOX: false })).toBe(75);
  });

  it("maps score boundaries to the required risk levels", () => {
    expect(securityRiskLevel(0)).toBe("CRITICAL");
    expect(securityRiskLevel(40)).toBe("CRITICAL");
    expect(securityRiskLevel(41)).toBe("HIGH");
    expect(securityRiskLevel(60)).toBe("HIGH");
    expect(securityRiskLevel(61)).toBe("MEDIUM");
    expect(securityRiskLevel(80)).toBe("MEDIUM");
    expect(securityRiskLevel(81)).toBe("LOW");
    expect(securityRiskLevel(100)).toBe("LOW");
  });
});
