import { describe, expect, it, vi } from "vitest";
import { assertWorkflowAdmission, WORKFLOW_CONCURRENCY_LIMIT, calculateWorkflowQueuePosition, assertWorkflowStatusTransition, getOwnedWorkflowJob, type WorkflowAdmissionSnapshot } from "./db";

describe("workflow concurrency admission", () => {
  const valid: WorkflowAdmissionSnapshot = {
    sessionId: 41,
    sessionVersion: 7,
    sessionRunning: false,
    requestExists: false,
    activeUserJobs: 0,
    expectedVersion: 7,
  };

  it("admits a fresh request with the matching optimistic version", () => {
    expect(assertWorkflowAdmission(valid)).toEqual({ admitted: true });
  });

  it("rejects a duplicate idempotency request", () => {
    expect(() => assertWorkflowAdmission({ ...valid, requestExists: true })).toThrowError(/duplicate/i);
  });

  it("rejects a second workflow for the same session", () => {
    expect(() => assertWorkflowAdmission({ ...valid, sessionRunning: true })).toThrowError(/already running/i);
  });

  it("rejects a stale optimistic concurrency version", () => {
    expect(() => assertWorkflowAdmission({ ...valid, expectedVersion: 6 })).toThrowError(/stale/i);
  });

  it("rejects requests beyond the user concurrent-job limit", () => {
    expect(WORKFLOW_CONCURRENCY_LIMIT).toBeGreaterThan(0);
    expect(() => assertWorkflowAdmission({ ...valid, activeUserJobs: WORKFLOW_CONCURRENCY_LIMIT })).toThrowError(/concurrent/i);
  });

  it("calculates a stable one-based queue position", () => {
    expect(calculateWorkflowQueuePosition(0, WORKFLOW_CONCURRENCY_LIMIT)).toBe(1);
    expect(calculateWorkflowQueuePosition(WORKFLOW_CONCURRENCY_LIMIT, WORKFLOW_CONCURRENCY_LIMIT)).toBe(4);
  });

  it("allows only legal durable job status transitions", () => {
    expect(assertWorkflowStatusTransition("QUEUED", "RUNNING")).toBe(true);
    expect(assertWorkflowStatusTransition("RUNNING", "COMPLETED")).toBe(true);
    expect(() => assertWorkflowStatusTransition("COMPLETED", "RUNNING")).toThrowError(/invalid/i);
  });

  it("retrieves a workflow job only for its owning user", async () => {
    const db = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([{ requestKey: "wf_owned", userId: 7, status: "COMPLETED" }]) })) })) })) };
    await expect(getOwnedWorkflowJob(db as never, 7, "wf_owned")).resolves.toMatchObject({ requestKey: "wf_owned", status: "COMPLETED" });
    const other = { select: vi.fn(() => ({ from: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })) })) })) };
    await expect(getOwnedWorkflowJob(other as never, 8, "wf_owned")).resolves.toBeUndefined();
  });

  it("does not treat a different session as locked by this session", () => {
    expect(assertWorkflowAdmission({ ...valid, sessionId: 42, sessionRunning: false })).toEqual({ admitted: true });
  });
});
