import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { admitLlmRequest, admitUserRequest, assertWorkflowBudget } from "./resourceGovernance";
import { compareOwnedWorkflowRuns, deleteOwnedLlmRepairHistory, exportOwnedWorkflowRun, getDb, getOwnedLlmRepairHistory, getOwnedSession, getOwnedSessionBundle, getOwnedWorkflowRun, listOwnedLlmRepairHistory, listOwnedSessions, listOwnedWorkflowRuns, llmRepairHistory, persistWorkflowRun, persistDurableWorkflowRun, listOwnedWorkflowReportHistory, exportOwnedWorkflowReport, acquireWorkflowAdmission, waitForWorkflowStart, getOwnedWorkflowJob, releaseWorkflowAdmission, createWorkflowRequestKey, repairFiles, repairResults, repairSessions, executionRuns, restoreOwnedLlmRepairHistory, persistValidationRun, getOwnedValidationRun, listOwnedValidationRuns, getLatestOwnedValidationRun, exportOwnedValidationRunJson, exportOwnedValidationRunPdf, recordValidationExportAudit, listOwnedValidationExportAudits } from "./db";
import { securityHistory, validationHistory } from "../drizzle/schema";
import { repairCodeWithFallback, SUPPORTED_REPAIR_MODELS, type RepairModel } from "./repair/orchestrator";
import { runProgram, type RuntimeLanguage } from "./execution/runner";
import { compileProject } from "./execution/compiler";
import { parseCompilerDiagnostics } from "./diagnostics";
import { cancelTestRun, clearTestCancellation, discoverTests, mapSuiteToPhase3 } from "./testRunner";
import { buildValidationEvidence } from "./validation/evidence";
import { runValidationEngine } from "./validation/engine";
import { validateBasic } from "./validation/basic";
import { analyzeSecurityReport } from "./security/analyzer";
import { classifyWorkspaceChildren, compareProjectVersions, createProject, createProjectDirectory, createProjectFile, createProjectVersion, deleteProject, deleteProjectDirectory, deleteProjectFile, duplicateProject, getLatestProjectRecovery, getOwnedProject, getOwnedProjectBundle, getProjectHistory, getProjectWorkspace, listOwnedProjects, normalizeWorkspacePath, readProjectFile, recoverLatestProject, renameProject, renameProjectDirectory, renameProjectFile, restoreProjectVersion, saveProject, saveProjectRecovery, searchOwnedProjects, writeProjectFile, type ProjectFileInput } from "./project";
import { getDashboardAnalytics } from "./operations/analyticsService";
import { createStructuredLog } from "./operations/monitoring";
import { runIntegratedWorkflow } from "./workflow/integrated";
import type { LanguageId } from "../shared/languageCapabilities";
import { buildTestCase, runTestSuiteWithRuntime, suiteToValidationEvidence, type Assertion, type TestPriority, type TestType, type TestTrustLevel } from "./validation/testEngine";
import { runCoverageEngine, coverageResultToValidationEvidence } from "./validation/coverageEngine";
import { runMutationEngine, mutationResultToValidationEvidence } from "./validation/mutationEngine";
import { buildValidationResult, createDecision } from "./validation/contracts";
import { analyzeIndependentSecurity, securityResultToValidationEvidence, toDecisionSecurityResult } from "./security/engine";
import { buildValidationDecision, type DecisionPolicy } from "./validation/decisionEngine";
import { incrementAuthoritativeValidationExecution } from "./e2e/executionCounter";

const language = z.enum(["python", "c", "cpp", "javascript", "typescript", "java"]);
const repairModel = z.enum(SUPPORTED_REPAIR_MODELS);
const basicLanguage = z.enum(["python", "c", "cpp", "javascript", "typescript", "java"]);
const testAssertion = z.discriminatedUnion("type", [
  z.object({ type: z.literal("EXACT_OUTPUT"), expected: z.string() }),
  z.object({ type: z.literal("CONTAINS_OUTPUT"), expected: z.string() }),
  z.object({ type: z.literal("REGEX_OUTPUT"), expected: z.string() }),
  z.object({ type: z.literal("EXIT_CODE"), expected: z.number().int() }),
  z.object({ type: z.literal("STDERR"), expected: z.string() }),
  z.object({ type: z.literal("TIMEOUT"), expected: z.boolean() }),
]);
const testCaseInput = z.object({ name: z.string().min(1).max(160), description: z.string().min(1).max(1000), input: z.string().max(64_000), expectedOutput: z.string().max(1_000_000), expectedError: z.string().max(1_000_000), assertions: z.array(testAssertion).min(1).max(20), timeout: z.number().int().min(100).max(120_000), testType: z.enum(["FUNCTIONAL", "REGRESSION", "EDGE_CASE", "NEGATIVE", "SECURITY", "DIFFERENTIAL"]), priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]), trustLevel: z.enum(["AUTHORITATIVE_TEST", "LLM_PROPOSED_TEST"]).default("AUTHORITATIVE_TEST") });
const phase3Limits = z.object({ maxMutations: z.number().int().min(0).max(500).optional(), perMutationTimeoutMs: z.number().int().min(100).max(120_000).optional(), totalTimeoutMs: z.number().int().min(100).max(300_000).optional(), seed: z.string().max(160).optional() });
const coverageThresholds = z.object({ lineCoverageThreshold: z.number().min(0).max(100).optional(), branchCoverageThreshold: z.number().min(0).max(100).optional(), functionCoverageThreshold: z.number().min(0).max(100).optional(), statementCoverageThreshold: z.number().min(0).max(100).optional() });

