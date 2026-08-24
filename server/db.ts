import { randomBytes } from "node:crypto";
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/mysql2";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import {
  executionRuns,
  llmRepairHistory,
  InsertUser,
  repairFiles,
  repairResults,
  repairSessions,
  users,
  workflowRuns,
  workflowRequests,
  validationHistory,
  validationRuns,
  validationExportAudits,
  securityHistory,
  type WorkflowRun,
  type ValidationRun,
} from "../drizzle/schema";
import type { ExecutionResult, RuntimeLanguage, SourceFile } from "./execution/runner";
import type { ValidationDecisionResult } from "./validation/decisionEngine";
import { ENV } from "./_core/env";
import { assertRepairHistoryOwner, restoreRepairHistoryFiles } from "./repair/history";

let _db: ReturnType<typeof drizzle> | null = null;

export const WORKFLOW_CONCURRENCY_LIMIT = 3;

export function createWorkflowRequestKey() {
  return `wf_${randomBytes(24).toString("base64url")}`;
}

export type WorkflowAdmissionSnapshot = {
  sessionId: number;
  sessionVersion: number;
  sessionRunning: boolean;
  requestExists: boolean;
  activeUserJobs: number;
  expectedVersion: number;
};

export type WorkflowJobStatus = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";

const WORKFLOW_STATUS_TRANSITIONS: Record<WorkflowJobStatus, readonly WorkflowJobStatus[]> = {
  QUEUED: ["RUNNING", "FAILED"],
  RUNNING: ["COMPLETED", "FAILED"],
  COMPLETED: [],
  FAILED: [],
};

export function calculateWorkflowQueuePosition(activeJobs: number, concurrencyLimit = WORKFLOW_CONCURRENCY_LIMIT): number {
  if (!Number.isInteger(activeJobs) || activeJobs < 0) throw new Error("Active job count must be a non-negative integer");
  if (!Number.isInteger(concurrencyLimit) || concurrencyLimit < 1) throw new Error("Concurrency limit must be positive");
  return activeJobs < concurrencyLimit ? 1 : activeJobs + 1;
}

export function assertWorkflowStatusTransition(from: WorkflowJobStatus, to: WorkflowJobStatus): true {
  if (!WORKFLOW_STATUS_TRANSITIONS[from]?.includes(to)) throw new Error(`Invalid workflow status transition: ${from} -> ${to}`);
  return true;
}

export function assertWorkflowAdmission(snapshot: WorkflowAdmissionSnapshot): { admitted: true } {
  if (snapshot.requestExists) throw new Error("Duplicate workflow request rejected");
  if (snapshot.sessionRunning) throw new Error("A workflow is already running for this session");
  if (snapshot.sessionVersion !== snapshot.expectedVersion) throw new Error("Stale workflow session version");
  if (snapshot.activeUserJobs >= WORKFLOW_CONCURRENCY_LIMIT) throw new Error("Concurrent workflow job limit reached");
  return { admitted: true };
}

export async function getOwnedWorkflowJob(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, requestKey: string) {
  const rows = await db.select().from(workflowRequests).where(and(eq(workflowRequests.requestKey, requestKey), eq(workflowRequests.userId, userId))).limit(1);
  return rows[0];
}

