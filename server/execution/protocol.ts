import type { ExecutionLanguage, ExecutionState } from "./executionSessionManager";

export const CLIENT_COMMANDS = ["START", "INPUT", "RESIZE", "INTERRUPT", "EOF", "STOP", "RESTART", "PING"] as const;
export type ClientCommand = (typeof CLIENT_COMMANDS)[number];
export const SERVER_EVENTS = ["STARTED", "OUTPUT", "ERROR", "STATE", "EXIT", "ACK", "PONG"] as const;
export type ServerEventName = (typeof SERVER_EVENTS)[number];
export const EXECUTION_ERRORS = ["INVALID_REQUEST", "SESSION_CONFLICT", "COMPILE_ERROR", "RUNTIME_ERROR", "TIMEOUT", "PTY_ERROR", "PROCESS_ERROR", "WEBSOCKET_ERROR", "RESOURCE_LIMIT", "CANCELLED"] as const;
export type ExecutionErrorCode = (typeof EXECUTION_ERRORS)[number];

export type ClientMessage =
  | { type: "START"; sessionId?: string; workspaceId: string; projectId: number; language: ExecutionLanguage; files: Array<{ path: string; content: string; language?: string }>; timeoutMs?: number }
  | { type: "INPUT"; data: string }
  | { type: "RESIZE"; cols: number; rows: number }
  | { type: "INTERRUPT" }
  | { type: "EOF" }
  | { type: "STOP" }
  | { type: "RESTART" }
  | { type: "PING" };

export type ServerEvent =
  | { type: "STARTED"; sessionId: string; pid?: number; language: ExecutionLanguage; sequence: number }
  | { type: "OUTPUT"; sessionId: string; sequence: number; stream: "stdout" | "stderr"; data: string; timestamp: number }
  | { type: "ERROR"; sessionId?: string; sequence: number; code: ExecutionErrorCode; message: string; timestamp: number }
  | { type: "STATE"; sessionId: string; sequence: number; state: ExecutionState; timestamp: number }
  | { type: "EXIT"; sessionId: string; sequence: number; exitCode: number | null; terminationReason: string; timestamp: number }
  | { type: "ACK"; sessionId?: string; sequence: number; command: Exclude<ClientCommand, "PING">; timestamp: number }
  | { type: "PONG"; sessionId?: string; sequence: number; timestamp: number };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isString = (value: unknown): value is string => typeof value === "string";
const isPositiveInteger = (value: unknown, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= max;
const isLanguage = (value: unknown): value is ExecutionLanguage => ["python", "c", "cpp", "javascript", "typescript", "java"].includes(value as ExecutionLanguage);

export function parseClientMessage(input: unknown): ClientMessage {
  if (!isRecord(input) || !isString(input.type) || !CLIENT_COMMANDS.includes(input.type as ClientCommand)) throw new Error("INVALID_REQUEST: unknown command");
  switch (input.type) {
    case "START":
      if (!isString(input.workspaceId) || !isPositiveInteger(input.projectId, Number.MAX_SAFE_INTEGER) || !isLanguage(input.language) || !Array.isArray(input.files)) throw new Error("INVALID_REQUEST: malformed START");
      return input as unknown as ClientMessage;
    case "INPUT":
      if (!isString(input.data) || Buffer.byteLength(input.data, "utf8") > 64_000) throw new Error("INVALID_REQUEST: invalid INPUT");
      return { type: "INPUT", data: input.data };
    case "RESIZE":
      if (!isPositiveInteger(input.cols, 500) || !isPositiveInteger(input.rows, 500)) throw new Error("INVALID_REQUEST: invalid RESIZE dimensions");
      return { type: "RESIZE", cols: input.cols, rows: input.rows };
    case "INTERRUPT": return { type: "INTERRUPT" };
    case "EOF": return { type: "EOF" };
    case "STOP": return { type: "STOP" };
    case "RESTART": return { type: "RESTART" };
    case "PING": return { type: "PING" };
  }
  throw new Error("INVALID_REQUEST: unsupported command");
}
