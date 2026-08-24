import type { ExecutionErrorCode, ServerEvent } from "./protocol";
import type { ExecutionState } from "./executionSessionManager";

export type ExecutionEvent =
  | { sessionId: string; type: "state"; state: ExecutionState; sequence?: number; timestamp?: number }
  | { sessionId: string; type: "output"; stream: "stdout" | "stderr"; data: string; sequence?: number; timestamp?: number }
  | { sessionId: string; type: "error"; code: ExecutionErrorCode; message: string; sequence?: number; timestamp?: number }
  | { sessionId: string; type: "exit"; exitCode: number | null; terminationReason: string; sequence?: number; timestamp?: number };

type Subscriber = (event: ServerEvent) => void;

export class ExecutionEventBus {
  private readonly subscribers = new Map<string, Set<Subscriber>>();
  private readonly sequences = new Map<string, number>();
  private readonly bufferedBytes = new Map<string, number>();

  constructor(private readonly limits: { maxBufferedBytes: number }) {}

  subscribe(sessionId: string, subscriber: Subscriber): () => void {
    const listeners = this.subscribers.get(sessionId) ?? new Set<Subscriber>();
    listeners.add(subscriber);
    this.subscribers.set(sessionId, listeners);
    return () => {
      listeners.delete(subscriber);
      if (listeners.size === 0) this.subscribers.delete(sessionId);
    };
  }

  publish(event: ExecutionEvent): ServerEvent | undefined {
    const listeners = this.subscribers.get(event.sessionId);
    if (!listeners || listeners.size === 0) return undefined;
    const sequence = (this.sequences.get(event.sessionId) ?? 0) + 1;
    this.sequences.set(event.sessionId, sequence);
    const timestamp = event.timestamp ?? Date.now();
    const serverEvent = this.toServerEvent(event, sequence, timestamp);
    listeners.forEach(listener => listener(serverEvent));
    return serverEvent;
  }

  getSequence(sessionId: string): number {
    return this.sequences.get(sessionId) ?? 0;
  }

  reserveBuffer(sessionId: string, bytes: number): boolean {
    if (!Number.isInteger(bytes) || bytes < 0) return false;
    const current = this.bufferedBytes.get(sessionId) ?? 0;
    if (current + bytes > this.limits.maxBufferedBytes) return false;
    this.bufferedBytes.set(sessionId, current + bytes);
    return true;
  }

  releaseBuffer(sessionId: string, bytes: number): void {
    const current = this.bufferedBytes.get(sessionId) ?? 0;
    this.bufferedBytes.set(sessionId, Math.max(0, current - Math.max(0, bytes)));
  }

  dispose(sessionId: string): void {
    this.subscribers.delete(sessionId);
    this.sequences.delete(sessionId);
    this.bufferedBytes.delete(sessionId);
  }

  private toServerEvent(event: ExecutionEvent, sequence: number, timestamp: number): ServerEvent {
    switch (event.type) {
      case "state": return { type: "STATE", sessionId: event.sessionId, sequence, state: event.state, timestamp };
      case "output": return { type: "OUTPUT", sessionId: event.sessionId, sequence, stream: event.stream, data: event.data, timestamp };
      case "error": return { type: "ERROR", sessionId: event.sessionId, sequence, code: event.code, message: event.message, timestamp };
      case "exit": return { type: "EXIT", sessionId: event.sessionId, sequence, exitCode: event.exitCode, terminationReason: event.terminationReason, timestamp };
    }
  }
}
