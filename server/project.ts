import { and, desc, eq } from "drizzle-orm";
import { getDb, requireDatabase } from "./db";
import { executionRuns, projectDirectories, projectFiles, projectRecovery, projectVersions, projects, securityHistory, terminalSessions, validationHistory } from "../drizzle/schema";

export type ProjectFileInput = { path: string; content: string; language: string; isActive?: boolean };
export type ProjectSnapshot = { projectName: string; files: ProjectFileInput[]; activePath: string };
export type RecoveryRecord = { userId: number; projectId: number; snapshot: ProjectSnapshot; reason: "browser-crash" | "session-recovery" | "autosave"; createdAt: number };
export type VersionLine = { type: "ADDED" | "REMOVED" | "UNCHANGED"; line: number; text: string };
export type WorkspaceChildClassification = { directories: string[]; files: string[] };
type ProjectDatabase = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export function decodeProjectSnapshot(value: unknown): ProjectSnapshot {
  if (typeof value !== "string") return value as ProjectSnapshot;
  return JSON.parse(value) as ProjectSnapshot;
}

export function normalizeWorkspacePath(path: string): string {
  if (typeof path !== "string" || path.length === 0 || path.length > 240 || path.startsWith("/") || path.includes("\\") || path.includes("\0") || !/^[A-Za-z0-9._/-]+$/.test(path)) throw new Error("Unsafe workspace path");
  const segments = path.split("/").filter(segment => segment !== ".");
  if (segments.length === 0 || segments.some(segment => segment.length === 0 || segment === "..")) throw new Error("Unsafe workspace path");
  return segments.join("/");
}

function childPath(parent: string, child: string): string | null {
  const normalizedChild = normalizeWorkspacePath(child);
  const prefix = parent ? `${parent}/` : "";
  if (!normalizedChild.startsWith(prefix)) return null;
  const remainder = normalizedChild.slice(prefix.length);
  return remainder && !remainder.includes("/") ? normalizedChild : null;
}

export function classifyWorkspaceChildren(currentPath: string, directories: string[], files: string[]): WorkspaceChildClassification {
  const normalizedParent = currentPath ? normalizeWorkspacePath(currentPath) : "";
  const directDirectories = directories.map(path => normalizeWorkspacePath(path)).map(path => childPath(normalizedParent, path)).filter((path): path is string => path !== null);
  const directFiles = files.map(path => normalizeWorkspacePath(path)).map(path => childPath(normalizedParent, path)).filter((path): path is string => path !== null);
  return { directories: Array.from(new Set(directDirectories)).sort((left, right) => left.localeCompare(right)), files: Array.from(new Set(directFiles)).sort((left, right) => left.localeCompare(right)) };
}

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
  const snapshot = decodeProjectSnapshot(recovery.snapshot);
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
  const snapshot = decodeProjectSnapshot(version.snapshot);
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
  const beforeValue = rows.find(row => row.id === beforeVersionId)?.snapshot;
  const afterValue = rows.find(row => row.id === afterVersionId)?.snapshot;
  const before = beforeValue === undefined ? undefined : decodeProjectSnapshot(beforeValue);
  const after = afterValue === undefined ? undefined : decodeProjectSnapshot(afterValue);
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

async function ensureProjectDirectoryAncestors(db: ProjectDatabase, projectId: number, path: string): Promise<void> {
  const segments = path.split("/");
  for (let index = 1; index <= segments.length; index += 1) {
    const directoryPath = segments.slice(0, index).join("/");
    const existing = await db.select({ id: projectDirectories.id }).from(projectDirectories).where(and(eq(projectDirectories.projectId, projectId), eq(projectDirectories.path, directoryPath))).limit(1);
    if (!existing[0]) await db.insert(projectDirectories).values({ projectId, path: directoryPath });
  }
}

export async function getProjectWorkspace(userId: number, projectId: number) {
  const db = await getDb();
  const project = await getOwnedProject(userId, projectId);
  if (!db || !project) return undefined;
  const [directories, files] = await Promise.all([
    db.select().from(projectDirectories).where(eq(projectDirectories.projectId, projectId)).orderBy(projectDirectories.path),
    db.select().from(projectFiles).where(eq(projectFiles.projectId, projectId)).orderBy(projectFiles.path),
  ]);
  return { project, directories, files };
}

export async function createProjectDirectory(userId: number, projectId: number, path: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  await ensureProjectDirectoryAncestors(db, projectId, normalizedPath);
  return getProjectWorkspace(userId, projectId);
}

export async function createProjectFile(userId: number, projectId: number, file: ProjectFileInput) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const path = normalizeWorkspacePath(file.path);
  const existing = await db.select({ id: projectFiles.id }).from(projectFiles).where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, path))).limit(1);
  if (existing[0]) throw new Error("File already exists");
  const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  if (parent) await ensureProjectDirectoryAncestors(db, projectId, parent);
  await db.insert(projectFiles).values({ projectId, path, content: file.content, language: file.language, isActive: file.isActive ? 1 : 0, revision: 1 });
  return getProjectWorkspace(userId, projectId);
}

export async function readProjectFile(userId: number, projectId: number, path: string) {
  const db = await getDb();
  if (!db || !await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const rows = await db.select().from(projectFiles).where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, normalizedPath))).limit(1);
  return rows[0];
}

