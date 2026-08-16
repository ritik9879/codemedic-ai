// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("xterm", () => ({ Terminal: class { loadAddon() {} open() {} onData() { return { dispose() {} }; } clear() {} write() {} dispose() {} } }));
vi.mock("xterm-addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@monaco-editor/react", () => ({ default: () => null }));
import { VersionComparisonPanel } from "../client/src/pages/Home";

describe("Phase 7 version comparison", () => {
  it("renders side-by-side added, removed, and modified line evidence", () => {
    render(<VersionComparisonPanel before={{ path: "main.py", content: "old\nkeep" }} after={{ path: "main.py", content: "new\nkeep\nadded" }} />);
    expect(screen.getByText(/OLD VERSION/)).toBeTruthy();
    expect(screen.getByText(/NEW VERSION/)).toBeTruthy();
    expect(screen.getByText("REMOVED")).toBeTruthy();
    expect(screen.getAllByText("ADDED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("keep").length).toBe(2);
  });
});
