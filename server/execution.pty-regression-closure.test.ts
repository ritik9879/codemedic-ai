import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { registerCompilerTerminal } from "./execution/terminal";

const execFileAsync = promisify(execFile);
type Row = { pid: number; ppid: number; pgid: number; sid: number; stat: string };
type Message = { type?: string; data?: string; code?: number; timed_out?: boolean };
const servers: Array<ReturnType<typeof createServer>> = [];

async function processTable(): Promise<Row[]> {
  const { stdout } = await execFileAsync("ps", ["-eo", "pid=,ppid=,pgid=,sid=,stat="]);
  return stdout.split("\n").flatMap(line => {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)/);
    return match ? [{ pid: Number(match[1]), ppid: Number(match[2]), pgid: Number(match[3]), sid: Number(match[4]), stat: match[5] }] : [];
  });
}

function processTree(rows: Row[], rootPid: number): number[] {
  const ids = new Set([rootPid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of rows) {
      if (ids.has(row.ppid) && !ids.has(row.pid)) {
        ids.add(row.pid);
        changed = true;
      }
    }
  }
  return [...ids];
}

async function waitForAbsence(pids: number[], timeoutMs = 750) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const rows = await processTable();
    if (!rows.some(row => pids.includes(row.pid))) return rows;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return processTable();
}

async function openTerminal() {
  const server = createServer();
  registerCompilerTerminal(server, async () => true);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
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

async function runSequentialProgram() {
  const socket = await openTerminal();
  const messages: Message[] = [];
  await new Promise<void>((resolve, reject) => {
    socket.on("message", raw => {
      const message = JSON.parse(raw.toString()) as Message;
      messages.push(message);
      if (message.type === "ready") {
        for (const data of ["ritik\n", "25\n", "1.75\n"]) socket.send(JSON.stringify({ type: "input", data }));
      }
      if (message.type === "exit") resolve();
    });
    socket.on("error", reject);
    socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "name = input('Enter your name: ')\nage = int(input('Enter your age: '))\nheight = float(input('Enter your height in meters: '))\nprint(name, age, height)" }], timeoutMs: 30_000 }));
  });
  socket.close();
  return messages;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("PTY regression closure", () => {
  it("accumulates sequential stdout chunks and preserves the exact output and exit status", async () => {
    const messages = await runSequentialProgram();
    const stdout = messages.filter(message => message.type === "stdout").map(message => message.data ?? "").join("");
    const stderr = messages.filter(message => message.type === "stderr").map(message => message.data ?? "").join("");
    const exit = messages.find(message => message.type === "exit");
    expect(stdout).toContain("ritik 25 1.75");
    expect(stderr).toContain("Enter your name:");
    expect(exit).toMatchObject({ type: "exit", code: 0, timed_out: false });
  }, 15000);

  it("reaps a manual-stop descendant tree at the OS process-table level", async () => {
    const socket = await openTerminal();
    const messages: Message[] = [];
    let rootPid = 0;
    let childSeen = false;
    let trackedBefore: Row[] = [];
    await new Promise<void>((resolve, reject) => {
      socket.on("message", raw => {
        const message = JSON.parse(raw.toString()) as Message & { pid?: number };
        messages.push(message);
        if (message.type === "started") rootPid = Number(message.pid ?? 0);
        if (message.type === "stdout" && (message.data ?? "").includes("CHILD:") && !childSeen) {
          childSeen = true;
          void processTable().then(rows => {
            trackedBefore = rows.filter(row => processTree(rows, rootPid).includes(row.pid));
            socket.send(JSON.stringify({ type: "terminate" }));
          });
        }
        if (message.type === "exit") resolve();
      });
      socket.on("error", reject);
      socket.send(JSON.stringify({ type: "start", language: "python", files: [{ path: "main.py", content: "import subprocess\nchild=subprocess.Popen(['sleep','30'])\nprint(f'CHILD:{child.pid}', flush=True)\nwhile True: pass" }], timeoutMs: 5000 }));
    });
    const tracked = trackedBefore.map(row => row.pid);
    const remaining = await waitForAbsence(tracked);
    socket.close();
    expect(rootPid).toBeGreaterThan(0);
    expect(childSeen).toBe(true);
    expect(trackedBefore.length).toBeGreaterThanOrEqual(3);
    expect(trackedBefore.some(row => row.ppid === rootPid)).toBe(true);
    expect(remaining.filter(row => tracked.includes(row.pid))).toEqual([]);
    expect(remaining.filter(row => tracked.includes(row.pid) && row.stat.startsWith("Z"))).toEqual([]);
    console.log(`[OS_CLEANUP_EVIDENCE] ${JSON.stringify({ rootPid, trackedBefore, remainingTracked: remaining.filter(row => tracked.includes(row.pid)) })}`);
    expect(messages.find(message => message.type === "exit")).toMatchObject({ type: "exit" });
  }, 15000);
});