export function isSafeFilePath(path: string) { return /^[\w./-]+$/.test(path) && !path.includes(".."); }
const fileInput = z.object({ path: z.string().min(1).max(240).refine(isSafeFilePath, "Invalid or unsafe file path"), content: z.string().max(100_000), language: z.string().optional() });
const fileListInput = z.array(fileInput).min(1).max(20).superRefine((files, ctx) => { const paths = new Set<string>(); files.forEach((file, index) => { if (paths.has(file.path)) ctx.addIssue({ code: "custom", path: [index, "path"], message: "Duplicate file path" }); paths.add(file.path); }); });
const sessionInput = z.object({ title: z.string().min(1).max(160), language, files: fileListInput, activePath: z.string().optional() });
const projectFileListInput = z.array(fileInput).min(1).max(100).superRefine((files, ctx) => { const paths = new Set<string>(); files.forEach((file, index) => { if (paths.has(file.path)) ctx.addIssue({ code: "custom", path: [index, "path"], message: "Duplicate file path" }); paths.add(file.path); }); });
const projectInput = z.object({ name: z.string().min(1).max(160), description: z.string().max(10_000).optional(), files: projectFileListInput, activePath: z.string().min(1) });
const workspacePathInput = z.string().min(1).max(240).transform(value => normalizeWorkspacePath(value));
const workspaceFileInput = z.object({ path: workspacePathInput, content: z.string().max(100_000), language: z.string().min(1).max(32).default("text"), isActive: z.boolean().optional().default(false) });
const toProjectFiles = (files: z.infer<typeof projectFileListInput>): ProjectFileInput[] => files.map(file => ({ path: file.path, content: file.content, language: file.language ?? "text" }));

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  return db;
}

