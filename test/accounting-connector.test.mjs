import test from "node:test";
import assert from "node:assert/strict";
import { encryptAccountingToken,decryptAccountingToken,accountantEventsUrl,isoDate } from "../src/agri/accounting-connector.mjs";

const token="a".repeat(64);
const key=Buffer.alloc(32,7).toString("base64");

test("Accountant tokens are AES-256-GCM encrypted and decrypt only with the matching key",()=>{
  const encrypted=encryptAccountingToken(token,key);
  assert.notEqual(encrypted.ciphertext.toString("utf8"),token);
  assert.equal(encrypted.nonce.length,12);
  assert.equal(encrypted.authTag.length,16);
  assert.equal(decryptAccountingToken({
    token_ciphertext:encrypted.ciphertext,
    token_nonce:encrypted.nonce,
    token_auth_tag:encrypted.authTag
  },key),token);
  assert.throws(()=>decryptAccountingToken({
    token_ciphertext:encrypted.ciphertext,
    token_nonce:encrypted.nonce,
    token_auth_tag:encrypted.authTag
  },Buffer.alloc(32,8).toString("base64")));
});

test("Accountant token and encryption key must be strictly validated",()=>{
  assert.throws(()=>encryptAccountingToken("not-a-token",key),/64 hexadecimal/);
  assert.throws(()=>encryptAccountingToken(token,Buffer.alloc(16).toString("base64")),/32-byte/);
});

test("Accountant endpoint is fixed to an HTTPS origin; only localhost may use HTTP in development",()=>{
  assert.equal(accountantEventsUrl("https://accountant.example.com"),
    "https://accountant.example.com/api/v1/integrations/nodaltra-agro/events");
  assert.throws(()=>accountantEventsUrl("https://user:pass@accountant.example.com"),/HTTPS origin/);
  assert.throws(()=>accountantEventsUrl("https://accountant.example.com/path"),/HTTPS origin/);
});

test("accounting dates normalize JavaScript Date objects and reject invalid dates",()=>{
  assert.equal(isoDate(new Date("2026-12-23T18:00:00.000Z")),"2026-12-23");
  assert.equal(isoDate("2026-12-23"),"2026-12-23");
  assert.throws(()=>isoDate("2026-02-31"),/valid accounting date/);
});
