import type { SecurityFinding } from "../security/analyzer";

export type Verdict = "PASS" | "REVIEW" | "REJECT";
export type ValidationSummary = { syntaxOk: boolean; executionOk: boolean; testsOk: boolean; complete: boolean; timedOut: boolean };
export type RiskDecision = { score: number; validationScore: number; securityScore: number; verdict: Verdict; recommendations: string[] };

function validationScore(validation: ValidationSummary): number {
  const score = (validation.syntaxOk ? 10 : 0) + (validation.executionOk ? 25 : 0) + (validation.testsOk ? 20 : 0) + (validation.complete ? 25 : 0) + (validation.timedOut ? 0 : 10);
  return Math.max(0, Math.min(100, score));
}

function securityScore(findings: SecurityFinding[]): number {
  const penalty = findings.reduce((sum, item) => sum + ({ INFO: 0, LOW: 2, MEDIUM: 8, HIGH: 16, CRITICAL: 30 }[item.severity] ?? 0), 0);
  return Math.max(0, 100 - penalty);
}

export function calculateRisk(validation: ValidationSummary, findings: SecurityFinding[]): RiskDecision {
  const validationScoreValue = validationScore(validation);
  const securityScoreValue = securityScore(findings);
  const recommendations: string[] = [];
  if (!validation.syntaxOk) recommendations.push("Resolve syntax errors before applying the candidate.");
  if (!validation.executionOk) recommendations.push("Reproduce and fix the original runtime failure.");
  if (!validation.testsOk) recommendations.push("Add or repair regression coverage for the failing behavior.");
  if (!validation.complete) recommendations.push("Repeat validation after all required stages are available.");
  if (validation.timedOut) recommendations.push("Reduce unbounded work and verify termination behavior.");
  if (findings.length) recommendations.push(...findings.slice(0, 3).map(f => `${f.severity}: ${f.remediation}`));
  const hasCritical = findings.some(f => f.severity === "CRITICAL");
  const hasReviewFinding = findings.some(f => f.severity === "HIGH" || f.severity === "MEDIUM");
  const verdict: Verdict = hasCritical || !validation.executionOk || !validation.syntaxOk || validation.timedOut
    ? "REJECT"
    : !validation.complete || !validation.testsOk || hasReviewFinding || validationScoreValue < 90
      ? "REVIEW"
      : "PASS";
  return { score: validationScoreValue, validationScore: validationScoreValue, securityScore: securityScoreValue, verdict, recommendations };
}
