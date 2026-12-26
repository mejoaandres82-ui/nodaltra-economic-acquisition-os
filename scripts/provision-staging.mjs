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

export const CFG = Object.freeze({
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
export const WRANGLER_PACKAGE = "wrangler@4.119.0";

export function redact(value) {
  return String(value || "Error desconocido")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTADO]")
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "postgresql://[REDACTADO]")
    .replace(/(password\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTADO]");
}
export function normalizeSupabaseToken(value) {
  return String(value || "")
    // Some terminals strip ESC but leave bracketed-paste delimiters in raw mode.
    .replace(/^\[200~/, "")
    .replace(/\[201~$/, "")
    .trim()
    .replace(/^Bearer\s+/i, "")
    .replace(/^(['"])(.*)\1$/, "$2")
    .trim();
}
export function sqlString(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

export const FIELD_EVIDENCE_TABLES = Object.freeze([
  "nodaltra_field_boundaries",
  "nodaltra_field_soil_profiles",
  "nodaltra_satellite_observations",
  "nodaltra_livestock_weight_observations",
  "nodaltra_livestock_feed_events",
  "nodaltra_livestock_census_observations"
]);

export function fieldEvidenceVerificationSql() {
  return "SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS rls_forced," +
    "has_table_privilege(" + sqlString(CFG.appRole) + ",c.oid,'SELECT') AS app_can_select," +
    "has_table_privilege(" + sqlString(CFG.appRole) + ",c.oid,'INSERT') AS app_can_insert," +
    "CASE WHEN c.relname='nodaltra_field_boundaries' THEN has_table_privilege(" + sqlString(CFG.appRole) +
    ",c.oid,'UPDATE') ELSE true END AS app_can_update " +
    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace " +
    "WHERE n.nspname='public' AND c.relname IN (" + FIELD_EVIDENCE_TABLES.map(sqlString).join(",") + ") ORDER BY c.relname;";
}

export function validateFieldEvidenceVerification(resultRows) {
  const truth = value => value === true || value === "t" || value === "true" || value === 1 || value === "1";
  const actual = new Map((resultRows || []).map(item => [item.table_name,item]));
  const missing = FIELD_EVIDENCE_TABLES.filter(name => !actual.has(name));
  const unsafe = [...actual.values()].filter(item =>
    !truth(item.rls_enabled) || !truth(item.rls_forced) ||
    !truth(item.app_can_select) || !truth(item.app_can_insert) || !truth(item.app_can_update)
  );
  if (missing.length || unsafe.length) {
    throw new Error("Field evidence migration verification failed. Missing: " + missing.join(", ") +
      "; RLS/privileges invalid: " + unsafe.map(item => item.table_name).join(", "));
  }
  return { tables: resultRows.length, rlsForced: true, applicationPrivilegesVerified: true };
}

export async function applyFieldEvidenceSchema(token, projectRef, root) {
  const sql = await readFile(path.join(root,"sql","agri-predictive-field-evidence.sql"),"utf8");
  await supabaseRequest(token,projectRef,sql);
  const result = rows(await supabaseRequest(token,projectRef,fieldEvidenceVerificationSql(),{readOnly:true}));
  const verification = validateFieldEvidenceVerification(result);
  return { ...verification, tableNames: [...FIELD_EVIDENCE_TABLES] };
}

export function rows(payload) {
  if (Array.isArray(payload)) return payload;
  for (const item of [payload?.result, payload?.data, payload?.rows, payload?.results]) {
    if (Array.isArray(item)) return item;
    if (Array.isArray(item?.rows)) return item.rows;
  }
  return [];
}
export function parseWranglerToken(output) {
  const text = String(output || "").trim();
  const candidates = [text, ...[...text.matchAll(/\{[\s\S]*?\}/g)].map(match => match[0])];
  for (const candidate of candidates) {
    try {
      const payload = JSON.parse(candidate);
      if (payload?.type === "oauth" && typeof payload.token === "string" && payload.token.length > 20) return payload.token;
    } catch {}
  }
  throw new Error("Wrangler no devolvió un token OAuth válido. Ejecuta el inicio de sesión de Cloudflare nuevamente.");
}
export function sameHyperdriveOrigin(config, expected) {
  const origin = config?.origin || {};
  return origin.host === expected.host
    && Number(origin.port || 5432) === Number(expected.port)
    && origin.database === expected.database
    && origin.user === expected.user;
}
export function validateRole(row) {
  if (!row) throw new Error("No existe el rol runtime esperado. No se creó un rol improvisado.");
  const truth = value => value === true || value === "t" || value === "true" || value === 1 || value === "1";
  const falsity = value => value === false || value === "f" || value === "false" || value === 0 || value === "0";
  if (!truth(row.member_of_app)) {
    throw new Error(CFG.runtime + " no pertenece a " + CFG.appRole + ". El instalador no añadirá membresías ni privilegios.");
  }
  if (!truth(row.rolinherit)) throw new Error("El rol runtime no hereda los permisos esperados. Se detuvo sin cambiar atributos.");
  if (!falsity(row.rolsuper) || !falsity(row.rolbypassrls)) {
    throw new Error("El rol runtime tiene privilegios incompatibles con RLS. Se detuvo por seguridad.");
  }
  if (Number(row.owned_tables) !== 0) {
    throw new Error("El rol runtime es propietario de tablas. Se detuvo para no debilitar RLS.");
  }
  return { canLogin: truth(row.rolcanlogin), inherits: true };
}

async function responseJson(response, service) {
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error(service + ": respuesta no JSON (HTTP " + response.status + ")."); }
  const errors = Array.isArray(payload?.errors)
    ? payload.errors.map(item => item.message || item.code).filter(Boolean).join("; ")
    : "";
  if (!response.ok || payload?.success === false) {
    const message = errors || payload?.message || payload?.msg || ("HTTP " + response.status);
    if (service === "Supabase Database API" && /JWT could not be decoded|Invalid access token/i.test(message)) {
      throw new Error("Supabase no pudo interpretar la credencial recibida. El navegador no causa este error. No generes otro token todavía: pega de nuevo el PAT existente desde el portapapeles; el instalador limpia el prefijo Bearer y los marcadores de pegado.");
    }
    throw new Error(service + ": " + message);
  }
  return payload;
}

export async function supabaseRequest(token, projectRef, query, { readOnly = false } = {}) {
  const response = await fetch(SBASE + "/projects/" + encodeURIComponent(projectRef) + "/database/query", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ query, ...(readOnly ? { read_only: true } : {}) })
  });
  return responseJson(response, "Supabase Database API");
}
export async function cloudflareRequest(token, accountId, route, method = "GET", body) {
  const response = await fetch(CF + "/accounts/" + encodeURIComponent(accountId) + route, {
    method,
    headers: {
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return responseJson(response, "Cloudflare API");
}

async function ask(prompt) {
  const rl = createInterface({ input: stdin, output: stdout });
  try { return (await rl.question(prompt)).trim(); }
  finally { rl.close(); }
}
async function hidden(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("La entrada segura requiere Windows Terminal o PowerShell interactivo. No se leerán secretos desde argumentos.");
  }
  stdout.write(prompt);
  return new Promise((resolve, reject) => {
    let value = "";
    const previousRaw = Boolean(stdin.isRaw);
    const finish = error => {
      stdin.off("data", onData);
      try { stdin.setRawMode(previousRaw); } catch {}
      stdin.pause();
      stdout.write("\n");
      error ? reject(error) : resolve(value.trim());
    };
    const onData = chunk => {
      for (const character of chunk.toString("utf8")) {
        if (character === "\u0003") return finish(new Error("Operación cancelada."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u007f" || character === "\b") value = value.slice(0, -1);
        else if (character >= " ") value += character;
      }
    };
    try {
      stdin.setRawMode(true);
      stdin.resume();
      stdin.on("data", onData);
    } catch (error) { finish(error); }
  });
}
async function run(command, args, cwd, env, input, { interactive = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      windowsHide: true,
      shell: process.platform === "win32",
      stdio: interactive ? "inherit" : ["pipe", "pipe", "pipe"]
    });
    if (interactive) {
      child.on("error", reject);
      child.on("close", code => code === 0
        ? resolve("")
        : reject(new Error(command + " terminó con código " + code + ".")));
      return;
    }
    let out = "";
    let err = "";
    child.stdout.on("data", chunk => out += chunk.toString());
    child.stderr.on("data", chunk => err += chunk.toString());
    child.on("error", reject);
    child.on("close", code => code === 0
      ? resolve(out + "\n" + err)
      : reject(new Error(command + " terminó con código " + code + ". " + redact((err || out).trim().split("\n").slice(-8).join("\n")))));
    if (input !== undefined) child.stdin.end(input + "\n");
    else child.stdin.end();
  });
}

async function getSupabaseToken() {
  const inherited = normalizeSupabaseToken(process.env.SUPABASE_ACCESS_TOKEN);
  if (inherited) return inherited;

  console.log("\nUsaremos el PAT de Supabase que ya creaste. NO necesitas generar otro.");
  console.log("Pega el valor del token existente; la entrada permanecerá oculta y no se guardará.");
  const pasted = normalizeSupabaseToken(await hidden("Pega aquí tu PAT Supabase existente: "));
  if (!pasted) throw new Error("No se recibió un token de Supabase.");
  return pasted;
}

async function getWranglerAccess(root, npx, env) {
  const wranglerEnv = { ...env };
  delete wranglerEnv.CLOUDFLARE_API_TOKEN;
  delete wranglerEnv.CLOUDFLARE_API_KEY;
  delete wranglerEnv.CLOUDFLARE_EMAIL;
  let token = "";
  try {
    const output = await run(npx, ["--yes", WRANGLER_PACKAGE, "auth", "token", "--json"], root, wranglerEnv);
    token = parseWranglerToken(output);
    try {
      const list = await cloudflareRequest(token, CFG.account, "/hyperdrive/configs");
      return { token, hyperdriveList: list };
    } catch {
      console.log("\nLa sesión de Wrangler no puede consultar Hyperdrive con los permisos actuales.");
    }
  } catch {
    console.log("\nCloudflare se autoriza con OAuth Device Flow. Wrangler heredará los permisos de tu usuario de Cloudflare; el flujo OAuth no limita permisos por recurso.");
  }

  console.log("Cloudflare: Wrangler mostrará una URL y un código. Abre esa URL manualmente en Opera,");
  console.log("inicia sesión con tu cuenta de Cloudflare y confirma la autorización de Hyperdrive y Workers.");
  await run(npx, [
    "--yes", WRANGLER_PACKAGE, "login", "--device", "--browser=false"
  ], root, wranglerEnv, undefined, { interactive: true });

  const output = await run(npx, ["--yes", WRANGLER_PACKAGE, "auth", "token", "--json"], root, wranglerEnv);
  token = parseWranglerToken(output);
  const hyperdriveList = await cloudflareRequest(token, CFG.account, "/hyperdrive/configs");
  return { token, hyperdriveList };
}

async function provision() {
  console.log("\nNODALTRA Agro — instalador automático de staging");
  console.log("Una sola autorización Supabase y una confirmación OAuth de Cloudflare.");
  console.log("No se guardan tokens ni contraseñas en archivos o Git.");

  const sbToken = await getSupabaseToken();
  if (!sbToken) throw new Error("No se recibió el token de Supabase.");

  const env = {
    ...process.env,
    CLOUDFLARE_ACCOUNT_ID: CFG.account,
    CI: "1"
  };
  // Keep provider credentials out of child-process environments.
  delete env.SUPABASE_ACCESS_TOKEN;
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_API_KEY;
  delete env.CLOUDFLARE_EMAIL;

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  try { await access(path.join(root, "node_modules", "esbuild"), fsConstants.F_OK); }
  catch {
    console.log("\nInstalando dependencias del proyecto…");
    await run(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--no-package-lock"], root, env);
  }

  const { token: cfToken, hyperdriveList } = await getWranglerAccess(root, npx, env);

  console.log("\n1/6 — Verificando acceso al proyecto Supabase…");
  await supabaseRequest(sbToken, CFG.project, "SELECT current_database() AS database_name;", { readOnly: true });

  const roleSql = "SELECT rolcanlogin, rolsuper, rolbypassrls, rolinherit, " +
    "pg_has_role('" + CFG.runtime + "','" + CFG.appRole + "','MEMBER') AS member_of_app, " +
    "(SELECT count(*)::int FROM pg_tables WHERE schemaname='public' AND tableowner='" + CFG.runtime + "') AS owned_tables " +
    "FROM pg_roles WHERE rolname='" + CFG.runtime + "';";
  const roleRows = rows(await supabaseRequest(sbToken, CFG.project, roleSql, { readOnly: true }));
  const role = validateRole(roleRows[0]);

  console.log("1/6 — Aplicando y verificando esquema de evidencia predictiva (RLS forzado)…");
  const fieldEvidence = await applyFieldEvidenceSchema(sbToken,CFG.project,root);
  console.log("Esquema de evidencia verificado: " + fieldEvidence.tables + " tablas tenant-scoped; RLS/privilegios confirmados.");

  console.log("2/6 — Verificando permisos OAuth y Hyperdrive en Cloudflare…");
  const configs = Array.isArray(hyperdriveList.result) ? hyperdriveList.result : [];
  const existing = configs.find(item => item.name === CFG.hyperdrive);
  const expected = {
    host: "db." + CFG.project + ".supabase.co",
    port: CFG.port,
    database: CFG.db,
    user: CFG.runtime
  };
  if (existing) {
    const current = await cloudflareRequest(cfToken, CFG.account, "/hyperdrive/configs/" + encodeURIComponent(existing.id));
    if (!sameHyperdriveOrigin(current.result || current, expected)) {
      throw new Error("Ya existe " + CFG.hyperdrive + " pero apunta a otro servidor/usuario. No se modificó.");
    }
  }

  console.log("3/6 — Generando contraseña nueva y habilitando el rol runtime seguro…");
  const password = randomBytes(48).toString("hex");
  await supabaseRequest(
    sbToken,
    CFG.project,
    "ALTER ROLE " + CFG.runtime + " WITH LOGIN INHERIT PASSWORD " + sqlString(password) + " NOSUPERUSER NOBYPASSRLS;"
  );

  console.log("4/6 — Creando o actualizando Hyperdrive dedicado (caché desactivada)…");
  const hyperdriveBody = {
    name: CFG.hyperdrive,
    origin: {
      ...expected,
      scheme: "postgres",
      password
    },
    caching: { disabled: true },
    origin_connection_limit: 5
  };
  let hyperdriveId = existing?.id;
  if (existing) {
    await cloudflareRequest(cfToken, CFG.account, "/hyperdrive/configs/" + encodeURIComponent(existing.id), "PUT", hyperdriveBody);
  } else {
    const created = await cloudflareRequest(cfToken, CFG.account, "/hyperdrive/configs", "POST", hyperdriveBody);
    hyperdriveId = created?.result?.id;
    if (!hyperdriveId) throw new Error("Cloudflare no devolvió el ID de Hyperdrive; se detuvo el despliegue.");
  }

  console.log("5/6 — Construyendo y publicando el Worker desde el código actual…");
  await run(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build:worker"], root, env);
  const temp = await mkdtemp(path.join(os.tmpdir(), "nodaltra-agro-staging-"));
  try {
    await mkdir(path.join(temp, "public"));
    await cp(path.join(root, "dist", "worker.mjs"), path.join(temp, "worker.mjs"));
    await cp(path.join(root, "public"), path.join(temp, "public"), { recursive: true });
    const template = await readFile(path.join(root, "wrangler.staging.example.toml"), "utf8");
    const marker = "REPLACE_WITH_DEDICATED_STAGING_HYPERDRIVE_ID";
    if (!template.includes(marker)) throw new Error("La plantilla Wrangler no contiene el marcador de Hyperdrive esperado.");
    await writeFile(
      path.join(temp, "wrangler.toml"),
      template.replaceAll(marker, hyperdriveId),
      { mode: 0o600 }
    );

    const jwt = randomBytes(48).toString("base64url");
    const bootstrap = randomBytes(48).toString("base64url");
    const wrangler = ["--yes", WRANGLER_PACKAGE];
    const deployOutput = await run(npx, [...wrangler, "deploy", "--config", "wrangler.toml"], temp, env);
    await run(npx, [...wrangler, "secret", "put", "SAAS_JWT_SECRET", "--config", "wrangler.toml"], temp, env, jwt);
    await run(npx, [...wrangler, "secret", "put", "SAAS_BOOTSTRAP_SECRET", "--config", "wrangler.toml"], temp, env, bootstrap);

    const metno = process.env.METNO_CONTACT_EMAIL || await ask("Correo monitoreado para MET Norway (opcional; Enter para omitir): ");
    if (metno) {
      await run(npx, [...wrangler, "secret", "put", "METNO_CONTACT_EMAIL", "--config", "wrangler.toml"], temp, env, metno);
    }

    console.log("6/6 — Comprobando servicio desplegado…");
    const urlMatch = deployOutput.match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/i);
    const workerUrl = urlMatch?.[0] || "";
    if (!workerUrl) throw new Error("Wrangler publicó el Worker, pero no devolvió una URL workers.dev reconocible.");

    let healthy = false;
    let last = "sin respuesta";
    for (let attempt = 0; attempt < 18; attempt++) {
      try {
        const response = await fetch(workerUrl + "/api/health", { signal: AbortSignal.timeout(8000) });
        const health = await response.json();
        if (response.ok && health.status === "ok" && health.databaseConnected === true && health.saasConfigured === true) {
          healthy = true;
          break;
        }
        last = "HTTP " + response.status + " — " + JSON.stringify(health);
      } catch (error) { last = redact(error); }
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
    if (!healthy) throw new Error("El Worker está publicado, pero /api/health no está listo. " + last);

    const [agro, network] = await Promise.all([
      fetch(workerUrl + "/"),
      fetch(workerUrl + "/network.html")
    ]);
    if (!agro.ok || !network.ok) {
      throw new Error("Health respondió correctamente, pero una pantalla falló (Agro " + agro.status + ", Network " + network.status + ").");
    }

    const stateDirectory = path.join(root, "data", "official");
    await mkdir(stateDirectory, { recursive: true });
    await writeFile(
      path.join(stateDirectory, "nodaltra-staging-runtime.json"),
      JSON.stringify({
        environment: "staging",
        projectRef: CFG.project,
        workerName: CFG.worker,
        workerUrl,
        hyperdriveName: CFG.hyperdrive,
        hyperdriveId,
        deployedAt: new Date().toISOString(),
        health: { databaseConnected: true, saasConfigured: true, agroHttp: agro.status, networkHttp: network.status }
      }, null, 2) + "\\n",
      { mode: 0o600 }
    );

    console.log("\n✅ STAGING DESPLEGADO Y VERIFICADO");
    console.log("URL: " + workerUrl);
    console.log("PostgreSQL: conectado | SaaS: configurado | Agro: HTTP 200 | Network OS: HTTP 200");
    console.log("\nSECRETO DE ARRANQUE — guárdalo ahora en tu gestor de contraseñas:");
    console.log(bootstrap);
    console.log("Se muestra una sola vez. Se utiliza para crear el primer workspace propietario.");
  } finally {
    await rm(temp, { recursive: true, force: true }).catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  provision().catch(error => {
    console.error("\nInstalación detenida: " + redact(error));
    console.error("Los tokens y contraseñas no se guardaron en el repositorio ni en archivos del instalador.");
    process.exitCode = 1;
  });
}
