import { createTwoFilesPatch } from "diff";
import type { RuntimeLanguage, SourceFile } from "../execution/runner";

export const SUPPORTED_REPAIR_MODELS = [
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "deepseek-chat",
  "qwen/qwen3.6-27b",
] as const;

export type RepairModel = (typeof SUPPORTED_REPAIR_MODELS)[number];
export type RepairInvokeRequest = {
  model: RepairModel;
  messages: Array<{ role: "system" | "user"; content: string }>;
  responseFormat: unknown;
};
export type RepairInvoke = (request: RepairInvokeRequest) => Promise<unknown>;
export type RepairResilienceOptions = {
  invoke?: RepairInvoke;
  fallbackModels?: readonly RepairModel[];
  maxAttemptsPerModel?: number;
  timeoutMs?: number;
  retryDelayMs?: number;
};
export type RepairInput = {
  language: RuntimeLanguage;
  files: SourceFile[];
  error: string;
  model: RepairModel;
};
export type RepairOutput = {
  model: RepairModel;
  repairedFiles: SourceFile[];
  explanation: string;
  diff: string;
};

const repairSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    repairedFiles: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { path: { type: "string" }, content: { type: "string" } },
        required: ["path", "content"],
      },
    },
    explanation: { type: "string" },
  },
  required: ["repairedFiles", "explanation"],
} as const;

function readModelJson(response: unknown) {
  const content = (response as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.find(part => typeof part === "object" && part !== null && "text" in part)?.text : undefined;
  if (typeof text !== "string" || !text.trim()) throw new Error("Repair model returned no structured content");
  const normalized = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  return JSON.parse(normalized) as { repairedFiles?: SourceFile[]; explanation?: string };
}

function assertSupportedModel(model: string): asserts model is RepairModel {
  if (!(SUPPORTED_REPAIR_MODELS as readonly string[]).includes(model)) throw new Error(`Unsupported repair model: ${model}`);
}

function assertCandidate(input: { files: SourceFile[] }, candidate: { repairedFiles?: SourceFile[]; explanation?: string }): asserts candidate is { repairedFiles: SourceFile[]; explanation: string } {
  if (!Array.isArray(candidate.repairedFiles) || typeof candidate.explanation !== "string" || !candidate.explanation.trim()) throw new Error("Repair response did not match the required repair schema");
  const originalPaths = new Set(input.files.map(file => file.path));
  for (const file of candidate.repairedFiles) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") throw new Error("Repair response contained an invalid file");
    if (!originalPaths.has(file.path)) throw new Error(`Repair introduced unexpected file: ${file.path}`);
  }
}

export function createRepairDiff(originalFiles: SourceFile[], repairedFiles: SourceFile[]) {
  const repairedByPath = new Map(repairedFiles.map(file => [file.path, file.content]));
  return originalFiles.map(original => createTwoFilesPatch(`original/${original.path}`, `repaired/${original.path}`, original.content, repairedByPath.get(original.path) ?? original.content)).join("\n");
}

export async function invokeRepairModel(request: RepairInvokeRequest): Promise<unknown> {
  return invokeLLM({
    model: request.model,
    messages: request.messages,
    response_format: request.responseFormat as Parameters<typeof invokeLLM>[0]["response_format"],
    max_tokens: 4_000,
  });
}

const DEFAULT_FALLBACK_MODELS: readonly RepairModel[] = [
  "openai/gpt-oss-20b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "deepseek-chat",
  "qwen/qwen3.6-27b",
];