export async function acquireWorkflowAdmission(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { userId: number; sessionId: number; requestKey: string; expectedVersion: number }) {
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(input.requestKey)) throw new Error("Invalid idempotency key");
  const lockToken = randomBytes(24).toString("base64url");
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT id FROM users WHERE id = ${input.userId} FOR UPDATE`);
    const [sessionRows, requestRows, activeRows] = await Promise.all([
      tx.select().from(repairSessions).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId))).limit(1),
      tx.select().from(workflowRequests).where(eq(workflowRequests.requestKey, input.requestKey)).limit(1),
      tx.select().from(workflowRequests).where(and(eq(workflowRequests.userId, input.userId), eq(workflowRequests.status, "RUNNING"))),
    ]);
    const session = sessionRows[0];
    if (!session) throw new Error("Session not found");
    if (activeRows.length < WORKFLOW_CONCURRENCY_LIMIT) {
      assertWorkflowAdmission({ sessionId: input.sessionId, sessionVersion: session.workflowVersion, sessionRunning: session.status === "RUNNING" || Boolean(session.workflowLockToken), requestExists: Boolean(requestRows[0]), activeUserJobs: activeRows.length, expectedVersion: input.expectedVersion });
    } else {
      if (requestRows[0]) throw new Error("Duplicate workflow request rejected");
      if (session.workflowVersion !== input.expectedVersion) throw new Error("Stale workflow session version");
      if (session.status === "RUNNING" || Boolean(session.workflowLockToken)) throw new Error("A workflow is already running for this session");
    }
    const status = activeRows.length < WORKFLOW_CONCURRENCY_LIMIT ? "RUNNING" : "QUEUED";
    const queuePosition = calculateWorkflowQueuePosition(activeRows.length);
    const updated = await tx.update(repairSessions).set({ status: "RUNNING", workflowLockToken: lockToken, workflowStartedAt: new Date(), workflowVersion: sql`${repairSessions.workflowVersion} + 1` }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId), ne(repairSessions.status, "RUNNING"), eq(repairSessions.workflowVersion, input.expectedVersion)));
    if (!updated[0] || updated[0].affectedRows !== 1) throw new Error("Stale workflow session version or session lock");
    await tx.insert(workflowRequests).values({ requestKey: input.requestKey, userId: input.userId, sessionId: input.sessionId, expectedVersion: input.expectedVersion, status, queuePosition, startedAt: status === "RUNNING" ? new Date() : null });
    return { lockToken, version: input.expectedVersion + 1, status, queuePosition };
  });
}

export async function claimQueuedWorkflow(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { userId: number; requestKey: string }) {
  return db.transaction(async tx => {
    const requestRows = await tx.select().from(workflowRequests).where(and(eq(workflowRequests.requestKey, input.requestKey), eq(workflowRequests.userId, input.userId))).limit(1);
    const request = requestRows[0];
    if (!request) throw new Error("Workflow job not found");
    if (request.status === "RUNNING") return true;
    if (request.status !== "QUEUED") throw new Error(`Workflow job is ${request.status.toLowerCase()}`);
    const activeRows = await tx.select().from(workflowRequests).where(and(eq(workflowRequests.userId, input.userId), eq(workflowRequests.status, "RUNNING")));
    if (activeRows.length >= WORKFLOW_CONCURRENCY_LIMIT) return false;
    const queuedRows = await tx.select().from(workflowRequests).where(and(eq(workflowRequests.userId, input.userId), eq(workflowRequests.status, "QUEUED"))).orderBy(asc(workflowRequests.createdAt)).limit(1);
    if (queuedRows[0] && queuedRows[0].requestKey !== input.requestKey) return false;
    assertWorkflowStatusTransition("QUEUED", "RUNNING");
    const updated = await tx.update(workflowRequests).set({ status: "RUNNING", startedAt: new Date(), queuePosition: 0 }).where(and(eq(workflowRequests.requestKey, input.requestKey), eq(workflowRequests.userId, input.userId), eq(workflowRequests.status, "QUEUED")));
    return Boolean(updated[0]?.affectedRows === 1);
  });
}

export async function waitForWorkflowStart(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { userId: number; requestKey: string; timeoutMs?: number }) {
  const deadline = Date.now() + (input.timeoutMs ?? 30_000);
  while (Date.now() <= deadline) {
    const started = await claimQueuedWorkflow(db, input);
    if (started) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("Workflow queue timeout");
}

export async function releaseWorkflowAdmission(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { userId: number; sessionId: number; requestKey: string; lockToken: string; status: "COMPLETED" | "FAILED"; reportId?: string; errorMessage?: string }) {
  await db.transaction(async tx => {
    await tx.update(workflowRequests).set({ status: input.status, reportId: input.reportId ?? null, errorMessage: input.errorMessage ?? null, completedAt: new Date(), queuePosition: 0 }).where(and(eq(workflowRequests.requestKey, input.requestKey), eq(workflowRequests.userId, input.userId), eq(workflowRequests.sessionId, input.sessionId)));
    await tx.update(repairSessions).set({ status: input.status === "COMPLETED" ? "COMPLETE" : "FAILED", workflowLockToken: null, workflowStartedAt: null }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId), eq(repairSessions.workflowLockToken, input.lockToken)));
  });
}

export type WorkflowRunPersistenceInput = {
  userId: number;
  sessionId: number;
  projectId: number | null;
  language: RuntimeLanguage;
  modelName: string;
  originalError: string;
  stdin: string;
  originalFiles: SourceFile[];
  repairedFiles: SourceFile[];
  originalExecution: ExecutionResult;
  repairedExecution: ExecutionResult;
  validationEvidence: unknown;
  securityEvidence: unknown;
  validationScore: number;
  securityScore: number;
  finalDecision: "AUTO_APPLY" | "NEEDS_REVIEW" | "REJECT";
  riskReasons: string[];
  finalReport: unknown;
};

export type WorkflowRunView = WorkflowRun & {
  model: string;
  originalCode: SourceFile[];
  repairedCode: SourceFile[];
  evidence: unknown;
  security: unknown;
};

export function createImmutableReportId() {
  return `cmr_${randomBytes(18).toString("base64url")}`;
}

export type PersistedValidationRunInput = {
  userId: number;
  projectId: number | null;
  repairId?: string | null;
  result: ValidationDecisionResult;
};

export type PersistedValidationRunView = ValidationRun & { result: ValidationDecisionResult };
export type ValidationRunSummary = Pick<ValidationRun, "validationRunId" | "projectId" | "status" | "decision" | "methodologyVersion" | "policyVersion" | "engineVersion" | "createdAt" | "completedAt"> & { validationScore: ValidationDecisionResult["validationScore"]; riskAssessment: ValidationDecisionResult["riskAssessment"] };

export function createValidationRunId() {
  return `VR-${new Date().getUTCFullYear()}-${Date.now().toString(36).toUpperCase()}-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export function decodeStoredJson<T>(value: unknown): T {
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error("Invalid stored JSON");
  }
}

