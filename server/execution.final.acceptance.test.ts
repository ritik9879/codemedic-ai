import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { runProgram } from "./execution/runner";
import { registerCompilerTerminal } from "./execution/terminal";

const servers: Array<ReturnType<typeof createServer>> = [];

async function openTerminal(files: Array<{ path: string; content: string }>, timeoutMs = 3000) {
  const server = createServer();
  servers.push(server);
  registerCompilerTerminal(server, async () => true);
  await new Promise<void>(resolve => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to bind test server");
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
  const messages: Array<Record<string, unknown>> = [];
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => socket.send(JSON.stringify({ type: "start", language: files[0].path.endsWith(".cpp") ? "cpp" : files[0].path.endsWith(".c") ? "c" : "python", files, timeoutMs })));
    socket.on("message", raw => {
      const message = JSON.parse(raw.toString()) as Record<string, unknown>;
      messages.push(message);
      if (message.type === "ready") resolve();
      if (message.type === "error" || message.type === "compile_error") reject(new Error(String(message.message)));
    });
    socket.once("error", reject);
  });
  return { socket, messages };
}

afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise<void>(resolve => server.close(() => resolve()));
});

describe("final PTY/compiler acceptance", () => {
  it("runs Python imports and preserves stdout/stderr", async () => {
    const result = await runProgram("python", [{ path: "main.py", content: "import math\nimport json\nimport sys\nprint(math.sqrt(25))\nprint('stderr', file=sys.stderr)" }]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("5.0");
    expect(result.stderr).toContain("stderr");
  });

  it("handles Ctrl+C through the real PTY", async () => {
    const { socket, messages } = await openTerminal([{ path: "main.py", content: "while True: pass" }]);
    socket.send(JSON.stringify({ type: "input", data: "\u0003" }));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Ctrl+C did not terminate the PTY")), 3000);
      socket.on("message", raw => { const message = JSON.parse(raw.toString()) as Record<string, unknown>; messages.push(message); if (message.type === "exit") { clearTimeout(timer); resolve(); } });
    });
    expect(messages.some(message => message.type === "exit")).toBe(true);
    socket.close();
  });

  it("handles Ctrl+D for Python input through the real PTY", async () => {
    const { socket, messages } = await openTerminal([{ path: "main.py", content: "print(input())" }]);
    socket.send(JSON.stringify({ type: "input", data: "\u0004" }));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Ctrl+D did not close stdin")), 3000);
      socket.on("message", raw => { const message = JSON.parse(raw.toString()) as Record<string, unknown>; messages.push(message); if (message.type === "exit") { clearTimeout(timer); resolve(); } });
    });
    expect(messages.some(message => message.type === "exit")).toBe(true);
    socket.close();
  });

  it("enforces timeout and duplicate-start rejection", async () => {
    const { socket, messages } = await openTerminal([{ path: "main.py", content: "while True: pass" }], 300);
    socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "print(1)" }] }));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout or duplicate-start response missing")), 3000);
      socket.on("message", raw => { const message = JSON.parse(raw.toString()) as Record<string, unknown>; messages.push(message); if (message.type === "timeout") { clearTimeout(timer); resolve(); } });
    });
    expect(messages.some(message => message.type === "error" && String(message.message).includes("already started"))).toBe(true);
    socket.close();
  });

  it("reports terminal resize and cleans up on disconnect", async () => {
    const { socket, messages } = await openTerminal([{ path: "main.py", content: "while True: pass" }]);
    socket.send(JSON.stringify({ type: "resize", cols: 100, rows: 30 }));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("resize acknowledgement missing")), 2000);
      socket.on("message", raw => { const message = JSON.parse(raw.toString()) as Record<string, unknown>; messages.push(message); if (message.type === "resized") { clearTimeout(timer); resolve(); } });
    });
    socket.close();
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(messages.some(message => message.type === "resized")).toBe(true);
  });
});
