/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorTabs } from "../client/src/components/ide/EditorTabs";

afterEach(() => cleanup());

const tabs = [
  { path: "main.py", name: "main.py", isActive: true, isDirty: true },
  { path: "utils.py", name: "utils.py", isActive: false, isDirty: false },
];

describe("Phase 2 editor tabs", () => {
  it("shows the active and dirty states and delegates tab navigation and close", () => {
    const onActivate = vi.fn();
    const onClose = vi.fn();
    render(<EditorTabs tabs={tabs} onActivate={onActivate} onClose={onClose} onCloseOthers={vi.fn()} onCloseAll={vi.fn()} />);
    expect(screen.getByRole("tab", { name: /main.py.*unsaved/i }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "utils.py" }));
    fireEvent.click(screen.getByRole("button", { name: "Close tab main.py" }));
    expect(onActivate).toHaveBeenCalledWith("utils.py");
    expect(onClose).toHaveBeenCalledWith("main.py");
  });

  it("provides close others and close all actions without embedding persistence logic", () => {
    const onCloseOthers = vi.fn();
    const onCloseAll = vi.fn();
    render(<EditorTabs tabs={tabs} onActivate={vi.fn()} onClose={vi.fn()} onCloseOthers={onCloseOthers} onCloseAll={onCloseAll} />);
    fireEvent.click(screen.getByRole("button", { name: "Close other tabs" }));
    fireEvent.click(screen.getByRole("button", { name: "Close all tabs" }));
    expect(onCloseOthers).toHaveBeenCalledWith("main.py");
    expect(onCloseAll).toHaveBeenCalledOnce();
  });
});
