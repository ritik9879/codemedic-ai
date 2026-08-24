import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";

describe("Phase 7 project router contract", () => {
  it("exposes the complete authenticated project workflow", () => {
    const procedures = (appRouter as any)._def.record.project;
    expect(Object.keys(procedures).sort()).toEqual([
      "compare",
      "create",
      "createFile",
      "createFolder",
      "createVersion",
      "delete",
      "deleteFile",
      "deleteFolder",
      "duplicate",
      "get",
      "history",
      "latestRecovery",
      "list",
      "listDirectory",
      "readFile",
      "recover",
      "rename",
      "renameFile",
      "renameFolder",
      "restoreVersion",
      "save",
      "saveRecovery",
      "search",
      "workspace",
      "writeFile",
    ]);
  });
});
