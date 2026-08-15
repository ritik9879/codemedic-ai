import type { IncomingMessage, Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { sdk } from "../_core/sdk";
import { killTree, startInteractiveProgram, type RuntimeLanguage, type SourceFile } from "./runner";

type TerminalMessage =
  | { type: "start"; language: RuntimeLanguage; files: SourceFile[]; timeoutMs?: number }
  | { type: "input"; data: string }
  | { type: "terminate" };

function emit(socket: WebSocket, payload: unknown) { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload)); }
async function isAuthenticated(request: IncomingMessage) { try { await sdk.authenticateRequest(request as any); return true; } catch { return false; } }

export function registerCompilerTerminal(server: Server, authenticate: (request: IncomingMessage) => Promise<boolean> = isAuthenticated) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2_000_000 });
  server.on("upgrade", async (request, socket, head) => {
    const path = new URL(request.url ?? "/", "http://terminal.local").pathname;
    if (path !== "/api/terminal") return;
    if (!(await authenticate(request))) { socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n"); socket.destroy(); return; }
    wss.handleUpgrade(request, socket, head, client => wss.emit("connection", client, request));
  });
  wss.on("connection", socket => {
    let session: Awaited<ReturnType<typeof startInteractiveProgram>> | null = null;
    let timer: NodeJS.Timeout | null = null;
    let closed = false;
    const stop = async (reason?: string) => {
      if (timer) clearTimeout(timer);
      if (session) { killTree(session.child); await session.cleanup(); session = null; }
      if (reason) emit(socket, { type: reason });
    };
    socket.on("message", async raw => {
      let message: TerminalMessage;
      try { message = JSON.parse(raw.toString()) as TerminalMessage; } catch { emit(socket, { type: "error", message: "Invalid terminal message" }); return; }
      if (message.type === "start") {
        if (session || closed) { emit(socket, { type: "error", message: "Terminal session already started" }); return; }
        try {
          session = await startInteractiveProgram(message.language, message.files, message.timeoutMs ?? 10_000);
          session.child.stdout.on("data", data => emit(socket, { type: "stdout", data: data.toString() }));
          session.child.stderr.on("data", data => emit(socket, { type: "stderr", data: data.toString() }));
          session.child.once("error", error => emit(socket, { type: "error", message: error.message }));
          session.child.once("close", code => { if (timer) clearTimeout(timer); emit(socket, { type: "exit", code }); void session?.cleanup(); session = null; });
          timer = setTimeout(() => void stop("timeout"), message.timeoutMs ?? 10_000);
          emit(socket, { type: "started" });
        } catch (error) { emit(socket, { type: "compile_error", message: error instanceof Error ? error.message : "Compilation failed" }); }
        return;
      }
      if (message.type === "input") { if (session?.child.stdin.writable) session.child.stdin.write(message.data); return; }
      if (message.type === "terminate") { await stop("terminated"); return; }
    });
    socket.on("close", () => { closed = true; void stop(); });
  });
  return wss;
}
