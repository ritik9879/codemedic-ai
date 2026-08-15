import { createServer } from "node:http";
import { describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { compileProject } from "./execution/compiler";
import { runProgram } from "./execution/runner";

vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: vi.fn(async () => ({ id: 1 })) } }));

describe("clean compiler phase 1", () => {
  it("runs Python input and stdout", async () => {
    const result = await runProgram("python", [{ path: "main.py", content: 'name = input("Enter your name: ")\nprint(name)' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Ritik");
  });

  it("compiles C and runs scanf/printf", async () => {
    const result = await runProgram("c", [{ path: "main.c", content: '#include <stdio.h>\nint main(void) { char name[100]; scanf("%99s", name); printf("%s\\n", name); return 0; }' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Ritik");
  });

  it("compiles C++ and runs cin/cout", async () => {
    const result = await runProgram("cpp", [{ path: "main.cpp", content: '#include <iostream>\n#include <string>\nusing namespace std;\nint main() { string name; cin >> name; cout << name << endl; }' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Ritik");
  });

  it("rejects traversal paths", async () => {
    const result = await compileProject("python", [{ path: "../escape.py", content: "print(1)" }]);
    expect(result.ok).toBe(false);
  });

  it("terminates a timed-out Python process", async () => {
    const result = await runProgram("python", [{ path: "main.py", content: "while True: pass" }], "", 100);
    expect(result.timedOut).toBe(true);
  });
});

describe("clean WebSocket terminal phase 2", () => {
  it("streams stdin and stdout through an authenticated terminal session", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const messages: any[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "name = input()\nprint(name)" }], timeoutMs: 3000 })));
      socket.on("message", raw => { const message = JSON.parse(raw.toString()); messages.push(message); if (message.type === "started") socket.send(JSON.stringify({ type: "input", data: "Ritik\n" })); if (message.type === "exit") resolve(); });
      socket.on("error", reject);
    });
    expect(messages.some(message => message.type === "stdout" && message.data.includes("Ritik"))).toBe(true);
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  it("supports explicit process termination", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "while True: pass" }], timeoutMs: 3000 })));
      socket.on("message", raw => { const message = JSON.parse(raw.toString()); if (message.type === "started") socket.send(JSON.stringify({ type: "terminate" })); if (message.type === "terminated") resolve(); });
      socket.on("error", reject);
    });
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
});
