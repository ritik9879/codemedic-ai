import mysql from "mysql2/promise";

const databaseUrl = process.env.E2E_DATABASE_URL;
if (!databaseUrl) throw new Error("E2E_DATABASE_URL is required");
const target = new URL(databaseUrl);
const database = target.pathname.replace(/^\//, "");
const host = target.hostname.toLowerCase();
if (!["127.0.0.1", "localhost", "::1"].includes(host) || !/(^|[_-])(e2e|test)([_-]|$)/i.test(database)) {
  throw new Error("Refusing to seed a non-local E2E database target");
}

const connection = await mysql.createConnection(databaseUrl);
try {
  await connection.query("SET FOREIGN_KEY_CHECKS=0");
  for (const table of ["validation_export_audits", "validation_runs", "project_files", "projects", "users"]) {
    await connection.query(`TRUNCATE TABLE ${table}`);
  }
  await connection.query("SET FOREIGN_KEY_CHECKS=1");

  await connection.execute(
    "INSERT INTO users (openId, name, email, loginMethod, role) VALUES (?, ?, NULL, ?, ?), (?, ?, NULL, ?, ?)",
    ["e2e-user-a", "E2E User A", "e2e", "user", "e2e-user-b", "E2E User B", "e2e", "user"]
  );
  const [users] = await connection.query("SELECT id, openId FROM users WHERE openId IN (?, ?) ORDER BY openId", ["e2e-user-a", "e2e-user-b"]);
  const userByOpenId = new Map(users.map(user => [user.openId, user.id]));
  await connection.execute("INSERT INTO projects (userId, name, description) VALUES (?, ?, ?), (?, ?, ?)", [userByOpenId.get("e2e-user-a"), "E2E Project A", "Disposable project for User A", userByOpenId.get("e2e-user-b"), "E2E Project B", "Disposable project for User B"]);
  const [projects] = await connection.query("SELECT id, userId, name FROM projects ORDER BY id");
  const projectA = projects.find(project => project.name === "E2E Project A");
  const projectB = projects.find(project => project.name === "E2E Project B");
  await connection.execute("INSERT INTO project_files (projectId, path, language, content, isActive) VALUES (?, ?, ?, ?, 1), (?, ?, ?, ?, 1)", [projectA.id, "main.py", "python", "print('E2E Project A')", projectB.id, "main.py", "python", "print('E2E Project B')"]);
  console.log(JSON.stringify({ seeded: true, database, userA: "e2e-user-a", userB: "e2e-user-b", projectA: projectA.id, projectB: projectB.id }));
} finally {
  await connection.end();
}
