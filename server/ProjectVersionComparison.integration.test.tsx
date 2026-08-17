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
    expect(screen.getAllByText("Original").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Repaired").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Deleted 0").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Added 1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Modified 1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("keep").length).toBeGreaterThanOrEqual(2);
  });
});
