import test from "node:test";
import assert from "node:assert/strict";
import { sqlString, rows, redact } from "../scripts/provision-staging.mjs";

test("SQL literal escapes single quotes", () => {
  assert.equal(sqlString("a'b"), "'a''b'");
});

test("Supabase Management API query response shapes normalize", () => {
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

test("importing the installer does not start provisioning", () => {
  assert.equal(typeof sqlString, "function");
  assert.equal(typeof rows, "function");
});
