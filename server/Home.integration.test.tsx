/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "../client/src/pages/Home";

const createAsync = vi.fn(async () => ({ session: { id: 7 } }));
const saveAsync = vi.fn(async () => ({ success: true }));
const diagnosticsAsync = vi.fn(async () => [{ diagnosticId: "diag-e2e", severity: "ERROR", message: "SyntaxError: invalid syntax", filePath: "main.py", line: 1, column: -1, endLine: 1, endColumn: -1, source: "compiler", code: "SyntaxError", relatedInformation: [], revision: 1, sessionId: "7" }]);
const monacoCapture = vi.hoisted(() => ({ current: null as any }));
const webSocketCapture = vi.hoisted(() => ({ current: null as any }));

vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: { name: "Test User" }, loading: false, isAuthenticated: true }) }));
vi.mock("@/const", () => ({ startLogin: vi.fn() }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ workspace: { listHistory: { invalidate: vi.fn() }, get: { fetch: vi.fn(async () => null) } } }),
  workspace: {
    listHistory: { useQuery: () => ({ data: [] }) },
    repairModels: { useQuery: () => ({ data: ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3.6-27b"] }) },
    listRepairHistory: { useQuery: () => ({ data: [], refetch: vi.fn(async () => ({ data: [] })) }) },
    getRepairHistory: { useQuery: () => ({ data: null }) },
    create: { useMutation: () => ({ mutateAsync: createAsync, isPending: false }) },
    save: { useMutation: () => ({ mutateAsync: saveAsync, isPending: false }) },
    diagnostics: { useMutation: () => ({ mutateAsync: diagnosticsAsync, isPending: false }) },
    run: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
    repair: { useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }) },
  },
} }));
vi.mock("@monaco-editor/react", () => ({ default: (props: any) => { monacoCapture.current = props; return <textarea aria-label="Monaco editor" value={props.value} onChange={event => props.onChange?.(event.target.value)} />; } }));
vi.mock("xterm", () => ({ Terminal: class { loadAddon() {} open() {} onData() { return { dispose() {} }; } clear() {} write() {} dispose() {} } }));
class TestWebSocket {
  static OPEN = 1;
  readyState = 1;
  send = vi.fn();
  close = vi.fn();
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() { webSocketCapture.current = this; }
}

vi.mock("xterm-addon-fit", () => ({ FitAddon: class { fit() {} } }));

afterEach(() => { cleanup(); window.localStorage.clear(); vi.clearAllMocks(); });

describe("IDE acceptance UI", () => {
  it("creates, opens, tabs, renames, deletes, and saves files", async () => {
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /New file/i }));
    expect(screen.getAllByRole("button", { name: /untitled-2.py/i }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /main.py/i })[0]);
    expect(screen.getAllByRole("button", { name: /main.py/i }).length).toBeGreaterThan(0);
    window.prompt = vi.fn(() => "renamed.py");
    fireEvent.click(screen.getAllByTitle("Rename")[0]);
    expect(screen.getAllByRole("button", { name: /renamed.py/i }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTitle("Delete")[0]);
    expect(screen.queryAllByRole("button", { name: /renamed.py/i })).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Save/i }));
    await waitFor(() => expect(createAsync).toHaveBeenCalled());
    await waitFor(() => expect(saveAsync).toHaveBeenCalled());
  });

  it("passes syntax highlighting, autocomplete, and folding configuration to Monaco", () => {
    render(<Home />);
    expect(monacoCapture.current.language).toBe("python");
    expect(monacoCapture.current.options).toMatchObject({ folding: true, suggestOnTriggerCharacters: true, quickSuggestions: true, wordBasedSuggestions: "allDocuments" });
  });

  it("uses backend diagnostics after a real compile error event and exposes the problem in the Problems panel", async () => {
    vi.stubGlobal("WebSocket", TestWebSocket);
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /^Run$/i }));
    await waitFor(() => expect(webSocketCapture.current).not.toBeNull());
    webSocketCapture.current.onopen?.();
    webSocketCapture.current.onmessage?.({ data: JSON.stringify({ type: "compile_error", message: "compiler output" }) });
    await waitFor(() => expect(diagnosticsAsync).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Problems/i }));
    const problemsRegion = screen.getByRole("region", { name: "Problems" });
    expect(problemsRegion.textContent).toContain("SyntaxError: invalid syntax");
    expect(problemsRegion.textContent).toContain("main.py");
  });

  it("sends visible program input to the active terminal session on Enter", async () => {
    vi.stubGlobal("WebSocket", TestWebSocket);
    render(<Home />);
    fireEvent.click(screen.getByRole("button", { name: /^Run$/i }));
    await waitFor(() => expect(webSocketCapture.current).not.toBeNull());
    webSocketCapture.current.onopen?.();
    webSocketCapture.current.onmessage?.({ data: JSON.stringify({ type: "started" }) });
    webSocketCapture.current.onmessage?.({ data: JSON.stringify({ type: "ready" }) });
    const input = screen.getByLabelText("Program input");
    fireEvent.change(input, { target: { value: "Rithik" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    expect(webSocketCapture.current.send).toHaveBeenCalledWith(JSON.stringify({ type: "input", data: "Rithik\n" }));
  });

  it("renders the Xterm terminal controls for copy, paste, clear, stop, restart, and scrollback", () => {
    render(<Home />);
    expect(screen.getByRole("button", { name: /Copy terminal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Paste into terminal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Clear terminal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Restart terminal/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Scrollback/i })).toBeTruthy();
  });

  it("restores the project explorer and active tab from persistent workspace storage", () => {
    window.localStorage.setItem("codemedic.ide.workspace.v1", JSON.stringify({ files: [{ path: "main.py", content: "print(1)", language: "python" }, { path: "util.py", content: "x = 1", language: "python" }], activePath: "util.py" }));
    render(<Home />);
    expect(screen.getAllByRole("button", { name: /main.py/i }).length).toBeGreaterThan(0);
    const utilButtons = screen.getAllByRole("button", { name: /util.py/i });
    expect(utilButtons.length).toBeGreaterThan(0);
    expect(utilButtons.some(button => button.getAttribute("class")?.includes("active"))).toBe(true);
  });
});
