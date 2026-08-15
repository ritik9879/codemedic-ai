import { describe, expect, it } from "vitest";
import { createTwoFilesPatch } from "diff";
import { runProgram } from "./execution/runner";
import { assertOwnedSession, getOwnedSession, requireDatabase } from "./db";

describe("workspace boundaries", () => {
  it("fails closed for an unsupported runtime", async () => {
    const result = await runProgram("ruby" as never, [{ path: "main.rb", content: "puts 1" }]);
    expect(result.unsupported).toBe(true);
    expect(result.exitCode).toBeNull();
  });

  it("produces a non-empty diff for changed source", () => {
    const diff = createTwoFilesPatch("main.py", "main.py", "print('before')\n", "print('after')\n", "original", "repaired");
    expect(diff).toContain("-print('before')");
    expect(diff).toContain("+print('after')");
  });

  it("denies cross-user access through the ownership guard", () => {
    expect(assertOwnedSession({ userId: 7 }, 8)).toBe(false);
    expect(assertOwnedSession({ userId: 7 }, 7)).toBe(true);
  });

  it("raises an explicit persistence error when the database is unavailable", () => {
    expect(() => requireDatabase(undefined)).toThrow("Database is unavailable");
  });

  it("does not return a session when the persistence layer has no configured database", async () => {
    const session = await getOwnedSession(999999, 999999);
    expect(session).toBeUndefined();
  });
});


describe("IDE file path validation", () => {
  it("accepts normal source filenames and rejects traversal or malformed paths", async () => {
    const { isSafeFilePath } = await import("./routers");
    expect(isSafeFilePath("main.py")).toBe(true);
    expect(isSafeFilePath("src/index.ts")).toBe(true);
    expect(isSafeFilePath("../secrets.env")).toBe(false);
    expect(isSafeFilePath("bad\\name.py")).toBe(false);
  });
});
