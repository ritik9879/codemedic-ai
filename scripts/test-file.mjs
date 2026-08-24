#!/usr/bin/env node
import path from "node:path";
import { spawnSync } from "node:child_process";

export function buildVitestArgs(file, extraArgs = []) {
  const relativeFile = file.replaceAll("\\", "/");
  if (!/^server\/(?:.+\/)?.+\.(?:test|spec)\.tsx?$/.test(relativeFile)) {
    throw new Error("Target must be a server test/spec file");
  }
  const resolved = path.resolve(process.cwd(), relativeFile);
  if (!resolved.startsWith(path.resolve(process.cwd(), "server") + path.sep)) {
    throw new Error("Target must remain inside server/");
  }
  return ["exec", "vitest", "run", relativeFile, ...extraArgs];
}

if (process.argv[2] === "--dry-run") {
  const args = buildVitestArgs(process.argv[3], process.argv.slice(4));
  process.stdout.write(`${JSON.stringify(args)}\n`);
  process.exit(0);
}

const target = process.argv[2];
if (!target) {
  process.stderr.write("Usage: pnpm test:file server/path/to/test.test.ts [vitest options]\n");
  process.exit(2);
}
const result = spawnSync("pnpm", buildVitestArgs(target, process.argv.slice(3)), { stdio: "inherit" });
if (result.error) {
  process.stderr.write(`${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
