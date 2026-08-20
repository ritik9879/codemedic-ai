import { describe, expect, it } from "vitest";
import { CAPABILITY_CATEGORIES, LANGUAGE_CAPABILITIES } from "../shared/languageCapabilities";

describe("architecture-hardening language capabilities", () => {
  it("exposes independent execution and evidence dimensions", () => {
    expect(CAPABILITY_CATEGORIES).toEqual(expect.arrayContaining(["stdin", "testExecution", "differential", "imports"]));
    for (const language of Object.values(LANGUAGE_CAPABILITIES)) {
      for (const category of CAPABILITY_CATEGORIES) expect(language.capabilities[category]).toBeDefined();
    }
  });

  it("reports Python standard-library import support explicitly", () => {
    expect(LANGUAGE_CAPABILITIES.python.capabilities.imports.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.python.capabilities.imports.detail).toContain("math");
  });
});
