export const RESOURCE_LIMITS = {
  userRequestsPerMinute: 60,
  globalRequestsPerMinute: 600,
  llmRequestsPerHour: 40,
  llmEstimatedTokensPerHour: 120_000,
  llmTokensPerRequest: 8_000,
  workflowTimeoutMs: 120_000,
  workflowCpuMs: 90_000,
  networkBytesPerWorkflow: 2 * 1024 * 1024,
  networkRequestsPerWorkflow: 32,
  cpuMs: 30_000,
  memoryBytes: 512 * 1024 * 1024,
  nodeMemoryBytes: 1024 * 1024 * 1024,
  javaMemoryBytes: 1536 * 1024 * 1024,
  processCount: 128,
} as const;

export type RateSnapshot = { userRequests: number; globalRequests: number };
export type LlmSnapshot = { requests: number; estimatedTokens: number };
export type WorkflowSnapshot = { elapsedMs: number; cpuMs: number; networkBytes?: number; networkRequests?: number; llmTokens?: number };
export type ProcessSnapshot = { cpuMs: number; memoryBytes: number; processCount: number };
export type NetworkSnapshot = { bytesSent: number; bytesReceived: number; requests: number };

type UserWindow = { rateStartedAt: number; requests: number; llmStartedAt: number; llmRequests: number; llmTokens: number };
type GlobalWindow = { startedAt: number; requests: number };
const userWindows = new Map<number, UserWindow>();
const globalWindow: GlobalWindow = { startedAt: Date.now(), requests: 0 };
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export function admitUserRequest(userId: number) {
  const now = Date.now();
  const user = userWindows.get(userId) ?? { rateStartedAt: now, requests: 0, llmStartedAt: now, llmRequests: 0, llmTokens: 0 };
  userWindows.set(userId, user);
  if (now - user.rateStartedAt >= MINUTE_MS) { user.rateStartedAt = now; user.requests = 0; }
  if (now - globalWindow.startedAt >= MINUTE_MS) { globalWindow.startedAt = now; globalWindow.requests = 0; }
  assertRateLimit({ userRequests: user.requests, globalRequests: globalWindow.requests });
  user.requests += 1; globalWindow.requests += 1;
  return { allowed: true as const };
}

export function admitLlmRequest(userId: number, estimatedTokens: number) {
  assertRequestTokenBudget(estimatedTokens);
  const now = Date.now();
  const user = userWindows.get(userId) ?? { rateStartedAt: now, requests: 0, llmStartedAt: now, llmRequests: 0, llmTokens: 0 };
  userWindows.set(userId, user);
  if (now - user.llmStartedAt >= HOUR_MS) { user.llmStartedAt = now; user.llmRequests = 0; user.llmTokens = 0; }
  const tokens = Math.max(0, Math.ceil(estimatedTokens));
  assertLlmBudget({ requests: user.llmRequests, estimatedTokens: user.llmTokens + tokens });
  user.llmRequests += 1; user.llmTokens += tokens;
  return { allowed: true as const, reservedTokens: tokens };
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

export function assertRequestTokenBudget(estimatedTokens: number) {
  if (!Number.isFinite(estimatedTokens) || estimatedTokens < 0) throw new ResourceLimitError("Invalid LLM token estimate");
  if (estimatedTokens > RESOURCE_LIMITS.llmTokensPerRequest) throw new ResourceLimitError("LLM per-request token limit exceeded");
  return { allowed: true as const };
}

export function assertLlmBudget(snapshot: LlmSnapshot) {
  if (snapshot.requests >= RESOURCE_LIMITS.llmRequestsPerHour) throw new ResourceLimitError("LLM request quota exceeded");
  if (snapshot.estimatedTokens > RESOURCE_LIMITS.llmEstimatedTokensPerHour) throw new ResourceLimitError("LLM token budget exceeded");
  return { allowed: true as const };
}

export function createWorkflowBudget(): WorkflowSnapshot { return { elapsedMs: 0, cpuMs: 0, networkBytes: 0, networkRequests: 0, llmTokens: 0 }; }

export function assertNetworkBudget(snapshot: NetworkSnapshot) {
  if (snapshot.bytesSent < 0 || snapshot.bytesReceived < 0 || snapshot.requests < 0) throw new ResourceLimitError("Invalid network resource snapshot");
  if (snapshot.bytesSent + snapshot.bytesReceived > RESOURCE_LIMITS.networkBytesPerWorkflow) throw new ResourceLimitError("Network byte budget exceeded");
  if (snapshot.requests > RESOURCE_LIMITS.networkRequestsPerWorkflow) throw new ResourceLimitError("Network request budget exceeded");
  return { allowed: true as const };
}

export function assertWorkflowBudget(snapshot: WorkflowSnapshot) {
  if (snapshot.elapsedMs > RESOURCE_LIMITS.workflowTimeoutMs) throw new ResourceLimitError("Workflow time budget exceeded");
  if (snapshot.cpuMs > RESOURCE_LIMITS.workflowCpuMs) throw new ResourceLimitError("Workflow CPU budget exceeded");
  assertNetworkBudget({ bytesSent: snapshot.networkBytes ?? 0, bytesReceived: 0, requests: snapshot.networkRequests ?? 0 });
  if ((snapshot.llmTokens ?? 0) > RESOURCE_LIMITS.llmEstimatedTokensPerHour) throw new ResourceLimitError("Workflow LLM token budget exceeded");
  return { allowed: true as const };
}

export function assertProcessBudget(snapshot: ProcessSnapshot) {
  if (snapshot.cpuMs > RESOURCE_LIMITS.cpuMs) throw new ResourceLimitError("CPU budget exceeded");
  if (snapshot.memoryBytes > RESOURCE_LIMITS.memoryBytes) throw new ResourceLimitError("Memory budget exceeded");
  if (snapshot.processCount > RESOURCE_LIMITS.processCount) throw new ResourceLimitError("Process limit exceeded");
  return { allowed: true as const };
}
