/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "../client/src/components/ide/CommandPalette";

afterEach(() => cleanup());

describe("Phase 2 command palette", () => {
  it("filters available commands and delegates the selected command", () => {
    const onRun = vi.fn();
    render(<CommandPalette commands={[{ id: "run", label: "Run", enabled: true, run: onRun }, { id: "save", label: "Save", enabled: false, disabledReason: "Nothing to save", run: vi.fn() }]} onClose={vi.fn()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Command search" }), { target: { value: "run" } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(onRun).toHaveBeenCalledOnce();
  });

  it("keeps disabled commands visible with their reason", () => {
    render(<CommandPalette commands={[{ id: "save", label: "Save", enabled: false, disabledReason: "Nothing to save", run: vi.fn() }]} onClose={vi.fn()} />);
    expect(screen.getByText("Nothing to save")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
  });
});
