import { randomUUID } from "node:crypto";
import { analyzeSecurityReport, type SecurityFinding as LegacyFinding, type SecurityReport as LegacyReport } from "./analyzer";
import type { LanguageId } from "../../shared/languageCapabilities";
import type { SecurityResult as DecisionSecurityResult, ValidationEvidenceItem } from "../validation/contracts";

export type SecurityStatus = "PASS" | "FINDINGS" | "INCONCLUSIVE" | "ERROR";
export type SecurityRiskLevel = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SecuritySeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SecurityConfidence = "LOW" | "MEDIUM" | "HIGH";
export type SecurityFindingState = "CONFIRMED" | "POTENTIAL" | "INCONCLUSIVE";
export type SecurityCategory = "COMMAND_INJECTION" | "SUBPROCESS" | "SQL_INJECTION" | "PATH_TRAVERSAL" | "SECRET" | "DESERIALIZATION" | "DYNAMIC_EXECUTION" | "FILESYSTEM" | "NETWORK" | "RESOURCE" | "SANDBOX" | "DEPENDENCY" | "PARSER";
export type IndependentSecurityFinding = {
  findingId: string;
  ruleId: string;
  category: SecurityCategory;
  severity: SecuritySeverity;
  confidence: SecurityConfidence;
  state: SecurityFindingState;
  language: LanguageId;
  file: string;
  line: number;
  column?: number;
  codeSnippet: string;
  description: string;
  remediation: string;
  evidence: string;
  engineVersion: string;
};
export type SecurityScoreBreakdown = { base: number; severityPenalty: number; confidenceAdjustment: number; findingCountPenalty: number; completenessPenalty: number; finalScore: number; executedRules: string[]; unsupportedRules: string[] };
export type SecurityResult = {
  securityRunId: string;
  status: SecurityStatus;
  riskLevel: SecurityRiskLevel;
  findings: IndependentSecurityFinding[];
  summary: string;
  scannedFiles: string[];
  scannedLines: number;
  duration: number;
  engineVersion: string;
  timestamp: number;
  score: number;
  scoreBreakdown: SecurityScoreBreakdown;
  executedRules: string[];
  unsupportedRules: string[];
  excludedFiles: string[];
  analysisStatus: LegacyReport["analysisStatus"];
  analysisStatusDetail: string;
};
export type SecurityPolicy = { critical: "REJECT" | "NEEDS_REVIEW"; high: "REJECT" | "NEEDS_REVIEW" | "WARNING"; medium: "NEEDS_REVIEW" | "WARNING"; low: "WARNING" };
export type SecurityRegressionClassification = "NEW_VULNERABILITY" | "VULNERABILITY_FIXED" | "VULNERABILITY_PERSISTED" | "NO_SECURITY_CHANGE";
export type SecurityRegression = { classification: SecurityRegressionClassification; ruleId: string; file: string; originalStatus: "PASS" | "FINDINGS"; repairedStatus: "PASS" | "FINDINGS"; details: string };

export const SECURITY_ENGINE_VERSION = "phase4-security-v1";
const severityWeight: Record<SecuritySeverity, number> = { LOW: 4, MEDIUM: 12, HIGH: 25, CRITICAL: 45 };
const confidenceFactor: Record<SecurityConfidence, number> = { LOW: 0.35, MEDIUM: 0.65, HIGH: 1 };
const categoryMap: Record<string, SecurityCategory> = { AST: "DYNAMIC_EXECUTION", SUBPROCESS: "SUBPROCESS", FILESYSTEM: "FILESYSTEM", NETWORK: "NETWORK", RESOURCE: "RESOURCE", SANDBOX: "SANDBOX", DEPENDENCY: "DEPENDENCY" };
const unsupportedRules = ["DEPENDENCY_SECURITY_DATABASE", "RUNTIME_NETWORK_SIGNALS", "PRIVATE_KEY_FULL_VALIDATION"];
const executedRules = ["LANGUAGE_AST_RULES", "SUBPROCESS_RULES", "FILESYSTEM_RULES", "NETWORK_RULES", "RESOURCE_RULES", "SECRET_RULES", "PARSER_STATUS_RULES"];

