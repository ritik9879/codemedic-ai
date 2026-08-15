import { restoreWorkspace, serializeWorkspace, type IdeFile, type WorkspaceSnapshot } from "./ideModel";

export interface WorkspaceStorage { getItem(key: string): string | null; setItem(key: string, value: string): void; }

export function saveWorkspace(storage: WorkspaceStorage, key: string, files: IdeFile[], activePath: string) { storage.setItem(key, serializeWorkspace(files, activePath)); }
export function loadWorkspace(storage: WorkspaceStorage, key: string): WorkspaceSnapshot | null { const value = storage.getItem(key); if (!value) return null; try { return restoreWorkspace(value); } catch { return null; } }
