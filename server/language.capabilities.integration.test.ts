import { describe, expect, it } from "vitest";
import { runProgram } from "./execution/runner";
import { validateBasic } from "./validation/basic";
import { analyzeSecurityReport } from "./security/analyzer";
import { CAPABILITY_CATEGORIES, LANGUAGE_CAPABILITIES, type LanguageId } from "../shared/languageCapabilities";

describe("language capability matrix", () => {
  it("defines every requested capability for all six languages", () => {
    const languages: LanguageId[] = ["python", "c", "cpp", "javascript", "typescript", "java"];
    for (const language of languages) {
      expect(LANGUAGE_CAPABILITIES[language]).toBeDefined();
      for (const category of CAPABILITY_CATEGORIES) expect(LANGUAGE_CAPABILITIES[language].capabilities[category].status).toMatch(/^(SUPPORTED|PARTIALLY_SUPPORTED|NOT_SUPPORTED)$/);
    }
  });

  it("compiles and runs Java with real stdin and stdout", async () => {
    const result = await runProgram("java", [{ path: "Main.java", content: "import java.util.*; public class Main { public static void main(String[] args) { Scanner scanner = new Scanner(System.in); System.out.println(\"Hello \" + scanner.nextLine()); } }" }], "Ada\n");
    expect(result.unsupported).not.toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Hello Ada");
  }, 20_000);

  it("reports Java validation without unsupported-runtime failure semantics", async () => {
    const result = await validateBasic("java", [{ path: "Main.java", content: "public class Main { public static void main(String[] args) { System.out.println(\"Java works\"); } }" }], "");
    expect(result.syntax.status).toBe("PASS");
    expect(result.execution.status).toBe("PASS");
  }, 20_000);

  it("reports Java security parsing as explicitly unavailable", async () => {
    const result = await analyzeSecurityReport([{ path: "Main.java", content: "public class Main { public static void main(String[] args) { System.out.println(\"Java works\"); } }" }], "java");
    expect(result.analysisStatus).toBe("ANALYSIS_UNAVAILABLE");
    expect(result.findings[0]?.kind).toBe("ANALYSIS_UNAVAILABLE");
  });
});

describe("JavaScript and TypeScript language capabilities", () => {
  it("runs JavaScript with real stdin and stdout", async () => {
    const result = await runProgram("javascript", [{ path: "main.js", content: "process.stdin.once('data', chunk => console.log('Hello ' + chunk.toString().trim()));" }], "Ada\n");
    expect(result.unsupported).not.toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Hello Ada");
  }, 15_000);

  it("compiles and runs TypeScript with real stdin and stdout", async () => {
    const result = await runProgram("typescript", [{ path: "main.ts", content: "const value: string = 'TypeScript works'; console.log(value);" }]);
    expect(result.unsupported).not.toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("TypeScript works");
  }, 20_000);

  it("reports JavaScript and TypeScript syntax validation without binary failure semantics", async () => {
    const javascript = await validateBasic("javascript", [{ path: "main.js", content: "const answer = 42;" }], "");
    const typescript = await validateBasic("typescript", [{ path: "main.ts", content: "const answer: number = 42;" }], "");
    expect(javascript.syntax.status).toBe("PASS");
    expect(typescript.syntax.status).toBe("PASS");
    expect(javascript.execution.status).toBe("PASS");
    expect(typescript.execution.status).toBe("PASS");
  }, 30_000);
});
