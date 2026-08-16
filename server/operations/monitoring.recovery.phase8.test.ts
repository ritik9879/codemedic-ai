import { describe, expect, it, vi } from "vitest";
import { withRecovery } from "./monitoring";

describe("Phase 8 automatic recovery", () => {
  it("runs recovery between bounded attempts and returns the recovered result", async () => {
    let attempts = 0;
    const recover = vi.fn(async () => undefined);
    const result = await withRecovery(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("transient failure");
      return "healthy";
    }, { attempts: 2, delayMs: 0, recover });
    expect(result).toBe("healthy");
    expect(recover).toHaveBeenCalledOnce();
  });

  it("fails after the configured recovery budget", async () => {
    const recover = vi.fn(async () => undefined);
    await expect(withRecovery(async () => { throw new Error("persistent failure"); }, { attempts: 2, delayMs: 0, recover })).rejects.toThrow("persistent failure");
    expect(recover).toHaveBeenCalledOnce();
  });
});
