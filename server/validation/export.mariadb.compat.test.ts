import { describe, expect, it } from "vitest";
import { decodeStoredJson } from "../db";

describe("validation persistence JSON compatibility", () => {
  it("decodes JSON strings returned by MySQL-compatible drivers", () => {
    const value = { categoryBreakdown: [{ category: "FUNCTIONAL", status: "PASS" }] };
    expect(decodeStoredJson(JSON.stringify(value))).toEqual(value);
  });

  it("preserves already-decoded JSON values", () => {
    const value = { score: 90 };
    expect(decodeStoredJson(value)).toBe(value);
  });

  it("fails closed for malformed JSON instead of returning a misleading object", () => {
    expect(() => decodeStoredJson("not-json")).toThrow(/stored JSON/);
  });
});
