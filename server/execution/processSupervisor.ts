import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { RESOURCE_LIMITS } from "../resourceGovernance";

export type SupervisorTerminationReason = "NORMAL_EXIT" | "INTERRUPT" | "TIMEOUT" | "MANUAL_STOP" | "DISCONNECT" | "PROCESS_ERROR";
export interface SupervisedProcess { pid: number; child: ChildProcessWithoutNullStreams; terminate: (reason: SupervisorTerminationReason) => Promise<void>; wait: () => Promise<number | null>; isGone: () => Promise<boolean>; }

const killGroup = (pid: number, signal: NodeJS.Signals): void => {
  try { process.kill(-pid, signal); } catch { try { process.kill(pid, signal); } catch { /* process already exited */ } }
};

const processExists = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

export class ProcessSupervisor {
  start(command: string, args: string[], cwd: string, environment: Record<string, string>): SupervisedProcess {
    const child = spawn(command, args, {
      cwd,
      env: environment,
      stdio: ["pipe", "pipe", "pipe"],
      detached: true,
    });
    if (!child.pid) throw new Error("PROCESS_ERROR: process did not expose a PID");
    const pid = child.pid;
    const isNode = command.includes("node");
    const isJava = command.endsWith("/java") || command === "java";
    const memoryLimit = isNode ? RESOURCE_LIMITS.nodeMemoryBytes : isJava ? RESOURCE_LIMITS.javaMemoryBytes : RESOURCE_LIMITS.memoryBytes;
    const processLimit = isNode ? Math.max(RESOURCE_LIMITS.processCount, 512) : RESOURCE_LIMITS.processCount;
    child.once("spawn", () => {
      const limiter = spawn("prlimit", [`--pid=${pid}`, `--cpu=${Math.ceil(RESOURCE_LIMITS.cpuMs / 1000)}`, `--as=${memoryLimit}`, `--nproc=${processLimit}`], { stdio: "ignore" });
      limiter.unref();
    });
    let exitPromise: Promise<number | null> | undefined;
    let settled = false;
    let settledCode: number | null = null;
    child.once("close", code => { settled = true; settledCode = typeof code === "number" ? code : null; });
    const wait = (): Promise<number | null> => {
      if (settled) return Promise.resolve(settledCode);
      exitPromise ??= once(child, "close").then(([code]) => typeof code === "number" ? code : null);
      return exitPromise;
    };
    const terminate = async (reason: SupervisorTerminationReason): Promise<void> => {
      if (!processExists(pid)) return;
      killGroup(pid, reason === "INTERRUPT" ? "SIGINT" : "SIGTERM");
      await Promise.race([wait(), new Promise(resolve => setTimeout(resolve, 750))]);
      if (processExists(pid)) killGroup(pid, "SIGKILL");
      await Promise.race([wait(), new Promise(resolve => setTimeout(resolve, 750))]);
    };
    return { pid, child, terminate, wait, isGone: async () => !processExists(pid) };
  }
}
