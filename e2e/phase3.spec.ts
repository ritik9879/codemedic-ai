import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { sdk } from "../server/_core/sdk";
import { COOKIE_NAME } from "../shared/const";

async function authenticate(context: BrowserContext, openId: string): Promise<void> {
  const token = await sdk.createSessionToken(openId, { name: "Phase 3 E2E User" });
  await context.addCookies([{ name: COOKIE_NAME, value: token, url: process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173", httpOnly: true, sameSite: "Lax" }]);
}

async function callTrpc<T>(page: Page, procedure: string, input: unknown): Promise<T> {
  const response = await page.request.post(`/api/trpc/${procedure}`, { data: { json: input } });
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
    await authenticate(context, "phase3-e2e-user");
    const page = await context.newPage();
    await page.goto("/");
    const enterWorkspace = page.getByRole("link", { name: /Enter workspace/i });
    if (await enterWorkspace.isVisible()) await enterWorkspace.click();
    await expect(page.getByRole("button", { name: "Problems" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tests" })).toBeVisible();

    const discovery = await callTrpc<{ status: string; tests: Array<{ name: string }> }>(page, "workspace.discoverTests", {
      language: "python",
      files: [{ path: "tests/test_sample.py", language: "python", content: "def test_sample():\n    assert 1 + 1 == 2\n" }],
    workspaceId: "phase3-e2e",
  });
    expect(["READY", "NO_TESTS", "UNSUPPORTED"]).toContain(discovery.status);
    expect(Array.isArray(discovery.tests)).toBeTruthy();

    await page.getByRole("button", { name: "Problems" }).click();
    await expect(page.getByRole("region", { name: "Problems" })).toBeVisible();
    await page.getByRole("button", { name: "Tests" }).click();
    await expect(page.getByRole("region", { name: "Tests" })).toBeVisible();
    await context.close();
  });
});
