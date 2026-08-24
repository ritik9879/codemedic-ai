import type { LanguageId } from "../shared/languageCapabilities";

export type DiagnosticSeverity = "ERROR" | "WARNING" | "INFO" | "HINT";
export type DiagnosticLifecycle = "IDLE" | "RUNNING" | "DIAGNOSTICS_RECEIVED" | "DISPLAYED" | "REPLACED" | "CLEARED";
export type Diagnostic = {
  diagnosticId: string;
  severity: DiagnosticSeverity;
  message: string;
  filePath: string | null;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  source: "compiler" | "runtime";
  code: string;
  relatedInformation: Array<{ message: string; filePath?: string; line?: number; column?: number }>;
  revision: number;
  sessionId: string;
};
export type DiagnosticBatch = { workspaceId: string; filePath: string; revision: number; sessionId: string; diagnostics: Diagnostic[] };

const UNKNOWN = -1;
function idFor(input: string) { return `diag_${Buffer.from(input).toString("hex").slice(0, 24)}`; }
function severityOf(raw: string | undefined): DiagnosticSeverity { return raw === "warning" ? "WARNING" : raw === "note" || raw === "info" ? "INFO" : "ERROR"; }
function sourceCode(message: string, severity: DiagnosticSeverity) { const match = /^([A-Za-z][A-Za-z0-9_]+):/.exec(message.trim()); return match?.[1] ?? `compiler.${severity.toLowerCase()}`; }
function unavailable(message: string, source: Diagnostic["source"], revision: number, sessionId: string, filePath: string | null): Diagnostic { return { diagnosticId: idFor(`${source}:${message}:${revision}:${sessionId}`), severity: "ERROR", message: message.trim() || "Unknown diagnostic", filePath: null, line: UNKNOWN, column: UNKNOWN, endLine: UNKNOWN, endColumn: UNKNOWN, source, code: source === "runtime" ? "runtime.error" : "compiler.error", relatedInformation: [], revision, sessionId }; }

export function parseCompilerDiagnostics(language: LanguageId, output: string, fallbackFilePath: string | null, revision: number, sessionId: string): Diagnostic[] {
  const text = output.trim();
  if (!text) return [];
  const diagnostics: Diagnostic[] = [];
  if (language === "python") {
    const match = /File ["']([^"']+)["'], line (\d+)/.exec(text);
    if (match) {
      const message = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).at(-1) ?? text;
      diagnostics.push({ diagnosticId: idFor(`${match[1]}:${match[2]}:${message}:${revision}:${sessionId}`), severity: "ERROR", message, filePath: match[1], line: Number(match[2]), column: UNKNOWN, endLine: Number(match[2]), endColumn: UNKNOWN, source: "compiler", code: message.split(":")[0] || "SyntaxError", relatedInformation: [], revision, sessionId });
      return diagnostics;
    }
  }
  const pattern = /^(.*?):(\d+):(\d+):\s*(?:(error|warning|note|info):\s*)?(.*)$/gm;
  for (const match of Array.from(text.matchAll(pattern))) {
    const severity = severityOf(match[4]);
    const message = match[5].trim();
    diagnostics.push({ diagnosticId: idFor(`${match[1]}:${match[2]}:${match[3]}:${message}:${revision}:${sessionId}`), severity, message, filePath: match[1] || fallbackFilePath, line: Number(match[2]), column: Number(match[3]), endLine: Number(match[2]), endColumn: Number(match[3]) + 1, source: "compiler", code: sourceCode(message, severity), relatedInformation: [], revision, sessionId });
  }
  return diagnostics.length ? diagnostics : [unavailable(text, "compiler", revision, sessionId, fallbackFilePath)];
}

export class DiagnosticStore {
  private readonly batches = new Map<string, DiagnosticBatch>();
  replace(batch: DiagnosticBatch) { this.batches.set(`${batch.workspaceId}:${batch.filePath}`, batch); }
  list(workspaceId: string, filePath?: string, revision?: number) { return Array.from(this.batches.values()).filter(batch => batch.workspaceId === workspaceId && (!filePath || batch.filePath === filePath) && (revision === undefined || batch.revision === revision)).flatMap(batch => batch.diagnostics); }
  clear(workspaceId: string, filePath?: string) { for (const key of Array.from(this.batches.keys())) if (key.startsWith(`${workspaceId}:`) && (!filePath || key === `${workspaceId}:${filePath}`)) this.batches.delete(key); }
}
