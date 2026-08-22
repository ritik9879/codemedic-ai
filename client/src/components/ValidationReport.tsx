import { useState } from "react";

type UnknownRecord = Record<string, unknown>;
type Status = "PASS" | "FAIL" | "NOT_AVAILABLE" | "NOT_CONFIGURED" | "INCONCLUSIVE" | "ERROR" | "FINDINGS" | "UNKNOWN";
type Decision = "ACCEPT" | "NEEDS_REVIEW" | "REJECT" | "UNKNOWN";
type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "UNKNOWN";

type ReportModel = {
  validationRunId: string;
  timestamp: number | null;
  methodologyVersion: string;
  policyVersion: string;
  decision: Decision;
  explanation: string;
  score: { value: number | null; max: number | null; normalized: number | null; breakdown: UnknownRecord[]; missing: string[]; blocking: string[] };
  risk: { score: number | null; level: RiskLevel; factors: UnknownRecord[]; blocking: UnknownRecord[] };
  gates: UnknownRecord[];
  evidence: Array<{ category: string; status: Status; details: string; evidenceId: string }>;
  security: UnknownRecord | null;
};

const statuses = new Set<Status>(["PASS", "FAIL", "NOT_AVAILABLE", "NOT_CONFIGURED", "INCONCLUSIVE", "ERROR", "FINDINGS"]);
const decisions = new Set<Decision>(["ACCEPT", "NEEDS_REVIEW", "REJECT"]);
const risks = new Set<RiskLevel>(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const record = (value: unknown): UnknownRecord => value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const text = (value: unknown, fallback: string): string => typeof value === "string" && value.trim() ? value : fallback;
const numberOrNull = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const safeStatus = (value: unknown): Status => typeof value === "string" && statuses.has(value as Status) ? value as Status : "UNKNOWN";
const safeDecision = (value: unknown): Decision => typeof value === "string" && decisions.has(value as Decision) ? value as Decision : "UNKNOWN";
const safeRisk = (value: unknown): RiskLevel => typeof value === "string" && risks.has(value as RiskLevel) ? value as RiskLevel : "UNKNOWN";
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

export function normalizeValidationDecisionResult(value: unknown): ReportModel {
  const root = record(value);
  const score = record(root.validationScore);
  const risk = record(root.riskAssessment);
  const rawEvidence = list(root.normalizedEvidence).map(item => { const itemRecord = record(item); return { category: text(itemRecord.category, "UNKNOWN"), status: safeStatus(itemRecord.status), details: text(itemRecord.details, "No evidence details provided."), evidenceId: text(itemRecord.evidenceId, "UNKNOWN") }; });
  return {
    validationRunId: text(root.validationRunId, "UNKNOWN"), timestamp: numberOrNull(root.timestamp), methodologyVersion: text(root.methodologyVersion, "UNKNOWN"), policyVersion: text(root.policyVersion, "UNKNOWN"), decision: safeDecision(root.decision), explanation: text(root.explanation, "No backend explanation was provided."),
    score: { value: numberOrNull(score.score), max: numberOrNull(score.maxScore), normalized: numberOrNull(score.normalizedScore), breakdown: list(score.categoryBreakdown).map(record), missing: list(score.missingEvidence).filter((item): item is string => typeof item === "string"), blocking: list(score.blockingEvidence).filter((item): item is string => typeof item === "string") },
    risk: { score: numberOrNull(risk.riskScore), level: safeRisk(risk.riskLevel), factors: list(risk.factors).map(record), blocking: list(risk.blockingFactors).map(record) }, gates: list(root.acceptanceGates).map(record), evidence: rawEvidence, security: root.securityResult ? record(root.securityResult) : null,
  };
}

function StatusBadge({ value }: { value: string }) { return <span className={`report-status report-status-${value.toLowerCase().replaceAll("_", "-")}`}>{value}</span>; }
function Section({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) { const [open, setOpen] = useState(defaultOpen); return <section className="validation-report-section"><button className="validation-report-section-toggle" onClick={() => setOpen(current => !current)} aria-expanded={open}><span>{title}</span><span aria-hidden="true">{open ? "−" : "+"}</span></button>{open && <div className="validation-report-section-body">{children}</div>}</section>; }
function valueText(value: unknown, fallback = "UNKNOWN"): string { if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value); return fallback; }

export function ValidationReport({ result, error, historical = false, onExportJson, onExportPdf, audits = [] }: { result: unknown; error?: string | null; historical?: boolean; onExportJson?: (validationRunId: string) => void; onExportPdf?: (validationRunId: string) => void; audits?: unknown[] }) {
  const report = normalizeValidationDecisionResult(result);
  if (error) return <div className="validation-report-shell"><div className="validation-report-empty"><StatusBadge value="ERROR" /><strong>Validation report unavailable</strong><span>{error}</span></div></div>;
  if (!result) return <div className="validation-report-shell"><div className="validation-report-empty"><StatusBadge value="NOT_AVAILABLE" /><strong>No validation decision yet</strong><span>Run the backend validation report to create a new immutable result.</span></div></div>;
  const scoreLabel = report.score.value === null ? "UNKNOWN" : `${report.score.value} / ${report.score.max ?? 100}`;
  const security = report.security;
  return <div className="validation-report-shell" aria-label="Read-only validation report">
    <div className="validation-report-header"><div><div className="report-eyebrow">CODEMEDIC AI</div><h2>Independent Validation Report</h2><p className="report-muted">Run {report.validationRunId} · {report.timestamp ? new Date(report.timestamp).toLocaleString() : "UNKNOWN timestamp"}</p></div><div className="validation-report-verdict"><StatusBadge value={report.decision} /><strong>{scoreLabel}</strong><span>Validation score</span><span>Risk: {report.risk.level} · {report.risk.score ?? "UNKNOWN"}</span><div className="validation-report-export-actions">{onExportJson && <button type="button" onClick={() => onExportJson(report.validationRunId)}>Export JSON</button>}{onExportPdf && <button type="button" onClick={() => onExportPdf(report.validationRunId)}>Export PDF</button>}</div></div></div>
    <div className="validation-report-meta"><span>Methodology: <strong>{report.methodologyVersion}</strong></span><span>Policy: <strong>{report.policyVersion}</strong></span><span>Authoritative source: <strong>Backend</strong></span>{historical && <span className="report-history-banner">HISTORICAL SNAPSHOT · read-only</span>}</div>
    <Section title="Score Breakdown"><div className="validation-report-grid">{report.score.breakdown.length ? report.score.breakdown.map((item, index) => <div className="validation-report-card" key={`${valueText(item.category)}-${index}`}><div className="report-card-title">{valueText(item.category)}</div><StatusBadge value={safeStatus(item.status)} /><dl><dt>Raw metric</dt><dd>{valueText(item.rawMetrics ?? item.metric)}</dd><dt>Weight</dt><dd>{valueText(item.weight)}</dd><dt>Contribution</dt><dd>{valueText(item.finalContribution)}</dd><dt>Penalty</dt><dd>{valueText(item.penalty, "0")}</dd></dl></div>) : <p className="report-muted">UNKNOWN: backend category breakdown was not supplied.</p>}</div></Section>
    <Section title="Acceptance Gates"><div className="validation-report-list">{report.gates.length ? report.gates.map((gate, index) => <div className="validation-report-row" key={`${valueText(gate.gateId)}-${index}`}><div><strong>{valueText(gate.label, valueText(gate.gateId))}</strong><p>{valueText(gate.reason, "No backend gate explanation was supplied.")}</p></div><StatusBadge value={safeStatus(gate.status)} /></div>) : <p className="report-muted">NOT_AVAILABLE: no acceptance gates were supplied.</p>}</div></Section>
    <Section title="Risk Assessment"><div className="validation-report-risk-summary"><strong>{report.risk.score ?? "UNKNOWN"}</strong><span>Risk score · {report.risk.level}</span></div><div className="validation-report-list">{report.risk.factors.length ? report.risk.factors.map((factor, index) => <div className="validation-report-row" key={`${valueText(factor.factorId)}-${index}`}><div><strong>{valueText(factor.factorId)}</strong><p>{valueText(factor.description)}</p><small>Category: {valueText(factor.category)} · Evidence: {valueText(factor.evidenceId)} · Contribution: {valueText(factor.contribution)}</small></div><StatusBadge value={factor.blocking === true ? "BLOCKED" : valueText(factor.severity, "UNKNOWN")} /></div>) : <p className="report-muted">No backend risk factors were reported.</p>}</div></Section>
    <Section title="Security Analysis" defaultOpen={false}>{security ? <div className="validation-report-list"><div className="validation-report-meta"><span>Status: {valueText(security.status)}</span><span>Risk: {valueText(security.riskLevel)}</span><span>Findings: {list(security.findings).length}</span><span>Files: {list(security.scannedFiles).length}</span></div>{list(security.findings).map((finding, index) => { const item = record(finding); return <div className="validation-report-finding" key={`${valueText(item.findingId)}-${index}`}><div className="validation-report-row"><strong>{valueText(item.ruleId)}</strong><StatusBadge value={valueText(item.severity, "UNKNOWN")} /></div><p>{valueText(item.description)}</p><small>{valueText(item.file)}:{valueText(item.line)} · confidence {valueText(item.confidence)}</small><pre>{valueText(item.evidence, "No evidence supplied.")}</pre><p>Remediation: {valueText(item.remediation)}</p></div>; })}</div> : <p className="report-muted">NOT_AVAILABLE: security result was not supplied.</p>}</Section>
    <Section title="Evidence Summary"><div className="validation-report-list">{report.evidence.length ? report.evidence.map(item => <div className="validation-report-row" key={`${item.evidenceId}-${item.category}`}><div><strong>{item.category}</strong><p>{item.details}</p><small>Evidence ID: {item.evidenceId}</small></div><StatusBadge value={item.status} /></div>) : <p className="report-muted">NOT_AVAILABLE: no normalized evidence was supplied.</p>}</div></Section>
    <Section title="Evidence Limitations"><div className="validation-report-list">{report.score.missing.length ? report.score.missing.map(item => <div className="validation-report-row" key={item}><div><strong>{item}</strong><p>Required evidence was not available, configured, or conclusive.</p></div><StatusBadge value="NOT_AVAILABLE" /></div>) : <p className="report-muted">No missing required evidence was reported by the backend.</p>}</div></Section>
    <Section title="Decision Rationale"><p className="validation-report-explanation">{report.explanation}</p><div className="validation-report-meta"><span>Blocking evidence: {report.score.blocking.length ? report.score.blocking.join(", ") : "None reported"}</span></div></Section>
    <Section title="Export Audit Trail" defaultOpen={false}><div className="validation-report-list">{audits.length ? audits.map((audit, index) => { const item = record(audit); return <div className="validation-report-row" key={`${valueText(item.auditId)}-${index}`}><div><strong>{valueText(item.format)}</strong><p>Requester: {valueText(item.requesterId)} · {valueText(item.createdAt)}</p>{typeof item.errorCode === "string" && <small>{item.errorCode}</small>}</div><StatusBadge value={valueText(item.status, "UNKNOWN")} /></div>; }) : <p className="report-muted">No export audit records are available for this snapshot.</p>}</div></Section>
  </div>;
}
