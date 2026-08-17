import { describe, expect, it } from "vitest";
import { normalizeTerminalInput } from "../client/src/lib/terminalClient";

describe("terminal input normalization", () => {
  it("converts Xterm carriage-return Enter into newline stdin", () => {
    expect(normalizeTerminalInput("Rithik\r")).toBe("Rithik\n");
  });

  it("does not duplicate existing CRLF newlines", () => {
    expect(normalizeTerminalInput("one\r\ntwo\n")).toBe("one\ntwo\n");
  });
});
