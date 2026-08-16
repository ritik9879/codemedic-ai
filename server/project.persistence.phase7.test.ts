import { afterEach, describe, expect, it } from "vitest";
import { compareProjectVersions, createProject, createProjectVersion, deleteProject, duplicateProject, getLatestProjectRecovery, getOwnedProjectBundle, recoverLatestProject, recordProjectTerminalSession, renameProject, saveProject, saveProjectRecovery, searchOwnedProjects } from "./project";

const userId = 1;
const createdProjectIds: number[] = [];
const files = [{ path: "src/main.py", content: "print('original')", language: "python" }];

afterEach(async () => {
  for (const projectId of createdProjectIds.splice(0)) await deleteProject(userId, projectId);
});

describe("Phase 7 persisted project workflows", () => {
  it("persists CRUD, nested files, versions, restore, recovery, duplication, search, and ownership", async () => {
    const created = await createProject(userId, `phase7-${Date.now()}`, "integration", files, "src/main.py");
    expect(created?.project.userId).toBe(userId);
    expect(created?.files[0]?.path).toBe("src/main.py");
    const projectId = created!.project.id;
    createdProjectIds.push(projectId);

    const updatedFiles = [{ path: "src/main.py", content: "print('updated')", language: "python" }, { path: "tests/test_main.py", content: "assert True", language: "python" }];
    const saved = await saveProject(userId, projectId, created!.project.name, "integration", updatedFiles, "src/main.py");
    const renamed = await renameProject(userId, projectId, `phase7-renamed-${Date.now()}`);
    expect(renamed?.project.name).toContain("phase7-renamed");
    expect(await renameProject(userId + 1, projectId, "not-owned")).toBeUndefined();
    const reopened = await getOwnedProjectBundle(userId, projectId);
    expect(reopened?.project.name).toContain("phase7-renamed");
    expect(reopened?.files.find(file => file.path === "src/main.py")?.content).toContain("updated");
    expect(reopened?.files.find(file => file.path === "src/main.py")?.isActive).toBe(1);
    expect(reopened?.files.find(file => file.path === "tests/test_main.py")?.content).toContain("assert True");
    expect(saved?.files.map(file => file.path).sort()).toEqual(["src/main.py", "tests/test_main.py"]);
    expect(await getOwnedProjectBundle(userId + 1, projectId)).toBeUndefined();

    const versionId = await createProjectVersion(userId, projectId, "before-restore", { projectName: created!.project.name, files, activePath: "src/main.py" });
    const afterVersionId = await createProjectVersion(userId, projectId, "after-restore", { projectName: "after", files: updatedFiles, activePath: "src/main.py" });
    const compared = await compareProjectVersions(userId, projectId, versionId!, afterVersionId!);
    expect(compared?.find(file => file.path === "src/main.py")?.after).toContain("updated");
    expect(versionId).toBeGreaterThan(0);
    const restored = await (await import("./project")).restoreProjectVersion(userId, projectId, versionId!);
    expect(restored?.files[0]?.content).toContain("original");

    const recoveryId = await saveProjectRecovery(userId, projectId, { projectName: created!.project.name, files: updatedFiles, activePath: "src/main.py" }, "autosave");
    expect(recoveryId).toBeGreaterThan(0);
    expect((await getLatestProjectRecovery(userId, projectId))?.id).toBe(recoveryId);
    const recovered = await recoverLatestProject(userId, projectId);
    expect(recovered?.files.some(file => file.path === "tests/test_main.py")).toBe(true);

    const duplicate = await duplicateProject(userId, projectId, `phase7-copy-${Date.now()}`);
    expect(duplicate?.files.length).toBe(2);
    createdProjectIds.push(duplicate!.project.id);
    expect((await searchOwnedProjects(userId, "test_main.py")).some(result => result.projectId === projectId)).toBe(true);
    expect(await deleteProject(userId + 1, projectId)).toBe(false);
    const terminalId = await recordProjectTerminalSession(userId, projectId, "RUNNING");
    expect(terminalId).toBeGreaterThan(0);
  }, 30000);
});
