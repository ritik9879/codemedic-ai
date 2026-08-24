import { randomUUID } from "node:crypto";

export const EXECUTION_STATES = [
  "IDLE",
  "STARTING",
  "RUNNING",
  "WAITING_FOR_INPUT",
  "STOPPING",
  "EXITED",
  "FAILED",
  "TIMED_OUT",
  "CANCELLED",
] as const;

export type ExecutionState = (typeof EXECUTION_STATES)[number];
export type ExecutionLanguage = "python" | "c" | "cpp" | "javascript" | "typescript" | "java";
export type TerminationReason = "NORMAL_EXIT" | "INTERRUPT" | "TIMEOUT" | "MANUAL_STOP" | "DISCONNECT" | "COMPILE_ERROR" | "PTY_ERROR" | "PROCESS_ERROR" | "CANCELLED";

export interface ExecutionSessionInput {
  sessionId?: string;
  workspaceId: string;
  projectId: number;
  language: ExecutionLanguage;
}

export interface ExecutionSession extends ExecutionSessionInput {
  sessionId: string;
  status: ExecutionState;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  pid?: number;
  exitCode?: number | null;
  terminationReason?: TerminationReason;
}

export type SessionTransitionResult =
  | { ok: true; session: ExecutionSession }
  | { ok: false; error: "INVALID_STATE_TRANSITION" | "SESSION_NOT_FOUND" };

export type SessionStartResult =
  | { ok: true; session: ExecutionSession }
  | { ok: false; error: "SESSION_CONFLICT" | "SESSION_NOT_FOUND" };

const transitions: Record<ExecutionState, readonly ExecutionState[]> = {
  IDLE: ["STARTING", "CANCELLED"],
  STARTING: ["RUNNING", "WAITING_FOR_INPUT", "STOPPING", "FAILED", "TIMED_OUT", "CANCELLED"],
  RUNNING: ["WAITING_FOR_INPUT", "STOPPING", "EXITED", "FAILED", "TIMED_OUT", "CANCELLED"],
  WAITING_FOR_INPUT: ["RUNNING", "STOPPING", "EXITED", "FAILED", "TIMED_OUT", "CANCELLED"],
  STOPPING: ["EXITED", "FAILED", "TIMED_OUT", "CANCELLED"],
  EXITED: [],
  FAILED: [],
  TIMED_OUT: [],
  CANCELLED: [],
};

export class ExecutionSessionManager {
  private readonly sessions = new Map<string, ExecutionSession>();

  create(input: ExecutionSessionInput): ExecutionSession {
    const session: ExecutionSession = {
      ...input,
      sessionId: input.sessionId ?? randomUUID(),
      status: "IDLE",
      createdAt: Date.now(),
    };
    if (this.sessions.has(session.sessionId)) throw new Error("SESSION_CONFLICT");
    this.sessions.set(session.sessionId, session);
    return this.snapshot(session);
  }

  get(sessionId: string): ExecutionSession | undefined {
    const session = this.sessions.get(sessionId);
    return session ? this.snapshot(session) : undefined;
  }

  start(sessionId: string): SessionStartResult {
    const session = this.sessions.get(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (session.status !== "IDLE") return { ok: false, error: "SESSION_CONFLICT" };
    const result = this.transition(sessionId, "STARTING");
    if (!result.ok) return { ok: false, error: "SESSION_CONFLICT" };
    return { ok: true, session: result.session };
  }

  transition(sessionId: string, next: ExecutionState, metadata: Partial<Pick<ExecutionSession, "pid" | "exitCode" | "terminationReason">> = {}): SessionTransitionResult {
    const session = this.sessions.get(sessionId);
    if (!session) return { ok: false, error: "SESSION_NOT_FOUND" };
    if (!transitions[session.status].includes(next)) return { ok: false, error: "INVALID_STATE_TRANSITION" };
    const now = Date.now();
    session.status = next;
    if (next === "RUNNING" || next === "WAITING_FOR_INPUT") session.startedAt ??= now;
    if (["EXITED", "FAILED", "TIMED_OUT", "CANCELLED"].includes(next)) session.endedAt = now;
    Object.assign(session, metadata);
    return { ok: true, session: this.snapshot(session) };
  }

  list(): ExecutionSession[] {
    return Array.from(this.sessions.values(), session => this.snapshot(session));
  }

  remove(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  private snapshot(session: ExecutionSession): ExecutionSession {
    return { ...session };
  }
}
