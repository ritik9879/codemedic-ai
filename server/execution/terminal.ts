import { IncomingMessage, Server } from "node:http";
import { createServer as createNetServer } from "node:net";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, type ChildProcess } from "node:child_process";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import { sdk } from "../_core/sdk";
import { compileProject, type CompilerLanguage, type LaunchPlan } from "./compiler";
import { createTerminalLog } from "../operations/terminalLogging";
import type { TerminalLifecycleState } from "../../shared/terminalLifecycle";

type SourceFile = { path: string; content: string; language?: string };
type StartMessage = { type: "start"; language: CompilerLanguage; files: SourceFile[]; timeoutMs?: number };
type InputMessage = { type: "input"; data: string };
type ResizeMessage = { type: "resize"; cols: number; rows: number };
type TerminalMessage = StartMessage | InputMessage | ResizeMessage | { type: "terminate" };

export const DEFAULT_TERMINAL_TIMEOUT_MS = 30_000;
const MAX_INPUT_BYTES = 64_000;
export const MAX_TERMINAL_TIMEOUT_MS = 120_000;
let connectionCounter = 0;
let ptyPortPromise: Promise<number> | null = null;
let ptyProcess: ChildProcess | null = null;

function emit(socket: WebSocket, payload: unknown) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function emitState(socket: WebSocket, state: TerminalLifecycleState) {
  emit(socket, { type: "state", state });
}

function boundedTimeout(value: number | undefined) {
  if (!Number.isFinite(value)) return DEFAULT_TERMINAL_TIMEOUT_MS;
  return Math.max(100, Math.min(MAX_TERMINAL_TIMEOUT_MS, Math.floor(value as number)));
}

function availablePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (!address || typeof address === "string") return reject(new Error("Unable to allocate PTY service port"));
      probe.close(error => error ? reject(error) : resolve(address.port));
    });
  });
}

async function waitForPtyService(port: number) {
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { socket.close(); reject(new Error("PTY service startup timed out")); }, 250);
        socket.once("open", () => { clearTimeout(timer); resolve(); });
        socket.once("error", error => { clearTimeout(timer); reject(error); });
      });
      socket.close();
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  throw new Error("PTY service failed to start");
}

export type PtyServiceConfig = { serviceDir: string; serviceModule: "pty_service:app" };

export function resolvePtyServiceConfig(runtimeDir = dirname(fileURLToPath(import.meta.url)), workingDir = process.cwd()): PtyServiceConfig {
  const candidates = [
    runtimeDir,
    join(workingDir, "server", "execution"),
    join(workingDir, "dist"),
  ];
  const serviceDir = candidates.find(candidate => existsSync(join(candidate, "pty_service.py")));
  if (!serviceDir) throw new Error("PTY service module is not packaged");
  return { serviceDir, serviceModule: "pty_service:app" };
}

async function ensurePtyService() {
  if (!ptyPortPromise) {
    ptyPortPromise = availablePort().then(async port => {
      const { serviceDir, serviceModule } = resolvePtyServiceConfig();
      const pythonPath = process.env.PYTHONPATH ? `${serviceDir}:${process.env.PYTHONPATH}` : serviceDir;
      ptyProcess = spawn(process.env.PYTHON_BIN ?? "python3", ["-m", "uvicorn", serviceModule, "--host", "127.0.0.1", "--port", String(port), "--no-access-log"], {
        cwd: serviceDir,
        env: { ...process.env, PYTHONPATH: pythonPath },
        stdio: ["ignore", "pipe", "pipe"],
      });
      ptyProcess.stderr?.on("data", data => console.warn(String(data).trim()));
      ptyProcess.once("exit", () => { ptyProcess = null; ptyPortPromise = null; });
      await waitForPtyService(port);
      return port;
    });
  }
  return ptyPortPromise;
}

async function isAuthenticated(request: IncomingMessage) {
  try {
    await sdk.authenticateRequest(request as any);
    return true;
  } catch {
    return false;
  }
}