function redact(text: string): string { return text.replace(/(["'])(?:[^"'\\]|\\.){8,}\1/g, "$1[REDACTED]$1").replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|AKIA[0-9A-Z]{12,}|gh[pousr]_[A-Za-z0-9_]{8,})\b/g, "[REDACTED]"); }
function secretFindings(files: Array<{ path: string; content: string }>, language: LanguageId): IndependentSecurityFinding[] {
  const findings: IndependentSecurityFinding[] = [];
  const patterns = [/\b(api[_-]?key|token|password|passwd|secret|private[_-]?key)\s*[:=]\s*["'][^"']{8,}["']/i, /\bAKIA[0-9A-Z]{12,}\b/, /\bsk-[A-Za-z0-9_-]{8,}\b/];
  files.forEach(file => file.content.split(/\r?\n/).forEach((line, index) => patterns.forEach((pattern, patternIndex) => { if (!pattern.test(line)) return; findings.push({ findingId: `sf_${randomUUID()}`, ruleId: patternIndex === 1 ? "SECRET_AWS_ACCESS_KEY" : patternIndex === 2 ? "SECRET_API_KEY" : "HARDCODED_SECRET", category: "SECRET", severity: "CRITICAL", confidence: patternIndex === 0 ? "MEDIUM" : "HIGH", state: "POTENTIAL", language, file: file.path, line: index + 1, codeSnippet: redact(line.trim()), description: "A potential hardcoded credential or secret was detected; the secret value is redacted.", remediation: "Move credentials to a managed secret store and rotate the exposed value.", evidence: redact(line.trim()), engineVersion: SECURITY_ENGINE_VERSION }); }))); 
  return findings;
}

function convertFinding(finding: LegacyFinding, language: LanguageId): IndependentSecurityFinding | null {
  if (finding.kind !== "VULNERABILITY") return null;
  const severity: SecuritySeverity = finding.severity === "INFO" ? "LOW" : finding.severity;
  const category = categoryMap[finding.category ?? "AST"] ?? "PARSER";
  const highConfidence = ["PY-EVAL", "PY-EXEC", "SHELL-TRUE", "JS-EVAL", "TS-EVAL"].includes(finding.rule);
  return { findingId: `sf_${randomUUID()}`, ruleId: finding.rule, category, severity, confidence: highConfidence ? "HIGH" : "MEDIUM", state: highConfidence ? "CONFIRMED" : "POTENTIAL", language, file: finding.file, line: finding.line, codeSnippet: redact(finding.affectedCode ?? ""), description: finding.message, remediation: finding.remediation, evidence: redact(finding.affectedCode ?? finding.message), engineVersion: SECURITY_ENGINE_VERSION };
}

function riskFromFindings(findings: IndependentSecurityFinding[]): SecurityRiskLevel { if (findings.some(item => item.severity === "CRITICAL" && item.confidence !== "LOW")) return "CRITICAL"; if (findings.some(item => item.severity === "HIGH")) return "HIGH"; if (findings.some(item => item.severity === "MEDIUM")) return "MEDIUM"; if (findings.some(item => item.severity === "LOW")) return "LOW"; return "NONE"; }
function buildScore(findings: IndependentSecurityFinding[], complete: boolean): SecurityScoreBreakdown { const severityPenalty = findings.reduce((sum, item) => sum + severityWeight[item.severity], 0); const confidenceAdjustment = findings.reduce((sum, item) => sum + severityWeight[item.severity] * (1 - confidenceFactor[item.confidence]), 0); const findingCountPenalty = Math.min(20, Math.max(0, findings.length - 1) * 2); const completenessPenalty = complete ? 0 : 15; const finalScore = Math.max(0, Math.min(100, Math.round(100 - severityPenalty + confidenceAdjustment - findingCountPenalty - completenessPenalty))); return { base: 100, severityPenalty, confidenceAdjustment, findingCountPenalty, completenessPenalty, finalScore, executedRules: [...executedRules], unsupportedRules: [...unsupportedRules] }; }

export async function analyzeIndependentSecurity(files: Array<{ path: string; content: string }>, language: LanguageId, timestamp = Date.now()): Promise<SecurityResult> {
  const started = Date.now();
  try {
    const legacy = await analyzeSecurityReport(files, language);
    const findings = [...legacy.findings.map(item => convertFinding(item, language)).filter((item): item is IndependentSecurityFinding => Boolean(item)), ...secretFindings(files, language)];
    const unique = Array.from(new Map(findings.map(item => [`${item.ruleId}:${item.file}:${item.line}`, item])).values());
    const complete = legacy.analysisStatus === "SUPPORTED";
    const scoreBreakdown = buildScore(unique, complete);
    const riskLevel = riskFromFindings(unique);
    const status: SecurityStatus = legacy.analysisStatus === "PARSING_FAILURE" ? "INCONCLUSIVE" : legacy.analysisStatus === "ANALYSIS_UNAVAILABLE" ? "INCONCLUSIVE" : unique.length ? "FINDINGS" : "PASS";
    return { securityRunId: `sec_${randomUUID()}`, status, riskLevel, findings: unique, summary: `${status}: scanned ${files.length} files and ${files.reduce((sum, file) => sum + file.content.split(/\r?\n/).length, 0)} lines; ${unique.length} deterministic findings.`, scannedFiles: files.map(file => file.path), scannedLines: files.reduce((sum, file) => sum + file.content.split(/\r?\n/).length, 0), duration: Date.now() - started, engineVersion: SECURITY_ENGINE_VERSION, timestamp, score: scoreBreakdown.finalScore, scoreBreakdown, executedRules: [...executedRules], unsupportedRules: [...unsupportedRules], excludedFiles: [], analysisStatus: legacy.analysisStatus, analysisStatusDetail: legacy.analysisStatusDetail };
  } catch (error) { return { securityRunId: `sec_${randomUUID()}`, status: "ERROR", riskLevel: "CRITICAL", findings: [], summary: `Security engine error: ${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}`, scannedFiles: files.map(file => file.path), scannedLines: 0, duration: Date.now() - started, engineVersion: SECURITY_ENGINE_VERSION, timestamp, score: 0, scoreBreakdown: buildScore([], false), executedRules: [], unsupportedRules: [...unsupportedRules], excludedFiles: [], analysisStatus: "PARSING_FAILURE", analysisStatusDetail: "Security analysis failed before a complete result was produced." }; }
}

export function securityResultToValidationEvidence(result: SecurityResult, observedAt = result.timestamp): ValidationEvidenceItem[] { const runEvidence: ValidationEvidenceItem = { evidenceType: "security", status: result.status === "PASS" ? "PASS" : result.status === "INCONCLUSIVE" ? "NOT_AVAILABLE" : result.status === "ERROR" ? "ERROR" : "FAIL", details: JSON.stringify({ securityRunId: result.securityRunId, status: result.status, riskLevel: result.riskLevel, score: result.score, scoreBreakdown: result.scoreBreakdown, scannedFiles: result.scannedFiles, scannedLines: result.scannedLines, executedRules: result.executedRules, unsupportedRules: result.unsupportedRules, summary: result.summary }), observedAt, reproducibleId: result.securityRunId }; return [runEvidence, ...result.findings.map(finding => ({ evidenceType: "security" as const, status: "FAIL" as const, details: JSON.stringify(finding), observedAt, reproducibleId: finding.findingId }))]; }

export function compareSecurityResults(original: SecurityResult, repaired: SecurityResult): SecurityRegression[] { const keys = new Set([...original.findings, ...repaired.findings].map(item => `${item.ruleId}:${item.file}`)); return Array.from(keys).map(key => { const [ruleId, file] = key.split(":"); const before = original.findings.some(item => item.ruleId === ruleId && item.file === file); const after = repaired.findings.some(item => item.ruleId === ruleId && item.file === file); const classification: SecurityRegressionClassification = !before && after ? "NEW_VULNERABILITY" : before && !after ? "VULNERABILITY_FIXED" : before ? "VULNERABILITY_PERSISTED" : "NO_SECURITY_CHANGE"; return { classification, ruleId, file, originalStatus: before ? "FINDINGS" : "PASS", repairedStatus: after ? "FINDINGS" : "PASS", details: `${ruleId} is ${classification.toLowerCase().replaceAll("_", " ")}.` }; }); }

export function toDecisionSecurityResult(result: SecurityResult): DecisionSecurityResult { return { securityRunId: result.securityRunId, score: result.score, riskLevel: result.riskLevel === "NONE" ? "LOW" : result.riskLevel, findings: result.findings.map(item => ({ severity: item.severity, rule: item.ruleId, detail: `${item.file}:${item.line} ${item.description}` })) }; }

export function applySecurityPolicy(result: SecurityResult, policy: SecurityPolicy = { critical: "REJECT", high: "NEEDS_REVIEW", medium: "NEEDS_REVIEW", low: "WARNING" }): "SAFE" | "RISK" | "NEEDS_REVIEW" { if (result.status === "ERROR") return "RISK"; if (result.findings.some(item => item.severity === "CRITICAL" && policy.critical === "REJECT")) return "RISK"; if (result.findings.some(item => item.severity === "HIGH" && policy.high !== "WARNING")) return "NEEDS_REVIEW"; if (result.findings.some(item => item.severity === "MEDIUM" && policy.medium === "NEEDS_REVIEW")) return "NEEDS_REVIEW"; return result.findings.length ? "NEEDS_REVIEW" : "SAFE"; }