const withTimeout = <T>(promise: Promise<T>, timeoutMs: number, model: string) => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Repair model ${model} timed out after ${timeoutMs}ms`)), timeoutMs);
  promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
});

const wait = (ms: number) => ms > 0 ? new Promise<void>(resolve => setTimeout(resolve, ms)) : Promise.resolve();

export async function repairCodeWithFallback(input: RepairInput, options: RepairResilienceOptions = {}): Promise<RepairOutput> {
  assertSupportedModel(input.model);
  const fallbackModels = options.fallbackModels ?? DEFAULT_FALLBACK_MODELS;
  const models = [input.model, ...fallbackModels.filter(model => model !== input.model)];
  const failures: string[] = [];
  for (const model of models) {
    for (let attempt = 1; attempt <= Math.max(1, options.maxAttemptsPerModel ?? 2); attempt += 1) {
      try {
        const result = await repairCode({ ...input, model, invoke: options.invoke ?? invokeRepairModel, timeoutMs: options.timeoutMs, retryDelayMs: options.retryDelayMs, maxAttempts: 1 });
        return result;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push(`${model} attempt ${attempt}: ${message}`);
        if (attempt < Math.max(1, options.maxAttemptsPerModel ?? 2)) await wait(options.retryDelayMs ?? Math.min(250 * 2 ** (attempt - 1), 2_000));
      }
    }
  }
  throw new Error(`All repair models failed: ${failures.join(" | ")}`);
}

export async function repairCode(input: RepairInput & { invoke?: RepairInvoke; timeoutMs?: number; retryDelayMs?: number; maxAttempts?: number }): Promise<RepairOutput> {
  assertSupportedModel(input.model);
  const request: RepairInvokeRequest = {
    model: input.model,
    messages: [
      { role: "system", content: `You are a code repair engine. You may only propose a repaired version of the supplied code and explain the repair. Do not compile, execute, validate, test, score, classify, or decide whether the code should be accepted. Do not return security findings, verdicts, or claims that the code is safe or verified. Return only valid JSON matching this shape: {"repairedFiles":[{"path":"string","content":"string"}],"explanation":"string"}.` },
      { role: "user", content: JSON.stringify({ language: input.language, files: input.files, error: input.error }) },
    ],
    responseFormat: repairSchema,
  };
  const selectedInvoke = input.invoke ?? invokeRepairModel;
  const attempts = Math.max(1, input.maxAttempts ?? 1);
  let response: unknown;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      response = await withTimeout(selectedInvoke(request), input.timeoutMs ?? 20_000, input.model);
      break;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(input.retryDelayMs ?? Math.min(250 * 2 ** (attempt - 1), 2_000));
    }
  }
  if (response === undefined) throw (lastError instanceof Error ? lastError : new Error("Repair model request failed"));
  const candidate = readModelJson(response);
  assertCandidate(input, candidate);
  return { model: input.model, repairedFiles: candidate.repairedFiles, explanation: candidate.explanation, diff: createRepairDiff(input.files, candidate.repairedFiles) };
}

import { invokeLLM } from "../_core/llm";
import { runProgram } from "../execution/runner";
import { analyzeSecurity } from "../security/analyzer";
import { calculateRisk } from "../risk/score";
import { validateCandidate } from "../validation/pipeline";

export type LegacyRepairOutput = {
  repairedFiles: SourceFile[];
  explanation: string;
  diff: string;
  validation: Awaited<ReturnType<typeof validateCandidate>>;
  security: ReturnType<typeof analyzeSecurity>;
  score: number;
  verdict: "PASS" | "REVIEW" | "REJECT";
  recommendations: string[];
  originalExecution: Awaited<ReturnType<typeof runProgram>>;
};

export async function repairAndValidate(input: { language: RuntimeLanguage; files: SourceFile[]; error: string; stdin: string; model?: string }): Promise<LegacyRepairOutput> {
  const originalExecution = await runProgram(input.language, input.files, input.stdin);
  const response = await invokeLLM({
    model: input.model,
    messages: [
      { role: "system", content: "You are a code repair engine. Modify code only. Return only the requested JSON candidate and explanation. Never claim that the code is validated, secure, or safe; an independent server pipeline performs those checks." },
      { role: "user", content: JSON.stringify({ language: input.language, files: input.files, error: input.error, observedExecution: originalExecution }) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "code_repair", strict: true, schema: repairSchema } },
  });
  const candidate = readModelJson(response) as { repairedFiles: SourceFile[]; explanation: string };
  assertCandidate(input, candidate);
  const diff = createRepairDiff(input.files, candidate.repairedFiles);
  const validation = await validateCandidate(input.language, candidate.repairedFiles, input.stdin);
  const security = analyzeSecurity(candidate.repairedFiles);
  const decision = calculateRisk(validation, security);
  return { repairedFiles: candidate.repairedFiles, explanation: candidate.explanation, diff, validation, security, score: decision.score, verdict: decision.verdict, recommendations: decision.recommendations, originalExecution };
}
