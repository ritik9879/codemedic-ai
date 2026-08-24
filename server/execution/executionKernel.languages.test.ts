import { describe, expect, it } from "vitest";
import { ExecutionKernel } from "./executionKernel";

const cSource = [{ path: "main.c", content: '#include <stdio.h>\nint main(void) { char name[100]; printf("Name: "); fflush(stdout); scanf("%99s", name); printf("Hello %s\\n", name); return 0; }' }];
const cppSource = [{ path: "main.cpp", content: '#include <iostream>\n#include <string>\nint main() { std::string name; std::cout << "Name: " << std::flush; std::cin >> name; std::cout << "Hello " << name << std::endl; return 0; }' }];

describe("execution kernel languages and concurrency", () => {
  it("runs real C scanf input through the kernel", async () => {
    const kernel = new ExecutionKernel();
    const output: string[] = [];
    const handle = await kernel.start({ workspaceId: "c-workspace", projectId: 1, language: "c", files: cSource }, event => { if (event?.type === "OUTPUT") output.push(event.data); });
    handle.input("Ritik\n");
    expect(await handle.wait()).toBe(0);
    expect(output.join("")).toContain("Hello Ritik");
    handle.unsubscribe();
  }, 20_000);

  it("runs real C++ cin input through the kernel", async () => {
    const kernel = new ExecutionKernel();
    const output: string[] = [];
    const handle = await kernel.start({ workspaceId: "cpp-workspace", projectId: 1, language: "cpp", files: cppSource }, event => { if (event?.type === "OUTPUT") output.push(event.data); });
    handle.input("Ritik\n");
    expect(await handle.wait()).toBe(0);
    expect(output.join("")).toContain("Hello Ritik");
    handle.unsubscribe();
  }, 20_000);

  it("keeps stderr as a separate event stream", async () => {
    const kernel = new ExecutionKernel();
    const streams: string[] = [];
    const handle = await kernel.start({ workspaceId: "stderr-workspace", projectId: 1, language: "python", files: [{ path: "main.py", content: 'import sys\nprint("out")\nprint("err", file=sys.stderr)\n' }] }, event => { if (event?.type === "OUTPUT") streams.push(`${event.stream}:${event.data}`); });
    expect(await handle.wait()).toBe(0);
    expect(streams.some(value => value.startsWith("stdout:"))).toBe(true);
    expect(streams.some(value => value.startsWith("stderr:"))).toBe(true);
    handle.unsubscribe();
  }, 20_000);

  it("admits exactly one process for ten simultaneous starts with one session ID", async () => {
    const kernel = new ExecutionKernel();
    const requests = Array.from({ length: 10 }, (_, index) => kernel.start({ sessionId: "duplicate-session", workspaceId: "duplicate-workspace", projectId: 1, language: "python", files: [{ path: "main.py", content: `print(${index})\n` }] }, () => undefined));
    const results = await Promise.allSettled(requests);
    const fulfilled = results.filter(result => result.status === "fulfilled");
    const rejected = results.filter(result => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    if (fulfilled[0]?.status === "fulfilled") await fulfilled[0].value.wait();
  }, 20_000);

  it("isolates concurrent sessions by keeping output associated with each session", async () => {
    const kernel = new ExecutionKernel();
    const outputs = new Map<string, string>();
    const handles = await Promise.all(["A", "B", "C"].map(letter => kernel.start({ sessionId: `session-${letter}`, workspaceId: `workspace-${letter}`, projectId: 1, language: "python", files: [{ path: "main.py", content: `print("${letter}")\n` }] }, event => { if (event?.type === "OUTPUT") outputs.set(event.sessionId, (outputs.get(event.sessionId) ?? "") + event.data); })));
    await Promise.all(handles.map(handle => handle.wait()));
    expect(outputs.get("session-A")).toContain("A");
    expect(outputs.get("session-B")).toContain("B");
    expect(outputs.get("session-C")).toContain("C");
    handles.forEach(handle => handle.unsubscribe());
  }, 20_000);
});
