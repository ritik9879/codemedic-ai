import type { RuntimeLanguage } from "../execution/runner";

export type EvidenceStatus = "PASS" | "FAIL" | "NOT_CONFIGURED" | "NOT_AVAILABLE" | "ERROR";
export type ValidationStatus = "VALID" | "INVALID" | "INCONCLUSIVE" | "ERROR";
export type Decision = "ACCEPT" | "REJECT" | "NEEDS_REVIEW";
export type EvidenceType = "syntax" | "compilation" | "execution" | "tests" | "regression" | "stdout" | "stderr" | "exitCode" | "timeout" | "runtimeError" | "coverage" | "mutation" | "security" | "differential";

export type RepairProposal = {
  originalCode: string;
  repairedCode: string;
  language: RuntimeLanguage;
  repairExplanation: string;
  changedLocations: string[];
  repairMetadata: Record<string, string>;
};

export type ValidationRequest = {
  originalCode: string;
  repairedCode: string;
  language: RuntimeLanguage;
  testConfiguration: Record<string, unknown>;
  executionConfiguration: Record<string, unknown>;
  validationConfiguration: Record<string, unknown>;
};

export type ValidationEvidenceItem = {
  status: EvidenceStatus;
  evidenceType: EvidenceType;
  details: string;
  observedAt: number;
  reproducibleId?: string;
};

export type ValidationScore = {
  rawEvidence: ValidationEvidenceItem[];
  categoryResults: Record<string, EvidenceStatus>;
  categoryContributions: Record<string, number>;
  finalScore: number;
  missingEvidence: string[];
};

export type ValidationResult = {
  validationRunId: string;
  language: RuntimeLanguage;
  validationStatus: ValidationStatus;
  validationScore: number;
  evidence: ValidationEvidenceItem[];
  passedChecks: string[];
  failedChecks: string[];
  unavailableChecks: string[];
  errors: string[];
  timestamp: number;
  validatorVersion: string;
  score: ValidationScore;
};

export type SecurityFinding = { severity: "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; rule: string; detail: string };
export type SecurityResult = { securityRunId: string; score: number; riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; findings: SecurityFinding[] };
export type DecisionResult = { decision: Decision; validationScore: number; securityScore: number; reasons: string[]; timestamp: number };

const SCORE_WEIGHTS: Record<string, number> = { syntax: 10, compilation: 10, execution: 20, tests: 20, regression: 15, differential: 10, coverage: 10, mutation: 5 };
const REQUIRED_CATEGORIES = Object.keys(SCORE_WEIGHTS);

export function createRepairProposal(input: { originalCode: string; repairedCode: string; language: RuntimeLanguage; repairExplanation: string; changedLocations?: string[]; repairMetadata?: Record<string, unknown> }): RepairProposal {
  const metadata = Object.fromEntries(Object.entries(input.repairMetadata ?? {}).filter(([key, value]) => key !== "validationScore" && key !== "validationStatus" && key !== "securityStatus" && key !== "finalDecision" && key !== "decision" && typeof value === "string").map(([key, value]) => [key, value as string]));
  return { originalCode: input.originalCode, repairedCode: input.repairedCode, language: input.language, repairExplanation: input.repairExplanation, changedLocations: input.changedLocations ?? [], repairMetadata: metadata };
}

export function calculateDeterministicValidationScore(evidence: ValidationEvidenceItem[]): ValidationScore {
  const categoryResults: Record<string, EvidenceStatus> = {};
  const categoryContributions: Record<string, number> = {};
  const missingEvidence: string[] = [];
  for (const category of REQUIRED_CATEGORIES) {
    const item = evidence.find(candidate => candidate.evidenceType === category);
    const status = item?.status ?? "NOT_AVAILABLE";
    categoryResults[category] = status;
    if (status === "PASS") categoryContributions[category] = SCORE_WEIGHTS[category];
    else categoryContributions[category] = 0;
    if (!item || status === "NOT_AVAILABLE" || status === "NOT_CONFIGURED") missingEvidence.push(category);
  }
  const finalScore = Object.values(categoryContributions).reduce((sum, value) => sum + value, 0);
  return { rawEvidence: evidence.map(item => ({ ...item })), categoryResults, categoryContributions, finalScore, missingEvidence };
}

export function buildValidationResult(input: { validationRunId: string; language: RuntimeLanguage; validatorVersion: string; evidence: ValidationEvidenceItem[]; timestamp?: number }): ValidationResult {
  const score = calculateDeterministicValidationScore(input.evidence);
  const passedChecks = input.evidence.filter(item => item.status === "PASS").map(item => item.evidenceType);
  const failedChecks = input.evidence.filter(item => item.status === "FAIL" || item.status === "ERROR").map(item => item.evidenceType);
  const unavailableChecks = Array.from(new Set([...score.missingEvidence, ...input.evidence.filter(item => item.status === "NOT_AVAILABLE" || item.status === "NOT_CONFIGURED").map(item => item.evidenceType)]));
  const errors = input.evidence.filter(item => item.status === "ERROR").map(item => item.details);
  const hasFailure = failedChecks.length > 0;
  const hasErrors = errors.length > 0;
  const validationStatus: ValidationStatus = hasErrors ? "ERROR" : hasFailure ? "INVALID" : unavailableChecks.length ? "INCONCLUSIVE" : "VALID";
  return { validationRunId: input.validationRunId, language: input.language, validationStatus, validationScore: score.finalScore, evidence: input.evidence.map(item => ({ ...item })), passedChecks, failedChecks, unavailableChecks, errors, timestamp: input.timestamp ?? Date.now(), validatorVersion: input.validatorVersion, score };
}

export function createDecision(validation: ValidationResult, security: SecurityResult): DecisionResult {
  const reasons: string[] = [];
  if (validation.validationStatus === "INVALID" || validation.validationStatus === "ERROR") reasons.push(`Validation status is ${validation.validationStatus}.`);
  if (validation.validationStatus === "INCONCLUSIVE") reasons.push("Validation evidence is insufficient for acceptance.");
  if (security.riskLevel === "CRITICAL" || security.findings.some(finding => finding.severity === "CRITICAL")) reasons.push("A critical security finding vetoes acceptance.");
  if (security.riskLevel === "HIGH") reasons.push("High security risk requires rejection pending remediation.");
  const decision: Decision = reasons.some(reason => reason.includes("critical") || reason.includes("Validation status is INVALID") || reason.includes("Validation status is ERROR") || reason.includes("High security")) ? "REJECT" : reasons.length ? "NEEDS_REVIEW" : "ACCEPT";
  return { decision, validationScore: validation.validationScore, securityScore: security.score, reasons, timestamp: Date.now() };
}
