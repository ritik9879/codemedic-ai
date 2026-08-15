import { describe, expect, it } from "vitest";
import { loadWorkspace, saveWorkspace, type WorkspaceStorage } from "../client/src/lib/workspaceStorage";
import type { IdeFile } from "../client/src/lib/ideModel";

const files: IdeFile[] = [{ path: "main.py", content: "print(1)", language: "python" }, { path: "util.py", content: "x = 1", language: "python" }];

class MemoryStorage implements WorkspaceStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("persistent IDE workspace storage", () => {
  it("saves and restores files and the active tab across reloads", () => {
    const storage = new MemoryStorage();
    saveWorkspace(storage, "codemedic.test", files, "util.py");
    expect(loadWorkspace(storage, "codemedic.test")).toEqual({ files, activePath: "util.py" });
  });

  it("returns null for corrupt persisted state instead of breaking the IDE", () => {
    const storage = new MemoryStorage();
    storage.setItem("codemedic.test", "not-json");
    expect(loadWorkspace(storage, "codemedic.test")).toBeNull();
  });
});
