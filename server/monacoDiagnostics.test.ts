import { describe, expect, it } from "vitest";
import { diagnosticToMarker, diagnosticSeverityToMonaco } from "../client/src/lib/monacoDiagnostics";

describe("Monaco diagnostic mapping", () => {
  it("maps every backend severity to the matching Monaco marker severity", () => {
    expect(["ERROR", "WARNING", "INFO", "HINT"].map(diagnosticSeverityToMonaco)).toEqual([8, 4, 3, 1]);
  });

  it("maps truthful locations and keeps unavailable locations unavailable", () => {
    expect(diagnosticToMarker({ diagnosticId: "d", severity: "ERROR", message: "bad", filePath: "main.py", line: 2, column: 3, endLine: 2, endColumn: 4, source: "compiler", code: "E", relatedInformation: [], revision: 1, sessionId: "s" })).toMatchObject({ startLineNumber: 2, startColumn: 3, message: "bad" });
    expect(diagnosticToMarker({ diagnosticId: "d2", severity: "ERROR", message: "unknown", filePath: null, line: -1, column: -1, endLine: -1, endColumn: -1, source: "compiler", code: "E", relatedInformation: [], revision: 1, sessionId: "s" })).toBeNull();
  });
});