function evidenceByCategory(result: ValidationDecisionResult, category: string) {
  return result.normalizedEvidence.filter(item => item.category === category);
}

function toValidationRunView(row: ValidationRun): PersistedValidationRunView {
  return {
    ...row,
    validationScore: decodeStoredJson<ValidationDecisionResult["validationScore"]>(row.validationScore),
    riskAssessment: decodeStoredJson<ValidationDecisionResult["riskAssessment"]>(row.riskAssessment),
    result: decodeStoredJson<ValidationDecisionResult>(row.snapshot),
  };
}

export async function persistValidationRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: PersistedValidationRunInput) {
  const validationRunId = createValidationRunId();
  const createdAt = new Date();
  const completedAt = new Date();
  const result = { ...input.result, validationRunId };
  const securityResult = result.securityResult ?? { status: "NOT_AVAILABLE", findings: [] };
  const inserted = await db.insert(validationRuns).values({
    validationRunId,
    userId: input.userId,
    projectId: input.projectId,
    repairId: input.repairId ?? null,
    status: "COMPLETED",
    validationScore: result.validationScore,
    riskAssessment: result.riskAssessment,
    decision: result.decision,
    categoryBreakdown: result.validationScore.categoryBreakdown,
    acceptanceGates: result.acceptanceGates,
    blockingFactors: result.riskAssessment.blockingFactors,
    securityResult,
    regressionResult: evidenceByCategory(result, "REGRESSION"),
    testResult: evidenceByCategory(result, "FUNCTIONAL"),
    coverageResult: evidenceByCategory(result, "COVERAGE"),
    mutationResult: evidenceByCategory(result, "MUTATION"),
    compilationResult: evidenceByCategory(result, "COMPILATION"),
    executionResult: evidenceByCategory(result, "EXECUTION"),
    normalizedEvidence: result.normalizedEvidence,
    explanation: result.explanation,
    methodologyVersion: result.methodologyVersion,
    policyVersion: result.policyVersion,
    engineVersion: "phase7-validation-history-v1",
    snapshot: result,
    createdAt,
    completedAt,
  });
  const rows = await db.select().from(validationRuns).where(eq(validationRuns.validationRunId, validationRunId)).limit(1);
  return { insertId: Number(inserted[0].insertId), run: rows[0] ? toValidationRunView(rows[0]) : undefined };
}

export async function getOwnedValidationRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, validationRunId: string) {
  const rows = await db.select().from(validationRuns).where(and(eq(validationRuns.validationRunId, validationRunId), eq(validationRuns.userId, userId))).limit(1);
  return rows[0] ? toValidationRunView(rows[0]) : undefined;
}

