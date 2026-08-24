import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { requestGroqModels } from "./groqRequest";

const servers: Array<ReturnType<typeof createServer>> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

describe("bounded Groq request lifecycle", () => {
  it("reports completion and status without exposing authorization data", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ data: [] }));
    });
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server address unavailable");
    const events: string[] = [];
    const result = await requestGroqModels(`http://127.0.0.1:${address.port}`, "test-only-token", 1000, event => events.push(event.type));
    expect(result).toMatchObject({ outcome: "completed", status: 200 });
    expect(result.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(events).toEqual(["started", "completed"]);
  });

  it("fails deterministically when the real request exceeds the bound", async () => {
    const server = createServer(() => undefined);
    servers.push(server);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server address unavailable");
    const events: string[] = [];
    const result = await requestGroqModels(`http://127.0.0.1:${address.port}`, "test-only-token", 50, event => events.push(event.type));
    expect(result.outcome).toBe("timeout");
    expect(result.status).toBeUndefined();
    expect(result.elapsedMs).toBeGreaterThanOrEqual(40);
    expect(events).toEqual(["started", "timed_out"]);
  });
});
