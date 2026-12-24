#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { mkdtemp, mkdir, readFile, rm, writeFile, cp, access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CFG = Object.freeze({
  project: process.env.NODALTRA_SUPABASE_PROJECT_REF || "xsiwxnjrfnnlujgfctsn",
  account: process.env.NODALTRA_CLOUDFLARE_ACCOUNT_ID || "3c070791c83beccd83e0a5cdaa05902e",
  hyperdrive: "nodaltra-agro-staging",
  worker: "nodaltra-network-os-staging",
  runtime: "nodaltra_network_runtime",
  appRole: "nodaltra_network_app",
  db: "postgres",
  port: 5432
});
const SBASE = "https://api.supabase.com/v1";
const CF = "https://api.cloudflare.com/client/v4";

function redact(value) {
  return String(value || "Error desconocido")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTADO]")
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "postgresql://[REDACTADO]")
    .replace(/(password\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTADO]");
}
function sqlString(value) { return "'" + String(value).replaceAll("'", "''") + "'"; }
function rows(payload) {
  if (Array.isArray(payload)) return payload;
  for (const item of [payload?.result, payload?.data, payload?.rows, payload?.results]) {
    if (Array.isArray(item)) return item;
    if (Array.isArray(item?.rows)) return item.rows;
  }
  return [];
}
async function json(response, service) {
  let data;
  try { data = await response.json(); } catch { throw new Error(service + ": respuesta no JSON (HTTP " + response.status + ")."); }
  if (!response.ok || data?.success === false) {
    const info = Array.isArray(data?.errors) ? data.errors.map(x => x.message || x.code).filter(Boolean).join("; ") : data?.message || data?.msg;
    throw new Error(service + ": " + (info || ("HTTP " + response.status)));
  }
  return data;
}
async function supabase(token, query, readOnly = false) {
  const response = await fetch(SBASE + "/projects/" + CFG.project + "/database/query", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ query, ...(readOnly ? { read_only: true } : {}) })
  });
  return json(response, "Supabase Management API");
}
async function cf(token, route, method = "GET", body) {
  const response = await fetch(CF + "/accounts/" + CFG.account + route, {
    method, headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return json(response, "Cloudflare API");
}
async function hidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") throw new Error("Abre Windows Terminal o PowerShell interactivo para introducir los tokens de forma oculta.");
  stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = "";
    const wasRaw = Boolean(stdin.isRaw);
    const done = error => {
      stdin.off("data", input);
      try { stdin.setRawMode(wasRaw); } catch {}
      stdin.pause(); stdout.write("\n");
      error ? reject(error) : resolve(value.trim());
    };
    const input = chunk => {
      for (const c of chunk.toString("utf8")) {
        if (c === "\u0003") return done(new Error("Operación cancelada."));
        if (c === "\r" || c === "\n") return done();
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else if (c >= " ") value += c;
      }
    };
    try { stdin.setRawMode(true); stdin.resume(); stdin.on("data", input); } catch (e) { done(e); }
  });
}
async function ask(prompt) {
  const rl = createInterface({ input: stdin, output: stdout });
  try { return (await rl.question(prompt)).trim(); } finally { rl.close(); }
}
async function run(command, args, cwd, env, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, windowsHide: true, shell: process.platform === "win32", stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", x => out += x.toString());
    child.stderr.on("data", x => err += x.toString());
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(out + "\n" + err) : reject(new Error(command + " terminó con código " + code + ". " + redact((err || out).trim().split("\n").slice(-8).join("\n")))));
    child.stdin.end(input === undefined ? undefined : input + "\n");
  });
}

