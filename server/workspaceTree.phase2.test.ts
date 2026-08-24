import { describe, expect, it } from "vitest";
import { buildWorkspaceTree, type WorkspaceTreeNode } from "../client/src/lib/workspaceTree";

describe("Phase 2 workspace tree contracts", () => {
  it("builds deterministic nested folders from workspace-relative files", () => {
    const tree = buildWorkspaceTree([
      { fileId: 2, workspaceId: 9, path: "src/utils/math.py", name: "math.py", type: "file", size: 8, language: "python", revision: 1, updatedAt: 2 },
      { fileId: 1, workspaceId: 9, path: "README.md", name: "README.md", type: "file", size: 10, language: "javascript", revision: 1, updatedAt: 1 },
      { fileId: 3, workspaceId: 9, path: "src/main.py", name: "main.py", type: "file", size: 4, language: "python", revision: 3, updatedAt: 3 },
    ]);
    expect(tree.map(node => node.name)).toEqual(["README.md", "src"]);
    expect(tree[1]).toMatchObject({ name: "src", kind: "folder", path: "src" });
    expect((tree[1] as Extract<WorkspaceTreeNode, { kind: "folder" }>).children.map(node => node.name)).toEqual(["main.py", "utils"]);
  });

  it("rejects unsafe paths and duplicate normalized paths", () => {
    expect(() => buildWorkspaceTree([{ fileId: 1, workspaceId: 1, path: "../escape.py", name: "escape.py", type: "file", size: 1, language: "python", revision: 1, updatedAt: 1 }])).toThrow(/path/i);
    expect(() => buildWorkspaceTree([
      { fileId: 1, workspaceId: 1, path: "main.py", name: "main.py", type: "file", size: 1, language: "python", revision: 1, updatedAt: 1 },
      { fileId: 2, workspaceId: 1, path: "./main.py", name: "main.py", type: "file", size: 1, language: "python", revision: 2, updatedAt: 2 },
    ])).toThrow(/duplicate/i);
  });
});
