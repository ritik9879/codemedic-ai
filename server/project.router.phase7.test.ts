import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";

describe("Phase 7 project router contract", () => {
  it("exposes the complete authenticated project workflow", () => {
    const procedures = (appRouter as any)._def.record.project;
    expect(Object.keys(procedures).sort()).toEqual([
      "compare",
      "create",
      "createVersion",
      "delete",
      "duplicate",
      "get",
      "history",
      "latestRecovery",
      "list",
      "recover",
      "rename",
      "restoreVersion",
      "save",
      "saveRecovery",
      "search",
    ]);
  });
});
