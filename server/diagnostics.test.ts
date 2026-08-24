import { describe, expect, it } from "vitest";
import { DiagnosticStore, parseCompilerDiagnostics, type Diagnostic } from "./diagnostics";

describe("Phase 3 diagnostics", () => {
  it("parses Python syntax locations without inventing columns", () => {
    const diagnostics = parseCompilerDiagnostics("python", "  File \"main.py\", line 2\n    print(\n         ^\nSyntaxError: '(' was never closed", "main.py", 7, "session-python");
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ severity: "ERROR", filePath: "main.py", line: 2, column: -1, source: "compiler", code: "SyntaxError", revision: 7, sessionId: "session-python" });
  });

  it("parses C and C++ compiler diagnostics with severity and locations", () => {
    const c = parseCompilerDiagnostics("c", "main.c:4:5: error: expected ';'\nmain.c:5:2: warning: unused variable", "main.c", 3, "c-session");
    const cpp = parseCompilerDiagnostics("cpp", "main.cpp:8:9: error: use of undeclared identifier 'name'", "main.cpp", 4, "cpp-session");
    expect(c).toMatchObject([{ severity: "ERROR", line: 4, column: 5, code: "compiler.error" }, { severity: "WARNING", line: 5, column: 2 }]);
    expect(cpp[0]).toMatchObject({ severity: "ERROR", filePath: "main.cpp", line: 8, column: 9, source: "compiler" });
  });

  it("returns unavailable locations when output has no reliable source location", () => {
    const diagnostics = parseCompilerDiagnostics("python", "fatal: compiler unavailable", "main.py", 9, "session-no-location");
    expect(diagnostics[0]).toMatchObject({ line: -1, column: -1, filePath: null, severity: "ERROR" });
  });

  it("replaces only current revision diagnostics and clears stale entries", () => {
    const store = new DiagnosticStore();
    const diagnostic: Diagnostic = { diagnosticId: "d1", severity: "ERROR", message: "bad", filePath: "main.py", line: 1, column: 1, endLine: 1, endColumn: 2, source: "compiler", code: "E1", relatedInformation: [], revision: 1, sessionId: "s1" };
    store.replace({ workspaceId: "w1", filePath: "main.py", revision: 1, sessionId: "s1", diagnostics: [diagnostic] });
    expect(store.list("w1", "main.py", 1)).toHaveLength(1);
    expect(store.list("w1", "main.py", 2)).toHaveLength(0);
    store.clear("w1", "main.py");
    expect(store.list("w1")).toHaveLength(0);
  });
});