export async function listOwnedValidationRuns(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, projectId?: number) {
  const rows = await db.select().from(validationRuns).where(projectId ? and(eq(validationRuns.userId, userId), eq(validationRuns.projectId, projectId)) : eq(validationRuns.userId, userId)).orderBy(desc(validationRuns.createdAt));
  return rows.map(row => ({ validationRunId: row.validationRunId, projectId: row.projectId, status: row.status, decision: row.decision, methodologyVersion: row.methodologyVersion, policyVersion: row.policyVersion, engineVersion: row.engineVersion, createdAt: row.createdAt, completedAt: row.completedAt, validationScore: decodeStoredJson<ValidationDecisionResult["validationScore"]>(row.validationScore), riskAssessment: decodeStoredJson<ValidationDecisionResult["riskAssessment"]>(row.riskAssessment) } satisfies ValidationRunSummary));
}

export async function getLatestOwnedValidationRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, projectId?: number) {
  const rows = await listOwnedValidationRuns(db, userId, projectId);
  return rows[0];
}

export function createValidationExportAuditId() {
  return `VEA-${new Date().getUTCFullYear()}-${Date.now().toString(36).toUpperCase()}-${randomBytes(8).toString("hex").toUpperCase()}`;
}

export async function recordValidationExportAudit(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: { validationRunId: string; requesterId: number; projectId: number | null; format: "JSON" | "PDF"; status: "SUCCESS" | "FAILURE"; errorCode?: string | null }) {
  const auditId = createValidationExportAuditId();
  const createdAt = new Date();
  await db.insert(validationExportAudits).values({ auditId, validationRunId: input.validationRunId, requesterId: input.requesterId, projectId: input.projectId, format: input.format, status: input.status, errorCode: input.errorCode ?? null, createdAt });
  return { auditId, validationRunId: input.validationRunId, requesterId: input.requesterId, projectId: input.projectId, format: input.format, status: input.status, errorCode: input.errorCode ?? null, createdAt };
}

export async function listOwnedValidationExportAudits(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, validationRunId: string) {
  const rows = await db.select().from(validationExportAudits).where(and(eq(validationExportAudits.requesterId, userId), eq(validationExportAudits.validationRunId, validationRunId))).orderBy(desc(validationExportAudits.createdAt), desc(validationExportAudits.id));
  return rows.map(row => ({ auditId: row.auditId, validationRunId: row.validationRunId, requesterId: row.requesterId, projectId: row.projectId, format: row.format, status: row.status, errorCode: row.errorCode, createdAt: row.createdAt }));
}

export function validationExportPayload(row: PersistedValidationRunView) {
  const snapshot = row.result;
  return {
    validationRunId: row.validationRunId,
    projectId: row.projectId,
    repairId: row.repairId,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    status: row.status,
    validationScore: snapshot.validationScore,
    riskAssessment: snapshot.riskAssessment,
    decision: snapshot.decision,
    categoryBreakdown: snapshot.validationScore.categoryBreakdown,
    acceptanceGates: snapshot.acceptanceGates,
    blockingFactors: snapshot.riskAssessment.blockingFactors,
    securityResult: snapshot.securityResult ?? null,
    regressionResult: row.regressionResult,
    testResult: row.testResult,
    coverageResult: row.coverageResult,
    mutationResult: row.mutationResult,
    compilationResult: row.compilationResult,
    executionResult: row.executionResult,
    normalizedEvidence: snapshot.normalizedEvidence,
    explanation: snapshot.explanation,
    methodologyVersion: row.methodologyVersion,
    policyVersion: row.policyVersion,
    engineVersion: row.engineVersion,
    timestamp: snapshot.timestamp,
  };
}

export async function exportOwnedValidationRunJson(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, validationRunId: string) {
  const run = await getOwnedValidationRun(db, userId, validationRunId);
  if (!run) return undefined;
  return { validationRunId, contentType: "application/json" as const, filename: `${validationRunId}.json`, content: JSON.stringify(validationExportPayload(run), null, 2) };
}

function pdfHex(value: string) {
  return Buffer.from(value, "utf8").toString("hex");
}

function wrapPdfText(value: string, width = 96) {
  return value.split(/\r?\n/).flatMap(line => {
    if (!line) return [""];
    const chunks: string[] = [];
    for (let index = 0; index < line.length; index += width) chunks.push(line.slice(index, index + width));
    return chunks;
  });
}

