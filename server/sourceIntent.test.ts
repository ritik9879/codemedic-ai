import { describe, expect, it } from "vitest";
import { classifySourceIntent, shellCommandGuidance } from "../shared/sourceIntent";

describe("source intent classification", () => {
  it("recognizes pip installation commands as shell commands", () => {
    expect(classifySourceIntent("pip install pytest")).toBe("shell-command");
    expect(shellCommandGuidance("pip install pytest")).toContain("not Python source");
  });

  it("recognizes python -m pip commands as shell commands", () => {
    expect(classifySourceIntent("# package setup\npython -m pip install pytest")).toBe("shell-command");
  });

  it("preserves valid Python source classification", () => {
    const source = "name = input('Enter your name: ')\nprint('Hello', name)";
    expect(classifySourceIntent(source)).toBe("source");
    expect(shellCommandGuidance(source)).toBeNull();
  });

  it("does not classify Python code containing command-like strings as shell commands", () => {
    expect(classifySourceIntent("command = 'pip install pytest'\nprint(command)")).toBe("source");
  });
});
