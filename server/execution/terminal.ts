import { IncomingMessage, Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { sdk } from "../_core/sdk";
import { killTree, startInteractiveProgram, type RuntimeLanguage, type SourceFile } from "./runner";
import { createTerminalLog } from "../operations/terminalLogging";

type StartMessage = { type: "start"; language: RuntimeLanguage; files: SourceFile[]; timeoutMs?: number };
type InputMessage = { type: "input"; data: string };
type TerminateMessage = { type: "terminate" };
type TerminalMessage = StartMessage | InputMessage | TerminateMessage;

type SessionState = "idle" | "starting" | "ready" | "terminating" | "exited" | "closed";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_INPUT_BYTES = 64_000;
const MAX_TIMEOUT_MS = 120_000;

function emit(socket: WebSocket, payload: unknown) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}

function normalizeInput(data: string) {
  return data.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function boundedTimeout(value: number | undefined) {
  if (!Number.isFinite(value)) return DEFAULT_TIMEOUT_MS;
  return Math.max(100, Math.min(MAX_TIMEOUT_MS, Math.floor(value as number)));
}

async function isAuthenticated(request: IncomingMessage) {
  try {
    await sdk.authenticateRequest(request as any);
    return true;
  } catch {
    return false;
  }
}

let terminalConnectionCounter = 0;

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
    wss.handleUpgrade(request, socket, head, client => wss.emit("connection", client, request));
  });

  wss.on("connection", socket => {
    const connectionId = `terminal-${++terminalConnectionCounter}`;
    let state: SessionState = "idle";
    let session: Awaited<ReturnType<typeof startInteractiveProgram>> | null = null;
    let timeout: NodeJS.Timeout | null = null;
    let closeHandled = false;
    let terminationRequested = false;
    let messageChain = Promise.resolve();

    const clearSessionTimeout = () => {
      if (timeout) clearTimeout(timeout);
      timeout = null;
    };

    const markTerminationRequested = () => {
      if (terminationRequested) return;
      terminationRequested = true;
      console.warn(JSON.stringify(createTerminalLog("terminal.terminated", { connectionId }, "WARN")));
    };

    const terminateProcess = async () => {
      clearSessionTimeout();
      if (!session) return;
      state = "terminating";
      markTerminationRequested();
      killTree(session.child);
      await session.cleanup();
    };

    const handleStart = async (message: StartMessage) => {
      if (state !== "idle") {
        emit(socket, { type: "error", message: "Terminal session already started" });
        return;
      }
      state = "starting";
      const timeoutMs = boundedTimeout(message.timeoutMs);
      console.log(JSON.stringify(createTerminalLog("terminal.start_requested", { connectionId, language: message.language, fileCount: message.files.length, timeoutMs })));
      emit(socket, { type: "compiling", language: message.language });

      try {
        session = await startInteractiveProgram(message.language, message.files, timeoutMs);
      } catch (error) {
        state = "exited";
        const messageText = error instanceof Error ? error.message : "Compilation failed";
        console.error(JSON.stringify(createTerminalLog("terminal.compile_error", { connectionId, message: messageText }, "ERROR")));
        emit(socket, { type: "compile_error", message: messageText });
        return;
      }

      const child = session.child;
      child.stdout.on("data", data => {
        console.log(JSON.stringify(createTerminalLog("terminal.stdout", { connectionId, bytes: data.byteLength })));
        emit(socket, { type: "stdout", data: data.toString() });
      });
      child.stderr.on("data", data => {
        console.warn(JSON.stringify(createTerminalLog("terminal.stderr", { connectionId, bytes: data.byteLength }, "WARN")));
        emit(socket, { type: "stderr", data: data.toString() });
      });
      child.once("error", error => {
        console.error(JSON.stringify(createTerminalLog("terminal.error", { connectionId, message: error.message }, "ERROR")));
        emit(socket, { type: "error", message: error.message });
      });
      child.once("close", code => {
        clearSessionTimeout();
        state = closeHandled ? "closed" : "exited";
        closeHandled = true;
        console.log(JSON.stringify(createTerminalLog("terminal.exit", { connectionId, code })));
        if (terminationRequested) emit(socket, { type: "terminated" });
        emit(socket, { type: "exit", code });
        void session?.cleanup();
        session = null;
      });

      state = "ready";
      console.log(JSON.stringify(createTerminalLog("terminal.started", { connectionId, language: message.language, timeoutMs })));
      emit(socket, { type: "started", language: message.language });
      emit(socket, { type: "ready", language: message.language });
      timeout = setTimeout(() => {
        console.warn(JSON.stringify(createTerminalLog("terminal.timeout", { connectionId, timeoutMs }, "WARN")));
        emit(socket, { type: "timeout" });
        void terminateProcess();
      }, timeoutMs);
    };

    const handleInput = (message: InputMessage) => {
      const data = normalizeInput(message.data);
      if (!data || Buffer.byteLength(data, "utf8") > MAX_INPUT_BYTES) {
        if (Buffer.byteLength(data, "utf8") > MAX_INPUT_BYTES) emit(socket, { type: "error", message: "Terminal input is too large" });
        return;
      }
      if (state !== "ready" || !session) {
        emit(socket, { type: "stdin_queued", bytes: Buffer.byteLength(data, "utf8") });
        return;
      }
      if (!session.child.stdin.writable) {
        emit(socket, { type: "error", message: "Terminal stdin is closed" });
        return;
      }
      session.child.stdin.write(data);
      console.log(JSON.stringify(createTerminalLog("terminal.stdin", { connectionId, bytes: Buffer.byteLength(data, "utf8") })));
      emit(socket, { type: "stdin_delivered", bytes: Buffer.byteLength(data, "utf8") });
    };

    const handleMessage = async (message: TerminalMessage) => {
      if (message.type === "start") return handleStart(message);
      if (message.type === "input") return handleInput(message);
      if (message.type === "terminate") return terminateProcess();
    };

    console.log(JSON.stringify(createTerminalLog("terminal.connected", { connectionId })));
    emit(socket, { type: "connected", connectionId });

    socket.on("message", raw => {
      messageChain = messageChain.then(async () => {
        let message: TerminalMessage;
        try {
          message = JSON.parse(raw.toString()) as TerminalMessage;
        } catch {
          emit(socket, { type: "error", message: "Invalid terminal message" });
          return;
        }
        await handleMessage(message);
      }).catch(error => {
        const message = error instanceof Error ? error.message : "Terminal session failure";
        console.error(JSON.stringify(createTerminalLog("terminal.error", { connectionId, message }, "ERROR")));
        emit(socket, { type: "error", message });
      });
    });

    socket.on("close", () => {
      state = "closed";
      closeHandled = true;
      clearSessionTimeout();
      console.log(JSON.stringify(createTerminalLog("terminal.closed", { connectionId })));
      if (session) {
        markTerminationRequested();
        killTree(session.child);
        void session.cleanup();
        session = null;
      }
    });
  });

  return wss;
}

export { normalizeInput };