export function renderValidationRunPdf(run: PersistedValidationRunView): Buffer {
  const payload = validationExportPayload(run);
  const body = JSON.stringify(payload, null, 2);
  const lines = ["CODEMEDIC AI", "INDEPENDENT VALIDATION REPORT", "IMMUTABLE VALIDATION SNAPSHOT", "", `Validation Run ID: ${run.validationRunId}`, `Created At: ${String(run.createdAt)}`, `Completed At: ${String(run.completedAt)}`, `Decision: ${run.result.decision}`, `Validation Score: ${run.result.validationScore.normalizedScore} / 100`, `Risk: ${run.result.riskAssessment.riskLevel}`, `Methodology Version: ${run.methodologyVersion}`, `Policy Version: ${run.policyVersion}`, "", "EXECUTIVE SUMMARY", run.result.explanation, "", "PERSISTED SNAPSHOT", body].flatMap(line => wrapPdfText(line));
  const pageHeight = 792;
  const top = 750;
  const lineHeight = 14;
  const linesPerPage = 50;
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += linesPerPage) pages.push(lines.slice(index, index + linesPerPage));
  const objects: string[] = [];
  const pageRefs: number[] = [];
  const fontObject = 1;
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach(pageLines => {
    const content = ["BT", "/F1 9 Tf", `50 ${top} Td`, ...pageLines.flatMap(line => [`<${pdfHex(line)}> Tj`, `0 -${lineHeight} Td`]), "ET"].join("\n");
    const contentIndex = objects.push(`<< /Length ${Buffer.byteLength(content, "utf8")} >> stream\n${content}\nendstream`);
    const pageIndex = objects.push(`<< /Type /Page /MediaBox [0 0 612 ${pageHeight}] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${contentIndex} 0 R >>`);
    pageRefs.push(pageIndex);
  });
  const pagesIndex = objects.push(`<< /Type /Pages /Kids [${pageRefs.map(index => `${index} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`);
  const catalogIndex = objects.push(`<< /Type /Catalog /Pages ${pagesIndex} 0 R >>`);
  let pdf = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  const offsets: number[] = [0];
  objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf, "utf8")); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const startXref = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(offset => { pdf += `${String(offset).padStart(10, "0")} 00000 n \n`; });
  pdf += `trailer << /Size ${objects.length + 1} /Root ${catalogIndex} 0 R >>\nstartxref\n${startXref}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}


export async function exportOwnedValidationRunPdf(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, validationRunId: string) {
  const run = await getOwnedValidationRun(db, userId, validationRunId);
  if (!run) return undefined;
  return { validationRunId, contentType: "application/pdf" as const, filename: `${validationRunId}.pdf`, content: renderValidationRunPdf(run).toString("base64") };
}

function normalizeAuditValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeAuditValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => [key, normalizeAuditValue(item)]));
  }
  return value;
}

export function canonicalizeAuditReport(value: unknown): string {
  return JSON.stringify(normalizeAuditValue(value));
}

export function hashAuditReport(canonicalPayload: string): string {
  return createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
}

function createAuditPayload(input: WorkflowRunPersistenceInput, reportId: string, reportVersion: number) {
  return { reportId, reportVersion, userId: input.userId, sessionId: input.sessionId, projectId: input.projectId, language: input.language, modelName: input.modelName, originalError: input.originalError, stdin: input.stdin, originalFiles: input.originalFiles, repairedFiles: input.repairedFiles, originalExecution: input.originalExecution, repairedExecution: input.repairedExecution, validationEvidence: input.validationEvidence, securityEvidence: input.securityEvidence, validationScore: input.validationScore, securityScore: input.securityScore, finalDecision: input.finalDecision, riskReasons: input.riskReasons, finalReport: input.finalReport };
}

function pdfEscape(value: string): string {
  return value.replace(/[\\()]/g, character => `\\${character}`).replace(/\r?\n/g, " ");
}

