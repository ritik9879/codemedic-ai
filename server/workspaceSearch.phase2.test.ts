import { describe, expect, it } from "vitest";
import { replaceInWorkspace, searchWorkspace, type SearchOptions } from "../client/src/lib/workspaceSearch";

const files = [
  { path: "src/main.py", content: "Name = 'Ritik'\nprint(Name)" },
  { path: "tests/test_main.py", content: "def test_name():\n    assert 'Ritik'" },
  { path: "README.md", content: "Ritik workspace" },
];

const defaults: SearchOptions = { query: "name", caseSensitive: false, wholeWord: false, useRegex: false };

describe("Phase 2 workspace search contracts", () => {
  it("returns deterministic file and line locations", () => {
    expect(searchWorkspace(files, defaults)).toEqual([
      { path: "src/main.py", line: 1, column: 1, text: "Name = 'Ritik'" },
      { path: "src/main.py", line: 2, column: 7, text: "print(Name)" },
      { path: "tests/test_main.py", line: 1, column: 10, text: "def test_name():" },
    ]);
  });

  it("supports whole-word and regex searches without leaving the workspace", () => {
    expect(searchWorkspace(files, { ...defaults, wholeWord: true })).toHaveLength(2);
    expect(searchWorkspace(files, { ...defaults, useRegex: true, query: "Ritik|workspace" }).map(result => result.path)).toEqual(["README.md", "src/main.py", "tests/test_main.py"]);
    expect(() => searchWorkspace(files, { ...defaults, useRegex: true, query: "[" })).toThrow(/regular expression/i);
  });

  it("returns replacement drafts and never mutates the source array", () => {
    const replaced = replaceInWorkspace(files, { ...defaults, query: "Ritik" }, "CodeMedic");
    expect(replaced.files.find(file => file.path === "src/main.py")?.content).toContain("CodeMedic");
    expect(replaced.changedPaths).toEqual(["README.md", "src/main.py", "tests/test_main.py"]);
    expect(files[0].content).toContain("Ritik");
  });
});
