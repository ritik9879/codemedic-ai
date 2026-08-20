import { describe, expect, it } from "vitest";
import { normalizeTerminalInput } from "../client/src/lib/terminalClient";

describe("terminal input byte forwarding", () => {
  it("preserves Xterm carriage-return Enter bytes", () => {
    expect(normalizeTerminalInput("Rithik\r")).toBe("Rithik\r");
  });

  it("preserves CRLF newlines without rewriting them", () => {
    expect(normalizeTerminalInput("one\r\ntwo\n")).toBe("one\r\ntwo\n");
  });

  it("preserves control bytes and arrow-key escape sequences", () => {
    expect(normalizeTerminalInput("\u0003\u0004\u007f\u001b[A\t")).toBe("\u0003\u0004\u007f\u001b[A\t");
  });
});
