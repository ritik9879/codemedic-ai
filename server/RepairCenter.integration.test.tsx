// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "../client/src/pages/Home";

const repairAsync = vi.fn(async () => ({
  model: "openai/gpt-oss-20b",
  repairedFiles: [{ path: "main.py", content: "def average(numbers):\n    return 0 if not numbers else sum(numbers) / len(numbers)" }],
  explanation: "The empty list caused division by zero. The repair adds an empty-input guard.",
  diff: "--- original/main.py\n+++ repaired/main.py\n- return total / len(numbers)\n+ return 0 if not numbers else total / len(numbers)",
}));

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { name: "Test User" }, loading: false, isAuthenticated: true }) }));
vi.mock("@/const", () => ({ startLogin: vi.fn() }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ workspace: { listHistory: { invalidate: vi.fn() }, get: { fetch: vi.fn(async () => null) } } }),
  workspace: {
    listHistory: { useQuery: () => ({ data: [] }) },
    repairModels: { useQuery: () => ({ data: ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3.6-27b"] }) },
    listRepairHistory: { useQuery: () => ({ data: [], refetch: vi.fn(async () => ({ data: [] })) }) },
    getRepairHistory: { useQuery: () => ({ data: null }) },
    create: { useMutation: () => ({ mutateAsync: vi.fn(async () => ({ session: { id: 7 } })), isPending: false }) },
    save: { useMutation: () => ({ mutateAsync: vi.fn(async () => ({ success: true })), isPending: false }) },
    run: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    repair: { useMutation: () => ({ mutateAsync: repairAsync, isPending: false }) },
  },
} }));
vi.mock("@monaco-editor/react", () => ({ default: (props: any) => <textarea aria-label="Monaco editor" value={props.value} onChange={event => props.onChange?.(event.target.value)} /> }));
vi.mock("xterm", () => ({ Terminal: class { loadAddon() {} open() {} onData() { return { dispose() {} }; } clear() {} write() {} dispose() {} } }));
vi.mock("xterm-addon-fit", () => ({ FitAddon: class { fit() {} } }));

afterEach(() => { cleanup(); window.localStorage.clear(); vi.clearAllMocks(); });

describe("Repair Center UI", () => {
  it("shows model selection and a repair-only action", () => {
    render(<Home />);
    expect(screen.getByText("Repair Center")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Repair with LLM/i })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /repair model/i })).toBeTruthy();
    expect(screen.getByText("Repair history")).toBeTruthy();
  });

  it("renders original and repaired code, explanation, and the required diff after repair", async () => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /Repair with LLM/i }));
    await waitFor(() => expect(repairAsync).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("ORIGINAL CODE")).toBeTruthy());
    expect(screen.getByText("REPAIRED CODE")).toBeTruthy();
    expect(screen.getAllByText(/empty list caused division by zero/i).length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).toContain("--- original/main.py");
    expect(document.body.textContent).toContain("+++ repaired/main.py");
  });
});
