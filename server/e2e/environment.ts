export type SafeE2EDatabaseTarget = {
  host: string;
  database: string;
};

export type E2EConfig = {
  databaseUrl: string;
  target: SafeE2EDatabaseTarget;
};

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const E2E_HOST_PATTERN = /(^|[.-])e2e([.-]|$)|(^|[.-])test([.-]|$)/i;
const E2E_DATABASE_PATTERN = /(^|[_-])(e2e|test)([_-]|$)/i;

function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "REDACTED";
    url.password = "REDACTED";
    return url.toString();
  } catch {
    return "REDACTED_DATABASE_URL";
  }
}

export function assertSafeE2EDatabaseUrl(value: string): SafeE2EDatabaseTarget {
  if (!value.trim()) {
    throw new Error("E2E_DATABASE_URL is required");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("E2E_DATABASE_URL must be a valid database URL");
  }

  if (!/^mysql(?:\+mysql2)?:$/.test(url.protocol)) {
    throw new Error("E2E_DATABASE_URL must use the mysql protocol");
  }

  const host = url.hostname.toLowerCase();
  const database = url.pathname.replace(/^\//, "");
  const productionLike = host.includes("tidbcloud.com") || host.includes("prod") || host.includes("production");
  const clearlyE2E = LOCAL_HOSTS.has(host) || E2E_HOST_PATTERN.test(host) || E2E_DATABASE_PATTERN.test(database);

  if (productionLike) {
    throw new Error(`E2E_DATABASE_URL points to a production-like target (${redactUrl(value)})`);
  }
  if (!database || !E2E_DATABASE_PATTERN.test(database)) {
    throw new Error("E2E_DATABASE_URL must target an approved E2E target/database");
  }
  if (!clearlyE2E) {
    throw new Error("E2E_DATABASE_URL must target a local or clearly E2E host");
  }

  return { host, database };
}

export function createE2EConfig(env: NodeJS.ProcessEnv): E2EConfig {
  if (!env.E2E_DATABASE_URL) {
    throw new Error("E2E_DATABASE_URL is required; refusing to use DATABASE_URL");
  }
  const target = assertSafeE2EDatabaseUrl(env.E2E_DATABASE_URL);
  return { databaseUrl: redactUrl(env.E2E_DATABASE_URL), target };
}
