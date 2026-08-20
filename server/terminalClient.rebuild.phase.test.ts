import { describe, expect, it, vi } from "vitest";
import { createTerminalInputQueue } from "../client/src/lib/terminalClient";

describe("rebuilt terminal client input queue", () => {
  it("queues raw keyboard data until ready and flushes normalized input in order", () => {
    const send = vi.fn();
    const queue = createTerminalInputQueue(send);
    queue.enqueue("Ritik\r");
    queue.enqueue("\n");
    expect(send).not.toHaveBeenCalled();
    queue.setReady();
    expect(send.mock.calls).toEqual([
      [{ type: "input", data: "Ritik\n" }],
      [{ type: "input", data: "\n" }],
    ]);
  });

  it("rejects input after terminal close", () => {
    const send = vi.fn();
    const queue = createTerminalInputQueue(send);
    queue.close();
    expect(queue.enqueue("x")).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
