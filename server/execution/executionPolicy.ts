import { spawn, type ChildProcess } from "node:child_process";
import { RESOURCE_LIMITS } from "../resourceGovernance";

export function sandboxEnvironment(cwd: string): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH ?? "", HOME: cwd, CODEMEDIC_NETWORK: "disabled" };
}

export function applySandboxProcessLimits(pid: number | undefined): void {
  if (!pid) return;
  const limiter = spawn("prlimit", [`--pid=${pid}`, `--cpu=${Math.ceil(RESOURCE_LIMITS.cpuMs / 1000)}`, `--as=${RESOURCE_LIMITS.memoryBytes}`, `--nproc=${RESOURCE_LIMITS.processCount}`], { stdio: "ignore" });
  limiter.unref();
}

export function sandboxLaunch(command: string, args: string[], limits: { cpuSeconds: number; memoryBytes: number; fileSizeBytes: number; processCount: number }): { command: string; args: string[] } {
  return { command: "unshare", args: ["--user", "--map-root-user", "--mount", "--pid", "--fork", "--mount-proc", "--net", "prlimit", `--cpu=${limits.cpuSeconds}`, `--as=${limits.memoryBytes}`, `--fsize=${limits.fileSizeBytes}`, `--nproc=${limits.processCount}`, "--", command, ...args] };
}

export function killSandboxProcessTree(child: ChildProcess): void {
  try {
    if (child.pid) process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}
