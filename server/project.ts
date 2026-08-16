import { and, desc, eq } from "drizzle-orm";
import { getDb, requireDatabase } from "./db";
import { executionRuns, projectFiles, projectRecovery, projectVersions, projects, securityHistory, terminalSessions, validationHistory } from "../drizzle/schema";

export type ProjectFileInput = { path: string; content: string; language: string; isActive?: boolean };
export type ProjectSnapshot = { projectName: string; files: ProjectFileInput[]; activePath: string };
export type RecoveryRecord = { userId: number; projectId: number; snapshot: ProjectSnapshot; reason: "browser-crash" | "session-recovery" | "autosave"; createdAt: number };
export type VersionLine = { type: "ADDED" | "REMOVED" | "UNCHANGED"; line: number; text: string };

export function createRecoveryRecord(userId: number, projectId: number, snapshot: ProjectSnapshot, reason: RecoveryRecord["reason"]): RecoveryRecord {
  if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(projectId) || projectId <= 0) throw new Error("Invalid recovery owner");
  return { userId, projectId, snapshot, reason, createdAt: Date.now() };
}

export function canRecoverProject(record: RecoveryRecord, userId: number): boolean {
  return record.userId === userId;
}

export function buildVersionLineDiff(before: string, after: string): VersionLine[] {
  const oldLines = before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  const diff: VersionLine[] = [];
  const count = Math.max(oldLines.length, newLines.length);
  for (let index = 0; index < count; index += 1) {
    const oldLine = oldLines[index];
    const newLine = newLines[index];
    if (oldLine !== undefined && newLine !== undefined && oldLine === newLine) diff.push({ type: "UNCHANGED", line: index + 1, text: oldLine });
    else {
      if (oldLine !== undefined) diff.push({ type: "REMOVED", line: index + 1, text: oldLine });
      if (newLine !== undefined) diff.push({ type: "ADDED", line: index + 1, text: newLine });
    }
  }
  return diff;
}

export async function saveProjectRecovery(userId: number, projectId: number, snapshot: ProjectSnapshot, reason: RecoveryRecord["reason"]) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const inserted = await db.insert(projectRecovery).values({ projectId, userId, snapshot, reason });
  return Number(inserted[0].insertId);
}

export async function getLatestProjectRecovery(userId: number, projectId: number) {
  const db = await getDb();
  if (!db || !await getOwnedProject(userId, projectId)) return undefined;
  const rows = await db.select().from(projectRecovery).where(and(eq(projectRecovery.projectId, projectId), eq(projectRecovery.userId, userId))).orderBy(desc(projectRecovery.createdAt)).limit(1);
  return rows[0];
}

export async function recoverLatestProject(userId: number, projectId: number) {
  const recovery = await getLatestProjectRecovery(userId, projectId);
  if (!recovery) return undefined;
  const snapshot = recovery.snapshot as unknown as ProjectSnapshot;
  await replaceProjectFiles(projectId, snapshot.files, snapshot.activePath);
  const db = await requireDatabase(await getDb());
  await db.update(projects).set({ name: snapshot.projectName }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  await db.update(projectRecovery).set({ recoveredAt: new Date() }).where(and(eq(projectRecovery.id, recovery.id), eq(projectRecovery.userId, userId)));
  return getOwnedProjectBundle(userId, projectId);
}

export async function markProjectRecoveryUsed(userId: number, recoveryId: number) {
  const db = await requireDatabase(await getDb());
  await db.update(projectRecovery).set({ recoveredAt: new Date() }).where(and(eq(projectRecovery.id, recoveryId), eq(projectRecovery.userId, userId)));
  return true;
}

export async function getOwnedProject(userId: number, projectId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId))).limit(1);
  return rows[0];
}

export async function getOwnedProjectBundle(userId: number, projectId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const project = await getOwnedProject(userId, projectId);
  if (!project) return undefined;
  const files = await db.select().from(projectFiles).where(eq(projectFiles.projectId, projectId));
  const versions = await db.select().from(projectVersions).where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.userId, userId))).orderBy(desc(projectVersions.createdAt));
  return { project, files, versions };
}

export async function listOwnedProjects(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.updatedAt));
}

export async function createProject(userId: number, name: string, description: string | undefined, files: ProjectFileInput[], activePath: string) {
  const db = await requireDatabase(await getDb());
  const inserted = await db.insert(projects).values({ userId, name, description: description ?? null });
  const projectId = Number(inserted[0].insertId);
  await replaceProjectFiles(projectId, files, activePath);
  await createProjectVersion(userId, projectId, "Initial version", { projectName: name, files, activePath });
  return getOwnedProjectBundle(userId, projectId);
}

export async function replaceProjectFiles(projectId: number, files: ProjectFileInput[], activePath: string) {
  const db = await requireDatabase(await getDb());
  await db.delete(projectFiles).where(eq(projectFiles.projectId, projectId));
  await db.insert(projectFiles).values(files.map(file => ({ projectId, path: file.path, content: file.content, language: file.language, isActive: file.path === activePath ? 1 : 0 })));
}

