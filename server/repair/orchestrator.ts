import { createTwoFilesPatch } from "diff";
import { invokeLLM } from "../_core/llm";
import { runProgram, type RuntimeLanguage, type SourceFile } from "../execution/runner";
import { analyzeSecurity } from "../security/analyzer";
import { calculateRisk } from "../risk/score";
import { validateCandidate } from "../validation/pipeline";

export type RepairOutput = {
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

const repairSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    repairedFiles: { type: "array", items: { type: "object", additionalProperties: false, properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
    explanation: { type: "string" },
  },
  required: ["repairedFiles", "explanation"],
};

function readModelJson(response: any) {
  const content = response?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : content?.find((part: any) => part.type === "text")?.text;
  if (!text) throw new Error("Repair model returned no structured content");
  return JSON.parse(text);
}

export async function repairAndValidate(input: { language: RuntimeLanguage; files: SourceFile[]; error: string; stdin: string; model?: string }): Promise<RepairOutput> {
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
  if (!Array.isArray(candidate.repairedFiles) || !candidate.explanation) throw new Error("Repair candidate failed schema validation");
  const originalByPath = new Map(input.files.map(file => [file.path, file.content]));
  for (const file of candidate.repairedFiles) {
    if (!originalByPath.has(file.path)) throw new Error(`Repair introduced unexpected file: ${file.path}`);
  }
  const diff = candidate.repairedFiles.map(file => createTwoFilesPatch(file.path, file.path, originalByPath.get(file.path) ?? "", file.content, "original", "repaired")).join("\n");
  const validation = await validateCandidate(input.language, candidate.repairedFiles, input.stdin);
  const security = analyzeSecurity(candidate.repairedFiles);
  const decision = calculateRisk(validation, security);
  return { repairedFiles: candidate.repairedFiles, explanation: candidate.explanation, diff, validation, security, score: decision.score, verdict: decision.verdict, recommendations: decision.recommendations, originalExecution };
}
