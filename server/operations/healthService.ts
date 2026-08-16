import { getDb } from "../db";
import { buildHealthReport, type HealthCheck } from "./health";
import { withRecovery } from "./monitoring";

async function timedCheck(name: string, check: () => Promise<void> | void): Promise<HealthCheck> {
  const started = performance.now();
  try { await check(); return { name, ok: true, latencyMs: Math.round(performance.now() - started) }; }
  catch (error) { return { name, ok: false, latencyMs: Math.round(performance.now() - started), error: error instanceof Error ? error.message : String(error) }; }
}

export async function getApplicationHealth() {
  return buildHealthReport([await timedCheck("database", async () => { await withRecovery(async () => { if (!await getDb()) throw new Error("Database unavailable"); }, { attempts: 2, delayMs: 25, recover: async () => { await getDb(); } }); })]);
}

export async function getComponentHealth(component: "compiler" | "terminal" | "llm" | "validation" | "security") {
  const check = await timedCheck(component, () => {
    if (component === "llm" && !process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not configured");
  });
  return buildHealthReport([check]);
}
