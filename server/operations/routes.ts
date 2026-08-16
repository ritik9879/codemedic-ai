import type { Express, Request, Response } from "express";
import { collectProcessMetrics, createStructuredLog } from "./monitoring";
import { getApplicationHealth, getComponentHealth } from "./healthService";

export function registerOperationalRoutes(app: Express) {
  app.get("/health", async (_request: Request, response: Response) => response.status(200).json(await getApplicationHealth()));
  for (const component of ["compiler", "terminal", "llm", "validation", "security"] as const) {
    app.get(`/${component}/health`, async (_request: Request, response: Response) => {
      const report = await getComponentHealth(component);
      response.status(report.status === "ok" ? 200 : 503).json(report);
    });
  }
  app.get("/metrics", (_request: Request, response: Response) => response.status(200).json({ metrics: collectProcessMetrics(), log: createStructuredLog("INFO", "metrics.read") }));
}
