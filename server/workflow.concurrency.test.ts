import { describe, expect, it } from "vitest";
import { assertWorkflowAdmission, WORKFLOW_CONCURRENCY_LIMIT, type WorkflowAdmissionSnapshot } from "./db";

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

  it("does not treat a different session as locked by this session", () => {
    expect(assertWorkflowAdmission({ ...valid, sessionId: 42, sessionRunning: false })).toEqual({ admitted: true });
  });
});
