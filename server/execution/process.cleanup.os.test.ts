import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import WebSocket from "ws";
import { afterEach, describe, expect, it } from "vitest";
import { registerCompilerTerminal } from "./terminal";

const execFileAsync = promisify(execFile);
const servers: Array<ReturnType<typeof createServer>> = [];
type Message = Record<string, unknown>;

type ProcessRow = { pid: number; ppid: number; stat: string };

async function processTable(): Promise<ProcessRow[]> {
  const { stdout } = await execFileAsync("ps", ["-eo", "pid=,ppid=,stat="]);
  return stdout.split("\n").flatMap(line => {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)/);
    return match ? [{ pid: Number(match[1]), ppid: Number(match[2]), stat: match[3] }] : [];
  });
}

async function processTree(rootPid: number): Promise<number[]> {
  const rows = await processTable();
  const pids = new Set<number>([rootPid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (pids.has(row.ppid) && !pids.has(row.pid)) {
        pids.add(row.pid);
        changed = true;
      }
    }
  }
  return [...pids].sort((left, right) => left - right);
}

async function waitForAbsence(pids: number[], timeoutMs = 4000) {
  const startedAt = Date.now();
  let remaining: ProcessRow[] = [];
  do {
    const rows = await processTable();
    remaining = rows.filter(row => pids.includes(row.pid));
    if (remaining.length === 0) return { absent: true, remaining };
    await new Promise(resolve => setTimeout(resolve, 50));
  } while (Date.now() - startedAt < timeoutMs);
  return { absent: false, remaining };
}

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

async function startProcess(socket: WebSocket, content: string, timeoutMs = 5000) {
  const messages: Message[] = [];
  let pid = 0;
  let childPid = 0;
  const ready = new Promise<void>((resolve, reject) => {
    socket.on("message", raw => {
      const message = JSON.parse(raw.toString()) as Message;
      messages.push(message);
      if (message.type === "started") pid = Number(message.pid);
      if (message.type === "stdout") {
        const match = String(message.data ?? "").match(/CHILD:(\d+)/);
        if (match) childPid = Number(match[1]);
      }
      if (message.type === "ready") resolve();
      if (message.type === "error" || message.type === "compile_error") reject(new Error(String(message.message ?? message.type)));
    });
    socket.on("error", reject);
  });
  socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content }], timeoutMs }));
  await ready;
  const startedAt = Date.now();
  while ((!pid || !childPid) && Date.now() - startedAt < 3000) await new Promise(resolve => setTimeout(resolve, 25));
  if (!pid) throw new Error("PTY started without a PID");
  const pids = await processTree(pid);
  return { pid, childPid, pids, messages };
}

async function waitForExit(messages: Message[], timeoutMs = 6000) {
  const startedAt = Date.now();
  while (!messages.some(message => message.type === "exit") && Date.now() - startedAt < timeoutMs) await new Promise(resolve => setTimeout(resolve, 25));
  if (!messages.some(message => message.type === "exit")) throw new Error("PTY did not emit exit");
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("OS-level PTY process cleanup", () => {
  it("removes the process and child after normal exit", async () => {
    const socket = await openTerminal();
    const run = await startProcess(socket, "import subprocess\nchild=subprocess.Popen(['sleep','0.1'])\nprint(f'CHILD:{child.pid}', flush=True)\nchild.wait()\nprint('DONE', flush=True)");
    await waitForExit(run.messages);
    const cleanup = await waitForAbsence(run.pids);
    console.log(`NORMAL_EXIT_PIDS=${run.pids.join(",")} ABSENT=${cleanup.absent}`);
    expect(cleanup.absent).toBe(true);
    socket.close();
  }, 15000);

  it.each([
    ["Ctrl+C", "import subprocess\nchild=subprocess.Popen(['sleep','30'])\nprint(f'CHILD:{child.pid}', flush=True)\nwhile True: pass", (socket: WebSocket) => socket.send(JSON.stringify({ type: "input", data: "\u0003" }))],
    ["timeout", "import subprocess\nchild=subprocess.Popen(['sleep','30'])\nprint(f'CHILD:{child.pid}', flush=True)\nwhile True: pass", undefined],
    ["manual stop", "import subprocess\nchild=subprocess.Popen(['sleep','30'])\nprint(f'CHILD:{child.pid}', flush=True)\nwhile True: pass", (socket: WebSocket) => socket.send(JSON.stringify({ type: "terminate" }))],
  ] as const)("removes the process tree after %s", async (_label, content, trigger) => {
    const socket = await openTerminal();
    const run = await startProcess(socket, content, _label === "timeout" ? 300 : 5000);
    if (trigger) trigger(socket);
    await waitForExit(run.messages, 7000);
    const cleanup = await waitForAbsence(run.pids);
    console.log(`${_label.toUpperCase().replaceAll(" ", "_")}_PIDS=${run.pids.join(",")} ABSENT=${cleanup.absent}`);
    expect(cleanup.absent).toBe(true);
    socket.close();
  }, 15000);

  it("removes the process tree after WebSocket disconnect", async () => {
    const socket = await openTerminal();
    const run = await startProcess(socket, "import subprocess\nchild=subprocess.Popen(['sleep','30'])\nprint(f'CHILD:{child.pid}', flush=True)\nwhile True: pass");
    socket.close();
    const cleanup = await waitForAbsence(run.pids);
    console.log(`DISCONNECT_PIDS=${run.pids.join(",")} ABSENT=${cleanup.absent}`);
    expect(cleanup.absent).toBe(true);
  }, 15000);
});
