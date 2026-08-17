import { describe, expect, it } from "vitest";
import { runProgram } from "./execution/runner";
import { validateBasic } from "./validation/basic";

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
