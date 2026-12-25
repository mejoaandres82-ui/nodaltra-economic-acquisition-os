import test from "node:test";
import assert from "node:assert/strict";
import {
  sqlString, rows, redact, parseWranglerToken, normalizeSupabaseToken, sameHyperdriveOrigin, validateRole, CFG, WRANGLER_PACKAGE,
  FIELD_EVIDENCE_TABLES, fieldEvidenceVerificationSql, validateFieldEvidenceVerification
} from "../scripts/provision-staging.mjs";

test("Cloudflare CLI version is pinned to the device-flow baseline", () => {
  assert.equal(WRANGLER_PACKAGE, "wrangler@4.119.0");
  assert.doesNotMatch(WRANGLER_PACKAGE, /latest/i);
});

test("Supabase token input strips raw-terminal paste markers and optional Bearer prefix", () => {
  assert.equal(normalizeSupabaseToken("[200~Bearer sbp_fc_existing-token[201~"), "sbp_fc_existing-token");
  assert.equal(normalizeSupabaseToken('"sbp_fc_existing-token"'), "sbp_fc_existing-token");
  assert.equal(normalizeSupabaseToken("  sbp_fc_existing-token  "), "sbp_fc_existing-token");
});

test("SQL literal escapes single quotes", () => {
  assert.equal(sqlString("a'b"), "'a''b'");
});

test("Supabase query response shapes normalize", () => {
  assert.deepEqual(rows([{ id: 1 }]), [{ id: 1 }]);
  assert.deepEqual(rows({ result: [{ id: 2 }] }), [{ id: 2 }]);
  assert.deepEqual(rows({ data: { rows: [{ id: 3 }] } }), [{ id: 3 }]);
  assert.deepEqual(rows({}), []);
});

test("diagnostic messages redact tokens and database URLs", () => {
  const value = redact("Bearer abc123 postgresql://user:secret@host/db password=secret");
  assert.doesNotMatch(value, /abc123|user:secret|password=secret/);
  assert.match(value, /REDACTADO/);
});

test("Wrangler OAuth JSON token is extracted without echoing it", () => {
  assert.equal(parseWranglerToken('{"type":"oauth","token":"012345678901234567890123456789"}'), "012345678901234567890123456789");
  assert.throws(() => parseWranglerToken("not authenticated"), /token OAuth válido/);
  assert.throws(() => parseWranglerToken('{"type":"api_token","token":"012345678901234567890123456789"}'), /token OAuth válido/);
});

test("Hyperdrive origin is matched exactly before reusing a named resource", () => {
  const expected = { host: "db.project.supabase.co", port: 5432, database: "postgres", user: "runtime" };
  assert.equal(sameHyperdriveOrigin({ origin: expected }, expected), true);
  assert.equal(sameHyperdriveOrigin({ origin: { ...expected, host: "db.other.supabase.co" } }, expected), false);
});

test("runtime role must retain tenant-safe privilege boundaries", () => {
  const role = {
    rolcanlogin: false, rolsuper: false, rolbypassrls: false, rolinherit: true,
    member_of_app: true, owned_tables: 0
  };
  assert.equal(validateRole(role).canLogin, false);
  assert.throws(() => validateRole({ ...role, rolsuper: true }), /privilegios incompatibles/);
  assert.throws(() => validateRole({ ...role, member_of_app: false }), /no pertenece/);
  assert.throws(() => validateRole({ ...role, owned_tables: 1 }), /propietario de tablas/);
});

test("importing the installer does not start provisioning", () => {
  assert.equal(typeof sqlString, "function");
  assert.equal(typeof rows, "function");
  assert.equal(CFG.worker, "nodaltra-network-os-staging");
});


test("field evidence migration verification requires every table, forced RLS and least-privilege app grants", () => {
  const complete = FIELD_EVIDENCE_TABLES.map(table_name => ({
    table_name,
    rls_enabled: true,
    rls_forced: true,
    app_can_select: true,
    app_can_insert: true,
    app_can_update: true
  }));
  assert.equal(FIELD_EVIDENCE_TABLES.length,6);
  assert.equal(validateFieldEvidenceVerification(complete).rlsForced,true);
  const postgresTextValues=complete.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,typeof value==="boolean"?(value?"t":"f"):value])));
  assert.equal(validateFieldEvidenceVerification(postgresTextValues).applicationPrivilegesVerified,true);
  assert.throws(() => validateFieldEvidenceVerification(complete.slice(1)),/Missing/);
  assert.throws(() => validateFieldEvidenceVerification(complete.map((row,index)=>index===2?{...row,rls_forced:false}:row)),/RLS\/privileges invalid/);
  assert.throws(() => validateFieldEvidenceVerification(complete.map((row,index)=>index===3?{...row,app_can_insert:false}:row)),/RLS\/privileges invalid/);
});

test("field evidence verification SQL only targets the six tenant-scoped tables", () => {
  const sql=fieldEvidenceVerificationSql();
  for(const table of FIELD_EVIDENCE_TABLES)assert.ok(sql.includes(table));
  assert.match(sql,/relrowsecurity/);
  assert.match(sql,/relforcerowsecurity/);
  assert.match(sql,/has_table_privilege/);
  assert.match(sql,/nodaltra_network_app/);
});
