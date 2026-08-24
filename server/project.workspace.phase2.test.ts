import { describe, expect, it } from "vitest";
import { classifyWorkspaceChildren, normalizeWorkspacePath } from "./project";

describe("Phase 2 backend workspace contracts", () => {
  it("canonicalizes safe workspace-relative paths and rejects escapes", () => {
    expect(normalizeWorkspacePath("./src/main.py")).toBe("src/main.py");
    expect(normalizeWorkspacePath("src/./main.py")).toBe("src/main.py");
    expect(() => normalizeWorkspacePath("../secrets.txt")).toThrow(/unsafe|path/i);
    expect(() => normalizeWorkspacePath("/etc/passwd")).toThrow(/unsafe|path/i);
    expect(() => normalizeWorkspacePath("src/../../secrets.txt")).toThrow(/unsafe|path/i);
  });

  it("classifies only direct child directories and files for a requested workspace path", () => {
    expect(classifyWorkspaceChildren("src", ["src", "src/components", "src/components/ui", "docs"], ["src/main.py", "src/components/Button.tsx", "README.md"])).toEqual({
      directories: ["src/components"],
      files: ["src/main.py"],
    });
    expect(classifyWorkspaceChildren("", ["src", "docs"], ["README.md", "src/main.py"])).toEqual({
      directories: ["docs", "src"],
      files: ["README.md"],
    });
  });
});
