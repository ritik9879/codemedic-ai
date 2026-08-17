import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { compileProject } from "./execution/compiler";
import { runProgram } from "./execution/runner";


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
    registerCompilerTerminal(server, async () => true);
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
    registerCompilerTerminal(server, async () => true);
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

describe("exact compiler acceptance programs", () => {
  it("executes the exact Python acceptance program", async () => {
    const result = await runProgram("python", [{ path: "main.py", content: 'name = input("Enter your name: ")\nprint(name)' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Ritik");
  });

  it("executes the exact C acceptance program", async () => {
    const result = await runProgram("c", [{ path: "main.c", content: '#include <stdio.h>\n\nint main() {\n    char name[100];\n    scanf("%s", name);\n    printf("%s", name);\n    return 0;\n}' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("Ritik");
  });

  it("executes the exact C++ acceptance program", async () => {
    const result = await runProgram("cpp", [{ path: "main.cpp", content: '#include <iostream>\n\nusing namespace std;\n\nint main() {\n    string name;\n    cin >> name;\n    cout << name;\n    return 0;\n}' }], "Ritik\n");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("Ritik");
  });
});

describe("interactive terminal streams", () => {
  it("streams stderr separately from stdout and terminates a live process", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server, async () => true);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const messages: any[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("message", raw => { const message = JSON.parse(raw.toString()); messages.push(message); if (message.type === "stdout" && message.data.includes("stdout")) socket.send(JSON.stringify({ type: "terminate" })); if (message.type === "terminated") resolve(); });
      socket.on("error", reject);
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "import sys\nprint('stdout')\nprint('stderr', file=sys.stderr)\nwhile True: pass" }], timeoutMs: 3000 })));
    });
    expect(messages.some(message => message.type === "stdout" && message.data.includes("stdout"))).toBe(true);
    expect(messages.some(message => message.type === "stderr" && message.data.includes("stderr"))).toBe(true);
    expect(messages.some(message => message.type === "terminated")).toBe(true);
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
});

describe("Phase 3 sandbox boundary", () => {
  it("uses a network-isolated user namespace with bounded resources", async () => {
    const result = await compileProject("python", [{ path: "main.py", content: "print('sandbox')" }]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.command).toBe("unshare");
      expect(result.plan.args).toContain("--net");
      expect(result.plan.args).toContain("--as=536870912");
    }
    if (result.ok) await result.plan.cleanup();
  });
});

describe("Phase 3 responsiveness", () => {
  it("continues streaming sustained output without freezing", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server, async () => true);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const startedAt = Date.now();
    const lines: string[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "for index in range(40):\n print(index, flush=True)" }], timeoutMs: 5000 })));
      socket.on("message", raw => { const message = JSON.parse(raw.toString()); if (message.type === "stdout") { lines.push(...message.data.trim().split("\n").filter(Boolean)); if (lines.length >= 40) resolve(); } if (message.type === "error" || message.type === "compile_error" || message.type === "timeout") reject(new Error(message.message ?? message.type)); });
      socket.on("error", reject);
    });
    expect(lines.length).toBeGreaterThanOrEqual(40);
    expect(Date.now() - startedAt).toBeLessThan(4000);
    socket.send(JSON.stringify({ type: "terminate" }));
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }, 10000);
});


describe("late interactive stdin delivery", () => {
  it("delivers input entered after the ready event", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server, async () => true);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const messages: Array<{ type?: string; data?: string; code?: number }> = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "name = input('Enter your name: ')\nprint('Hello', name)" }], timeoutMs: 3000 })));
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as { type?: string; data?: string; code?: number };
        messages.push(message);
        if (message.type === "ready") setTimeout(() => socket.send(JSON.stringify({ type: "input", data: "ritik\n" })), 10);
        if (message.type === "exit") resolve();
      });
      socket.on("error", reject);
    });
    expect(messages.some(message => message.type === "stdout" && message.data?.includes("Hello ritik"))).toBe(true);
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }, 10000);
});


describe("sequential prompt execution", () => {
  it("delivers three prompt values before the extended timeout", async () => {
    const { registerCompilerTerminal } = await import("./execution/terminal");
    const server = createServer();
    registerCompilerTerminal(server, async () => true);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const messages: Array<{ type?: string; data?: string }> = [];
    let inputsSent = 0;
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "name = input('Enter your name: ')\nage = int(input('Enter your age: '))\nheight = float(input('Enter your height in meters: '))\nprint(name, age, height)" }], timeoutMs: 30000 })));
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as { type?: string; data?: string };
        messages.push(message);
        if (message.type === "ready") {
          ["ritik\n", "25\n", "1.75\n"].forEach(data => { socket.send(JSON.stringify({ type: "input", data })); inputsSent += 1; });
        }
        if (message.type === "exit") resolve();
      });
      socket.on("error", reject);
    });
    expect(inputsSent).toBe(3);
    expect(messages.some(message => message.type === "stdout" && message.data?.includes("ritik 25 1.75"))).toBe(true);
    socket.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }, 15000);
});
