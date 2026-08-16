import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { registerOperationalRoutes } from "./operations/routes";

const servers: Array<ReturnType<express.Application["listen"]>> = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve())))); });

describe("Phase 8 operational endpoints", () => {
  it("serves application, component, and process health endpoints", async () => {
    const app = express();
    registerOperationalRoutes(app);
    const server = app.listen(0);
    servers.push(server);
    await new Promise<void>(resolve => server.once("listening", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Unable to bind health test server");
    for (const path of ["/health", "/compiler/health", "/terminal/health", "/llm/health", "/validation/health", "/security/health", "/metrics"]) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
      expect([200, 503]).toContain(response.status);
      expect((await response.json())).toBeTruthy();
    }
  });
});