export function renderAuditReportPdf(report: WorkflowRunView): Buffer {
  const createdAt = report.createdAt instanceof Date ? report.createdAt.toISOString() : String(report.createdAt);
  const lines = [`CodeMedic AI Audit Report`, `Report ID: ${report.reportId}`, `Version: ${report.reportVersion}`, `SHA-256: ${report.reportHash}`, `Decision: ${report.finalDecision}`, `Validation score: ${report.validationScore}`, `Security score: ${report.securityScore}`, `Created: ${createdAt}`];
  const stream = [`BT`, `/F1 12 Tf`, `50 760 Td`, ...lines.flatMap(line => [`(${pdfEscape(line)}) Tj`, `0 -18 Td`]), `ET`].join("\\n");
  const objects = [`1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj`, `2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj`, `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj`, `4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj`, `5 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\\n${stream}\\nendstream endobj`];
  let pdf = "%PDF-1.4\\n";
  const offsets = [0];
  for (const object of objects) { offsets.push(Buffer.byteLength(pdf, "utf8")); pdf += `${object}\\n`; }
  const startXref = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\\n0 ${objects.length + 1}\\n0000000000 65535 f \\n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \\n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\\nstartxref\\n${startXref}\\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

function workflowVerdict(decision: WorkflowRunPersistenceInput["finalDecision"]): "PASS" | "REVIEW" | "REJECT" {
  return decision === "AUTO_APPLY" ? "PASS" : decision === "NEEDS_REVIEW" ? "REVIEW" : "REJECT";
}

function toWorkflowRunView(row: WorkflowRun): WorkflowRunView {
  return {
    ...row,
    model: row.modelName,
    originalCode: row.originalFiles as SourceFile[],
    repairedCode: row.repairedFiles as SourceFile[],
    evidence: row.validationEvidence,
    security: row.securityEvidence,
  };
}

export async function persistWorkflowRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: WorkflowRunPersistenceInput) {
  const reportId = createImmutableReportId();
  return db.transaction(async tx => {
    const ownedSession = await tx.select().from(repairSessions).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId))).limit(1);
    if (!ownedSession[0]) throw new Error("Session not found");
    const previous = await tx.select().from(workflowRuns).where(and(eq(workflowRuns.sessionId, input.sessionId), eq(workflowRuns.userId, input.userId))).orderBy(desc(workflowRuns.reportVersion)).limit(1);
    const reportVersion = Number(previous[0]?.reportVersion ?? 0) + 1;
    const reportHash = hashAuditReport(canonicalizeAuditReport(createAuditPayload(input, reportId, reportVersion)));
    const inserted = await tx.insert(workflowRuns).values({
      reportId,
      reportVersion,
      reportHash,
      userId: input.userId,
      sessionId: input.sessionId,
      projectId: input.projectId,
      language: input.language,
      modelName: input.modelName,
      originalError: input.originalError,
      stdin: input.stdin,
      originalFiles: input.originalFiles,
      repairedFiles: input.repairedFiles,
      originalExecution: input.originalExecution,
      repairedExecution: input.repairedExecution,
      validationEvidence: input.validationEvidence,
      securityEvidence: input.securityEvidence,
      validationScore: input.validationScore,
      securityScore: input.securityScore,
      finalDecision: input.finalDecision,
      riskReasons: input.riskReasons,
      finalReport: input.finalReport,
    });
    await tx.delete(repairFiles).where(eq(repairFiles.sessionId, input.sessionId));
    await tx.insert(repairFiles).values(input.repairedFiles.map((file, index) => ({ sessionId: input.sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: index === 0 ? 1 : 0 })));
    await tx.update(repairSessions).set({ status: "COMPLETE", score: input.validationScore, verdict: workflowVerdict(input.finalDecision) }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId)));
    const rows = await tx.select().from(workflowRuns).where(eq(workflowRuns.reportId, reportId)).limit(1);
    return { reportId, workflowRunId: Number(inserted[0].insertId), run: rows[0] ? toWorkflowRunView(rows[0]) : undefined };
  });
}

export async function getOwnedWorkflowRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, reportId: string) {
  const rows = await db.select().from(workflowRuns).where(and(eq(workflowRuns.reportId, reportId), eq(workflowRuns.userId, userId))).limit(1);
  return rows[0] ? toWorkflowRunView(rows[0]) : undefined;
}

export async function listOwnedWorkflowRuns(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number) {
  const rows = await db.select().from(workflowRuns).where(eq(workflowRuns.userId, userId)).orderBy(desc(workflowRuns.createdAt));
  return rows.map(toWorkflowRunView);
}

export async function compareOwnedWorkflowRuns(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, beforeReportId: string, afterReportId: string) {
  const [before, after] = await Promise.all([getOwnedWorkflowRun(db, userId, beforeReportId), getOwnedWorkflowRun(db, userId, afterReportId)]);
  if (!before || !after) return undefined;
  return { before, after };
}

