import { describe, expect, it } from "vitest";
import { assertRateLimit, assertLlmBudget, assertWorkflowBudget, assertProcessBudget, assertNetworkBudget, assertRequestTokenBudget, createWorkflowBudget, RESOURCE_LIMITS } from "./resourceGovernance";

describe("resource governance", () => {
  it("rejects exhausted per-user and global request windows", () => {
    expect(() => assertRateLimit({ userRequests: RESOURCE_LIMITS.userRequestsPerMinute, globalRequests: 0 })).toThrowError(/user rate/i);
    expect(() => assertRateLimit({ userRequests: 0, globalRequests: RESOURCE_LIMITS.globalRequestsPerMinute })).toThrowError(/global rate/i);
  });
  it("rejects exhausted LLM request quotas", () => {
    expect(() => assertLlmBudget({ requests: RESOURCE_LIMITS.llmRequestsPerHour, estimatedTokens: 0 })).toThrowError(/LLM/i);
  });
  it("rejects workflow budget exhaustion", () => {
    expect(() => assertWorkflowBudget({ elapsedMs: RESOURCE_LIMITS.workflowTimeoutMs + 1, cpuMs: 0 })).toThrowError(/workflow/i);
  });
  it("rejects network budget violations", () => {
    expect(() => assertNetworkBudget({ bytesSent: RESOURCE_LIMITS.networkBytesPerWorkflow + 1, bytesReceived: 0, requests: 0 })).toThrowError(/network/i);
    expect(() => assertNetworkBudget({ bytesSent: 0, bytesReceived: RESOURCE_LIMITS.networkBytesPerWorkflow + 1, requests: 0 })).toThrowError(/network/i);
    expect(() => assertNetworkBudget({ bytesSent: 0, bytesReceived: 0, requests: RESOURCE_LIMITS.networkRequestsPerWorkflow + 1 })).toThrowError(/network/i);
  });
  it("rejects a single oversized LLM request", () => {
    expect(() => assertRequestTokenBudget(RESOURCE_LIMITS.llmTokensPerRequest + 1)).toThrowError(/token/i);
  });
  it("creates a deterministic workflow budget snapshot", () => {
    expect(createWorkflowBudget()).toEqual({ elapsedMs: 0, cpuMs: 0, networkBytes: 0, networkRequests: 0, llmTokens: 0 });
  });
  it("rejects CPU, memory, and process budget violations", () => {
    expect(() => assertProcessBudget({ cpuMs: RESOURCE_LIMITS.cpuMs + 1, memoryBytes: 0, processCount: 0 })).toThrowError(/CPU/i);
    expect(() => assertProcessBudget({ cpuMs: 0, memoryBytes: RESOURCE_LIMITS.memoryBytes + 1, processCount: 0 })).toThrowError(/memory/i);
    expect(() => assertProcessBudget({ cpuMs: 0, memoryBytes: 0, processCount: RESOURCE_LIMITS.processCount + 1 })).toThrowError(/process/i);
  });
});
