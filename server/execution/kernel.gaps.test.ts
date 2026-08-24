import { describe, expect, it } from "vitest";
import { ExecutionKernel } from "./executionKernel";

const python = (content: string) => [{ path: "main.py", content }];

describe("execution kernel gap coverage", () => {
  it("buffers input and EOF until the child spawn boundary", async () => {
    const kernel = new ExecutionKernel();
    const output: string[] = [];
    const handle = await kernel.start({ sessionId: "buffered-input", workspaceId: "buffered-workspace", projectId: 1, language: "python", files: python('value = input("value: ")\nprint(value)\n') }, event => { if (event?.type === "OUTPUT") output.push(event.data); });
    handle.input("buffered\n");
    handle.eof();
    expect(await handle.wait()).toBe(0);
    expect(output.join("")).toContain("buffered");
    handle.unsubscribe();
  }, 20_000);

  it("terminates a process when the bounded output budget is exceeded", async () => {
    const kernel = new ExecutionKernel();
    const errors: string[] = [];
    const handle = await kernel.start({ sessionId: "large-output", workspaceId: "large-output-workspace", projectId: 1, language: "python", files: python('print("x" * 130000)\n') }, event => { if (event?.type === "ERROR") errors.push(event.message); });
    await handle.wait();
    expect(errors.some(message => message.includes("Output limit exceeded"))).toBe(true);
    expect(handle.session.pid).toBeTypeOf("number");
    expect(() => process.kill(handle.session.pid as number, 0)).toThrow();
    handle.unsubscribe();
  }, 20_000);

  it("accepts bounded resize commands and ignores invalid dimensions", async () => {
    const kernel = new ExecutionKernel();
    const handle = await kernel.start({ sessionId: "resize-session", workspaceId: "resize-workspace", projectId: 1, language: "python", files: python('print("ready")\n') }, () => undefined);
    handle.resize(80, 24);
    handle.resize(0, 24);
    expect(await handle.wait()).toBe(0);
  }, 20_000);

  it("disconnects a live session and confirms OS-level PID cleanup", async () => {
    const kernel = new ExecutionKernel();
    const handle = await kernel.start({ sessionId: "disconnect-session", workspaceId: "disconnect-workspace", projectId: 1, language: "python", files: python("while True:\n    pass\n") }, () => undefined);
    const pid = handle.session.pid as number;
    await handle.disconnect();
    await handle.wait();
    expect(() => process.kill(pid, 0)).toThrow();
  }, 20_000);
});
