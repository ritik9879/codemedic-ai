// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("xterm", () => ({ Terminal: class { loadAddon() {} open() {} onData() { return { dispose() {} }; } clear() {} write() {} dispose() {} } }));
vi.mock("xterm-addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@monaco-editor/react", () => ({ default: () => null }));
import { SecurityPanel } from "../client/src/pages/Home";

const categories = Object.fromEntries(["AST", "SUBPROCESS", "FILESYSTEM", "NETWORK", "RESOURCE", "DEPENDENCY", "SANDBOX"].map(name => [name, { status: name === "NETWORK" || name === "RESOURCE" ? "FAIL" : "PASS", findings: [] }])) as Record<string, { status: string; findings: unknown[] }>;

describe("Security Findings Panel", () => {
  it("renders actual corrected security findings and remediation details", () => {
    render(<SecurityPanel report={{ score: 20, riskLevel: "CRITICAL", categories, findings: [
      { rule: "SHELL-TRUE", severity: "CRITICAL", file: "unsafe.py", line: 4, affectedCode: "subprocess.run([\"ls\"], shell=True)", message: "shell=True can enable injection or sandbox escape.", remediation: "Set shell=False and pass a fixed argument array." },
      { rule: "CPU-EXHAUSTION", severity: "HIGH", file: "unsafe.py", line: 6, affectedCode: "for item in range(10**12):", message: "An extremely large iteration bound can exhaust CPU time.", remediation: "Bound iteration counts and enforce a CPU budget." },
    ] }} />);
    expect(screen.getByText("CRITICAL RISK")).toBeTruthy();
    expect(screen.getByText("SHELL-TRUE")).toBeTruthy();
    expect(screen.getByText(/subprocess\.run\(\[\"ls\"\], shell=True\)/)).toBeTruthy();
    expect(screen.getByText(/Set shell=False/)).toBeTruthy();
    expect(screen.getByText("CPU-EXHAUSTION")).toBeTruthy();
    expect(screen.getByText(/Bound iteration counts/)).toBeTruthy();
  });
});
