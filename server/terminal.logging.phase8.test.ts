import { describe, expect, it } from "vitest";
import { createTerminalLog } from "./operations/terminalLogging";

describe("Phase 8 terminal structured logging", () => {
  it("emits stable structured records for terminal lifecycle events", () => {
    const record = createTerminalLog("terminal.started", { sessionId: "session-1", language: "python" });
    expect(record).toMatchObject({ level: "INFO", event: "terminal.started", context: { sessionId: "session-1", language: "python" } });
    expect(record.timestamp).toMatch(/T/);
  });

  it("uses warning and error levels for non-success lifecycle events", () => {
    expect(createTerminalLog("terminal.timeout", {}, "WARN").level).toBe("WARN");
    expect(createTerminalLog("terminal.error", { message: "failed" }, "ERROR").context).toMatchObject({ message: "failed" });
  });
});
