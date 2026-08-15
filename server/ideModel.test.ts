import { describe, expect, it } from "vitest";
import { createFile, deleteFile, editorOptions, languageForPath, nextFilePath, openFile, renameFile, restoreWorkspace, saveFile, selectTab, serializeWorkspace, setFileLanguage, type IdeFile } from "../client/src/lib/ideModel";

const initial: IdeFile[] = [{ path: "main.py", content: "print(1)", language: "python" }];

describe("IDE file lifecycle", () => {
  it("creates a file with a unique path and opens it", () => {
    const result = createFile(initial, "notes.py", "python");
    expect(result.files.map(file => file.path)).toEqual(["main.py", "notes.py"]);
    expect(result.activePath).toBe("notes.py");
  });

  it("generates a unique path for new files after deletions", () => {
    expect(nextFilePath([{ path: "main.py", content: "", language: "python" }, { path: "untitled-2.py", content: "", language: "python" }], "python")).toBe("untitled-3.py");
  });

  it("renames an open file without losing content", () => {
    const result = renameFile(initial, "main.py", "app.py");
    expect(result.files).toEqual([{ path: "app.py", content: "print(1)", language: "python" }]);
    expect(result.activePath).toBe("app.py");
  });

  it("deletes a file and selects a surviving tab", () => {
    const files = [...initial, { path: "util.py", content: "x = 1", language: "python" }];
    const result = deleteFile(files, "main.py", "main.py");
    expect(result.files.map(file => file.path)).toEqual(["util.py"]);
    expect(result.activePath).toBe("util.py");
  });

  it("opens a requested file and switches tabs", () => {
    const files = [...initial, { path: "util.py", content: "x = 1", language: "python" }];
    expect(openFile(files, "util.py")?.content).toBe("x = 1");
    expect(selectTab(files, "util.py")).toBe("util.py");
  });

  it("updates the active file language for syntax highlighting", () => {
    expect(setFileLanguage(initial, "main.py", "cpp")[0].language).toBe("cpp");
  });

  it("saves edited content immutably", () => {
    expect(saveFile(initial, "main.py", "print(2)")).toEqual([{ path: "main.py", content: "print(2)", language: "python" }]);
  });
});

describe("IDE language and editor capabilities", () => {
  it("maps supported extensions to Monaco languages", () => {
    expect(languageForPath("main.py")).toBe("python");
    expect(languageForPath("main.c")).toBe("c");
    expect(languageForPath("main.cpp")).toBe("cpp");
  });

  it("enables syntax highlighting, autocomplete, and code folding", () => {
    expect(editorOptions).toMatchObject({ folding: true, suggestOnTriggerCharacters: true, quickSuggestions: true, wordBasedSuggestions: "allDocuments" });
  });
});

describe("persistent workspace", () => {
  it("serializes and restores files and the active tab", () => {
    const workspace = serializeWorkspace(initial, "main.py");
    expect(restoreWorkspace(workspace)).toEqual({ files: initial, activePath: "main.py" });
  });
});
