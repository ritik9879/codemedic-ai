import { describe, expect, it } from "vitest";
import { createValidationRunId } from "../db";

describe("immutable validation history contract", () => {
  it("generates unique backend-owned stable-format validation run IDs", () => {
    const ids = Array.from({ length: 100 }, () => createValidationRunId());
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach(id => expect(id).toMatch(/^VR-\d{4}-[A-Z0-9-]{8,96}$/));
  });

  it("does not expose update or delete persistence helpers", async () => {
    const dbModule = await import("../db");
    expect("updateValidationRun" in dbModule).toBe(false);
    expect("deleteValidationRun" in dbModule).toBe(false);
    expect(dbModule.persistValidationRun).toBeTypeOf("function");
    expect(dbModule.getOwnedValidationRun).toBeTypeOf("function");
    expect(dbModule.listOwnedValidationRuns).toBeTypeOf("function");
    expect(dbModule.getLatestOwnedValidationRun).toBeTypeOf("function");
  });
});
