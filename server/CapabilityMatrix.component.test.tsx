/** @vitest-environment jsdom */
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CapabilityMatrix } from "../client/src/components/CapabilityMatrix";

describe("CapabilityMatrix", () => {
  it("renders every requested language and explicit capability status", () => {
    render(<CapabilityMatrix />);
    for (const language of ["Python", "C", "C++", "JavaScript", "TypeScript"]) expect(screen.getByText(language)).toBeTruthy();
    expect(screen.getAllByText("SUPPORTED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("PARTIALLY_SUPPORTED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NOT_SUPPORTED").length).toBeGreaterThan(0);
    expect(screen.getByText(/Unsupported analysis is shown as NOT_SUPPORTED/)).toBeTruthy();
  });
});
