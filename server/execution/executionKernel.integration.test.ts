import { describe, expect, it } from "vitest";
import { access } from "node:fs/promises";
import { ExecutionKernel } from "./executionKernel";
import { WorkspaceManager } from "./workspaceManager";

const python = (content: string) => [{ path: "main.py", content }];

describe("execution kernel real integration", () => {
  it("creates and cleans a session-scoped workspace", async () => {
    const manager = new WorkspaceManager();
    const workspace = await manager.create("session_a", [{ path: "src/main.py", content: "print(1)" }]);
    await expect(access(`${workspace.root}/src/main.py`)).resolves.toBeUndefined();
    await workspace.cleanup();
    await expect(access(workspace.root)).rejects.toThrow();
    await workspace.cleanup();
  });

  it("runs real Python interactively and preserves ordered stdout events", async () => {
    const kernel = new ExecutionKernel();
    const events: Array<{ type: string; data?: string; sequence?: number }> = [];
    const handle = await kernel.start({ workspaceId: "workspace_a", projectId: 1, language: "python", files: python('name = input("Name: ")\nprint("Hello", name)\n') }, event => { if (event) events.push(event); });
    handle.input("Ritik\n");
    await handle.wait();
    const output = events.filter(event => event.type === "OUTPUT").map(event => event.data ?? "").join("");
    expect(output).toContain("Hello Ritik");
    expect(events.map(event => event.sequence)).toEqual(Array.from({ length: events.length }, (_, index) => index + 1));
    handle.unsubscribe();
  }, 20_000);

  it("returns compile failure without creating a runtime process", async () => {
    const kernel = new ExecutionKernel();
    const events: Array<{ type: string }> = [];
    const handle = await kernel.start({ workspaceId: "workspace_b", projectId: 1, language: "c", files: [{ path: "main.c", content: "int main( { return 0; }" }] }, event => { if (event) events.push(event); });
    expect(handle.session.status).toBe("FAILED");
    expect(events.some(event => event.type === "ERROR")).toBe(true);
    expect(await handle.wait()).not.toBeNull();
    expect(events.some(event => event.type === "STARTED")).toBe(false);
    handle.unsubscribe();
  }, 20_000);

  it("times out a real infinite process and records the timeout state", async () => {
    const kernel = new ExecutionKernel();
    const handle = await kernel.start({ workspaceId: "workspace_c", projectId: 1, language: "python", timeoutMs: 300, files: python("while True:\n    pass\n") }, () => undefined);
    await handle.wait();
    expect(kernel.sessions.get(handle.session.sessionId)?.status).toBe("TIMED_OUT");
    expect(handle.session.pid).toBeTypeOf("number");
    expect(() => process.kill(handle.session.pid as number, 0)).toThrow();
  }, 20_000);
});