export async function writeProjectFile(userId: number, projectId: number, path: string, content: string, expectedRevision: number) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const existing = await readProjectFile(userId, projectId, normalizedPath);
  if (!existing) throw new Error("File not found");
  if (existing.revision !== expectedRevision) throw new Error("File revision conflict");
  await db.update(projectFiles).set({ content, revision: expectedRevision + 1 }).where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, normalizedPath), eq(projectFiles.revision, expectedRevision)));
  const updated = await readProjectFile(userId, projectId, normalizedPath);
  if (!updated || updated.revision !== expectedRevision + 1) throw new Error("File revision conflict");
  return updated;
}

export async function renameProjectFile(userId: number, projectId: number, path: string, nextPath: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const normalizedNextPath = normalizeWorkspacePath(nextPath);
  if (normalizedPath === normalizedNextPath) return readProjectFile(userId, projectId, normalizedPath);
  const existing = await readProjectFile(userId, projectId, normalizedPath);
  if (!existing) throw new Error("File not found");
  const destination = await readProjectFile(userId, projectId, normalizedNextPath);
  if (destination) throw new Error("File already exists");
  const parent = normalizedNextPath.includes("/") ? normalizedNextPath.slice(0, normalizedNextPath.lastIndexOf("/")) : "";
  if (parent) await ensureProjectDirectoryAncestors(db, projectId, parent);
  await db.update(projectFiles).set({ path: normalizedNextPath, revision: existing.revision + 1 }).where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, normalizedPath), eq(projectFiles.revision, existing.revision)));
  return readProjectFile(userId, projectId, normalizedNextPath);
}

export async function deleteProjectFile(userId: number, projectId: number, path: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const files = await db.select({ id: projectFiles.id }).from(projectFiles).where(eq(projectFiles.projectId, projectId));
  if (files.length <= 1) throw new Error("The project must contain at least one file");
  const result = await db.delete(projectFiles).where(and(eq(projectFiles.projectId, projectId), eq(projectFiles.path, normalizedPath)));
  if (Number(result[0].affectedRows ?? 0) === 0) throw new Error("File not found");
  return getProjectWorkspace(userId, projectId);
}

export async function deleteProjectDirectory(userId: number, projectId: number, path: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const prefix = `${normalizedPath}/`;
  const directories = await db.select().from(projectDirectories).where(eq(projectDirectories.projectId, projectId));
  const files = await db.select({ path: projectFiles.path }).from(projectFiles).where(eq(projectFiles.projectId, projectId));
  const target = directories.find(directory => directory.path === normalizedPath);
  if (!target) throw new Error("Directory not found");
  if (directories.some(directory => directory.path.startsWith(prefix)) || files.some(file => file.path.startsWith(prefix))) throw new Error("Directory not empty");
  await db.delete(projectDirectories).where(and(eq(projectDirectories.projectId, projectId), eq(projectDirectories.path, normalizedPath)));
  return getProjectWorkspace(userId, projectId);
}

export async function renameProjectDirectory(userId: number, projectId: number, path: string, nextPath: string) {
  const db = await requireDatabase(await getDb());
  if (!await getOwnedProject(userId, projectId)) return undefined;
  const normalizedPath = normalizeWorkspacePath(path);
  const normalizedNextPath = normalizeWorkspacePath(nextPath);
  if (normalizedPath === normalizedNextPath) return getProjectWorkspace(userId, projectId);
  const prefix = `${normalizedPath}/`;
  const nextPrefix = `${normalizedNextPath}/`;
  if (normalizedNextPath.startsWith(prefix)) throw new Error("Cannot move a directory inside itself");
  return db.transaction(async tx => {
    const [directories, files] = await Promise.all([
      tx.select().from(projectDirectories).where(eq(projectDirectories.projectId, projectId)),
      tx.select().from(projectFiles).where(eq(projectFiles.projectId, projectId)),
    ]);
    const source = directories.find(directory => directory.path === normalizedPath);
    if (!source) throw new Error("Directory not found");
    if (directories.some(directory => (directory.path === normalizedNextPath || directory.path.startsWith(nextPrefix)) && !directory.path.startsWith(prefix)) || files.some(file => file.path === normalizedNextPath || file.path.startsWith(nextPrefix))) throw new Error("Destination already exists");
    const relative = (candidate: string) => candidate === normalizedPath ? normalizedNextPath : `${normalizedNextPath}/${candidate.slice(prefix.length)}`;
    const affectedDirectories = directories.filter(directory => directory.path === normalizedPath || directory.path.startsWith(prefix)).sort((left, right) => right.path.length - left.path.length);
    const affectedFiles = files.filter(file => file.path.startsWith(prefix));
    for (const directory of affectedDirectories) await tx.update(projectDirectories).set({ path: relative(directory.path) }).where(and(eq(projectDirectories.id, directory.id), eq(projectDirectories.projectId, projectId)));
    for (const file of affectedFiles) await tx.update(projectFiles).set({ path: relative(file.path), revision: file.revision + 1 }).where(and(eq(projectFiles.id, file.id), eq(projectFiles.projectId, projectId)));
    return getProjectWorkspace(userId, projectId);
  });
}
