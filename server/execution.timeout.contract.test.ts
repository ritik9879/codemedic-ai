import { describe, expect, it } from "vitest";
import { DEFAULT_INTERACTIVE_TIMEOUT_MS } from "./execution/runner";
import { DEFAULT_TERMINAL_TIMEOUT_MS, MAX_TERMINAL_TIMEOUT_MS } from "./execution/terminal";

describe("interactive execution timeout contract", () => {
  it("defaults to more than ten seconds across runner and WebSocket terminal", () => {
    expect(DEFAULT_INTERACTIVE_TIMEOUT_MS).toBeGreaterThan(10_000);
    expect(DEFAULT_TERMINAL_TIMEOUT_MS).toBeGreaterThan(10_000);
  });

  it("keeps the timeout bounded by the safety maximum", () => {
    expect(MAX_TERMINAL_TIMEOUT_MS).toBeLessThanOrEqual(120_000);
    expect(DEFAULT_TERMINAL_TIMEOUT_MS).toBeLessThanOrEqual(MAX_TERMINAL_TIMEOUT_MS);
  });
});
