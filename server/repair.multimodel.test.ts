import { describe, expect, it, vi } from "vitest";
import { repairCodeWithFallback, SUPPORTED_REPAIR_MODELS, type RepairInvokeRequest } from "./repair/orchestrator";

const files = [{ path: "main.py", content: "print(value)", language: "python" as const }];
const response = (content = "print('fixed')") => ({ choices: [{ message: { content: JSON.stringify({ repairedFiles: [{ path: "main.py", content }], explanation: "Defined the missing value before printing it." }) } }] });

function invokeFor(requests: RepairInvokeRequest[], implementation: (request: RepairInvokeRequest) => Promise<unknown>) {
  return async (request: RepairInvokeRequest) => { requests.push(request); return implementation(request); };
}

describe("multi-model repair resilience", () => {
  it("advertises the requested OpenAI, Llama, DeepSeek, and Qwen models", () => {
    expect(SUPPORTED_REPAIR_MODELS).toEqual(expect.arrayContaining([
      "openai/gpt-oss-20b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "deepseek-chat",
      "qwen/qwen3.6-27b",
    ]));
  });

  it("switches dynamically to the selected DeepSeek model", async () => {
    const requests: RepairInvokeRequest[] = [];
    const result = await repairCodeWithFallback({ language: "python", files, error: "NameError", model: "deepseek-chat" }, {
      invoke: invokeFor(requests, async () => response()), fallbackModels: [], timeoutMs: 100, retryDelayMs: 0,
    });
    expect(requests[0]?.model).toBe("deepseek-chat");
    expect(result.model).toBe("deepseek-chat");
  });

  it("retries a transient selected-model failure before succeeding", async () => {
    let attempts = 0;
    const invoke = vi.fn(async () => { attempts += 1; if (attempts === 1) throw new Error("temporary upstream failure"); return response(); });
    const result = await repairCodeWithFallback({ language: "python", files, error: "NameError", model: "qwen/qwen3.6-27b" }, { invoke, fallbackModels: [], maxAttemptsPerModel: 2, timeoutMs: 100, retryDelayMs: 0 });
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.model).toBe("qwen/qwen3.6-27b");
  });

  it("times out a hung model and falls back to the next model", async () => {
    const requests: RepairInvokeRequest[] = [];
    const invoke = invokeFor(requests, async request => request.model === "openai/gpt-oss-20b" ? new Promise(() => {}) : response());
    const result = await repairCodeWithFallback({ language: "python", files, error: "NameError", model: "openai/gpt-oss-20b" }, { invoke, fallbackModels: ["llama-3.1-8b-instant"], maxAttemptsPerModel: 1, timeoutMs: 20, retryDelayMs: 0 });
    expect(requests.map(request => request.model)).toEqual(["openai/gpt-oss-20b", "llama-3.1-8b-instant"]);
    expect(result.model).toBe("llama-3.1-8b-instant");
  });

  it("reports all provider failures when no fallback succeeds", async () => {
    const invoke = vi.fn(async () => { throw new Error("provider unavailable"); });
    await expect(repairCodeWithFallback({ language: "python", files, error: "NameError", model: "llama-3.3-70b-versatile" }, { invoke, fallbackModels: ["deepseek-chat"], maxAttemptsPerModel: 1, timeoutMs: 50, retryDelayMs: 0 })).rejects.toThrow(/all repair models failed/i);
  });
});
