export const TERMINAL_LIFECYCLE_STATES = [
  "CONNECTING",
  "COMPILING",
  "STARTING",
  "READY",
  "RUNNING",
  "WAITING_FOR_INPUT",
  "STOPPING",
  "EXITED",
  "ERROR",
  "TIMEOUT",
] as const;

export type TerminalLifecycleState = (typeof TERMINAL_LIFECYCLE_STATES)[number];

export function isTerminalLifecycleState(value: unknown): value is TerminalLifecycleState {
  return typeof value === "string" && (TERMINAL_LIFECYCLE_STATES as readonly string[]).includes(value);
}

export function lifecycleStateForEvent(eventType: string): TerminalLifecycleState | null {
  if (eventType === "connected") return "CONNECTING";
  if (eventType === "compiling" || eventType === "starting") return "COMPILING";
  if (eventType === "started") return "STARTING";
  if (eventType === "ready") return "READY";
  if (eventType === "stdin_delivered") return "RUNNING";
  if (eventType === "timeout") return "TIMEOUT";
  if (eventType === "terminated") return "STOPPING";
  if (eventType === "exit") return "EXITED";
  if (eventType === "error" || eventType === "compile_error") return "ERROR";
  return null;
}
