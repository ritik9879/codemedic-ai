import { afterEach, describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { createProject, deleteProject, getProjectHistory } from "./project";

const user = { id: 1, openId: "phase7-user", email: "phase7@example.com", name: "Phase 7", loginMethod: "manus", role: "user" as const, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() };
const ctx: TrpcContext = { user, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] };
const caller = appRouter.createCaller(ctx);
const projectIds: number[] = [];

afterEach(async () => { for (const projectId of projectIds.splice(0)) await deleteProject(user.id, projectId); });

describe("Phase 7 project evidence history", () => {
  it("persists security and independent validation evidence for an owned project", async () => {
    const project = await createProject(user.id, `evidence-${Date.now()}`, undefined, [{ path: "main.py", content: "print('safe')", language: "python" }], "main.py");
    const projectId = project!.project.id;
    projectIds.push(projectId);
    const session = await caller.workspace.create({ title: "phase7 evidence", language: "python", files: [{ path: "main.py", content: "print('safe')", language: "python" }], activePath: "main.py" });
    const execution = await caller.workspace.run({ sessionId: session!.session.id, projectId, stdin: "" });
    expect(execution.exitCode).toBe(0);
    const security = await caller.workspace.securityAnalyze({ sessionId: session!.session.id, projectId, files: [{ path: "main.py", content: "print('safe')", language: "python" }] });
    expect(security.riskLevel).toBeDefined();
    const evidence = await caller.workspace.validate({ sessionId: session!.session.id, projectId, files: [{ path: "main.py", content: "print('safe')", language: "python" }], stdin: "" });
    expect(evidence.decision).toMatch(/PASS|REVIEW|REJECT/);
    const history = await getProjectHistory(user.id, projectId);
    expect(history?.security.some(item => item.projectId === projectId && item.userId === user.id)).toBe(true);
    expect(history?.validation.some(item => item.projectId === projectId && item.userId === user.id)).toBe(true);
    expect(history?.execution.some(item => item.projectId === projectId)).toBe(true);
  }, 60000);
});
