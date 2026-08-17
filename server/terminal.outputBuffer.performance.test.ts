import { describe, expect, it, vi } from "vitest";
import { createTerminalOutputBatcher } from "../client/src/lib/terminalOutputBuffer";

describe("terminal output batching", () => {
  it("coalesces sustained chunks into one scheduled UI flush", () => {
    const scheduled: Array<() => void> = [];
    const flush = vi.fn();
    const batcher = createTerminalOutputBatcher(flush, callback => { scheduled.push(callback); });
    for (let index = 0; index < 2000; index += 1) batcher.push(`LINE-${index}\n`);
    expect(flush).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(1);
    scheduled[0]();
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush.mock.calls[0][0]).toContain("LINE-0");
    expect(flush.mock.calls[0][0]).toContain("LINE-1999");
  });

  it("flushes pending output synchronously before a new run", () => {
    const scheduled: Array<() => void> = [];
    const flush = vi.fn();
    const batcher = createTerminalOutputBatcher(flush, callback => { scheduled.push(callback); });
    batcher.push("partial");
    batcher.flushNow();
    expect(flush).toHaveBeenCalledWith("partial");
    expect(scheduled).toHaveLength(1);
  });
});
