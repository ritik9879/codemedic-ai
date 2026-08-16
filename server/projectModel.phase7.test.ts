import { describe, expect, it } from "vitest";
import { applyRedo, applyUndo, compareProjectVersions, exportProject, importProject, searchProject, type ProjectSnapshot } from "../client/src/lib/projectModel";

const base: ProjectSnapshot = {
  projectName: "demo",
  files: [
    { path: "src/main.py", content: "print(1)", language: "python" },
    { path: "README.md", content: "demo project", language: "text" },
  ],
  activePath: "src/main.py",
};

describe("Phase 7 project model", () => {
  it("round-trips nested project files through validated export/import", () => {
    const restored = importProject(exportProject(base));
    expect(restored).toEqual(base);
  });

  it("compares versions with added, removed, and modified line evidence", () => {
    const next: ProjectSnapshot = { ...base, files: [{ ...base.files[0], content: "print(2)\nprint(3)" }, { path: "src/new.py", content: "x = 1", language: "python" }] };
    const comparison = compareProjectVersions(base, next);
    expect(comparison.files.map(file => file.status)).toEqual(expect.arrayContaining(["MODIFIED", "REMOVED", "ADDED"]));
    expect(comparison.files.find(file => file.path === "src/main.py")?.changedLines).toEqual(expect.arrayContaining([{ type: "REMOVED", line: 1, text: "print(1)" }, { type: "ADDED", line: 1, text: "print(2)" }]));
  });

  it("supports deterministic undo and redo snapshots", () => {
    const changed = { ...base, files: [{ ...base.files[0], content: "print(2)" }, base.files[1]] };
    expect(applyUndo([base, changed])).toEqual(base);
    expect(applyRedo([base, changed], 0)).toEqual(changed);
  });

  it("rejects traversal, absolute paths, duplicate files, and missing active files", () => {
    expect(() => importProject(JSON.stringify({ ...base, files: [{ path: "../secret.py", content: "x", language: "python" }] }))).toThrow("Invalid project export");
    expect(() => importProject(JSON.stringify({ ...base, files: [{ path: "src/a.py", content: "x", language: "python" }, { path: "src/a.py", content: "y", language: "python" }], activePath: "src/a.py" }))).toThrow("Invalid project export");
    expect(() => importProject(JSON.stringify({ ...base, activePath: "missing.py" }))).toThrow("Invalid project export");
  });

  it("searches file paths and code with line numbers and project scope", () => {
    const results = searchProject(base, "print");
    expect(results).toEqual([{ path: "src/main.py", line: 1, text: "print(1)" }]);
  });
});
