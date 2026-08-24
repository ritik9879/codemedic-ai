import type { Diagnostic, DiagnosticSeverity } from "../../../server/diagnostics";
import type { Problem } from "./problemParser";

export type MonacoMarker = { severity: number; message: string; startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number; code?: string };

export function diagnosticSeverityToMonaco(severity: DiagnosticSeverity) { return severity === "ERROR" ? 8 : severity === "WARNING" ? 4 : severity === "INFO" ? 3 : 1; }
export function diagnosticToMarker(diagnostic: Diagnostic): MonacoMarker | null {
  if (diagnostic.line < 1 || diagnostic.column < 1) return null;
  return { severity: diagnosticSeverityToMonaco(diagnostic.severity), message: diagnostic.message, startLineNumber: diagnostic.line, startColumn: diagnostic.column, endLineNumber: diagnostic.endLine > 0 ? diagnostic.endLine : diagnostic.line, endColumn: diagnostic.endColumn > 0 ? diagnostic.endColumn : diagnostic.column + 1, code: diagnostic.code };
}
export function diagnosticsToMarkers(diagnostics: Diagnostic[]) { return diagnostics.flatMap(diagnostic => { const marker = diagnosticToMarker(diagnostic); return marker ? [marker] : []; }); }
export function problemToMarker(problem: Problem): MonacoMarker | null {
  if (!problem.locationKnown || !problem.line || !problem.column) return null;
  return { severity: problem.severity === "error" ? 8 : problem.severity === "warning" ? 4 : problem.severity === "info" ? 3 : 1, message: problem.message, startLineNumber: problem.line, startColumn: problem.column, endLineNumber: problem.line, endColumn: problem.column + 1 };
}
