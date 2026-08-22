import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const enabled = (): boolean => process.env.CODEMEDIC_E2E === "1";
const counterFile = (): string => process.env.E2E_COUNTER_FILE ?? "";

async function readCount(): Promise<number> {
  if (!enabled() || !counterFile()) return 0;
  try {
    const parsed: unknown = JSON.parse(await readFile(counterFile(), "utf8"));
    if (typeof parsed === "object" && parsed !== null && "count" in parsed && typeof parsed.count === "number" && Number.isSafeInteger(parsed.count) && parsed.count >= 0) return parsed.count;
  } catch {
    return 0;
  }
  return 0;
}

async function writeCount(count: number): Promise<void> {
  if (!enabled() || !counterFile()) return;
  await mkdir(dirname(counterFile()), { recursive: true });
  await writeFile(counterFile(), JSON.stringify({ count }), { encoding: "utf8", mode: 0o600 });
}

export async function getAuthoritativeValidationExecutionCount(): Promise<number> {
  return readCount();
}

export async function resetAuthoritativeValidationExecutionCounter(): Promise<number> {
  if (!enabled() || !counterFile()) return 0;
  await writeCount(0);
  return 0;
}

export async function incrementAuthoritativeValidationExecution(): Promise<number> {
  if (!enabled() || !counterFile()) return 0;
  const next = (await readCount()) + 1;
  await writeCount(next);
  return next;
}
