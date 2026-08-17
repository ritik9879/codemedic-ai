// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BasicValidationPanel } from "../client/src/components/BasicValidationPanel";

describe("BasicValidationPanel", () => {
  it("displays syntax, execution, captured streams, metadata, and logs", () => {
    render(<BasicValidationPanel result={{ syntax: { status: "PASS", report: "ast.parse accepted every Python source file.", stderr: "" }, execution: { status: "FAIL", stdin: "Ada\n", stdout: "Hello Ada", stderr: "bad", returnCode: 3, durationMs: 12, report: "Program exited with return code 3." }, logs: ["Syntax PASS", "Execution FAIL"] }} />);
    expect(screen.getByText("Syntax")).toBeTruthy();
    expect(screen.getByText("Execution")).toBeTruthy();
    expect(screen.getAllByText("PASS").length).toBeGreaterThan(0);
    expect(screen.getAllByText("FAIL").length).toBeGreaterThan(0);
    expect(screen.getByText("Hello Ada")).toBeTruthy();
    expect(screen.getByText("bad")).toBeTruthy();
    expect(screen.getByText(/return code 3/i)).toBeTruthy();
    expect(screen.getByText(/Syntax PASS/)).toBeTruthy();
  });
});
