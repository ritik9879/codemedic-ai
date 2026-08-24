import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const script = "scripts/test-file.mjs";

describe("targeted test runner invocation", () => {
  it("passes one explicit server test file directly to Vitest", () => {
    const output = execFileSync(process.execPath, [script, "--dry-run", "server/groq.credentials.test.ts", "--pool=forks", "--maxWorkers=1"], { encoding: "utf8" }).trim();
    expect(JSON.parse(output)).toEqual(["exec", "vitest", "run", "server/groq.credentials.test.ts", "--pool=forks", "--maxWorkers=1"]);
  });

  it("rejects targets outside the server test boundary", () => {
    expect(() => execFileSync(process.execPath, [script, "--dry-run", "client/src/App.tsx"], { encoding: "utf8", stdio: "pipe" })).toThrow();
  });
});
