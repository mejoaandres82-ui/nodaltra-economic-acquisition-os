import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";

const origin = "https://nodaltra.example";

function envWithAssets(paths) {
  return {
    HYPERDRIVE: {
      // Test-only placeholder; these routes do not open a database connection.
      connectionString: "postgresql://test:test@127.0.0.1:5432/nodaltra_ci"
    },
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        paths.push(url.pathname);
        return new Response("asset:" + url.pathname, {
          status: 200,
          headers: { "content-type": "text/plain" }
        });
      }
    }
  };
}

test("Worker fails closed when Hyperdrive binding is absent", async () => {
  const response = await worker.fetch(new Request(origin + "/"), {}, {});
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /Hyperdrive binding is not configured/);
});

test("Worker serves Agro at / and Network OS at /network.html", async () => {
  const paths = [];
  const env = envWithAssets(paths);
  const agro = await worker.fetch(new Request(origin + "/"), env, {});
  assert.equal(agro.status, 200);
  assert.equal(await agro.text(), "asset:/agro.html");
  const network = await worker.fetch(new Request(origin + "/network.html"), env, {});
  assert.equal(network.status, 200);
  assert.equal(await network.text(), "asset:/network.html");
  assert.deepEqual(paths, ["/agro.html", "/network.html"]);
  assert.equal(agro.headers.get("x-content-type-options"), "nosniff");
});

test("Worker exposes source registry and disables legacy API", async () => {
  const env = envWithAssets([]);
  const registry = await worker.fetch(new Request(origin + "/api/v1/data-sources"), env, {});
  assert.equal(registry.status, 200);
  const payload = await registry.json();
  assert.ok(payload.sources.some(source => source.code === "NASA_POWER_DAILY"));
  const legacy = await worker.fetch(new Request(origin + "/api/legacy"), env, {});
  assert.equal(legacy.status, 410);
});
