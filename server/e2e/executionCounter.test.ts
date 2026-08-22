import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getAuthoritativeValidationExecutionCount,
  incrementAuthoritativeValidationExecution,
  resetAuthoritativeValidationExecutionCounter,
} from "./executionCounter";

describe("isolated E2E authoritative validation counter", () => {
  const previousMode = process.env.CODEMEDIC_E2E;
  const previousFile = process.env.E2E_COUNTER_FILE;
  let directory: string;

  afterEach(async () => {
    if (previousMode === undefined) delete process.env.CODEMEDIC_E2E;
    else process.env.CODEMEDIC_E2E = previousMode;
    if (previousFile === undefined) delete process.env.E2E_COUNTER_FILE;
    else process.env.E2E_COUNTER_FILE = previousFile;
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it("is inactive unless the isolated E2E process explicitly enables it", async () => {
    directory = await mkdtemp(join(tmpdir(), "codemedic-counter-"));
    process.env.E2E_COUNTER_FILE = join(directory, "counter.json");
    delete process.env.CODEMEDIC_E2E;
    expect(await incrementAuthoritativeValidationExecution()).toBe(0);
    expect(await getAuthoritativeValidationExecutionCount()).toBe(0);
  });

  it("records only authoritative validation invocations and can reset deterministically", async () => {
    directory = await mkdtemp(join(tmpdir(), "codemedic-counter-"));
    process.env.CODEMEDIC_E2E = "1";
    process.env.E2E_COUNTER_FILE = join(directory, "counter.json");
    expect(await resetAuthoritativeValidationExecutionCounter()).toBe(0);
    expect(await incrementAuthoritativeValidationExecution()).toBe(1);
    expect(await incrementAuthoritativeValidationExecution()).toBe(2);
    expect(await getAuthoritativeValidationExecutionCount()).toBe(2);
    expect(JSON.parse(await readFile(process.env.E2E_COUNTER_FILE, "utf8"))).toEqual({ count: 2 });
  });
});
