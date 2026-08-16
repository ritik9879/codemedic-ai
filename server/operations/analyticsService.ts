import { and, desc, eq, inArray } from "drizzle-orm";
import { executionRuns, getDb, llmRepairHistory, repairResults, repairSessions } from "../db";
import { projectFiles, projects, securityHistory, terminalSessions, validationHistory } from "../../drizzle/schema";
import { aggregateDashboardAnalytics, type AnalyticsInput } from "./analytics";

export async function getDashboardAnalytics(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  const [repairs, results, validations, security, ownedProjects, sessions, terminals] = await Promise.all([
    db.select({ model: llmRepairHistory.model, sessionId: llmRepairHistory.sessionId }).from(llmRepairHistory).where(eq(llmRepairHistory.userId, userId)),
    db.select({ sessionId: repairResults.sessionId, verdict: repairResults.verdict }).from(repairResults).where(inArray(repairResults.sessionId, (await db.select({ id: repairSessions.id }).from(repairSessions).where(eq(repairSessions.userId, userId))).map(row => row.id))),
    db.select().from(validationHistory).where(eq(validationHistory.userId, userId)).orderBy(desc(validationHistory.createdAt)),
    db.select().from(securityHistory).where(eq(securityHistory.userId, userId)).orderBy(desc(securityHistory.createdAt)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select({ id: repairSessions.id }).from(repairSessions).where(eq(repairSessions.userId, userId)),
    db.select().from(terminalSessions).where(eq(terminalSessions.userId, userId)),
  ]);
  const sessionIds = sessions.map(session => session.id);
  const executions = sessionIds.length ? await db.select({ exitCode: executionRuns.exitCode }).from(executionRuns).where(inArray(executionRuns.sessionId, sessionIds)) : [];
  const projectIds = ownedProjects.map(project => project.id);
  const files = projectIds.length ? await db.select({ projectId: projectFiles.projectId }).from(projectFiles).where(inArray(projectFiles.projectId, projectIds)) : [];
  const verdictBySession = new Map(results.map(result => [result.sessionId, result.verdict]));
  const input: AnalyticsInput = {
    repairs: repairs.map(repair => ({ model: repair.model, verdict: verdictBySession.get(repair.sessionId) ?? undefined })),
    validations: validations.map(row => { const evidence = row.evidence as any; return { decision: evidence.decision, score: evidence.reliability?.score ?? evidence.score ?? 0, coverage: evidence.coverage, mutation: { score: evidence.mutation?.score ?? 0 } }; }),
    security: security.map(row => row.report as any),
    projects: ownedProjects.map(project => ({ fileCount: files.filter(file => file.projectId === project.id).length })),
    executions,
    terminalSessions: terminals,
  };
  return aggregateDashboardAnalytics(input);
}
