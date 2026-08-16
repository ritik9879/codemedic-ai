export type HealthCheck = { name: string; ok: boolean; latencyMs: number; error?: string };

export function buildHealthReport(checks: HealthCheck[]) {
  const failed = checks.filter(check => !check.ok);
  return { status: failed.length ? "degraded" : "ok", checks, checkedAt: new Date().toISOString() } as const;
}
