export type ProjectFile = { path: string; content: string; language: string };
export type ProjectSnapshot = { projectName: string; files: ProjectFile[]; activePath: string };
export type ChangedLine = { type: "ADDED" | "REMOVED" | "MODIFIED"; line: number; text: string };
export type FileComparison = { path: string; status: "ADDED" | "REMOVED" | "MODIFIED" | "UNCHANGED"; changedLines: ChangedLine[] };
export type ProjectComparison = { files: FileComparison[] };
export type SearchResult = { path: string; line: number; text: string };

export function isSafeProjectPath(path: string): boolean {
  return path.length > 0 && path.length <= 240 && !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes("..") && path.split("/").every(part => /^[A-Za-z0-9_.-]+$/.test(part));
}

function validateSnapshot(value: unknown): ProjectSnapshot {
  if (!value || typeof value !== "object") throw new Error("Invalid project export");
  const candidate = value as Partial<ProjectSnapshot>;
  if (typeof candidate.projectName !== "string" || !candidate.projectName.trim() || !Array.isArray(candidate.files) || typeof candidate.activePath !== "string") throw new Error("Invalid project export");
  const seen = new Set<string>();
  const files = candidate.files.map(file => {
    if (!file || typeof file !== "object") throw new Error("Invalid project file");
    const item = file as Partial<ProjectFile>;
    if (typeof item.path !== "string" || !isSafeProjectPath(item.path) || seen.has(item.path) || typeof item.content !== "string" || typeof item.language !== "string") throw new Error("Invalid project file");
    seen.add(item.path);
    return { path: item.path, content: item.content, language: item.language };
  });
  if (!seen.has(candidate.activePath)) throw new Error("Active project file is missing");
  return { projectName: candidate.projectName, files, activePath: candidate.activePath };
}

export function exportProject(snapshot: ProjectSnapshot): string {
  return JSON.stringify(validateSnapshot(snapshot));
}

export function importProject(serialized: string): ProjectSnapshot {
  try { return validateSnapshot(JSON.parse(serialized)); } catch { throw new Error("Invalid project export"); }
}

function changedLines(before: string, after: string): ChangedLine[] {
  const oldLines = before.split(/\r?\n/);
  const newLines = after.split(/\r?\n/);
  const changes: ChangedLine[] = [];
  const count = Math.max(oldLines.length, newLines.length);
  for (let index = 0; index < count; index += 1) {
    const oldLine = oldLines[index];
    const newLine = newLines[index];
    if (oldLine === newLine) continue;
    if (oldLine !== undefined) changes.push({ type: newLine === undefined ? "REMOVED" : "REMOVED", line: index + 1, text: oldLine });
    if (newLine !== undefined) changes.push({ type: oldLine === undefined ? "ADDED" : "ADDED", line: index + 1, text: newLine });
  }
  return changes;
}

export function compareProjectVersions(before: ProjectSnapshot, after: ProjectSnapshot): ProjectComparison {
  const oldFiles = new Map(before.files.map(file => [file.path, file]));
  const newFiles = new Map(after.files.map(file => [file.path, file]));
  const paths = Array.from(new Set(Array.from(oldFiles.keys()).concat(Array.from(newFiles.keys())))).sort();
  return { files: paths.map(path => {
    const oldFile = oldFiles.get(path);
    const newFile = newFiles.get(path);
    if (!oldFile) return { path, status: "ADDED", changedLines: newFile!.content.split(/\r?\n/).map((text, index) => ({ type: "ADDED" as const, line: index + 1, text })) };
    if (!newFile) return { path, status: "REMOVED", changedLines: oldFile.content.split(/\r?\n/).map((text, index) => ({ type: "REMOVED" as const, line: index + 1, text })) };
    const lines = changedLines(oldFile.content, newFile.content);
    return { path, status: lines.length ? "MODIFIED" : "UNCHANGED", changedLines: lines };
  }) };
}

export function applyUndo(history: ProjectSnapshot[]): ProjectSnapshot | undefined {
  return history.length > 1 ? history[history.length - 2] : history[0];
}

export function applyRedo(history: ProjectSnapshot[], currentIndex: number): ProjectSnapshot | undefined {
  return history[currentIndex + 1];
}

export function searchProject(snapshot: ProjectSnapshot, query: string): SearchResult[] {
  if (!query) return [];
  const needle = query.toLocaleLowerCase();
  return snapshot.files.flatMap(file => file.content.split(/\r?\n/).flatMap((text, index) => text.toLocaleLowerCase().includes(needle) ? [{ path: file.path, line: index + 1, text }] : []));
}
