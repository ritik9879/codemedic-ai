import { restoreWorkspace, serializeWorkspace, type IdeFile, type WorkspaceSnapshot } from "./ideModel";

export interface WorkspaceStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }
export type WorkspaceUiState = { openPaths: string[]; expandedPaths: string[]; activePanel: string; activePath?: string };
export type StoredWorkspaceSnapshot = WorkspaceSnapshot & { ui?: WorkspaceUiState };

function isSafeUiPath(path: unknown): path is string { return typeof path === "string" && path.length > 0 && !path.startsWith("/") && !path.includes("\\") && !path.split("/").some(segment => segment === ".." || segment.length === 0); }
function sanitizeUi(ui: unknown, files: IdeFile[]): WorkspaceUiState | undefined {
  if (!ui || typeof ui !== "object") return undefined;
  const candidate = ui as Partial<WorkspaceUiState>;
  const validPaths = new Set(files.map(file => file.path));
  const openPaths = Array.isArray(candidate.openPaths) ? candidate.openPaths.filter((path): path is string => isSafeUiPath(path) && validPaths.has(path)) : [];
  const expandedPaths = Array.isArray(candidate.expandedPaths) ? candidate.expandedPaths.filter((path): path is string => isSafeUiPath(path)) : [];
  const activePanel = typeof candidate.activePanel === "string" && /^[a-z-]+$/.test(candidate.activePanel) ? candidate.activePanel : "terminal";
  const activePath = isSafeUiPath(candidate.activePath) && validPaths.has(candidate.activePath) ? candidate.activePath : candidate.activePath === "" ? "" : undefined;
  return { openPaths: Array.from(new Set(openPaths)), expandedPaths: Array.from(new Set(expandedPaths)), activePanel, ...(activePath !== undefined ? { activePath } : {}) };
}

export function saveWorkspace(storage: WorkspaceStorage, key: string, files: IdeFile[], activePath: string, ui?: WorkspaceUiState) { const fallbackActivePath = activePath || files[0]?.path || ""; const snapshot = fallbackActivePath ? JSON.parse(serializeWorkspace(files, fallbackActivePath)) as WorkspaceSnapshot : { files, activePath: "" }; const safeUi = ui ? sanitizeUi({ ...ui, activePath }, files) : undefined; storage.setItem(key, JSON.stringify({ ...snapshot, ...(safeUi ? { ui: safeUi } : {}) })); }
export function loadWorkspace(storage: WorkspaceStorage, key: string): StoredWorkspaceSnapshot | null { const value = storage.getItem(key); if (!value) return null; try { const parsed = JSON.parse(value) as WorkspaceSnapshot & { ui?: unknown }; const base = restoreWorkspace(JSON.stringify({ files: parsed.files, activePath: parsed.activePath })); return { ...base, ui: sanitizeUi(parsed.ui, base.files) }; } catch { return null; } }
