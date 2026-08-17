import { describe, expect, it } from "vitest";
import { createRepairDiff, repairCode, SUPPORTED_REPAIR_MODELS } from "./repair/orchestrator";

const brokenPython = "def average(numbers):\n    total = 0\n    for n in numbers:\n        total += n\n    return total / len(numbers)\n\nprint(average([]))";
const brokenSyntax = "def add(a,b)\n    return a+b";

const responseFor = (repaired: string, explanation: string) => ({
  choices: [{ message: { content: JSON.stringify({ repairedFiles: [{ path: "main.py", content: repaired }], explanation }) } }],
});

describe("Phase 4 repair-only engine", () => {
  it("exposes the requested multi-provider repair models", () => {
    expect(SUPPORTED_REPAIR_MODELS).toEqual([
      "openai/gpt-oss-20b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
      "deepseek-chat",
      "qwen/qwen3.6-27b",
    ]);
  });

  it("returns repaired code and explanation without validation, security, scoring, or verdict fields", async () => {
    const result = await repairCode({
      language: "python",
      files: [{ path: "main.py", content: brokenPython }],
      error: "ZeroDivisionError: division by zero",
      model: "openai/gpt-oss-20b",
      invoke: async () => responseFor("def average(numbers):\n    if not numbers:\n        return 0\n    return sum(numbers) / len(numbers)\n\nprint(average([]))", "The empty list caused division by zero. The repair adds an empty-input guard and explains why it resolves the failure."),
    });
    expect(result.repairedFiles[0]?.content).toContain("if not numbers");
    expect(result.explanation).toContain("division by zero");
    expect(result).not.toHaveProperty("validation");
    expect(result).not.toHaveProperty("security");
    expect(result).not.toHaveProperty("score");
    expect(result).not.toHaveProperty("verdict");
  });

  it("includes added, deleted, and modified line markers in the diff viewer contract", () => {
    const diff = createRepairDiff([{ path: "main.py", content: "return 0" }], [{ path: "main.py", content: "return sum(numbers) / len(numbers)" }]);
    expect(diff).toContain("--- original/main.py");
    expect(diff).toContain("+++ repaired/main.py");
    expect(diff).toMatch(/^[+-]/m);
  });

  it("supports the syntax-error repair input without asking the LLM to validate", async () => {
    const result = await repairCode({
      language: "python",
      files: [{ path: "main.py", content: brokenSyntax }],
      error: "SyntaxError: expected ':'",
      model: "llama-3.1-8b-instant",
      invoke: async request => {
        const userPrompt = request.messages.find(message => message.role === "user")?.content ?? "";
        expect(userPrompt).toContain("SyntaxError: expected ':'");
        expect(userPrompt).not.toMatch(/validate|validated|score|verdict|security/i);
        return responseFor("def add(a,b):\n    return a+b", "The function declaration was missing a colon. Adding it completes the Python syntax and allows the function to parse.");
      },
    });
    expect(result.repairedFiles[0]?.content).toMatch(/def add\(a\s*,\s*b\):/);
    expect(result.explanation).toContain("missing a colon");
  });
});

describe("Configured provider repair examples", () => {
  it("repairs the real division-by-zero example through the configured provider", async () => {
    const result = await repairCode({ language: "python", model: "openai/gpt-oss-20b", error: "ZeroDivisionError: division by zero", files: [{ path: "main.py", content: brokenPython }] });
    expect(result.repairedFiles[0]?.content).toBeTruthy();
    expect(result.explanation.length).toBeGreaterThan(20);
    expect(result.repairedFiles[0]?.content).toMatch(/if not|len\(|empty|zero/i);
    expect(result).not.toHaveProperty("validation");
    expect(result).not.toHaveProperty("verdict");
  }, 30000);

  it("repairs the real syntax-error example through the configured provider", async () => {
    const result = await repairCode({ language: "python", model: "llama-3.1-8b-instant", error: "SyntaxError: expected ':'", files: [{ path: "main.py", content: brokenSyntax }] });
    expect(result.repairedFiles[0]?.content).toMatch(/def add\(a\s*,\s*b\):/);
    expect(result.explanation.length).toBeGreaterThan(20);
    expect(result).not.toHaveProperty("validation");
    expect(result).not.toHaveProperty("verdict");
  }, 30000);
});
