import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { sdk } from "../server/_core/sdk";
import { COOKIE_NAME } from "../shared/const";

async function authenticate(context: BrowserContext, openId: string): Promise<void> {
  const token = await sdk.createSessionToken(openId, { name: "Phase 3 E2E User" });
  await context.addCookies([{ name: COOKIE_NAME, value: token, url: process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173", httpOnly: true, sameSite: "Lax" }]);
  await context.setExtraHTTPHeaders({ Authorization: `Bearer ${token}` });
}

async function callTrpc<T>(page: Page, procedure: string, input: unknown, method: "GET" | "POST" = "POST"): Promise<T> {
  const response = method === "GET"
    ? await page.request.get(`/api/trpc/${procedure}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`)
    : await page.request.post(`/api/trpc/${procedure}`, { data: { json: input } });
  const body = await response.json() as { result?: { data?: { json?: T } | T }; error?: { json?: { message?: string } } };
  if (!response.ok() || body.error) throw new Error(body.error?.json?.message ?? `${procedure} returned ${response.status()}`);
  const data = body.result?.data;
  const raw = data && typeof data === "object" && "json" in data ? (data as { json?: unknown }).json : data;
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

test.describe("Phase 3 diagnostics and Tests browser contract", () => {
  test.skip(!process.env.CODEMEDIC_E2E, "requires isolated E2E server");

  test("renders backend discovery and supports diagnostic panel navigation without production data", async ({ browser, baseURL }) => {
    expect(baseURL).toMatch(/^https?:\/\//);
    const context = await browser.newContext();
    await authenticate(context, "e2e-user-a");
    const page = await context.newPage();
    await page.goto("/");
    await page.waitForTimeout(1500);
    const enterWorkspace = page.getByRole("link", { name: /Enter workspace/i });
    if (await enterWorkspace.isVisible()) await enterWorkspace.click();
    await expect(page.getByRole("button", { name: "Problems" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tests" })).toBeVisible();

    const discovery = await callTrpc<{ status: string; tests: Array<{ name: string }> }>(page, "workspace.discoverTests", {
      language: "python",
      files: [{ path: "tests/test_sample.py", language: "python", content: "def test_sample():\n    assert 1 + 1 == 2\n" }],
    workspaceId: "phase3-e2e",
    }, "GET");
    expect(["SUPPORTED", "NO_TESTS", "UNSUPPORTED"]).toContain(discovery.status);
    expect(Array.isArray(discovery.tests)).toBeTruthy();

    await page.getByRole("button", { name: "Problems" }).click();
    await expect(page.getByRole("region", { name: "Problems" })).toBeVisible();
    await page.getByRole("button", { name: "Tests" }).click();
    await expect(page.getByRole("region", { name: "Tests" })).toBeVisible();
    await context.close();
  });
});


test.describe("Phase 3 real browser diagnostics", () => {
  test.skip(!process.env.CODEMEDIC_E2E, "requires isolated E2E server");

  test("runs a deterministic Python syntax error through the visible IDE and renders a truthful problem", async ({ browser }) => {
    const context = await browser.newContext();
    await authenticate(context, "e2e-user-a");
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Problems" })).toBeVisible();

    const editor = page.locator(".monaco-editor").first();
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("def broken(:\n    pass\n");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByRole("button", { name: /Problems/i })).toContainText("1", { timeout: 15000 });
    await expect(page.locator(".editor-wrap")).toHaveAttribute("data-diagnostic-count", "1");
    await expect(page.locator(".editor-wrap")).toHaveAttribute("data-located-diagnostic-count", "0");
    await page.getByRole("button", { name: /Problems/i }).click();

    const problems = page.getByRole("region", { name: "Problems" });
    await expect(problems).toContainText("ERROR");
    await expect(problems).toContainText("SyntaxError");
    await expect(problems).toContainText("main.py");
    await expect(problems).toContainText("Location unavailable");
    await context.close();
  });
});


test.describe("Phase 3 marker replacement", () => {
  test.skip(!process.env.CODEMEDIC_E2E, "requires isolated E2E server");

  test("replaces stale diagnostic A with diagnostic B across source revisions", async ({ browser }) => {
    const context = await browser.newContext();
    await authenticate(context, "e2e-user-a");
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Problems" })).toBeVisible();

    const editor = page.locator(".monaco-editor").first();
    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("def broken(:\n    pass\n");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    const problemsTab = page.getByRole("button", { name: /Problems/i });
    await expect(problemsTab).toContainText("1", { timeout: 15000 });
    await problemsTab.click();
    const problems = page.getByRole("region", { name: "Problems" });
    await expect(problems).toContainText("SyntaxError: invalid syntax");

    await editor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("return 1\n");
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(problemsTab).toContainText("1", { timeout: 15000 });
    await expect(page.locator(".editor-wrap")).toHaveAttribute("data-diagnostic-count", "1");
    await problemsTab.click();
    await expect(problems).not.toContainText("SyntaxError: invalid syntax");
    await expect(problems).toContainText("'return' outside function");
    await context.close();
  });
});

