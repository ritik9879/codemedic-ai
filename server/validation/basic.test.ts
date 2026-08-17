import { describe, expect, it } from "vitest";
import { validateBasic } from "./basic";

describe("basic validation engine", () => {
  it("uses ast.parse and captures Python execution streams and metadata", async () => {
    const result = await validateBasic("python", [{ path: "main.py", content: "name = input()\nprint('Hello', name)", language: "python" }], "Ada\n");
    expect(result.syntax.status).toBe("PASS");
    expect(result.execution.status).toBe("PASS");
    expect(result.execution.stdin).toBe("Ada\n");
    expect(result.execution.stdout).toContain("Hello Ada");
    expect(result.execution.stderr).toBe("");
    expect(result.execution.returnCode).toBe(0);
    expect(result.execution.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.logs.some(log => log.includes("ast.parse"))).toBe(true);
  });

  it("uses clang and clang++ syntax checking for C and C++", async () => {
    const c = await validateBasic("c", [{ path: "main.c", content: "#include <stdio.h>\nint main(void) { puts(\"ok\"); return 0; }", language: "c" }], "");
    const cpp = await validateBasic("cpp", [{ path: "main.cpp", content: "#include <iostream>\nint main() { std::cout << \"ok\"; return 0; }", language: "cpp" }], "");
    expect(c.syntax.status).toBe("PASS");
    expect(c.execution.status).toBe("PASS");
    expect(c.execution.stdout).toContain("ok");
    expect(cpp.syntax.status).toBe("PASS");
    expect(cpp.execution.status).toBe("PASS");
    expect(cpp.execution.stdout).toContain("ok");
    expect(c.logs.some(log => log.includes("clang"))).toBe(true);
    expect(cpp.logs.some(log => log.includes("clang++"))).toBe(true);
  });

  it("fails syntax deterministically and does not execute invalid code", async () => {
    const first = await validateBasic("python", [{ path: "main.py", content: "if True print('broken')", language: "python" }], "");
    const second = await validateBasic("python", [{ path: "main.py", content: "if True print('broken')", language: "python" }], "");
    expect(first.syntax.status).toBe("FAIL");
    expect(first.execution.status).toBe("FAIL");
    expect(first.execution.returnCode).toBeNull();
    expect(first.execution.stdout).toBe("");
    expect(first.execution.stderr).toContain("Syntax validation failed");
    expect(first.syntax.report).toBe(second.syntax.report);
    expect(first.execution.status).toBe(second.execution.status);
  });

  it("captures runtime stderr and non-zero return codes", async () => {
    const result = await validateBasic("python", [{ path: "main.py", content: "import sys\nsys.stderr.write('bad\\n')\nsys.exit(3)", language: "python" }], "");
    expect(result.syntax.status).toBe("PASS");
    expect(result.execution.status).toBe("FAIL");
    expect(result.execution.stderr).toContain("bad");
    expect(result.execution.returnCode).toBe(3);
    expect(result.logs.join("\n")).toContain("return code 3");
  });
});
