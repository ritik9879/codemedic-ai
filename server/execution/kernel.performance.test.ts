import { describe, expect, it } from "vitest";
import { ExecutionKernel } from "./executionKernel";

const source = (label: string) => [{ path: "main.py", content: `print(${JSON.stringify(label)})\n` }];
const stats = (values: number[]) => {
  const ordered = [...values].sort((a, b) => a - b);
  return { min: ordered[0], median: ordered[Math.floor(ordered.length / 2)], average: values.reduce((sum, value) => sum + value, 0) / values.length, max: ordered[ordered.length - 1] };
};

describe("execution kernel measured performance", () => {
  it("measures ten sequential startup-to-cleanup runs", async () => {
    const durations: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      const kernel = new ExecutionKernel();
      const started = performance.now();
      const handle = await kernel.start({ sessionId: `perf-${index}`, workspaceId: `perf-w-${index}`, projectId: 1, language: "python", files: source(String(index)) }, () => undefined);
      await handle.wait();
      durations.push(performance.now() - started);
      handle.unsubscribe();
    }
    const measured = stats(durations);
    console.log(`KERNEL_PERF_SEQUENTIAL ${JSON.stringify(measured)}`);
    expect(durations).toHaveLength(10);
    expect(measured.min).toBeGreaterThan(0);
  }, 30_000);

  it("measures ten concurrent-session runs and verifies output isolation", async () => {
    const elapsedRuns: number[] = [];
    for (let run = 0; run < 10; run += 1) {
      const kernel = new ExecutionKernel();
      const outputs = new Map<string, string>();
      const started = performance.now();
      const handles = await Promise.all(Array.from({ length: 10 }, (_, index) => kernel.start({ sessionId: `concurrent-${run}-${index}`, workspaceId: `concurrent-w-${run}-${index}`, projectId: 1, language: "python", files: source(`concurrent-${run}-${index}`) }, event => { if (event?.type === "OUTPUT") outputs.set(event.sessionId, (outputs.get(event.sessionId) ?? "") + event.data); })));
      await Promise.all(handles.map(handle => handle.wait()));
      elapsedRuns.push(performance.now() - started);
      handles.forEach(handle => handle.unsubscribe());
      expect(outputs.size).toBe(10);
      for (let index = 0; index < 10; index += 1) expect(outputs.get(`concurrent-${run}-${index}`)).toContain(`concurrent-${run}-${index}`);
    }
    const measured = stats(elapsedRuns);
    console.log(`KERNEL_PERF_CONCURRENT ${JSON.stringify({ sessionsPerRun: 10, runs: 10, ...measured })}`);
    expect(elapsedRuns).toHaveLength(10);
    expect(measured.min).toBeGreaterThan(0);
  }, 60_000);
});
