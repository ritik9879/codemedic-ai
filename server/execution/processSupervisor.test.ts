import { describe, expect, it } from "vitest";
import { ProcessSupervisor } from "./processSupervisor";

const exists = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

describe("ProcessSupervisor", () => {
  it("tracks a normal process and observes OS-level exit", async () => {
    const supervisor = new ProcessSupervisor();
    const child = supervisor.start(process.execPath, ["-e", "process.stdout.write('ok')"], process.cwd(), { PATH: process.env.PATH ?? "", HOME: process.cwd() });
    expect(child.pid).toBeGreaterThan(0);
    expect(await child.wait()).toBe(0);
    expect(await child.isGone()).toBe(true);
  });

  it("terminates a real process group and observes PID absence", async () => {
    const supervisor = new ProcessSupervisor();
    const child = supervisor.start(process.execPath, ["-e", "setInterval(() => {}, 1000)"], process.cwd(), { PATH: process.env.PATH ?? "", HOME: process.cwd() });
    expect(exists(child.pid)).toBe(true);
    await child.terminate("MANUAL_STOP");
    await child.wait();
    expect(await child.isGone()).toBe(true);
    expect(exists(child.pid)).toBe(false);
  }, 10_000);
});
