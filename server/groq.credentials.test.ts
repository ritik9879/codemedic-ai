import { describe, expect, it } from "vitest";

describe("Groq credentials", () => {
  it("authenticates against the Groq models endpoint", async () => {
    const key = process.env.GROQ_API_KEY;
    expect(key, "GROQ_API_KEY must be configured for Phase 4").toBeTruthy();
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { data?: Array<{ id?: string }> };
    expect(Array.isArray(body.data)).toBe(true);
  }, 15000);
});
