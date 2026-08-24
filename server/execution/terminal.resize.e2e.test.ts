import { createServer, type Server } from "node:http";
import WebSocket from "ws";
import { afterEach, describe, expect, it } from "vitest";
import { registerCompilerTerminal } from "./terminal";

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("real terminal resize effect", () => {
  it("applies requested dimensions to a live PTY child", async () => {
    const server = createServer();
    servers.push(server);
    registerCompilerTerminal(server, async () => true);
    await new Promise<void>(resolve => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind test server");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/terminal`);
    const output: string[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("open", () => socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "import shutil\ninput()\nsize = shutil.get_terminal_size()\nprint(f'{size.columns}x{size.lines}', flush=True)" }], timeoutMs: 5000 })));
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as { type?: string; data?: string };
        if (message.type === "ready") socket.send(JSON.stringify({ type: "resize", cols: 120, rows: 40 }));
        if (message.type === "resized") socket.send(JSON.stringify({ type: "input", data: "\n" }));
        if (message.type === "stdout") output.push(message.data ?? "");
        if (message.type === "exit") resolve();
        if (message.type === "error" || message.type === "timeout") reject(new Error(message.data ?? message.type));
      });
      socket.on("error", reject);
    });
    expect(output.join("")).toContain("120x40");
    socket.close();
  }, 15_000);
});
