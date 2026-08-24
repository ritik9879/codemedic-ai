import { CompilerManager } from "./compilerManager";
import { ExecutionEventBus } from "./executionEventBus";
import { ExecutionSessionManager, type ExecutionLanguage, type ExecutionSession } from "./executionSessionManager";
import { RuntimeManager } from "./runtimeManager";
import { BoundedOutputBuffer } from "./backpressure";
import type { CompilerFile } from "./compiler";

export interface KernelStartRequest {
  sessionId?: string;
  workspaceId: string;
  projectId: number;
  language: ExecutionLanguage;
  files: CompilerFile[];
  timeoutMs?: number;
}

export interface KernelHandle {
  session: ExecutionSession;
  input: (data: string) => void;
  eof: () => void;
  stop: () => Promise<void>;
  wait: () => Promise<number | null>;
  resize: (cols: number, rows: number) => void;
  disconnect: () => Promise<void>;
  unsubscribe: () => void;
}

const MAX_INPUT_BYTES = 64_000;
const MAX_OUTPUT_BYTES = 120_000;

export class ExecutionKernel {
  readonly sessions = new ExecutionSessionManager();
  readonly events = new ExecutionEventBus({ maxBufferedBytes: MAX_OUTPUT_BYTES });
  private readonly compiler = new CompilerManager();
  private readonly runtime = new RuntimeManager();
  private readonly inFlight = new Set<string>();

  async start(request: KernelStartRequest, onEvent: (event: ReturnType<ExecutionEventBus["publish"]>) => void): Promise<KernelHandle> {
    const session = this.sessions.create({ sessionId: request.sessionId, workspaceId: request.workspaceId, projectId: request.projectId, language: request.language });
    if (this.inFlight.has(session.sessionId)) throw new Error("SESSION_CONFLICT");
    this.inFlight.add(session.sessionId);
    const started = this.sessions.start(session.sessionId);
    if (!started.ok) { this.inFlight.delete(session.sessionId); throw new Error(started.error); }
    const unsubscribe = this.events.subscribe(session.sessionId, onEvent);
    const compiled = await this.compiler.compile(request.language, request.files);
    if (!compiled.ok) {
      this.sessions.transition(session.sessionId, "FAILED", { exitCode: compiled.exitCode, terminationReason: "COMPILE_ERROR" });
      this.events.publish({ sessionId: session.sessionId, type: "error", code: "COMPILE_ERROR", message: `${compiled.message}\n${compiled.stderr}`.trim() });
      this.inFlight.delete(session.sessionId);
      return this.failedHandle(session.sessionId, unsubscribe);
    }
    const runtime = this.runtime.launch(compiled.plan);
    let stdinReady = false;
    let stdinEnded = false;
    const pendingInput: string[] = [];
    const flushInput = (): void => {
      if (!stdinReady) return;
      while (pendingInput.length > 0) runtime.process.child.stdin.write(pendingInput.shift() as string);
      if (stdinEnded) runtime.process.child.stdin.end();
    };
    runtime.process.child.once("spawn", () => { stdinReady = true; flushInput(); });
    this.sessions.transition(session.sessionId, "RUNNING", { pid: runtime.process.pid });
    this.events.publish({ sessionId: session.sessionId, type: "state", state: "RUNNING" });
    const outputBuffer = new BoundedOutputBuffer(MAX_OUTPUT_BYTES);
    let totalOutputBytes = 0;
    const stream = (streamName: "stdout" | "stderr", data: Buffer): void => {
      const text = data.toString();
      const incomingBytes = Buffer.byteLength(text, "utf8");
      if (totalOutputBytes + incomingBytes > MAX_OUTPUT_BYTES) {
        void runtime.process.terminate("PROCESS_ERROR");
        this.events.publish({ sessionId: session.sessionId, type: "error", code: "RESOURCE_LIMIT", message: `Output limit exceeded; dropped ${totalOutputBytes + incomingBytes - MAX_OUTPUT_BYTES} bytes` });
        return;
      }
      totalOutputBytes += incomingBytes;
      const result = outputBuffer.push(text);
      if (!result.accepted) {
        void runtime.process.terminate("PROCESS_ERROR");
        this.events.publish({ sessionId: session.sessionId, type: "error", code: "RESOURCE_LIMIT", message: `Output limit exceeded; dropped ${result.droppedBytes} bytes` });
        return;
      }
      const bounded = outputBuffer.read();
      this.events.publish({ sessionId: session.sessionId, type: "output", stream: streamName, data: bounded });
    };
    runtime.process.child.stdout.on("data", data => stream("stdout", data as Buffer));
    runtime.process.child.stderr.on("data", data => stream("stderr", data as Buffer));
    const timeoutMs = Math.max(100, Math.min(request.timeoutMs ?? 30_000, 120_000));
    const timer = setTimeout(() => { void runtime.process.terminate("TIMEOUT"); this.sessions.transition(session.sessionId, "TIMED_OUT", { terminationReason: "TIMEOUT" }); this.events.publish({ sessionId: session.sessionId, type: "error", code: "TIMEOUT", message: "Execution timed out" }); }, timeoutMs);
    const wait = async (): Promise<number | null> => {
      const exitCode = await runtime.process.wait();
      clearTimeout(timer);
      if (this.sessions.get(session.sessionId)?.status !== "TIMED_OUT") this.sessions.transition(session.sessionId, "EXITED", { exitCode, terminationReason: "NORMAL_EXIT" });
      this.events.publish({ sessionId: session.sessionId, type: "exit", exitCode, terminationReason: this.sessions.get(session.sessionId)?.terminationReason ?? "NORMAL_EXIT" });
      this.inFlight.delete(session.sessionId);
      await compiled.plan.cleanup();
      return exitCode;
    };
    return {
      session: this.sessions.get(session.sessionId) as ExecutionSession,
      input: data => { if (Buffer.byteLength(data, "utf8") <= MAX_INPUT_BYTES) { pendingInput.push(data); flushInput(); } },
      eof: () => { stdinEnded = true; flushInput(); },
      stop: async () => { this.sessions.transition(session.sessionId, "STOPPING", { terminationReason: "MANUAL_STOP" }); await runtime.process.terminate("MANUAL_STOP"); },
      resize: (cols, rows) => { if (Number.isInteger(cols) && Number.isInteger(rows) && cols > 0 && rows > 0 && cols <= 500 && rows <= 500) { runtime.process.child.kill("SIGWINCH"); } },
      disconnect: async () => { this.sessions.transition(session.sessionId, "STOPPING", { terminationReason: "DISCONNECT" }); await runtime.process.terminate("DISCONNECT"); },
      wait,
      unsubscribe,
    };
  }

  private failedHandle(sessionId: string, unsubscribe: () => void): KernelHandle {
    const session = this.sessions.get(sessionId) as ExecutionSession;
    return { session, input: () => undefined, eof: () => undefined, stop: async () => undefined, resize: () => undefined, disconnect: async () => undefined, wait: async () => session.exitCode ?? null, unsubscribe };
  }
}
