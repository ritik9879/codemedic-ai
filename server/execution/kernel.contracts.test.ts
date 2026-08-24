import { describe, expect, it } from "vitest";
import {
  ExecutionSessionManager,
  type ExecutionSession,
} from "./executionSessionManager";
import {
  ExecutionEventBus,
  type ExecutionEvent,
} from "./executionEventBus";
import {
  parseClientMessage,
  type ClientMessage,
} from "./protocol";
import { BoundedOutputBuffer } from "./backpressure";

const sessionInput = {
  sessionId: "session-1",
  workspaceId: "workspace-1",
  projectId: 1,
  language: "python" as const,
};

describe("execution kernel contracts", () => {
  it("accepts only explicit state transitions and rejects invalid jumps", () => {
    const manager = new ExecutionSessionManager();
    const created = manager.create(sessionInput);
    expect(created.status).toBe("IDLE");
    expect(manager.transition(created.sessionId, "RUNNING").ok).toBe(false);
    expect(manager.transition(created.sessionId, "STARTING").ok).toBe(true);
    expect(manager.transition(created.sessionId, "RUNNING").ok).toBe(true);
    expect(manager.transition(created.sessionId, "EXITED", { exitCode: 0, terminationReason: "NORMAL_EXIT" }).ok).toBe(true);
    expect(manager.transition(created.sessionId, "WAITING_FOR_INPUT").ok).toBe(false);
  });

  it("returns a deterministic conflict for a second start", () => {
    const manager = new ExecutionSessionManager();
    const created = manager.create(sessionInput);
    expect(manager.transition(created.sessionId, "STARTING").ok).toBe(true);
    expect(manager.transition(created.sessionId, "RUNNING").ok).toBe(true);
    expect(manager.start(created.sessionId).ok).toBe(false);
    expect(manager.start(created.sessionId)).toEqual({ ok: false, error: "SESSION_CONFLICT" });
  });

  it("publishes monotonically sequenced events and rejects cross-session publication", () => {
    const bus = new ExecutionEventBus({ maxBufferedBytes: 1024 });
    const received: ExecutionEvent[] = [];
    bus.subscribe("session-1", event => received.push(event));
    bus.publish({ sessionId: "session-1", type: "state", state: "RUNNING" });
    bus.publish({ sessionId: "session-1", type: "output", stream: "stdout", data: "ok" });
    expect(received.map(event => event.sequence)).toEqual([1, 2]);
    expect(() => bus.publish({ sessionId: "session-2", type: "output", stream: "stdout", data: "no" })).not.toThrow();
    expect(received).toHaveLength(2);
  });

  it("validates protocol messages and rejects invalid resize dimensions", () => {
    expect(parseClientMessage({ type: "START", language: "python", workspaceId: "w", projectId: 1, files: [{ path: "main.py", content: "print(1)" }] })).toMatchObject({ type: "START" });
    expect(parseClientMessage({ type: "INPUT", data: "Ritik\n" })).toMatchObject({ type: "INPUT", data: "Ritik\n" });
    expect(parseClientMessage({ type: "RESIZE", cols: 80, rows: 24 })).toMatchObject({ type: "RESIZE", cols: 80, rows: 24 });
    expect(() => parseClientMessage({ type: "RESIZE", cols: 0, rows: 24 })).toThrow(/INVALID_REQUEST/);
    expect(() => parseClientMessage({ type: "UNKNOWN" })).toThrow(/INVALID_REQUEST/);
  });

  it("bounds output buffering and reports overflow rather than growing without limit", () => {
    const buffer = new BoundedOutputBuffer(8);
    expect(buffer.push("1234")).toEqual({ accepted: true, droppedBytes: 0 });
    expect(buffer.push("56789")).toEqual({ accepted: false, droppedBytes: 1 });
    expect(buffer.read()).toBe("12345678");
    expect(buffer.read()).toBe("");
  });
});

export type KernelTestSession = ExecutionSession;
export type KernelTestClientMessage = ClientMessage;
