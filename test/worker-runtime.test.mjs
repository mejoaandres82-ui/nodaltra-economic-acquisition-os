import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";
import { getPool, withDatabaseClient } from "../src/db.mjs";

const origin = "https://nodaltra.example";

function envWithAssets(paths, includeDatabase = true) {
  const env = {
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        paths.push(url.pathname);
        return new Response("asset:" + url.pathname, {
          status: 200,
          headers: { "content-type": "text/plain", "cache-control": "public, max-age=3600" }
        });
      }
    }
  };
  if (includeDatabase) {
    env.HYPERDRIVE = {
      connectionString: "postgresql://test:test@127.0.0.1:5432/nodaltra_ci"
    };
  }
  return env;
}

test("Worker reports missing Hyperdrive for API health without blocking static assets", async () => {
  const missing = await worker.fetch(new Request(origin + "/api/health"), {}, {});
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /Hyperdrive binding is not configured/);

  const paths = [];
  const staticResponse = await worker.fetch(new Request(origin + "/"), envWithAssets(paths, false), {});
  assert.equal(staticResponse.status, 200);
  assert.equal(await staticResponse.text(), "asset:/agro.html");
});

test("Worker serves Agro, Network OS and Value Recovery with security headers", async () => {
  const paths = [];
  const env = envWithAssets(paths, false);
  const agro = await worker.fetch(new Request(origin + "/"), env, {});
  assert.equal(agro.status, 200);
  assert.equal(await agro.text(), "asset:/agro.html");
  const network = await worker.fetch(new Request(origin + "/network.html"), env, {});
  assert.equal(network.status, 200);
  assert.equal(await network.text(), "asset:/network.html");
  const recovery = await worker.fetch(new Request(origin + "/value-recovery.html"), env, {});
  assert.equal(recovery.status, 200);
  assert.equal(await recovery.text(), "asset:/value-recovery.html");
  assert.deepEqual(paths, ["/agro.html", "/network.html", "/value-recovery.html"]);
  assert.equal(agro.headers.get("x-content-type-options"), "nosniff");
  assert.equal(agro.headers.get("cache-control"), "public, max-age=3600");
});

test("Worker disables legacy API without requiring a database", async () => {
  const response = await worker.fetch(new Request(origin + "/api/legacy"), {}, {});
  assert.equal(response.status, 410);
});

test("request-scoped database context exposes query/connect without a global pool", async () => {
  const statements = [];
  const fakeClient = {
    async query(sql, params = []) {
      statements.push({sql,params});
      return { rows: [{ ok: true }] };
    }
  };
  await withDatabaseClient(fakeClient, async () => {
    const db = getPool();
    const queried = await db.query("SELECT 1");
    assert.equal(queried.rows[0].ok, true);
    const client = await db.connect();
    await client.query("BEGIN");
    client.release();
  });
  assert.deepEqual(statements.map(x => x.sql), ["SELECT 1", "BEGIN"]);
});


test("Worker fails closed when authentication rate limit bindings are missing", async () => {
  const response = await worker.fetch(new Request(origin + "/api/v1/auth/login", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ tenantSlug: "farm-one", email: "farmer@example.test", password: "not-a-real-password" })
  }), envWithAssets([], false), {});
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /rate limiting is not configured/i);
});

test("Worker enforces both edge and account authentication rate limits before database access", async () => {
  const calls = [];
  const env = envWithAssets([], false);
  env.AUTH_EDGE_LIMITER = { async limit(input) { calls.push(["edge", input.key]); return { success: true }; } };
  env.AUTH_ACCOUNT_LIMITER = { async limit(input) { calls.push(["account", input.key]); return { success: false }; } };
  const response = await worker.fetch(new Request(origin + "/api/v1/auth/login", {
    method: "POST", headers: { "content-type": "application/json", "CF-Connecting-IP": "192.0.2.10" },
    body: JSON.stringify({ tenantSlug: "farm-one", email: "farmer@example.test", password: "not-a-real-password" })
  }), env, {});
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "60");
  assert.deepEqual(calls.map(x => x[0]), ["edge", "account"]);
  assert.equal(calls.some(x => x[1].includes("farmer@example.test")), false);
});