export async function renameProject(userId: number, projectId: number, name: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  await db.update(projects).set({ name }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return getOwnedProjectBundle(userId, projectId);
}

export async function saveProject(userId: number, projectId: number, name: string, description: string | undefined, files: ProjectFileInput[], activePath: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  await db.update(projects).set({ name, description: description ?? null }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  await replaceProjectFiles(projectId, files, activePath);
  await createProjectVersion(userId, projectId, "Autosave", { projectName: name, files, activePath });
  return getOwnedProjectBundle(userId, projectId);
}

export async function createProjectVersion(userId: number, projectId: number, label: string, snapshot: ProjectSnapshot) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const inserted = await db.insert(projectVersions).values({ projectId, userId, label, snapshot });
  return Number(inserted[0].insertId);
}

export async function restoreProjectVersion(userId: number, projectId: number, versionId: number) {
  const db = await requireDatabase(await getDb());
  const project = await getOwnedProject(userId, projectId);
  if (!project) return undefined;
  const rows = await db.select().from(projectVersions).where(and(eq(projectVersions.id, versionId), eq(projectVersions.projectId, projectId), eq(projectVersions.userId, userId))).limit(1);
  const version = rows[0];
  if (!version) return undefined;
  const snapshot = version.snapshot as unknown as ProjectSnapshot;
  await db.update(projects).set({ name: snapshot.projectName }).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  await replaceProjectFiles(projectId, snapshot.files, snapshot.activePath);
  return getOwnedProjectBundle(userId, projectId);
}

export async function duplicateProject(userId: number, projectId: number, name: string) {
  const bundle = await getOwnedProjectBundle(userId, projectId);
  if (!bundle) return undefined;
  return createProject(userId, name, bundle.project.description ?? undefined, bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language, isActive: Boolean(file.isActive) })), bundle.files.find(file => file.isActive)?.path ?? bundle.files[0]?.path ?? "");
}

export async function deleteProject(userId: number, projectId: number) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return false;
  await db.delete(projectFiles).where(eq(projectFiles.projectId, projectId));
  await db.delete(projectVersions).where(eq(projectVersions.projectId, projectId));
  await db.delete(validationHistory).where(eq(validationHistory.projectId, projectId));
  await db.delete(securityHistory).where(eq(securityHistory.projectId, projectId));
  await db.delete(terminalSessions).where(eq(terminalSessions.projectId, projectId));
  await db.delete(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
  return true;
}

export async function recordProjectTerminalSession(userId: number, projectId: number, status: "RUNNING" | "EXITED" | "TERMINATED" | "TIMEOUT" | "FAILED") {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const inserted = await db.insert(terminalSessions).values({ projectId, userId, status });
  return Number(inserted[0].insertId);
}

export async function getProjectHistory(userId: number, projectId: number) {
  const db = await getDb();
  if (!db || !await getOwnedProject(userId, projectId)) return undefined;
  const [versions, validation, security, terminal, execution] = await Promise.all([
    db.select().from(projectVersions).where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.userId, userId))).orderBy(desc(projectVersions.createdAt)),
    db.select().from(validationHistory).where(and(eq(validationHistory.projectId, projectId), eq(validationHistory.userId, userId))).orderBy(desc(validationHistory.createdAt)),
    db.select().from(securityHistory).where(and(eq(securityHistory.projectId, projectId), eq(securityHistory.userId, userId))).orderBy(desc(securityHistory.createdAt)),
    db.select().from(terminalSessions).where(and(eq(terminalSessions.projectId, projectId), eq(terminalSessions.userId, userId))).orderBy(desc(terminalSessions.startedAt)),
    db.select().from(executionRuns).where(eq(executionRuns.projectId, projectId)).orderBy(desc(executionRuns.createdAt)),
  ]);
  return { versions, validation, security, terminal, execution };
}

export async function compareProjectVersions(userId: number, projectId: number, beforeVersionId: number, afterVersionId: number) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const rows = await db.select().from(projectVersions).where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.userId, userId)));
  const before = rows.find(row => row.id === beforeVersionId)?.snapshot as unknown as ProjectSnapshot | undefined;
  const after = rows.find(row => row.id === afterVersionId)?.snapshot as unknown as ProjectSnapshot | undefined;
  if (!before || !after) return undefined;
  const oldFiles = new Map(before.files.map(file => [file.path, file]));
  const newFiles = new Map(after.files.map(file => [file.path, file]));
  const paths = Array.from(new Set(Array.from(oldFiles.keys()).concat(Array.from(newFiles.keys())))).sort();
  return paths.map(path => ({ path, before: oldFiles.get(path)?.content ?? null, after: newFiles.get(path)?.content ?? null }));
}

export async function searchOwnedProjects(userId: number, query: string) {
  const projectsList = await listOwnedProjects(userId);
  const results: Array<{ projectId: number; projectName: string; path: string; line: number; text: string }> = [];
  for (const project of projectsList) {
    const bundle = await getOwnedProjectBundle(userId, project.id);
    if (!bundle) continue;
    const needle = query.toLocaleLowerCase();
    for (const file of bundle.files) file.content.split(/\r?\n/).forEach((text, index) => { if (text.toLocaleLowerCase().includes(needle) || file.path.toLocaleLowerCase().includes(needle)) results.push({ projectId: project.id, projectName: project.name, path: file.path, line: index + 1, text }); });
  }
  return results;
}
