import { describe, expect, it } from "vitest";
import { parseProblems } from "../client/src/lib/problemParser";

describe("Phase 2 problem parser contracts", () => {
  it("parses recognized Python and C compiler locations", () => {
    expect(parseProblems("python", "Traceback\n  File \"main.py\", line 4, in <module>\nNameError: missing")).toEqual([
      { severity: "error", file: "main.py", line: 4, column: 1, message: "NameError: missing", source: "runtime", locationKnown: true },
    ]);
    expect(parseProblems("c", "main.c:7:12: error: use of undeclared identifier 'x'")).toEqual([
      { severity: "error", file: "main.c", line: 7, column: 12, message: "use of undeclared identifier 'x'", source: "compiler", locationKnown: true },
    ]);
  });

  it("preserves unrecognized output without inventing a location", () => {
    expect(parseProblems("cpp", "fatal compiler service unavailable")).toEqual([
      { severity: "error", file: null, line: null, column: null, message: "fatal compiler service unavailable", source: "compiler", locationKnown: false },
    ]);
  });
});
