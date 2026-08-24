export type GroqRequestEvent =
  | { type: "started"; elapsedMs: 0 }
  | { type: "completed"; elapsedMs: number; status: number }
  | { type: "timed_out"; elapsedMs: number };

export type GroqRequestResult = {
  outcome: "completed" | "timeout";
  status?: number;
  body?: unknown;
  elapsedMs: number;
};

export async function requestGroqModels(endpoint: string, apiKey: string, timeoutMs: number, onEvent?: (event: GroqRequestEvent) => void): Promise<GroqRequestResult> {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("Groq request timeout must be a positive integer");
  const controller = new AbortController();
  const startedAt = performance.now();
  onEvent?.({ type: "started", elapsedMs: 0 });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${apiKey}` }, signal: controller.signal });
    const body = await response.json() as unknown;
    const elapsedMs = Math.round(performance.now() - startedAt);
    onEvent?.({ type: "completed", elapsedMs, status: response.status });
    return { outcome: "completed", status: response.status, body, elapsedMs };
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    if (error instanceof DOMException && error.name === "AbortError") {
      onEvent?.({ type: "timed_out", elapsedMs });
      return { outcome: "timeout", elapsedMs };
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
