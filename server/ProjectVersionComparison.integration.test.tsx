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
    expect(screen.getByText("Original")).toBeTruthy();
    expect(screen.getByText("Repaired")).toBeTruthy();
    expect(screen.getByText("Deleted 0")).toBeTruthy();
    expect(screen.getByText("Added 1")).toBeTruthy();
    expect(screen.getByText("Modified 1")).toBeTruthy();
    expect(screen.getAllByText("keep").length).toBe(2);
  });
});
