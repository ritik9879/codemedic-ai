import { runProgram, type ExecutionResult, type RuntimeLanguage, type SourceFile } from "../execution/runner";
import { repairCodeWithFallback, type RepairModel, type RepairOutput } from "../repair/orchestrator";
import { buildValidationEvidence } from "../validation/evidence";
import { analyzeSecurityReport, type SecurityReport } from "../security/analyzer";
import type { LanguageId } from "../../shared/languageCapabilities";

type ValidationEvidence = Awaited<ReturnType<typeof buildValidationEvidence>>;

type WorkflowInput = {
  language: RuntimeLanguage;
  files: SourceFile[];
  stdin: string;
  error: string;
  model: RepairModel;
};

type WorkflowDependencies = {
  execute?: (language: RuntimeLanguage, files: SourceFile[], stdin: string) => Promise<ExecutionResult>;
  repair?: (input: WorkflowInput) => Promise<RepairOutput>;
  validate?: (language: RuntimeLanguage, files: SourceFile[], stdin: string) => Promise<ValidationEvidence>;
  security?: (files: SourceFile[], language?: LanguageId) => Promise<SecurityReport>;
};

export type IntegratedFinalReport = {
  originalCode: string;
  repairedCode: string;
  programOutput: { before: ExecutionResult; after: ExecutionResult };
  generatedTests: string;
  testOutput: string;
  validationReport: string;
  coverageReport: string;
  securityReport: string;
  riskReasons: string[];
  finalDecision: "AUTO_APPLY" | "NEEDS_REVIEW" | "REJECT";
};

export type IntegratedWorkflowResult = RepairOutput & {
  originalFiles: SourceFile[];
  originalExecution: ExecutionResult;
  evidence: ValidationEvidence;
  security: SecurityReport;
  finalDecision: IntegratedFinalReport["finalDecision"];
  finalReport: IntegratedFinalReport;
};

function fileText(files: SourceFile[]) {
  return files.map(file => `# ${file.path}\n${file.content}`).join("\n\n");
}

function normalizeDecision(value: unknown): IntegratedFinalReport["finalDecision"] {
  if (value === "AUTO_APPLY" || value === "PASS") return "AUTO_APPLY";
  if (value === "NEEDS_REVIEW" || value === "REVIEW") return "NEEDS_REVIEW";
  return "REJECT";
}

function decide(evidence: ValidationEvidence, security: SecurityReport) {
  if (security.riskLevel === "CRITICAL" || security.findings.some(finding => finding.severity === "CRITICAL")) return "REJECT" as const;
  return normalizeDecision((evidence as ValidationEvidence & { finalDecision?: unknown }).finalDecision ?? (evidence as ValidationEvidence & { decision?: unknown }).decision);
}

export async function runIntegratedWorkflow(input: WorkflowInput, dependencies: WorkflowDependencies = {}): Promise<IntegratedWorkflowResult> {
  const execute = dependencies.execute ?? runProgram;
  const repair = dependencies.repair ?? (request => repairCodeWithFallback(request));
  const validate: (language: RuntimeLanguage, files: SourceFile[], stdin: string) => Promise<ValidationEvidence> = dependencies.validate ?? buildValidationEvidence;
  const securityAnalyze: (files: SourceFile[], language?: LanguageId) => Promise<SecurityReport> = dependencies.security ?? analyzeSecurityReport;

  const originalExecution = await execute(input.language, input.files, input.stdin);
  const repaired = await repair(input);
  const evidence = await validate(input.language, repaired.repairedFiles, input.stdin);
  const security = await securityAnalyze(repaired.repairedFiles, input.language as Parameters<typeof analyzeSecurityReport>[1]);
  const finalDecision = decide(evidence, security);
  const repairedExecution = (evidence as ValidationEvidence & { execution?: ExecutionResult }).execution ?? await execute(input.language, repaired.repairedFiles, input.stdin);
  const generatedTests = fileText(((evidence as any).generatedTests?.files ?? []) as SourceFile[]);
  const testOutput = String((evidence as any).testExecution?.output ?? (evidence as any).testExecution?.logs ?? "");
  const coverageReport = String((evidence as any).coverage?.report ?? "Coverage report unavailable.");
  const riskReasons = Array.from(new Set([
    ...(((evidence as any).decisionReasons ?? []) as string[]),
    ...security.recommendedFixes,
    ...security.findings.map(finding => finding.remediation),
  ]));
  const finalReport: IntegratedFinalReport = {
    originalCode: fileText(input.files),
    repairedCode: fileText(repaired.repairedFiles),
    programOutput: { before: originalExecution, after: repairedExecution },
    generatedTests,
    testOutput,
    validationReport: String((evidence as any).validationReport ?? "Validation report unavailable."),
    coverageReport,
    securityReport: security.report,
    riskReasons,
    finalDecision,
  };
  return { ...repaired, originalFiles: input.files, originalExecution, evidence, security, finalDecision, finalReport };
}
