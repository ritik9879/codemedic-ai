import { describe, expect, it } from "vitest";
import { requestGroqModels } from "./groqRequest";

const GROQ_MODELS_ENDPOINT = "https://api.groq.com/openai/v1/models";
const GROQ_REQUEST_TIMEOUT_MS = 15000;

describe("Groq credentials", () => {
  it("authenticates against the Groq models endpoint", async () => {
    const key = process.env.GROQ_API_KEY;
    expect(key, "GROQ_API_KEY must be configured for Phase 4").toBeTruthy();
    const result = await requestGroqModels(GROQ_MODELS_ENDPOINT, key!, GROQ_REQUEST_TIMEOUT_MS, event => {
      if (event.type === "started") console.log("GROQ_REQUEST_STARTED=true");
      if (event.type === "completed") console.log(`GROQ_REQUEST_COMPLETED=true ELAPSED_MS=${event.elapsedMs} HTTP_STATUS=${event.status}`);
      if (event.type === "timed_out") console.log(`GROQ_REQUEST_TIMED_OUT=true ELAPSED_MS=${event.elapsedMs}`);
    });
    expect(result.outcome, `Groq request timed out after ${result.elapsedMs}ms`).toBe("completed");
    expect(result.status).toBe(200);
    const body = result.body as { data?: Array<{ id?: string }> };
    expect(Array.isArray(body.data)).toBe(true);
  }, GROQ_REQUEST_TIMEOUT_MS + 1000);
});
