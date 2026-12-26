import { handleAgriApi } from "./agri/http.mjs";
import { getPool, withRequestDatabase } from "./db.mjs";
import { readiness } from "./config.mjs";

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

function createNodeResponse() {
  const headers = new Headers(SECURITY_HEADERS);
  let status = 200;
  let body = null;
  let ended = false;
  return {
    get writableEnded() { return ended; },
    setHeader(name, value) { headers.set(name, String(value)); },
    getHeader(name) { return headers.get(name); },
    writeHead(code, extraHeaders = {}) {
      status = Number(code) || 200;
      for (const [name, value] of Object.entries(extraHeaders || {})) {
        if (value !== undefined && value !== null) headers.set(name, String(value));
      }
      return this;
    },
    end(value = null) {
      body = value === undefined ? null : value;
      ended = true;
      return this;
    },
    toResponse() {
      return new Response(body, { status, headers });
    }
  };
}

function send(res, status, value, contentType = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType, ...SECURITY_HEADERS });
  res.end(contentType.startsWith("application/json") ? JSON.stringify(value) : value);
}

async function readBody(request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return {};
  const raw = await request.clone().text();
  if (!raw) return {};
  if (new TextEncoder().encode(raw).byteLength > 1_000_000) {
    throw new Error("Request too large. Maximum body size is 1 MB.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Request body must contain valid JSON.");
  }
}

const AUTH_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/bootstrap",
  "/api/v1/tenants/register"
]);

async function enforceAuthRateLimits(request, url, env) {
  if (request.method !== "POST" || !AUTH_PATHS.has(url.pathname)) return null;
  if (!env.AUTH_ACCOUNT_LIMITER || !env.AUTH_EDGE_LIMITER) {
    return new Response(JSON.stringify({ error: "Authentication rate limiting is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }

  const edgeKey = request.headers.get("CF-Connecting-IP") || "unknown-client";
  const edgeDecision = await env.AUTH_EDGE_LIMITER.limit({ key: "auth-edge:" + edgeKey });
  if (!edgeDecision.success) {
    return new Response(JSON.stringify({ error: "Too many authentication requests. Try again later." }), {
      status: 429,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }

  let input = {};
  try { input = await request.clone().json(); } catch { /* The API handler returns the canonical JSON error. */ }
  const accountIdentity = [
    url.pathname,
    String(input.tenantSlug || "").trim().toLowerCase(),
    String(input.email || "").trim().toLowerCase()
  ].join(":");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(accountIdentity));
  const accountKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const accountDecision = await env.AUTH_ACCOUNT_LIMITER.limit({ key: "auth-account:" + accountKey });
  if (!accountDecision.success) {
    return new Response(JSON.stringify({ error: "Too many authentication attempts for this account. Try again later." }), {
      status: 429,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }
  return null;
}

async function health() {
  // This handler is only called after the HYPERDRIVE binding is validated and a request-scoped Client is installed.
  const settings = { ...readiness(), databaseConfigured: true };
  let databaseConnected = false;
  if (settings.databaseConfigured) {
    try {
      await getPool().query("SELECT 1");
      databaseConnected = true;
    } catch {
      databaseConnected = false;
    }
  }
  const ready = databaseConnected && settings.saasConfigured;
  return new Response(JSON.stringify({
    status: ready ? "ok" : "degraded",
    product: "NODALTRA Agro & Livestock OS",
    apiVersion: "v1",
    databaseConfigured: settings.databaseConfigured,
    databaseConnected,
    saasConfigured: settings.saasConfigured,
    bootstrapConfigured: settings.bootstrapConfigured,
    tenantRegistrationEnabled: settings.tenantRegistrationEnabled,
    inegiConfigured: settings.inegiConfigured,
    denueConfigured: settings.denueConfigured
  }), {
    status: ready ? 200 : 503,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
  });
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const authLimitResponse = await enforceAuthRateLimits(request, url, env);
      if (authLimitResponse) return authLimitResponse;
      const needsDatabase = url.pathname === "/api/health" || url.pathname.startsWith("/api/v1/");
      if (needsDatabase && !env.HYPERDRIVE?.connectionString) {
        return new Response(JSON.stringify({ error: "Hyperdrive binding is not configured." }), {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
        });
      }

      if (url.pathname === "/api/health") {
        return await withRequestDatabase(env.HYPERDRIVE.connectionString, health);
      }

      if (url.pathname.startsWith("/api/v1/")) {
        return await withRequestDatabase(env.HYPERDRIVE.connectionString, async () => {
          const req = {
            method: request.method,
            headers: Object.fromEntries(request.headers.entries())
          };
          if (!req.headers.host) req.headers.host = url.host;

          const res = createNodeResponse();
          const handled = await handleAgriApi({ req, res, url, readBody: () => readBody(request), send });
          if (!handled && !res.writableEnded) {
            send(res, 404, { error: "NODALTRA Agro API route not found." });
          }
          return res.toResponse();
        });
      }

      if (url.pathname.startsWith("/api/")) {
        return new Response(JSON.stringify({
          error: "This legacy endpoint is disabled. Use the Agro & Livestock API v1."
        }), {
          status: 410,
          headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
        });
      }

      if (request.method === "GET" || request.method === "HEAD") {
        const assetRequest = url.pathname === "/"
          ? new Request(new URL("/agro.html", request.url), request)
          : request;
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        const headers = new Headers(assetResponse.headers);
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
          if (name !== "Cache-Control") headers.set(name, value);
        }
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers
        });
      }

      return new Response(JSON.stringify({ error: "Method not allowed." }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
      });
    } catch (error) {
      const status = error?.code ? 500 : 400;
      const message = status === 500 ? "Internal server error. Check Worker logs." : (error.message || "Request failed.");
      console.error("[nodaltra-worker]", request.method, new URL(request.url).pathname, error?.stack || error);
      return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
      });
    }
  }
};
