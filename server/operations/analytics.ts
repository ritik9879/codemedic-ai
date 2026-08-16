export type Verdict = "PASS" | "REVIEW" | "REJECT";
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

type Coverage = { statement: number; branch: number; function: number };
type ValidationRecord = { decision: Verdict; score: number; coverage?: Partial<Coverage>; mutation?: { score?: number } };
type SecurityFinding = { severity: string };
type SecurityRecord = { score: number; riskLevel: RiskLevel; findings: SecurityFinding[]; categories?: Record<string, { findings: SecurityFinding[] }> };

export type AnalyticsInput = {
  repairs: Array<{ model: string; verdict?: Verdict | null }>;
  validations: ValidationRecord[];
  security: SecurityRecord[];
  projects: Array<{ fileCount: number }>;
  executions: Array<{ exitCode: number | null }>;
  terminalSessions: Array<{ status: string }>;
};

const average = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
const round = (value: number) => Math.round(value * 10) / 10;

export function aggregateDashboardAnalytics(input: AnalyticsInput) {
  const modelCounts = new Map<string, number>();
  input.repairs.forEach(repair => modelCounts.set(repair.model, (modelCounts.get(repair.model) ?? 0) + 1));
  const models = Array.from(modelCounts, ([model, count]) => ({ model, count })).sort((a, b) => b.count - a.count || a.model.localeCompare(b.model));
  const successful = input.repairs.filter(repair => repair.verdict === "PASS").length;
  const failed = input.repairs.filter(repair => repair.verdict === "REJECT").length;
  const passValidations = input.validations.filter(validation => validation.decision === "PASS").length;
  const statements = input.validations.map(item => item.coverage?.statement ?? 0);
  const branches = input.validations.map(item => item.coverage?.branch ?? 0);
  const functions = input.validations.map(item => item.coverage?.function ?? 0);
  const mutation = input.validations.map(item => item.mutation?.score ?? 0);
  const riskLevels: Record<RiskLevel, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
  const findings: Record<string, number> = {};
  let sandboxViolations = 0;
  input.security.forEach(report => {
    riskLevels[report.riskLevel] += 1;
    report.findings.forEach(finding => { findings[finding.severity] = (findings[finding.severity] ?? 0) + 1; });
    sandboxViolations += report.categories?.sandbox?.findings.length ?? 0;
  });
  return {
    repairs: { total: input.repairs.length, successful, failed, successRate: input.repairs.length ? round((successful / input.repairs.length) * 100) : 0, models },
    validation: { total: input.validations.length, passRate: input.validations.length ? round((passValidations / input.validations.length) * 100) : 0, averageScore: average(input.validations.map(item => item.score)), averageCoverage: { statement: average(statements), branch: average(branches), function: average(functions) }, averageMutationScore: average(mutation) },
    security: { totalReports: input.security.length, averageScore: average(input.security.map(report => report.score)), riskLevels, findings: { total: input.security.reduce((sum, report) => sum + report.findings.length, 0), ...findings }, sandboxViolations },
    projects: { total: input.projects.length, files: input.projects.reduce((sum, project) => sum + project.fileCount, 0), executions: input.executions.length, terminalSessions: input.terminalSessions.length, failedExecutions: input.executions.filter(execution => execution.exitCode !== 0).length },
  };
}
