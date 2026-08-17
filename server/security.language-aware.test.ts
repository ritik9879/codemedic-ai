import { describe, expect, it } from "vitest";
import { analyzeSecurityReport, type SecurityFindingKind } from "./security/analyzer";

describe("language-aware security analysis", () => {
  it.each([
    ["python", "main.py", "eval('1')", "ast"],
    ["c", "main.c", "#include <stdlib.h>\nint main(){ system(\"ls\"); return 0; }", "clang-ast"],
    ["cpp", "main.cpp", "#include <cstdlib>\nint main(){ std::system(\"ls\"); return 0; }", "clang++-ast"],
    ["javascript", "main.js", "eval('1');", "esprima"],
    ["typescript", "main.ts", "const value: string = 'x'; eval(value);", "typescript-compiler-api"],
  ] as const)("uses the requested parser for %s", async (language, path, content, parser) => {
    const report = await analyzeSecurityReport([{ path, content }], language);
    expect(report.parser).toBe(parser);
    expect(report.analysisStatus).toBe("SUPPORTED");
    expect(report.findings.some(finding => finding.kind === "VULNERABILITY")).toBe(true);
    expect(report.findings.every(finding => finding.kind === ("VULNERABILITY" satisfies SecurityFindingKind))).toBe(true);
  });

  it("separates unavailable analysis from vulnerabilities without critical severity", async () => {
    const report = await analyzeSecurityReport([{ path: "main.js", content: "eval('1');" }], "typescript");
    expect(report.analysisStatus).toBe("ANALYSIS_UNAVAILABLE");
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0].kind).toBe("ANALYSIS_UNAVAILABLE");
    expect(report.findings[0].severity).toBe("INFO");
    expect(report.findings[0].severity).not.toBe("CRITICAL");
  });

  it.each([
    ["python", "main.py", "def broken(:"],
    ["c", "main.c", "int main( { return 0; }"],
    ["cpp", "main.cpp", "int main( { return 0; }"],
    ["javascript", "main.js", "function broken( {"],
    ["typescript", "main.ts", "const broken: = 1;"],
  ] as const)("reports parser failure separately for %s", async (language, path, content) => {
    const report = await analyzeSecurityReport([{ path, content }], language);
    expect(report.analysisStatus).toBe("PARSING_FAILURE");
    expect(report.findings.some(finding => finding.kind === "PARSING_FAILURE")).toBe(true);
    expect(report.findings.every(finding => finding.severity !== "CRITICAL")).toBe(true);
  });

  it("treats an unknown language as unavailable, not vulnerable", async () => {
    const report = await analyzeSecurityReport([{ path: "Main.java", content: "class Main {}" }], "java" as never);
    expect(report.analysisStatus).toBe("ANALYSIS_UNAVAILABLE");
    expect(report.findings[0].kind).toBe("ANALYSIS_UNAVAILABLE");
    expect(report.findings[0].severity).toBe("INFO");
  });
});

// Keep the parser contract executable even when a report has no findings.
it("always exposes a parser label in a clean report", async () => {
  const report = await analyzeSecurityReport([{ path: "main.py", content: "print('safe')" }], "python");
  expect(report.parser).toBe("ast");
  expect(report.findings).toEqual([]);
});
