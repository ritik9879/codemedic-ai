import { describe, expect, it } from "vitest";
import { loadWorkspace, saveWorkspace, type WorkspaceUiState } from "../client/src/lib/workspaceStorage";

describe("Phase 2 workspace UI persistence", () => {
  it("round-trips only safe UI state alongside the existing source snapshot", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const ui: WorkspaceUiState = { openPaths: ["src/main.py", "README.md"], expandedPaths: ["src"], activePanel: "terminal" };
    saveWorkspace(storage, "workspace", [{ path: "src/main.py", content: "print(1)", language: "python" }, { path: "README.md", content: "docs", language: "javascript" }], "src/main.py", ui);
    expect(loadWorkspace(storage, "workspace")).toMatchObject({ activePath: "src/main.py", ui });
  });

  it("accepts legacy snapshots without UI state", () => {
    const storage = { getItem: () => JSON.stringify({ files: [{ path: "main.py", content: "", language: "python" }], activePath: "main.py" }), setItem: () => undefined };
    expect(loadWorkspace(storage, "workspace")?.ui).toBeUndefined();
  });
});
