/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => cleanup());
import { ProjectExplorer } from "../client/src/components/ide/ProjectExplorer";

const files = [
  { fileId: 1, workspaceId: 1, path: "src/main.py", name: "main.py", type: "file", size: 4, language: "python", revision: 1, updatedAt: 1, content: "print(1)" },
  { fileId: 2, workspaceId: 1, path: "README.md", name: "README.md", type: "file", size: 8, language: "text", revision: 1, updatedAt: 1, content: "docs" },
];

describe("Phase 2 project explorer", () => {
  it("expands folders and delegates open, rename, and delete actions", () => {
    const onOpenFile = vi.fn();
    const onRenameFile = vi.fn();
    const onDeleteFile = vi.fn();
    const onToggleFolder = vi.fn();
    const { rerender } = render(<ProjectExplorer files={files} directories={["src"]} activePath="src/main.py" expandedPaths={[]} onToggleFolder={onToggleFolder} onOpenFile={onOpenFile} onCreateFile={vi.fn()} onCreateFolder={vi.fn()} onRenameFile={onRenameFile} onDeleteFile={onDeleteFile} onRefresh={vi.fn()} />);
    expect(screen.getByRole("button", { name: "src" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "src" }));
    expect(onToggleFolder).toHaveBeenCalledWith("src");
    rerender(<ProjectExplorer files={files} directories={["src"]} activePath="src/main.py" expandedPaths={["src"]} onToggleFolder={onToggleFolder} onOpenFile={onOpenFile} onCreateFile={vi.fn()} onCreateFolder={vi.fn()} onRenameFile={onRenameFile} onDeleteFile={onDeleteFile} onRefresh={vi.fn()} />);
    expect(screen.getByRole("button", { name: "main.py" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "main.py" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename main.py" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete main.py" }));
    expect(onOpenFile).toHaveBeenCalledWith("src/main.py");
    expect(onRenameFile).toHaveBeenCalledWith("src/main.py");
    expect(onDeleteFile).toHaveBeenCalledWith("src/main.py");
  });

  it("delegates create-file, create-folder, and refresh controls", () => {
    const actions = { onCreateFile: vi.fn(), onCreateFolder: vi.fn(), onRefresh: vi.fn() };
    render(<ProjectExplorer files={files} directories={["src"]} activePath="README.md" expandedPaths={["src"]} onToggleFolder={vi.fn()} onOpenFile={vi.fn()} {...actions} onRenameFile={vi.fn()} onDeleteFile={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "New file" }));
    fireEvent.click(screen.getByRole("button", { name: "New folder" }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh explorer" }));
    expect(actions.onCreateFile).toHaveBeenCalledOnce();
    expect(actions.onCreateFolder).toHaveBeenCalledOnce();
    expect(actions.onRefresh).toHaveBeenCalledOnce();
  });
});