export async function exportOwnedWorkflowRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, reportId: string) {
  const run = await getOwnedWorkflowRun(db, userId, reportId);
  if (!run) return undefined;
  return { reportId, contentType: "application/json" as const, filename: `${reportId}.json`, content: JSON.stringify(run, null, 2) };
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId, lastSignedIn: user.lastSignedIn ?? new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: values.lastSignedIn };
  for (const field of ["name", "email", "loginMethod"] as const) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = values[field];
    }
  }
  if (user.role !== undefined || user.openId === ENV.ownerOpenId) {
    values.role = user.role ?? "admin";
    updateSet.role = values.role;
  }
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return rows[0];
}

export function assertOwnedSession(session: { userId: number } | undefined, userId: number) {
  return Boolean(session && session.userId === userId);
}

export function requireDatabase<T>(db: T | null | undefined): T {
  if (!db) throw new Error("Database is unavailable");
  return db;
}

export async function getOwnedSession(userId: number, sessionId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(repairSessions).where(eq(repairSessions.id, sessionId)).limit(1);
  return assertOwnedSession(rows[0], userId) ? rows[0] : undefined;
}

export async function getOwnedSessionBundle(userId: number, sessionId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const session = await getOwnedSession(userId, sessionId);
  if (!session) return undefined;
  const files = await db.select().from(repairFiles).where(eq(repairFiles.sessionId, sessionId));
  const results = await db.select().from(repairResults).where(eq(repairResults.sessionId, sessionId)).orderBy(desc(repairResults.createdAt));
  return { session, files, results };
}

export async function listOwnedSessions(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(repairSessions).where(eq(repairSessions.userId, userId)).orderBy(desc(repairSessions.updatedAt));
}

export async function listOwnedLlmRepairHistory(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(llmRepairHistory).where(eq(llmRepairHistory.userId, userId)).orderBy(desc(llmRepairHistory.createdAt));
}

export async function getOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(llmRepairHistory).where(and(eq(llmRepairHistory.id, historyId), eq(llmRepairHistory.userId, userId))).limit(1);
  return rows[0];
}

export async function deleteOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  const history = await getOwnedLlmRepairHistory(userId, historyId);
  assertRepairHistoryOwner(history, userId);
  await db.delete(llmRepairHistory).where(and(eq(llmRepairHistory.id, historyId), eq(llmRepairHistory.userId, userId)));
  return { deleted: true, historyId };
}

export async function restoreOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  const history = await getOwnedLlmRepairHistory(userId, historyId);
  assertRepairHistoryOwner(history, userId);
  const session = await getOwnedSession(userId, history.sessionId);
  if (!session) throw new Error("Repair session not found");
  const repairedFiles = restoreRepairHistoryFiles({ repairedFiles: history.repairedFiles as Array<{ path: string; content: string }>, language: session.language });
  await db.delete(repairFiles).where(eq(repairFiles.sessionId, session.id));
  await db.insert(repairFiles).values(repairedFiles.map(file => ({ sessionId: session.id, path: file.path, content: file.content, language: file.language, isActive: file.isActive })));
  await db.update(repairSessions).set({ status: "COMPLETE" }).where(and(eq(repairSessions.id, session.id), eq(repairSessions.userId, userId)));
  return { history, session, files: repairedFiles };
}

export { executionRuns, llmRepairHistory, repairFiles, repairResults, repairSessions, workflowRuns };

