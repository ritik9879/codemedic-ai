/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DebugConsolePanel, OutputPanel, ProblemsPanel, TestsPanel } from "../client/src/components/ide/DiagnosticsPanels";
import type { Problem } from "../client/src/lib/problemParser";

afterEach(() => cleanup());

const problem: Problem = { severity: "error", file: "main.py", line: 4, column: 7, message: "NameError: name is not defined", source: "runtime", locationKnown: true };

describe("Phase 2 diagnostics panels", () => {
  it("shows structured problems and delegates known-location navigation", () => {
    const onOpenProblem = vi.fn();
    render(<ProblemsPanel problems={[problem]} onOpenProblem={onOpenProblem} />);
    fireEvent.click(screen.getByRole("button", { name: /main.py:4:7/i }));
    expect(onOpenProblem).toHaveBeenCalledWith(problem);
  });

  it("shows truthful unknown-location problems without inventing coordinates", () => {
    render(<ProblemsPanel problems={[{ ...problem, file: null, line: null, column: null, locationKnown: false }]} onOpenProblem={vi.fn()} />);
    expect(screen.getByText("Location unavailable")).toBeTruthy();
    expect(screen.queryByText(/:null:/i)).toBeNull();
  });

  it("renders output, tests, and debug-console evidence as received", () => {
    render(<><OutputPanel output="stdout line\nstderr line" /><TestsPanel status="passed" generatedTests={["test_main.py"]} output="1 passed" /><DebugConsolePanel lines={["execution started", "execution exited"]} /></>);
    expect(screen.getByLabelText("Program output").textContent).toContain("stderr line");
    expect(screen.getByText("test_main.py")).toBeTruthy();
    expect(screen.getByText("1 passed")).toBeTruthy();
    expect(screen.getByText("execution exited")).toBeTruthy();
  });
});
