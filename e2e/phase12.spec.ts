import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { sdk } from "../server/_core/sdk";
import { COOKIE_NAME } from "../shared/const";

const userA = "e2e-user-a";
const userB = "e2e-user-b";
const counterFile = process.env.E2E_COUNTER_FILE ?? "/tmp/codemedic-ai-e2e-counter.json";

type TrpcResponse<T> = { result?: { data?: { json?: T } | T }; error?: { json?: { message?: string } } };

type ValidationResult = { validationRunId: string; decision: string; validationScore: { normalizedScore: number } };

async function authenticate(context: BrowserContext, openId: string, name: string): Promise<void> {
  const token = await sdk.createSessionToken(openId, { name });
  await context.addCookies([{ name: COOKIE_NAME, value: token, url: process.env.E2E_BASE_URL ?? "http://127.0.0.1:4173", httpOnly: true, sameSite: "Lax" }]);
}

async function trpc<T>(page: Page, procedure: string, input: unknown, method: "GET" | "POST" = "POST"): Promise<T> {
  const response = method === "GET"
    ? await page.request.get(`/api/trpc/${procedure}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`)
    : await page.request.post(`/api/trpc/${procedure}`, { data: { json: input } });
  const body = (await response.json()) as TrpcResponse<T>;
  if (!response.ok() || body.error) throw new Error(body.error?.json?.message ?? `tRPC ${procedure} failed with ${response.status()}`);
  const data = body.result?.data;
  const raw = data && typeof data === "object" && "json" in data ? (data as { json?: unknown }).json : data;
  const result = typeof raw === "string" ? JSON.parse(raw) as T : raw as T | undefined;
  if (result === undefined) throw new Error(`tRPC ${procedure} returned no data`);
  return result;
}

async function counter(): Promise<number> {
  try {
    const parsed = JSON.parse(await readFile(counterFile, "utf8")) as { count?: unknown };
    return typeof parsed.count === "number" ? parsed.count : 0;
  } catch {
    return 0;
  }
}

const source = [{ path: "main.py", language: "python", content: "print('E2E validation A')" }];
const validationInput = { language: "python", projectId: 1, files: source, stdin: "", policy: {} };

test("Phase 12 real two-context authorization and no-revalidation matrix", async ({ browser, baseURL }) => {
  test.skip(!process.env.CODEMEDIC_E2E, "requires isolated E2E server");
  expect(baseURL).toContain("127.0.0.1:4173");

  await writeFile(counterFile, JSON.stringify({ count: 0 }), { encoding: "utf8", mode: 0o600 });
  const contextA = await browser.newContext();
  await authenticate(contextA, userA, "E2E User A");
  const pageA = await contextA.newPage();
  await pageA.goto("/");
  const validation = await trpc<ValidationResult>(pageA, "workspace.validationDecision", validationInput);
  expect(validation.validationRunId).toMatch(/^VR-/);
  const initialCount = await counter();
  expect(initialCount).toBe(1);
  await pageA.goto(`/validation/${validation.validationRunId}`);
  await expect(pageA.getByText("Historical Validation Report")).toBeVisible();
  expect(await counter()).toBe(1);
  await pageA.reload();
  expect(await counter()).toBe(1);
  const contextDirect = await browser.newContext();
  await authenticate(contextDirect, userA, "E2E User A");
  const directPage = await contextDirect.newPage();
  await directPage.goto(`${baseURL}/validation/${validation.validationRunId}`);
  await expect(directPage.getByText("Historical Validation Report")).toBeVisible();
  expect(await counter()).toBe(1);
  await contextDirect.close();
  const jsonResponse = await pageA.request.get(`/api/trpc/workspace.exportValidationJson?input=${encodeURIComponent(JSON.stringify({ json: { validationRunId: validation.validationRunId } }))}`);
  if (!jsonResponse.ok()) console.log("JSON_EXPORT_STATUS", jsonResponse.status(), await jsonResponse.text());
  expect(jsonResponse.ok()).toBeTruthy();
  expect(await counter()).toBe(1);
  const pdfResponse = await pageA.request.get(`/api/trpc/workspace.exportValidationPdf?input=${encodeURIComponent(JSON.stringify({ json: { validationRunId: validation.validationRunId } }))}`);
  if (!pdfResponse.ok()) console.log("PDF_EXPORT_STATUS", pdfResponse.status(), await pdfResponse.text());
  expect(pdfResponse.ok()).toBeTruthy();
  expect(await counter()).toBe(1);
  const secondValidation = await trpc<ValidationResult>(pageA, "workspace.validationDecision", { ...validationInput, files: [{ ...source[0], content: "print('E2E validation B')" }] });
  expect(secondValidation.validationRunId).toMatch(/^VR-/);
  expect(await counter()).toBe(2);
  expect(await counter()).toBe(2);
  await contextA.close();

  const contextB = await browser.newContext();
  await authenticate(contextB, userB, "E2E User B");
  const pageB = await contextB.newPage();
  await pageB.goto("/");
  const projectsB = await trpc<Array<{ id: number; name: string }>>(pageB, "project.list", undefined, "GET");
  expect(projectsB.some(project => project.name === "E2E Project B")).toBeTruthy();
  await pageB.goto(`/validation/${validation.validationRunId}`);
  await expect(pageB.getByText("Validation report unavailable")).toBeVisible();
  expect(await pageB.locator("body").innerText()).not.toContain("E2E validation A");
  const unauthorizedJson = await pageB.request.get(`/api/trpc/workspace.exportValidationJson?input=${encodeURIComponent(JSON.stringify({ json: { validationRunId: validation.validationRunId } }))}`);
  expect(unauthorizedJson.ok()).toBeFalsy();
  expect((await unauthorizedJson.text())).not.toContain("E2E validation A");
  const unauthorizedPdf = await pageB.request.get(`/api/trpc/workspace.exportValidationPdf?input=${encodeURIComponent(JSON.stringify({ json: { validationRunId: validation.validationRunId } }))}`);
  expect(unauthorizedPdf.ok()).toBeFalsy();
  expect((await unauthorizedPdf.text())).not.toContain("E2E validation A");
  await contextB.close();
});