export async function persistDurableWorkflowRun(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, input: WorkflowRunPersistenceInput & { explanation?: string; diff?: string; requestKey?: string; lockToken?: string }) {
  const reportId = createImmutableReportId();
  return db.transaction(async tx => {
    const ownedSession = await tx.select().from(repairSessions).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId))).limit(1);
    if (!ownedSession[0]) throw new Error("Session not found");
    const previous = await tx.select().from(workflowRuns).where(and(eq(workflowRuns.sessionId, input.sessionId), eq(workflowRuns.userId, input.userId))).orderBy(desc(workflowRuns.reportVersion)).limit(1);
    const reportVersion = Number(previous[0]?.reportVersion ?? 0) + 1;
    const reportHash = hashAuditReport(canonicalizeAuditReport(createAuditPayload(input, reportId, reportVersion)));
    const inserted = await tx.insert(workflowRuns).values({
      reportId,
      reportVersion,
      reportHash,
      userId: input.userId,
      sessionId: input.sessionId,
      projectId: input.projectId,
      language: input.language,
      modelName: input.modelName,
      originalError: input.originalError,
      stdin: input.stdin,
      originalFiles: input.originalFiles,
      repairedFiles: input.repairedFiles,
      originalExecution: input.originalExecution,
      repairedExecution: input.repairedExecution,
      validationEvidence: input.validationEvidence,
      securityEvidence: input.securityEvidence,
      validationScore: input.validationScore,
      securityScore: input.securityScore,
      finalDecision: input.finalDecision,
      riskReasons: input.riskReasons,
      finalReport: input.finalReport,
    });
    const verdict = workflowVerdict(input.finalDecision);
    await tx.insert(llmRepairHistory).values({ userId: input.userId, sessionId: input.sessionId, model: input.modelName, originalFiles: input.originalFiles, repairedFiles: input.repairedFiles, explanation: input.explanation ?? "", diff: input.diff ?? "" });
    await tx.insert(repairResults).values({ sessionId: input.sessionId, originalError: input.originalError, repairedFiles: input.repairedFiles, explanation: input.explanation ?? "", diff: input.diff ?? "", validation: input.validationEvidence, security: input.securityEvidence, recommendations: input.riskReasons, score: input.validationScore, verdict });
    await tx.insert(executionRuns).values([
      { sessionId: input.sessionId, projectId: input.projectId, phase: "ORIGINAL", stdout: input.originalExecution.stdout, stderr: input.originalExecution.stderr, exitCode: input.originalExecution.exitCode, timedOut: input.originalExecution.timedOut ? 1 : 0, durationMs: input.originalExecution.durationMs },
      { sessionId: input.sessionId, projectId: input.projectId, phase: "VALIDATION", stdout: input.repairedExecution.stdout, stderr: input.repairedExecution.stderr, exitCode: input.repairedExecution.exitCode, timedOut: input.repairedExecution.timedOut ? 1 : 0, durationMs: input.repairedExecution.durationMs },
    ]);
    if (input.projectId !== null && input.projectId !== undefined) {
      await tx.insert(validationHistory).values({ projectId: input.projectId, userId: input.userId, evidence: input.validationEvidence });
      await tx.insert(securityHistory).values({ projectId: input.projectId, userId: input.userId, report: input.securityEvidence });
    }
    await tx.delete(repairFiles).where(eq(repairFiles.sessionId, input.sessionId));
    await tx.insert(repairFiles).values(input.repairedFiles.map((file, index) => ({ sessionId: input.sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: index === 0 ? 1 : 0 })));
    await tx.update(repairSessions).set({ status: "COMPLETE", score: input.validationScore, verdict, workflowLockToken: null, workflowStartedAt: null }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, input.userId)));
    if (input.requestKey && input.lockToken) {
      await tx.update(workflowRequests).set({ status: "COMPLETED", reportId, completedAt: new Date() }).where(and(eq(workflowRequests.requestKey, input.requestKey), eq(workflowRequests.userId, input.userId), eq(workflowRequests.sessionId, input.sessionId)));
    }
    const rows = await tx.select().from(workflowRuns).where(eq(workflowRuns.reportId, reportId)).limit(1);
    return { workflowRunId: Number(inserted[0].insertId), reportId, run: rows[0] ? toWorkflowRunView(rows[0]) : undefined };
  });
}

export async function listOwnedWorkflowReportHistory(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, reportId: string) {
  const current = await getOwnedWorkflowRun(db, userId, reportId);
  if (!current) return undefined;
  const rows = await db.select().from(workflowRuns).where(and(eq(workflowRuns.userId, userId), eq(workflowRuns.sessionId, current.sessionId))).orderBy(desc(workflowRuns.reportVersion), desc(workflowRuns.createdAt));
  return rows.map(toWorkflowRunView);
}

export async function exportOwnedWorkflowReport(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, reportId: string, format: "json" | "pdf") {
  const run = await getOwnedWorkflowRun(db, userId, reportId);
  if (!run) return undefined;
  if (format === "json") return { reportId, reportVersion: run.reportVersion, reportHash: run.reportHash, contentType: "application/json" as const, filename: `${reportId}.v${run.reportVersion}.json`, content: JSON.stringify(run, null, 2) };
  return { reportId, reportVersion: run.reportVersion, reportHash: run.reportHash, contentType: "application/pdf" as const, filename: `${reportId}.v${run.reportVersion}.pdf`, content: renderAuditReportPdf(run) };
}
