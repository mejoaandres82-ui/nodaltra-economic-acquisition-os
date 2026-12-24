import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

test("production migrations refuse to fall back to the least-privilege runtime DATABASE_URL", () => {
  const result = spawnSync(process.execPath, [resolve("src/migrate.mjs")], {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://runtime_user:runtime_password@127.0.0.1:5432/nodaltra",
      MIGRATION_DATABASE_URL: ""
    }
  });
  assert.notEqual(result.status, 0, "Migration process must stop before connecting.");
  assert.match(result.stderr, /MIGRATION_DATABASE_URL is required in production/i);
  assert.doesNotMatch(result.stderr, /ECONNREFUSED|ENOTFOUND/i, "It must fail at configuration validation, not after a database connection attempt.");
});
