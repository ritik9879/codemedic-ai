import { createServer } from "node:http";
import WebSocket from "ws";
import { afterEach, describe, expect, it } from "vitest";
import { registerCompilerTerminal } from "./terminal";

const servers: ReturnType<typeof createServer>[] = [];

async function openTerminal() {
  const server = createServer();
  registerCompilerTerminal(server, async () => true);
  await new Promise<void>(resolve => server.listen(0, resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Unable to bind test server");
  const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
  servers.push(server);
  return socket;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("rebuilt terminal session protocol", () => {
  it("queues stdin sent immediately after start and completes input()", async () => {
    const socket = await openTerminal();
    const messages: Array<Record<string, unknown>> = [];
    const completed = new Promise<void>((resolve, reject) => {
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as Record<string, unknown>;
        messages.push(message);
        if (message.type === "exit") resolve();
        if (message.type === "error" || message.type === "compile_error" || message.type === "timeout") reject(new Error(String(message.message ?? message.type)));
      });
      socket.on("error", reject);
    });
    socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "name = input('Name: ')\nprint('Hello', name)" }], timeoutMs: 3000 }));
    socket.send(JSON.stringify({ type: "input", data: "Ritik\r" }));
    await completed;
    expect(messages.some(message => message.type === "ready")).toBe(true);
    expect(messages.some(message => message.type === "stdout" && String(message.data).includes("Ritik"))).toBe(true);
    expect(messages.some(message => message.type === "exit" && message.code === 0)).toBe(true);
    socket.close();
  });

  it("reports termination deterministically and closes after process exit", async () => {
    const socket = await openTerminal();
    const messages: Array<Record<string, unknown>> = [];
    const terminated = new Promise<void>((resolve, reject) => {
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as Record<string, unknown>;
        messages.push(message);
        if (message.type === "ready") socket.send(JSON.stringify({ type: "terminate" }));
        if (message.type === "exit") resolve();
        if (message.type === "error" || message.type === "compile_error") reject(new Error(String(message.message ?? message.type)));
      });
      socket.on("error", reject);
    });
    socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "while True: pass" }], timeoutMs: 5000 }));
    await terminated;
    expect(messages.some(message => message.type === "terminated")).toBe(true);
    expect(messages.at(-1)?.type).toBe("exit");
    socket.close();
  }, 12000);
});


describe("real C/C++ PTY acceptance", () => {
  async function runPromptProgram(language: "c" | "cpp", path: string, content: string) {
    const socket = await openTerminal();
    const stdoutChunks: string[] = [];
    const messages: Array<Record<string, unknown>> = [];
    const completed = new Promise<void>((resolve, reject) => {
      let inputSent = false;
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as Record<string, unknown>;
        messages.push(message);
        if (message.type === "stdout") {
          const data = String(message.data ?? "");
          stdoutChunks.push(data);
          if (!inputSent && data.includes("Enter your name: ")) {
            inputSent = true;
            socket.send(JSON.stringify({ type: "input", data: "Ritik\n" }));
          }
        }
        if (message.type === "exit") resolve();
        if (message.type === "error" || message.type === "compile_error" || message.type === "timeout") reject(new Error(String(message.message ?? message.type)));
      });
      socket.on("error", reject);
    });
    socket.send(JSON.stringify({ type: "start", language, files: [{ path, content }], timeoutMs: 5000 }));
    await completed;
    const capturedStdout = stdoutChunks.join("");
    console.log(`${language.toUpperCase()}_PTY_CAPTURED_OUTPUT=${JSON.stringify(capturedStdout)}`);
    expect(capturedStdout).toContain("Enter your name: ");
    expect(capturedStdout).toContain("Hello Ritik");
    expect(messages.some(message => message.type === "ready")).toBe(true);
    expect(messages.some(message => message.type === "exit" && message.code === 0)).toBe(true);
    socket.close();
    return capturedStdout;
  }

  it("executes the specified C scanf program through WebSocket and PTY", async () => {
    await runPromptProgram("c", "main.c", `#include <stdio.h>

int main() {
    char name[100];

    printf("Enter your name: ");
    fflush(stdout);

    scanf("%99s", name);

    printf("Hello %s\\n", name);

    return 0;
}`);
  }, 15000);

  it("executes the specified C++ cin program through WebSocket and PTY", async () => {
    await runPromptProgram("cpp", "main.cpp", `#include <iostream>
#include <string>

int main() {
    std::string name;

    std::cout << "Enter your name: " << std::flush;

    std::cin >> name;

    std::cout << "Hello " << name << std::endl;

    return 0;
}`);
  }, 15000);
});
