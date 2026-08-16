import os from "node:os";
import process from "node:process";

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

export function collectProcessMetrics() {
  const memory = process.memoryUsage();
  const cpu = process.cpuUsage();
  return {
    pid: process.pid,
    uptimeSeconds: process.uptime(),
    cpu: { userMicros: cpu.user, systemMicros: cpu.system, loadAverage: os.loadavg() },
    memory: { rssBytes: memory.rss, heapUsedBytes: memory.heapUsed, heapTotalBytes: memory.heapTotal, externalBytes: memory.external },
    process: { platform: process.platform, nodeVersion: process.version, availableParallelism: os.availableParallelism() },
  };
}

export function createStructuredLog(level: LogLevel, event: string, context: Record<string, unknown> = {}) {
  return { timestamp: new Date().toISOString(), level, event, context };
}

export async function withRecovery<T>(work: () => Promise<T>, options: { attempts: number; delayMs: number; recover: () => Promise<void> | void }) {
  if (!Number.isInteger(options.attempts) || options.attempts < 1) throw new Error("Recovery attempts must be a positive integer");
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    try { return await work(); } catch (error) {
      lastError = error;
      if (attempt === options.attempts) break;
      await options.recover();
      await new Promise(resolve => setTimeout(resolve, Math.max(0, options.delayMs) * attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Recovery operation failed");
}

export async function withRetry<T>(work: () => Promise<T>, options: { attempts: number; delayMs: number }) {
  if (!Number.isInteger(options.attempts) || options.attempts < 1) throw new Error("Retry attempts must be a positive integer");
  let lastError: unknown;
  for (let attempt = 1; attempt <= options.attempts; attempt += 1) {
    try { return await work(); } catch (error) {
      lastError = error;
      if (attempt === options.attempts) break;
      await new Promise(resolve => setTimeout(resolve, Math.max(0, options.delayMs) * attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Retry operation failed");
}