async function install() {
  console.log("\nNODALTRA Agro — instalador automático de staging");
  console.log("Los tokens se ocultan al escribir y no se guardan en archivos ni en Git.");
  const sbToken = process.env.SUPABASE_ACCESS_TOKEN || await hidden("Token Supabase (database_write): ");
  const cfToken = process.env.CLOUDFLARE_API_TOKEN || await hidden("Token Cloudflare (Hyperdrive Write + Workers Scripts Edit): ");
  const metno = process.env.METNO_CONTACT_EMAIL || await ask("Correo MET Norway (opcional; Enter para omitir): ");
  if (!sbToken || !cfToken) throw new Error("Falta uno de los dos tokens requeridos.");

  console.log("\n1/6 — Validando accesos y base de staging…");
  const projectResponse = await fetch(SBASE + "/projects/" + CFG.project, { headers: { Authorization: "Bearer " + sbToken } });
  await json(projectResponse, "Supabase");
  await supabase(sbToken, "SELECT current_database() AS database_name;", true);
  const roleSql = "SELECT rolcanlogin, rolsuper, rolbypassrls, rolinherit, pg_has_role('" + CFG.runtime + "','" + CFG.appRole + "','MEMBER') AS member_of_app, (SELECT count(*)::int FROM pg_tables WHERE schemaname='public' AND tableowner='" + CFG.runtime + "') AS owned_tables FROM pg_roles WHERE rolname='" + CFG.runtime + "';";
  const roleRows = rows(await supabase(sbToken, roleSql, true));
  const role = roleRows[0];
  const truth = v => v === true || v === "t" || v === "true" || v === 1 || v === "1";
  const falsity = v => v === false || v === "f" || v === "false" || v === 0 || v === "0";
  if (!role) throw new Error("No existe el rol runtime esperado. No se creó un usuario nuevo ni se cambiaron permisos.");
  if (!truth(role.member_of_app) || !truth(role.rolinherit) || !falsity(role.rolsuper) || !falsity(role.rolbypassrls) || Number(role.owned_tables) !== 0) {
    throw new Error("El rol runtime no cumple el control de mínimo privilegio/RLS. El instalador se detuvo sin ampliar permisos.");
  }

  console.log("2/6 — Revisando Hyperdrive dedicado…");
  const list = await cf(cfToken, "/hyperdrive/configs");
  const existing = (Array.isArray(list.result) ? list.result : []).find(x => x.name === CFG.hyperdrive);
  const expected = { host: "db." + CFG.project + ".supabase.co", port: CFG.port, database: CFG.db, user: CFG.runtime };
  if (existing && (existing.origin?.host !== expected.host || Number(existing.origin?.port || CFG.port) !== CFG.port || existing.origin?.database !== CFG.db || existing.origin?.user !== CFG.runtime)) {
    throw new Error("El Hyperdrive dedicado existe pero apunta a otro origen; no se modificó ni se reutilizó.");
  }

  let hyperdriveId = existing?.id;
  if (!existing || !truth(role.rolcanlogin)) {
    const password = randomBytes(48).toString("hex");
    console.log("3/6 — Creando/actualizando conexión dedicada y habilitando el rol seguro…");
    const origin = { ...expected, scheme: "postgres", password };
    if (existing) {
      await cf(cfToken, "/hyperdrive/configs/" + existing.id, "PUT", {
        name: CFG.hyperdrive, origin, caching: { disabled: true }, origin_connection_limit: 5
      });
    } else {
      const created = await cf(cfToken, "/hyperdrive/configs", "POST", {
        name: CFG.hyperdrive, origin, caching: { disabled: true }, origin_connection_limit: 5
      });
      hyperdriveId = created?.result?.id || created?.id;
      if (!hyperdriveId) throw new Error("Cloudflare no devolvió el ID de Hyperdrive; se detuvo el despliegue.");
    }
    await supabase(sbToken, "ALTER ROLE " + CFG.runtime + " WITH LOGIN INHERIT PASSWORD " + sqlString(password) + " NOSUPERUSER NOBYPASSRLS;");
  } else {
    console.log("3/6 — El rol ya está activo y el Hyperdrive dedicado coincide; se reutilizan.");
  }

  console.log("4/6 — Construyendo el Worker desde el código actual de Agro…");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  try { await access(path.join(root, "node_modules", "esbuild"), fsConstants.F_OK); }
  catch { await run(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--no-package-lock"], root, process.env); }
  await run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build:worker"], root, process.env);
  const temp = await mkdtemp(path.join(os.tmpdir(), "nodaltra-staging-"));
  try {
    await mkdir(path.join(temp, "public"));
    await cp(path.join(root, "dist", "worker.mjs"), path.join(temp, "worker.mjs"));
    await cp(path.join(root, "public"), path.join(temp, "public"), { recursive: true });
    const template = await readFile(path.join(root, "wrangler.staging.example.toml"), "utf8");
    const marker = "REPLACE_WITH_DEDICATED_STAGING_HYPERDRIVE_ID";
    if (!template.includes(marker)) throw new Error("La plantilla Wrangler no contiene el marcador de Hyperdrive esperado.");
    await writeFile(path.join(temp, "wrangler.toml"), template.replaceAll(marker, hyperdriveId), { mode: 0o600 });

    console.log("5/6 — Publicando Worker y guardando secretos…");
    const env = { ...process.env, CLOUDFLARE_API_TOKEN: cfToken, CLOUDFLARE_ACCOUNT_ID: CFG.account, CI: "1" };
    const npx = process.platform === "win32" ? "npx.cmd" : "npx";
    const wrangler = ["--yes", "wrangler@latest"];
    const output = await run(npx, [...wrangler, "deploy", "--config", "wrangler.toml"], temp, env);
    const jwt = randomBytes(48).toString("base64url");
    const bootstrap = randomBytes(48).toString("base64url");
    await run(npx, [...wrangler, "secret", "put", "SAAS_JWT_SECRET", "--config", "wrangler.toml"], temp, env, jwt);
    await run(npx, [...wrangler, "secret", "put", "SAAS_BOOTSTRAP_SECRET", "--config", "wrangler.toml"], temp, env, bootstrap);
    if (metno) await run(npx, [...wrangler, "secret", "put", "METNO_CONTACT_EMAIL", "--config", "wrangler.toml"], temp, env, metno);

    console.log("6/6 — Verificando base de datos, autenticación y pantallas…");
    const subdomainResponse = await cf(cfToken, "/workers/subdomain").catch(() => null);
    const subdomain = subdomainResponse?.result?.subdomain || subdomainResponse?.subdomain;
    const match = output.match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/i);
    const url = match?.[0] || (subdomain ? "https://" + CFG.worker + "." + subdomain + ".workers.dev" : "");
    if (!url) throw new Error("Worker publicado, pero no se pudo identificar su URL workers.dev.");
    let healthy = false, last = "sin respuesta";
    for (let i = 0; i < 18; i++) {
      try {
        const r = await fetch(url + "/api/health", { signal: AbortSignal.timeout(8000) });
        const h = await r.json();
        if (r.ok && h.status === "ok" && h.databaseConnected === true && h.saasConfigured === true) { healthy = true; break; }
        last = "HTTP " + r.status + " — " + JSON.stringify(h);
      } catch (e) { last = redact(e); }
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
    if (!healthy) throw new Error("El Worker está publicado, pero no pasó /api/health. " + last);
    const pages = await Promise.all([fetch(url), fetch(url + "/network.html")]);
    if (!pages.every(r => r.ok)) throw new Error("Health correcto, pero una pantalla no responde (inicio " + pages[0].status + ", Network " + pages[1].status + ").");
    console.log("\n✅ STAGING DESPLEGADO Y VERIFICADO");
    console.log("URL: " + url);
    console.log("PostgreSQL: conectado | SaaS: configurado | Agro y Network: HTTP 200");
    console.log("\nSECRETO DE ARRANQUE (guárdalo ahora en tu gestor de contraseñas; no se repetirá):");
    console.log(bootstrap);
    console.log("No compartas este secreto. Se usa para crear el primer workspace propietario.");
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}

export { sqlString, rows, redact };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) install().catch(error => {
  console.error("\nInstalación detenida: " + redact(error));
  console.error("No se guardaron los tokens ni la contraseña de PostgreSQL en archivos o Git.");
  process.exitCode = 1;
});
