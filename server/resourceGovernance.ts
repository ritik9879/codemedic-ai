export const RESOURCE_LIMITS = {
  userRequestsPerMinute: 60,
  globalRequestsPerMinute: 600,
  llmRequestsPerHour: 40,
  llmEstimatedTokensPerHour: 120_000,
  workflowTimeoutMs: 120_000,
  workflowCpuMs: 90_000,
  cpuMs: 30_000,
  memoryBytes: 512 * 1024 * 1024,
  processCount: 8,
} as const;

export type RateSnapshot = { userRequests: number; globalRequests: number };
export type LlmSnapshot = { requests: number; estimatedTokens: number };
export type WorkflowSnapshot = { elapsedMs: number; cpuMs: number };
export type ProcessSnapshot = { cpuMs: number; memoryBytes: number; processCount: number };

type Window = { startedAt: number; requests: number; tokens: number };
const userWindows = new Map<number, Window>();
const globalWindow: Window = { startedAt: Date.now(), requests: 0, tokens: 0 };
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function rotate(window: Window, durationMs: number) { if (Date.now() - window.startedAt >= durationMs) { window.startedAt = Date.now(); window.requests = 0; window.tokens = 0; } }

export function admitUserRequest(userId: number) {
  const user = userWindows.get(userId) ?? { startedAt: Date.now(), requests: 0, tokens: 0 };
  userWindows.set(userId, user);
  rotate(user, MINUTE_MS); rotate(globalWindow, MINUTE_MS);
  assertRateLimit({ userRequests: user.requests, globalRequests: globalWindow.requests });
  user.requests += 1; globalWindow.requests += 1;
  return { allowed: true as const };
}

export function admitLlmRequest(userId: number, estimatedTokens: number) {
  const user = userWindows.get(userId) ?? { startedAt: Date.now(), requests: 0, tokens: 0 };
  userWindows.set(userId, user);
  rotate(user, HOUR_MS);
  assertLlmBudget({ requests: user.requests, estimatedTokens: user.tokens + Math.max(0, estimatedTokens) });
  user.requests += 1; user.tokens += Math.max(0, estimatedTokens);
  return { allowed: true as const };
}

export class ResourceLimitError extends Error {
  readonly code = "RESOURCE_LIMIT_EXCEEDED" as const;
  constructor(message: string) { super(message); this.name = "ResourceLimitError"; }
}

export function assertRateLimit(snapshot: RateSnapshot) {
  if (snapshot.userRequests >= RESOURCE_LIMITS.userRequestsPerMinute) throw new ResourceLimitError("User rate limit exceeded");
  if (snapshot.globalRequests >= RESOURCE_LIMITS.globalRequestsPerMinute) throw new ResourceLimitError("Global rate limit exceeded");
  return { allowed: true as const };
}

export function assertLlmBudget(snapshot: LlmSnapshot) {
  if (snapshot.requests >= RESOURCE_LIMITS.llmRequestsPerHour) throw new ResourceLimitError("LLM request quota exceeded");
  if (snapshot.estimatedTokens >= RESOURCE_LIMITS.llmEstimatedTokensPerHour) throw new ResourceLimitError("LLM token budget exceeded");
  return { allowed: true as const };
}

export function assertWorkflowBudget(snapshot: WorkflowSnapshot) {
  if (snapshot.elapsedMs > RESOURCE_LIMITS.workflowTimeoutMs) throw new ResourceLimitError("Workflow time budget exceeded");
  if (snapshot.cpuMs > RESOURCE_LIMITS.workflowCpuMs) throw new ResourceLimitError("Workflow CPU budget exceeded");
  return { allowed: true as const };
}

export function assertProcessBudget(snapshot: ProcessSnapshot) {
  if (snapshot.cpuMs > RESOURCE_LIMITS.cpuMs) throw new ResourceLimitError("CPU budget exceeded");
  if (snapshot.memoryBytes > RESOURCE_LIMITS.memoryBytes) throw new ResourceLimitError("Memory budget exceeded");
  if (snapshot.processCount > RESOURCE_LIMITS.processCount) throw new ResourceLimitError("Process limit exceeded");
  return { allowed: true as const };
}
