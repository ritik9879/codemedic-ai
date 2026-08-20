import { describe, expect, it } from "vitest";
import { lifecycleStateForEvent, TERMINAL_LIFECYCLE_STATES } from "../shared/terminalLifecycle";

describe("authoritative terminal lifecycle", () => {
  it("defines every required state", () => {
    expect(TERMINAL_LIFECYCLE_STATES).toEqual([
      "CONNECTING", "COMPILING", "STARTING", "READY", "RUNNING", "WAITING_FOR_INPUT", "STOPPING", "EXITED", "ERROR", "TIMEOUT",
    ]);
  });

  it("maps backend events to explicit lifecycle states", () => {
    expect(lifecycleStateForEvent("connected")).toBe("CONNECTING");
    expect(lifecycleStateForEvent("compiling")).toBe("COMPILING");
    expect(lifecycleStateForEvent("started")).toBe("STARTING");
    expect(lifecycleStateForEvent("ready")).toBe("READY");
    expect(lifecycleStateForEvent("stdin_delivered")).toBe("RUNNING");
    expect(lifecycleStateForEvent("timeout")).toBe("TIMEOUT");
    expect(lifecycleStateForEvent("terminated")).toBe("STOPPING");
    expect(lifecycleStateForEvent("error")).toBe("ERROR");
    expect(lifecycleStateForEvent("exit")).toBe("EXITED");
    expect(lifecycleStateForEvent("unknown")).toBeNull();
  });
});
