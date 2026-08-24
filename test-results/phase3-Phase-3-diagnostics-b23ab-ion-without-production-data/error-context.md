# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase3.spec.ts >> Phase 3 diagnostics and Tests browser contract >> renders backend discovery and supports diagnostic panel navigation without production data
- Location: e2e/phase3.spec.ts:22:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: 'Problems' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for getByRole('button', { name: 'Problems' })

```

```yaml
- region "Notifications alt+T"
- text: CM VALIDATED LLM PROGRAM REPAIR
- heading "Make broken code trustworthy." [level=1]:
  - text: Make broken code
  - emphasis: trustworthy.
- paragraph: CodeMedic AI turns an error into an evidence-backed repair. Edit, execute, validate, and review every change in one disciplined workspace.
- button "Enter workspace":
  - img
  - text: Enter workspace
  - img
- text: MONACO IDE SANDBOXED EXECUTION INDEPENDENT VALIDATION SECURITY-FIRST
```

# Test source

```ts
  1  | import { test, expect, type BrowserContext, type Page } from "@playwright/test";
  2  | import { sdk } from "../server/_core/sdk";
  3  | import { COOKIE_NAME } from "../shared/const";
  4  | 
  5  | async function authenticate(context: BrowserContext, openId: string): Promise<void> {
  6  |   const token = await sdk.createSessionToken(openId, { name: "Phase 3 E2E User" });
  7  |   await context.addCookies([{ name: COOKIE_NAME, value: token, url: process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173", httpOnly: true, sameSite: "Lax" }]);
  8  | }
  9  | 
  10 | async function callTrpc<T>(page: Page, procedure: string, input: unknown): Promise<T> {
  11 |   const response = await page.request.post(`/api/trpc/${procedure}`, { data: { json: input } });
  12 |   const body = await response.json() as { result?: { data?: { json?: T } | T }; error?: { json?: { message?: string } } };
  13 |   if (!response.ok() || body.error) throw new Error(body.error?.json?.message ?? `${procedure} returned ${response.status()}`);
  14 |   const data = body.result?.data;
  15 |   const raw = data && typeof data === "object" && "json" in data ? (data as { json?: unknown }).json : data;
  16 |   return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
  17 | }
  18 | 
  19 | test.describe("Phase 3 diagnostics and Tests browser contract", () => {
  20 |   test.skip(!process.env.CODEMEDIC_E2E, "requires isolated E2E server");
  21 | 
  22 |   test("renders backend discovery and supports diagnostic panel navigation without production data", async ({ browser, baseURL }) => {
  23 |     expect(baseURL).toMatch(/^https?:\/\//);
  24 |     const context = await browser.newContext();
  25 |     await authenticate(context, "phase3-e2e-user");
  26 |     const page = await context.newPage();
  27 |     await page.goto("/");
  28 |     const enterWorkspace = page.getByRole("link", { name: /Enter workspace/i });
  29 |     if (await enterWorkspace.isVisible()) await enterWorkspace.click();
> 30 |     await expect(page.getByRole("button", { name: "Problems" })).toBeVisible();
     |                                                                  ^ Error: expect(locator).toBeVisible() failed
  31 |     await expect(page.getByRole("button", { name: "Tests" })).toBeVisible();
  32 | 
  33 |     const discovery = await callTrpc<{ status: string; tests: Array<{ name: string }> }>(page, "workspace.discoverTests", {
  34 |       language: "python",
  35 |       files: [{ path: "tests/test_sample.py", language: "python", content: "def test_sample():\n    assert 1 + 1 == 2\n" }],
  36 |     workspaceId: "phase3-e2e",
  37 |   });
  38 |     expect(["READY", "NO_TESTS", "UNSUPPORTED"]).toContain(discovery.status);
  39 |     expect(Array.isArray(discovery.tests)).toBeTruthy();
  40 | 
  41 |     await page.getByRole("button", { name: "Problems" }).click();
  42 |     await expect(page.getByRole("region", { name: "Problems" })).toBeVisible();
  43 |     await page.getByRole("button", { name: "Tests" }).click();
  44 |     await expect(page.getByRole("region", { name: "Tests" })).toBeVisible();
  45 |     await context.close();
  46 |   });
  47 | });
  48 | 
```