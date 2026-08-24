import { dirname, join, normalize, relative } from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";

export interface WorkspaceFile { path: string; content: string; }
export interface WorkspaceHandle { workspaceId: string; root: string; cleanup: () => Promise<void>; }

const MAX_FILES = 32;
const MAX_FILE_BYTES = 100_000;

export class WorkspaceManager {
  async create(workspaceId: string, files: WorkspaceFile[]): Promise<WorkspaceHandle> {
    if (!workspaceId || !/^[A-Za-z0-9_-]+$/.test(workspaceId)) throw new Error("INVALID_REQUEST: invalid workspace ID");
    if (files.length === 0 || files.length > MAX_FILES) throw new Error(`RESOURCE_LIMIT: expected 1-${MAX_FILES} files`);
    const root = await mkdtemp(join(tmpdir(), `codemedic-${workspaceId}-`));
    try {
      const seen = new Set<string>();
      for (const file of files) {
        const path = this.safePath(file.path);
        if (seen.has(path)) throw new Error(`INVALID_REQUEST: duplicate source path ${path}`);
        seen.add(path);
        if (Buffer.byteLength(file.content, "utf8") > MAX_FILE_BYTES) throw new Error(`RESOURCE_LIMIT: file too large ${path}`);
        const target = join(root, path);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, file.content, "utf8");
      }
      let cleaned = false;
      return { workspaceId, root, cleanup: async () => { if (!cleaned) { cleaned = true; await rm(root, { recursive: true, force: true }); } } };
    } catch (error) {
      await rm(root, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
  }

  private safePath(value: string): string {
    const normalized = normalize(value.replaceAll("\\", "/")).replace(/^\/+/, "");
    if (!normalized || normalized === "." || normalized.startsWith("..") || normalized.includes("../") || !/^[A-Za-z0-9._/-]+$/.test(normalized)) throw new Error("INVALID_REQUEST: unsafe source path");
    if (relative(".", normalized).startsWith("..")) throw new Error("INVALID_REQUEST: unsafe source path");
    return normalized;
  }
}
