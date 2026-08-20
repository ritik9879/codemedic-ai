import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { RESOURCE_LIMITS } from "../resourceGovernance";

export function sandboxEnvironment(cwd: string): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH ?? "", HOME: cwd, CODEMEDIC_NETWORK: "disabled" };
}

export function applySandboxProcessLimits(pid: number | undefined): void {
  if (!pid) return;
  const limiter = spawn("prlimit", [`--pid=${pid}`, `--cpu=${Math.ceil(RESOURCE_LIMITS.cpuMs / 1000)}`, `--as=${RESOURCE_LIMITS.memoryBytes}`, `--nproc=${RESOURCE_LIMITS.processCount}`], { stdio: "ignore" });
  limiter.unref();
}

export function killSandboxProcessTree(child: ChildProcessWithoutNullStreams): void {
  try {
    if (child.pid) process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}