export const appRouter = router({
  system: systemRouter,
  operations: router({
    analytics: protectedProcedure.query(({ ctx }) => getDashboardAnalytics(ctx.user.id)),
  }),
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  project: router({
    list: protectedProcedure.query(({ ctx }) => listOwnedProjects(ctx.user.id)),
    get: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).query(({ ctx, input }) => getOwnedProjectBundle(ctx.user.id, input.projectId)),
    workspace: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).query(({ ctx, input }) => getProjectWorkspace(ctx.user.id, input.projectId)),
    listDirectory: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput.optional() })).query(async ({ ctx, input }) => {
      const workspace = await getProjectWorkspace(ctx.user.id, input.projectId);
      if (!workspace) return undefined;
      const classification = classifyWorkspaceChildren(input.path ?? "", workspace.directories.map(directory => directory.path), workspace.files.map(file => file.path));
      return { path: input.path ?? "", directories: classification.directories.map(path => workspace.directories.find(directory => directory.path === path)).filter(Boolean), files: classification.files.map(path => workspace.files.find(file => file.path === path)).filter(Boolean) };
    }),
    createFile: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), file: workspaceFileInput })).mutation(({ ctx, input }) => createProjectFile(ctx.user.id, input.projectId, input.file)),
    createFolder: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput })).mutation(({ ctx, input }) => createProjectDirectory(ctx.user.id, input.projectId, input.path)),
    renameFolder: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput, nextPath: workspacePathInput })).mutation(({ ctx, input }) => renameProjectDirectory(ctx.user.id, input.projectId, input.path, input.nextPath)),
    readFile: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput })).query(({ ctx, input }) => readProjectFile(ctx.user.id, input.projectId, input.path)),
    writeFile: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput, content: z.string().max(100_000), expectedRevision: z.number().int().positive() })).mutation(({ ctx, input }) => writeProjectFile(ctx.user.id, input.projectId, input.path, input.content, input.expectedRevision)),
    renameFile: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput, nextPath: workspacePathInput })).mutation(({ ctx, input }) => renameProjectFile(ctx.user.id, input.projectId, input.path, input.nextPath)),
    deleteFile: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput })).mutation(({ ctx, input }) => deleteProjectFile(ctx.user.id, input.projectId, input.path)),
    deleteFolder: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), path: workspacePathInput })).mutation(({ ctx, input }) => deleteProjectDirectory(ctx.user.id, input.projectId, input.path)),
    create: protectedProcedure.input(projectInput).mutation(({ ctx, input }) => createProject(ctx.user.id, input.name, input.description, toProjectFiles(input.files), input.activePath)),
    save: protectedProcedure.input(z.object({ projectId: z.number().int().positive() }).merge(projectInput)).mutation(({ ctx, input }) => saveProject(ctx.user.id, input.projectId, input.name, input.description, toProjectFiles(input.files), input.activePath)),
    rename: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), name: z.string().min(1).max(160) })).mutation(({ ctx, input }) => renameProject(ctx.user.id, input.projectId, input.name)),
    createVersion: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), label: z.string().min(1).max(160), snapshot: projectInput })).mutation(({ ctx, input }) => createProjectVersion(ctx.user.id, input.projectId, input.label, { projectName: input.snapshot.name, files: toProjectFiles(input.snapshot.files), activePath: input.snapshot.activePath })),
    restoreVersion: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), versionId: z.number().int().positive() })).mutation(({ ctx, input }) => restoreProjectVersion(ctx.user.id, input.projectId, input.versionId)),
    duplicate: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), name: z.string().min(1).max(160) })).mutation(({ ctx, input }) => duplicateProject(ctx.user.id, input.projectId, input.name)),
    delete: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).mutation(({ ctx, input }) => deleteProject(ctx.user.id, input.projectId)),
    search: protectedProcedure.input(z.object({ query: z.string().min(1).max(200) })).query(({ ctx, input }) => searchOwnedProjects(ctx.user.id, input.query)),
    history: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).query(({ ctx, input }) => getProjectHistory(ctx.user.id, input.projectId)),
    compare: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), beforeVersionId: z.number().int().positive(), afterVersionId: z.number().int().positive() })).query(({ ctx, input }) => compareProjectVersions(ctx.user.id, input.projectId, input.beforeVersionId, input.afterVersionId)),
    saveRecovery: protectedProcedure.input(z.object({ projectId: z.number().int().positive(), snapshot: projectInput, reason: z.enum(["browser-crash", "session-recovery", "autosave"]) })).mutation(({ ctx, input }) => saveProjectRecovery(ctx.user.id, input.projectId, { projectName: input.snapshot.name, files: toProjectFiles(input.snapshot.files), activePath: input.snapshot.activePath }, input.reason)),
    latestRecovery: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).query(({ ctx, input }) => getLatestProjectRecovery(ctx.user.id, input.projectId)),
    recover: protectedProcedure.input(z.object({ projectId: z.number().int().positive() })).mutation(({ ctx, input }) => recoverLatestProject(ctx.user.id, input.projectId)),
  }),
  workspace: router({
    listHistory: protectedProcedure.query(({ ctx }) => listOwnedSessions(ctx.user.id)),
    get: protectedProcedure.input(z.object({ sessionId: z.number().int().positive() })).query(async ({ ctx, input }) => getOwnedSessionBundle(ctx.user.id, input.sessionId)),
    create: protectedProcedure.input(sessionInput).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inserted = await db.insert(repairSessions).values({ userId: ctx.user.id, title: input.title, language: input.language, status: "DRAFT" });
      const sessionId = Number(inserted[0].insertId);
      await db.insert(repairFiles).values(input.files.map(file => ({ sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: file.path === (input.activePath ?? input.files[0].path) ? 1 : 0 })));
      return getOwnedSessionBundle(ctx.user.id, sessionId);
    }),
    save: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), title: z.string().min(1).max(160), language, files: fileListInput, activePath: z.string().optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const session = await getOwnedSession(ctx.user.id, input.sessionId);
      if (!session) throw new Error("Session not found");
      await db.update(repairSessions).set({ title: input.title, language: input.language, status: "DRAFT" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
      await db.delete(repairFiles).where(eq(repairFiles.sessionId, input.sessionId));
      await db.insert(repairFiles).values(input.files.map(file => ({ sessionId: input.sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: file.path === (input.activePath ?? input.files[0].path) ? 1 : 0 })));
      return getOwnedSessionBundle(ctx.user.id, input.sessionId);
    }),
    securityAnalyzeIndependent: protectedProcedure.input(z.object({ language, files: fileListInput })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const sourceContext = input.files.map(file => ({ path: file.path, content: file.content }));
      const security = await analyzeIndependentSecurity(sourceContext, input.language);
      const validation = buildValidationResult({ validationRunId: `vr_security_${Date.now()}`, language: input.language, validatorVersion: "phase4-security", evidence: securityResultToValidationEvidence(security) });
      const decision = createDecision(validation, toDecisionSecurityResult(security));
      return { security, evidence: securityResultToValidationEvidence(security), validation, decision };
    }),
    securityAnalyze: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), projectId: z.number().int().positive().optional(), files: fileListInput })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const session = await getOwnedSession(ctx.user.id, input.sessionId);
      if (!session) throw new Error("Session not found");
      const report = await analyzeSecurityReport(input.files.map(file => ({ path: file.path, content: file.content })), session.language as LanguageId);
      console.log(JSON.stringify(createStructuredLog("INFO", "security.analysis.completed", { sessionId: input.sessionId, projectId: input.projectId ?? null, findings: report.findings.length, riskLevel: report.riskLevel })));
      if (input.projectId) { const db = await requireDb(); if (!await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found"); await db.insert(securityHistory).values({ projectId: input.projectId, userId: ctx.user.id, report }); }
      return report;
    }),
    validationDecision: protectedProcedure.input(z.object({ language, projectId: z.number().int().positive().optional(), repairId: z.string().max(96).optional(), files: fileListInput, stdin: z.string().max(20_000).default(""), policy: z.object({ requiredEvidence: z.array(z.enum(["FUNCTIONAL", "COMPILATION", "EXECUTION", "REGRESSION", "COVERAGE", "MUTATION", "SECURITY"])).optional(), requiredScore: z.number().int().min(0).max(100).optional(), maximumAcceptableRisk: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(), blockCriticalSecurity: z.boolean().optional(), blockCompilationFailure: z.boolean().optional(), blockFunctionalFailure: z.boolean().optional(), blockRegressionFailure: z.boolean().optional() }).default({}) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      await incrementAuthoritativeValidationExecution();
      if (input.projectId && !await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found");
      const sourceContext = input.files.map(file => ({ path: file.path, content: file.content, language: file.language }));
      const legacy = await buildValidationEvidence(input.language as RuntimeLanguage, sourceContext, input.stdin);
      const security = await analyzeIndependentSecurity(input.files.map(file => ({ path: file.path, content: file.content })), input.language);
      const evidence = [
        { evidenceType: "syntax" as const, status: legacy.syntax.status, details: legacy.syntax.details, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_syntax` },
        { evidenceType: "compilation" as const, status: input.language === "c" || input.language === "cpp" ? legacy.syntax.status : "NOT_CONFIGURED" as const, details: legacy.syntax.report, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_compilation` },
        { evidenceType: "execution" as const, status: legacy.execution.status, details: legacy.execution.report, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_execution` },
        { evidenceType: "tests" as const, status: legacy.testExecution.status === "PASS" ? "PASS" as const : legacy.testExecution.status === "NOT_CONFIGURED" ? "NOT_CONFIGURED" as const : "FAIL" as const, details: legacy.testExecution.logs, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_tests` },
        { evidenceType: "regression" as const, status: "NOT_CONFIGURED" as const, details: "No baseline-versus-repaired regression pair was supplied to this request.", observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_regression` },
        { evidenceType: "coverage" as const, status: legacy.coverage.status === "PASS" ? "PASS" as const : legacy.coverage.status === "NOT_CONFIGURED" ? "NOT_CONFIGURED" as const : "ERROR" as const, details: legacy.coverage.report, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_coverage` },
        { evidenceType: "mutation" as const, status: legacy.mutation.status === "PASS" ? "PASS" as const : legacy.mutation.status === "NOT_CONFIGURED" ? "NOT_CONFIGURED" as const : "ERROR" as const, details: legacy.mutation.report, observedAt: legacy.timestamp, reproducibleId: `${legacy.validationRunId}_mutation` },
        ...securityResultToValidationEvidence(security),
      ];
      const decision = buildValidationDecision({ validationRunId: `vr_transient_${legacy.validationRunId}`, language: input.language, evidence, securityResult: security, policy: input.policy as Partial<DecisionPolicy>, timestamp: legacy.timestamp });
      const persisted = await persistValidationRun(await requireDb(), { userId: ctx.user.id, projectId: input.projectId ?? null, repairId: input.repairId ?? null, result: decision });
      if (!persisted.run) throw new Error("Validation run persistence failed");
      return persisted.run.result;
    }),
    listValidationRuns: protectedProcedure.input(z.object({ projectId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => { const db = await requireDb(); if (input?.projectId && !await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found"); return listOwnedValidationRuns(db, ctx.user.id, input?.projectId); }),
    getValidationRun: protectedProcedure.input(z.object({ validationRunId: z.string().regex(/^VR-[A-Z0-9-]{8,96}$/) })).query(async ({ ctx, input }) => { const run = await getOwnedValidationRun(await requireDb(), ctx.user.id, input.validationRunId); if (!run) throw new Error("Validation run not found"); return run; }),
    latestValidationRun: protectedProcedure.input(z.object({ projectId: z.number().int().positive().optional() }).optional()).query(async ({ ctx, input }) => { const db = await requireDb(); if (input?.projectId && !await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found"); return getLatestOwnedValidationRun(db, ctx.user.id, input?.projectId); }),
    exportValidationJson: protectedProcedure.input(z.object({ validationRunId: z.string().regex(/^VR-[A-Z0-9-]{8,96}$/) })).query(async ({ ctx, input }) => { const db = await requireDb(); const run = await getOwnedValidationRun(db, ctx.user.id, input.validationRunId); if (!run) throw new Error("Validation run not found"); try { const result = await exportOwnedValidationRunJson(db, ctx.user.id, input.validationRunId); if (!result) throw new Error("Validation run not found"); await recordValidationExportAudit(db, { validationRunId: input.validationRunId, requesterId: ctx.user.id, projectId: run.projectId, format: "JSON", status: "SUCCESS" }); return result; } catch (error) { await recordValidationExportAudit(db, { validationRunId: input.validationRunId, requesterId: ctx.user.id, projectId: run.projectId, format: "JSON", status: "FAILURE", errorCode: error instanceof Error ? "EXPORT_FAILED" : "EXPORT_UNKNOWN_ERROR" }).catch(() => undefined); throw error; } }),
    exportValidationPdf: protectedProcedure.input(z.object({ validationRunId: z.string().regex(/^VR-[A-Z0-9-]{8,96}$/) })).query(async ({ ctx, input }) => { const db = await requireDb(); const run = await getOwnedValidationRun(db, ctx.user.id, input.validationRunId); if (!run) throw new Error("Validation run not found"); try { const result = await exportOwnedValidationRunPdf(db, ctx.user.id, input.validationRunId); if (!result) throw new Error("Validation run not found"); await recordValidationExportAudit(db, { validationRunId: input.validationRunId, requesterId: ctx.user.id, projectId: run.projectId, format: "PDF", status: "SUCCESS" }); return result; } catch (error) { await recordValidationExportAudit(db, { validationRunId: input.validationRunId, requesterId: ctx.user.id, projectId: run.projectId, format: "PDF", status: "FAILURE", errorCode: error instanceof Error ? "EXPORT_FAILED" : "EXPORT_UNKNOWN_ERROR" }).catch(() => undefined); throw error; } }),
    listValidationExportAudits: protectedProcedure.input(z.object({ validationRunId: z.string().regex(/^VR-[A-Z0-9-]{8,96}$/) })).query(async ({ ctx, input }) => { const db = await requireDb(); const run = await getOwnedValidationRun(db, ctx.user.id, input.validationRunId); if (!run) throw new Error("Validation run not found"); return listOwnedValidationExportAudits(db, ctx.user.id, input.validationRunId); }),
    basicValidate: protectedProcedure.input(z.object({ language: basicLanguage, files: fileListInput, stdin: z.string().max(20_000).default("") })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const result = await validateBasic(input.language, input.files.map(file => ({ path: file.path, content: file.content, language: file.language })), input.stdin);
      console.log(JSON.stringify(createStructuredLog("INFO", "validation.basic.completed", { language: input.language, syntax: result.syntax.status, execution: result.execution.status, returnCode: result.execution.returnCode })));
      return result;
    }),
    diagnostics: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), workspaceId: z.string().min(1).max(120), filePath: z.string().min(1).max(240), revision: z.number().int().nonnegative(), files: fileListInput })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const session = await getOwnedSession(ctx.user.id, input.sessionId);
      if (!session) throw new Error("Session not found");
      const compilerResult = await compileProject(session.language as LanguageId, input.files.map(file => ({ path: file.path, content: file.content })));
      if (!compilerResult.ok) return parseCompilerDiagnostics(session.language as LanguageId, compilerResult.failure.stderr || compilerResult.failure.message, input.filePath, input.revision, String(input.sessionId));
      await compilerResult.plan.cleanup();
      if (session.language === "python") {
        const runtime = await runProgram("python", input.files.map(file => ({ path: file.path, content: file.content, language: file.language })), "", 3000);
        return parseCompilerDiagnostics("python", runtime.stderr, input.filePath, input.revision, String(input.sessionId));
      }
      return [];
    }),
    discoverTests: protectedProcedure.input(z.object({ language, files: fileListInput })).query(({ input }) => discoverTests(input.language, input.files)),
    runPhase3Tests: protectedProcedure.input(z.object({ runId: z.string().min(1).max(120), language, files: fileListInput, testCases: z.array(testCaseInput).min(1).max(100) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      clearTestCancellation(input.runId);
      const sourceContext = input.files.map(file => ({ path: file.path, content: file.content, language: file.language }));
      const tests = input.testCases.map(test => buildTestCase({ ...test, language: input.language, sourceContext, assertions: test.assertions as Assertion[], testType: test.testType as TestType, priority: test.priority as TestPriority, trustLevel: test.trustLevel as TestTrustLevel }));
      const suite = await runTestSuiteWithRuntime(tests);
      return mapSuiteToPhase3(suite);
    }),
    stopPhase3Tests: protectedProcedure.input(z.object({ runId: z.string().min(1).max(120) })).mutation(({ ctx, input }) => { admitUserRequest(ctx.user.id); return cancelTestRun(input.runId); }),
    runTestSuite: protectedProcedure.input(z.object({ language, files: fileListInput, testCases: z.array(testCaseInput).min(1).max(100) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const sourceContext = input.files.map(file => ({ path: file.path, content: file.content, language: file.language }));
      const tests = input.testCases.map(test => buildTestCase({ ...test, language: input.language, sourceContext, assertions: test.assertions as Assertion[], testType: test.testType as TestType, priority: test.priority as TestPriority, trustLevel: test.trustLevel as TestTrustLevel }));
      const suite = await runTestSuiteWithRuntime(tests);
      return { suite, evidence: suiteToValidationEvidence(suite) };
    }),
    analyzeCoverageMutation: protectedProcedure.input(z.object({ language, files: fileListInput, testCases: z.array(testCaseInput).min(1).max(100), coverageThresholds: coverageThresholds.default({}), mutationLimits: phase3Limits.default({}) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const sourceContext = input.files.map(file => ({ path: file.path, content: file.content, language: file.language }));
      const tests = input.testCases.map(test => buildTestCase({ ...test, language: input.language, sourceContext, assertions: test.assertions as Assertion[], testType: test.testType as TestType, priority: test.priority as TestPriority, trustLevel: test.trustLevel as TestTrustLevel }));
      const suite = await runTestSuiteWithRuntime(tests);
      const coverage = await runCoverageEngine(input.language, sourceContext, tests[0]?.input ?? "", input.coverageThresholds);
      const mutation = await runMutationEngine(input.language, sourceContext, tests, input.mutationLimits);
      const evidence = [...suiteToValidationEvidence(suite), coverageResultToValidationEvidence(coverage), mutationResultToValidationEvidence(mutation)];
      const validation = buildValidationResult({ validationRunId: `vr_phase3_${Date.now()}`, language: input.language, validatorVersion: "phase3", evidence });
      return { suite, coverage, mutation, evidence, validation };
    }),
    validateIndependent: protectedProcedure.input(z.object({ language, files: fileListInput, stdin: z.string().max(20_000).default(""), testConfiguration: z.record(z.string(), z.unknown()).default({}), executionConfiguration: z.record(z.string(), z.unknown()).default({}), validationConfiguration: z.record(z.string(), z.unknown()).default({}) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const result = await runValidationEngine({ originalCode: input.files.map(file => file.content).join("\\n"), repairedCode: input.files.map(file => file.content).join("\\n"), language: input.language, testConfiguration: input.testConfiguration, executionConfiguration: { ...input.executionConfiguration, stdin: input.stdin }, validationConfiguration: input.validationConfiguration }, {
        validatorVersion: "phase1",
        observe: async request => {
          const legacy = await buildValidationEvidence(request.language as RuntimeLanguage, input.files.map(file => ({ path: file.path, content: file.content, language: file.language })), input.stdin);
          const mapStatus = (status: string): "PASS" | "FAIL" | "NOT_CONFIGURED" | "ERROR" => status === "PASS" ? "PASS" : status === "FAIL" ? "FAIL" : status === "ERROR" ? "ERROR" : "NOT_CONFIGURED";
          const testStatus = mapStatus(legacy.testExecution.status);
          const coverageStatus = mapStatus(legacy.coverage.status);
          const mutationStatus = mapStatus(legacy.mutation.status);
          const differentialStatus = mapStatus(legacy.differential.status);
          const syntaxStatus = mapStatus(legacy.syntax.status);
          const executionStatus = mapStatus(legacy.execution.status);
          const compilationStatus = ["c", "cpp"].includes(request.language) ? syntaxStatus : "NOT_CONFIGURED" as const;
          return {
            syntax: { status: syntaxStatus, details: legacy.syntax.details },
            compilation: { status: compilationStatus, details: compilationStatus === "NOT_CONFIGURED" ? "Compilation is not a separate configured stage for this language." : legacy.syntax.report },
            execution: { status: executionStatus, details: legacy.execution.report },
            tests: { status: testStatus, details: legacy.testExecution.logs },
            regression: { status: "NOT_CONFIGURED" as const, details: "Regression suite integration is not configured in this request boundary." },
            differential: { status: differentialStatus, details: legacy.differential.report },
            coverage: { status: coverageStatus, details: legacy.coverage.report },
            mutation: { status: mutationStatus, details: legacy.mutation.report },
          };
        },
      });
      return result;
    }),
    validate: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), projectId: z.number().int().positive().optional(), files: fileListInput, stdin: z.string().max(20_000).default("") })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const session = await getOwnedSession(ctx.user.id, input.sessionId);
      if (!session) throw new Error("Session not found");
      const evidence = await buildValidationEvidence(session.language as RuntimeLanguage, input.files.map(file => ({ path: file.path, content: file.content, language: file.language })), input.stdin);
      console.log(JSON.stringify(createStructuredLog("INFO", "validation.completed", { sessionId: input.sessionId, projectId: input.projectId ?? null, decision: evidence.decision })));
      if (input.projectId) { const db = await requireDb(); if (!await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found"); await db.insert(validationHistory).values({ projectId: input.projectId, userId: ctx.user.id, evidence }); }
      return evidence;
    }),
    run: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), projectId: z.number().int().positive().optional(), stdin: z.string().max(20_000).default("") })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      const db = await requireDb();
      const bundle = await getOwnedSessionBundle(ctx.user.id, input.sessionId);
      if (!bundle) throw new Error("Session not found");
      if (input.projectId && !await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found");
      const result = await runProgram(bundle.session.language as RuntimeLanguage, bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })), input.stdin);
      console.log(JSON.stringify(createStructuredLog("INFO", "compiler.execution.completed", { sessionId: input.sessionId, projectId: input.projectId ?? null, exitCode: result.exitCode, timedOut: result.timedOut })));
      await db.insert(executionRuns).values({ sessionId: input.sessionId, projectId: input.projectId ?? null, phase: "ORIGINAL", stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode, timedOut: result.timedOut ? 1 : 0, durationMs: result.durationMs });
      return result;
    }),
    workflow: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), projectId: z.number().int().positive().optional(), error: z.string().min(1).max(20_000), stdin: z.string().max(20_000).default(""), model: repairModel.default(SUPPORTED_REPAIR_MODELS[0]), requestKey: z.string().regex(/^[A-Za-z0-9._:-]{16,128}$/).optional(), expectedVersion: z.number().int().nonnegative().default(0) })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const bundle = await getOwnedSessionBundle(ctx.user.id, input.sessionId);
      if (!bundle) throw new Error("Session not found");
      if (input.projectId && !await getOwnedProject(ctx.user.id, input.projectId)) throw new Error("Project not found");
      admitUserRequest(ctx.user.id);
      admitLlmRequest(ctx.user.id, 4000);
      const requestKey = input.requestKey ?? createWorkflowRequestKey();
      const admission = await acquireWorkflowAdmission(db, { userId: ctx.user.id, sessionId: input.sessionId, requestKey, expectedVersion: input.expectedVersion });
      const workflowStartedAt = Date.now();
      const workflowCpuStarted = process.resourceUsage().userCPUTime + process.resourceUsage().systemCPUTime;
      try {
        await waitForWorkflowStart(db, { userId: ctx.user.id, requestKey });
        const result = await runIntegratedWorkflow({ language: bundle.session.language as RuntimeLanguage, files: bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })), stdin: input.stdin, error: input.error, model: input.model as RepairModel });
        const workflowCpuMs = Math.max(0, Math.round(((process.resourceUsage().userCPUTime + process.resourceUsage().systemCPUTime) - workflowCpuStarted) / 1000));
        assertWorkflowBudget({ elapsedMs: Date.now() - workflowStartedAt, cpuMs: workflowCpuMs, llmTokens: 4000 });
        const persisted = await persistDurableWorkflowRun(db, {
          userId: ctx.user.id,
          sessionId: input.sessionId,
          projectId: input.projectId ?? null,
          language: bundle.session.language as RuntimeLanguage,
          modelName: result.model,
          originalError: input.error,
          stdin: input.stdin,
          originalFiles: bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })),
          repairedFiles: result.repairedFiles,
          originalExecution: result.originalExecution,
          repairedExecution: result.finalReport.programOutput.after,
          validationEvidence: result.evidence,
          securityEvidence: result.security,
          validationScore: result.evidence.validationScore,
          securityScore: result.security.score,
          finalDecision: result.finalDecision,
          riskReasons: result.finalReport.riskReasons,
          finalReport: result.finalReport,
          explanation: result.explanation,
          diff: result.diff,
          requestKey,
          lockToken: admission.lockToken,
        });
        console.log(JSON.stringify(createStructuredLog("INFO", "workflow.completed", { sessionId: input.sessionId, projectId: input.projectId ?? null, reportId: persisted.reportId, decision: result.finalDecision, securityRisk: result.security.riskLevel })));
        return { ...result, reportId: persisted.reportId, reportVersion: persisted.run?.reportVersion ?? 1, reportHash: persisted.run?.reportHash, workflowRun: persisted.run };
      } catch (error) {
        await releaseWorkflowAdmission(db, { userId: ctx.user.id, sessionId: input.sessionId, requestKey, lockToken: admission.lockToken, status: "FAILED", errorMessage: error instanceof Error ? error.message : "Workflow failed" }).catch(() => undefined);
        throw error;
      }
    }),
    repairModels: protectedProcedure.query(() => SUPPORTED_REPAIR_MODELS),
    listRepairHistory: protectedProcedure.query(({ ctx }) => listOwnedLlmRepairHistory(ctx.user.id)),
    listWorkflowRuns: protectedProcedure.query(async ({ ctx }) => listOwnedWorkflowRuns(await requireDb(), ctx.user.id)),
    getWorkflowJobStatus: protectedProcedure.input(z.object({ requestKey: z.string().regex(/^[A-Za-z0-9._:-]{16,128}$/) })).query(async ({ ctx, input }) => getOwnedWorkflowJob(await requireDb(), ctx.user.id, input.requestKey)),
    getWorkflowRun: protectedProcedure.input(z.object({ reportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64) })).query(async ({ ctx, input }) => getOwnedWorkflowRun(await requireDb(), ctx.user.id, input.reportId)),
    compareWorkflowRuns: protectedProcedure.input(z.object({ beforeReportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64), afterReportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64) })).query(async ({ ctx, input }) => compareOwnedWorkflowRuns(await requireDb(), ctx.user.id, input.beforeReportId, input.afterReportId)),
    exportWorkflowRun: protectedProcedure.input(z.object({ reportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64) })).query(async ({ ctx, input }) => exportOwnedWorkflowRun(await requireDb(), ctx.user.id, input.reportId)),
    listWorkflowReportHistory: protectedProcedure.input(z.object({ reportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64) })).query(async ({ ctx, input }) => listOwnedWorkflowReportHistory(await requireDb(), ctx.user.id, input.reportId)),
    exportWorkflowReport: protectedProcedure.input(z.object({ reportId: z.string().regex(/^cmr_[A-Za-z0-9_-]+$/).max(64), format: z.enum(["json", "pdf"]) })).query(async ({ ctx, input }) => exportOwnedWorkflowReport(await requireDb(), ctx.user.id, input.reportId, input.format)),
    getRepairHistory: protectedProcedure.input(z.object({ historyId: z.number().int().positive() })).query(({ ctx, input }) => getOwnedLlmRepairHistory(ctx.user.id, input.historyId)),
    deleteRepairHistory: protectedProcedure.input(z.object({ historyId: z.number().int().positive() })).mutation(({ ctx, input }) => deleteOwnedLlmRepairHistory(ctx.user.id, input.historyId)),
    restoreRepairHistory: protectedProcedure.input(z.object({ historyId: z.number().int().positive() })).mutation(({ ctx, input }) => restoreOwnedLlmRepairHistory(ctx.user.id, input.historyId)),
    repair: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), error: z.string().min(1).max(20_000), stdin: z.string().max(20_000).default(""), model: repairModel.default(SUPPORTED_REPAIR_MODELS[0]) })).mutation(async ({ ctx, input }) => {
      admitUserRequest(ctx.user.id);
      admitLlmRequest(ctx.user.id, 4000);
      const db = await requireDb();
      const bundle = await getOwnedSessionBundle(ctx.user.id, input.sessionId);
      if (!bundle) throw new Error("Session not found");
      await db.update(repairSessions).set({ status: "RUNNING" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
      try {
        const result = await repairCodeWithFallback({ language: bundle.session.language as RuntimeLanguage, files: bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })), error: input.error, model: input.model as RepairModel });
        console.log(JSON.stringify(createStructuredLog("INFO", "llm.repair.completed", { sessionId: input.sessionId, model: result.model, files: result.repairedFiles.length })));
        await db.insert(llmRepairHistory).values({ userId: ctx.user.id, sessionId: input.sessionId, model: result.model, originalFiles: bundle.files.map(file => ({ path: file.path, content: file.content })), repairedFiles: result.repairedFiles, explanation: result.explanation, diff: result.diff });
        await db.update(repairSessions).set({ status: "COMPLETE" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
        return { ...result, originalFiles: bundle.files.map(file => ({ path: file.path, content: file.content })) };
      } catch (error) {
        await db.update(repairSessions).set({ status: "FAILED" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
        throw error;
      }
    }),
  }),
});

export type AppRouter = typeof appRouter;
