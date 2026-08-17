import { describe, expect, it } from "vitest";
import { isCurrentTerminalSocket } from "../client/src/lib/terminalClient";

describe("terminal connection lifecycle", () => {
  it("ignores close events from a previous socket after restart", () => {
    const previous = {} as WebSocket;
    const current = {} as WebSocket;
    expect(isCurrentTerminalSocket(current, previous)).toBe(false);
    expect(isCurrentTerminalSocket(current, current)).toBe(true);
  });
});
