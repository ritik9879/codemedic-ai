/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSearchPanel } from "../client/src/components/ide/WorkspaceSearchPanel";

afterEach(() => cleanup());

describe("Phase 2 workspace search panel", () => {
  it("shows results and delegates open-file navigation", () => {
    const onOpenResult = vi.fn();
    render(<WorkspaceSearchPanel files={[{ path: "src/main.py", content: "name = input()" }]} onOpenResult={onOpenResult} onApplyReplacement={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search workspace" }), { target: { value: "input" } });
    fireEvent.click(screen.getByRole("button", { name: /src\/main.py:1:8/i }));
    expect(onOpenResult).toHaveBeenCalledWith({ path: "src/main.py", line: 1, column: 8, text: "name = input()" });
  });

  it("supports replacement controls and preserves the changed file list for the controller", () => {
    const onApplyReplacement = vi.fn();
    render(<WorkspaceSearchPanel files={[{ path: "main.py", content: "print(name)" }]} onOpenResult={vi.fn()} onApplyReplacement={onApplyReplacement} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search workspace" }), { target: { value: "name" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Replace with" }), { target: { value: "user_name" } });
    fireEvent.click(screen.getByRole("button", { name: "Replace all" }));
    expect(onApplyReplacement).toHaveBeenCalledWith([{ path: "main.py", content: "print(user_name)" }], ["main.py"]);
  });
});
