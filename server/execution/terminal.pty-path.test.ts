import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePtyServiceConfig } from "./terminal";

describe("PTY service production path resolution", () => {
  it("resolves the Python service outside the bundled dist directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "codemedic-pty-"));
    const runtimeDir = join(root, "dist");
    const sourceDir = join(root, "server", "execution");
    await mkdir(runtimeDir, { recursive: true });
    await mkdir(sourceDir, { recursive: true });
    await writeFile(join(sourceDir, "pty_service.py"), "app = None\n", "utf8");

    const config = resolvePtyServiceConfig(runtimeDir, root);

    expect(config.serviceDir).toBe(sourceDir);
    expect(config.serviceModule).toBe("pty_service:app");
  });
});