export function registerCompilerTerminal(server: Server, authenticate: (request: IncomingMessage) => Promise<boolean> = isAuthenticated) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2_000_000 });
  server.on("upgrade", async (request, socket, head) => {
    const path = new URL(request.url ?? "/", "http://terminal.local").pathname;
    if (path !== "/api/terminal") return;
    if (!(await authenticate(request))) {
      console.warn(JSON.stringify(createTerminalLog("terminal.auth_rejected", { path }, "WARN")));
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, client => wss.emit("connection", client));
  });

  wss.on("connection", socket => {
    const connectionId = `terminal-${++connectionCounter}`;
    let backend: WebSocket | null = null;
    let plan: LaunchPlan | null = null;
    let started = false;
    let ready = false;
    let closed = false;
    let pendingInput: string[] = [];
    let pendingTerminate = false;
    let chain = Promise.resolve();

    const cleanup = async () => {
      if (backend && backend.readyState === WebSocket.OPEN) backend.close();
      backend = null;
      if (plan) await plan.cleanup();
      plan = null;
      pendingInput = [];
      pendingTerminate = false;
    };

    const sendBackend = (payload: unknown) => {
      if (backend?.readyState === WebSocket.OPEN) backend.send(JSON.stringify(payload));
    };

    const flushInput = () => {
      if (!ready) return;
      for (const data of pendingInput.splice(0)) sendBackend({ type: "input", data });
      if (pendingTerminate) {
        pendingTerminate = false;
        sendBackend({ type: "terminate" });
      }
    };

    const handleStart = async (message: StartMessage) => {
      if (started || closed) { emit(socket, { type: "error", message: "Terminal session already started" }); return; }
      started = true;
      emitState(socket, "COMPILING");
      const timeoutMs = boundedTimeout(message.timeoutMs);
      console.log(JSON.stringify(createTerminalLog("terminal.start_requested", { connectionId, language: message.language, fileCount: message.files.length, timeoutMs })));
      emit(socket, { type: "compiling", language: message.language });
      const compiled = await compileProject(message.language, message.files);
      if (!compiled.ok) {
        emitState(socket, "ERROR");
        emit(socket, { type: "compile_error", message: `${compiled.failure.message}\n${compiled.failure.stderr}`.trim() });
        await cleanup();
        return;
      }
      plan = compiled.plan;
      const launchPlan = plan;
      emitState(socket, "STARTING");
      const port = await ensurePtyService();
      backend = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      backend.on("message", (raw: RawData) => {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (event.type === "connected") return;
        if (event.type === "starting") return emit(socket, { type: "compiling", timeoutMs: event.timeout_ms });
        if (event.type === "started") { emit(socket, { type: "started", language: message.language }); return; }
        if (event.type === "ready") { ready = true; emitState(socket, "READY"); emit(socket, { type: "ready", language: message.language }); flushInput(); return; }
        if (event.type === "stdin_delivered") { emitState(socket, "RUNNING"); return emit(socket, event); }
        if (event.type === "timeout") { emitState(socket, "TIMEOUT"); emit(socket, event); return; }
        if (event.type === "terminated") { emitState(socket, "STOPPING"); emit(socket, event); return; }
        if (event.type === "exit") { emitState(socket, "EXITED"); emit(socket, event); void cleanup(); return; }
        emit(socket, event);
      });
      backend.once("open", () => sendBackend({ type: "start", command: launchPlan.command, args: launchPlan.args, timeout_ms: timeoutMs }));
      backend.once("error", error => { emitState(socket, "ERROR"); emit(socket, { type: "error", message: error.message }); void cleanup(); });
      backend.once("close", () => { backend = null; });
    };

    const handleMessage = async (message: TerminalMessage) => {
      if (message.type === "start") return handleStart(message);
      if (message.type === "resize") { sendBackend({ type: "resize", cols: message.cols, rows: message.rows }); return; }
      if (message.type === "input") {
        const data = message.data;
        emitState(socket, "WAITING_FOR_INPUT");
        if (Buffer.byteLength(data, "utf8") > MAX_INPUT_BYTES) { emit(socket, { type: "error", message: "Terminal input is too large" }); return; }
        if (!backend || !ready) pendingInput.push(data);
        else sendBackend({ type: "input", data });
        return;
      }
      if (message.type === "terminate") {
        emitState(socket, "STOPPING");
        if (!backend || !ready) pendingTerminate = true;
        else sendBackend({ type: "terminate" });
        return;
      }
    };

    emitState(socket, "CONNECTING");
    emit(socket, { type: "connected", connectionId });
    console.log(JSON.stringify(createTerminalLog("terminal.connected", { connectionId })));
    socket.on("message", raw => {
      const message = JSON.parse(raw.toString()) as TerminalMessage;
      const interruptible = message.type === "terminate" || message.type === "input" || message.type === "resize";
      const run = async () => {
        try { await handleMessage(message); }
        catch (error) { emit(socket, { type: "error", message: error instanceof Error ? error.message : "Terminal failure" }); }
      };
      if (interruptible) { void run(); return; }
      chain = chain.then(run);
    });
    socket.on("close", () => { closed = true; void cleanup(); console.log(JSON.stringify(createTerminalLog("terminal.closed", { connectionId }))); });
  });
  return wss;
}
