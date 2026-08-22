import { describe, expect, it } from "vitest";
import { assertSafeE2EDatabaseUrl, createE2EConfig } from "./environment";

describe("isolated E2E environment safety", () => {
  it("fails closed when E2E_DATABASE_URL is missing", () => {
    expect(() => createE2EConfig({})).toThrow(/E2E_DATABASE_URL is required/);
  });

  it("rejects the production database variable and production-looking targets", () => {
    expect(() => createE2EConfig({ DATABASE_URL: "mysql://test:e2e@localhost/codemedic" })).toThrow(/E2E_DATABASE_URL/);
    expect(() => assertSafeE2EDatabaseUrl("mysql://user:secret@prod.tidbcloud.com/codemedic")).toThrow(/production-like/);
  });

  it("accepts only clearly disposable local or E2E targets", () => {
    expect(assertSafeE2EDatabaseUrl("mysql://e2e:e2e@127.0.0.1:3307/codemedic_e2e")).toEqual({ host: "127.0.0.1", database: "codemedic_e2e" });
    expect(assertSafeE2EDatabaseUrl("mysql://e2e:e2e@e2e-db.internal/codemedic_e2e")).toEqual({ host: "e2e-db.internal", database: "codemedic_e2e" });
  });

  it("rejects an unknown target and never returns credentials", () => {
    expect(() => assertSafeE2EDatabaseUrl("mysql://user:secret@db.example.com/app")).toThrow(/approved E2E target/);
    const config = createE2EConfig({ E2E_DATABASE_URL: "mysql://e2e:e2e@127.0.0.1:3307/codemedic_e2e" });
    expect(JSON.stringify(config)).not.toContain("e2e:e2e");
  });
});
