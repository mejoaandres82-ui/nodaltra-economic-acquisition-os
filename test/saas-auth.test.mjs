import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,verifyPassword,issueAccessToken,verifyAccessToken,normalizeEmail,verifyBootstrapSecret
} from "../src/saas/auth.mjs";

const secret="test-secret-that-is-at-least-thirty-two-characters";

test("passwords are scrypt-hashed and verified without storing plaintext",async()=>{
  const hash=await hashPassword("a-secure-demo-password");
  assert.match(hash,/^scrypt\$/);
  assert.notEqual(hash,"a-secure-demo-password");
  assert.equal(await verifyPassword("a-secure-demo-password",hash),true);
  assert.equal(await verifyPassword("incorrect-password",hash),false);
});

test("access token carries a tenant, role and expires",()=>{
  const token=issueAccessToken({userId:"user-1",tenantId:"tenant-1",role:"operator"},secret,60);
  const identity=verifyAccessToken(token,secret);
  assert.equal(identity.userId,"user-1");
  assert.equal(identity.tenantId,"tenant-1");
  assert.equal(identity.role,"operator");
  assert.equal(typeof identity.expiresAt,"number");
});

test("access token rejects tampering, the wrong secret and expiry",()=>{
  const token=issueAccessToken({userId:"user-1",tenantId:"tenant-1",role:"owner"},secret,60);
  assert.equal(verifyAccessToken(token+"x",secret),null);
  assert.equal(verifyAccessToken(token,"another-secret-that-is-also-long-enough"),null);
  const expired=issueAccessToken({userId:"user-1",tenantId:"tenant-1",role:"owner"},secret,-1);
  assert.equal(verifyAccessToken(expired,secret),null);
});

test("invalid roles and weak JWT secrets are rejected",()=>{
  assert.throws(()=>issueAccessToken({userId:"u",tenantId:"t",role:"superadmin"},secret));
  assert.throws(()=>issueAccessToken({userId:"u",tenantId:"t",role:"owner"},"short"));
});

test("email normalization and bootstrap secret comparison are strict",()=>{
  assert.equal(normalizeEmail("  User@Example.COM "), "user@example.com");
  assert.throws(()=>normalizeEmail("not-an-email"));
  assert.equal(verifyBootstrapSecret("secret","secret"),true);
  assert.equal(verifyBootstrapSecret("wrong","secret"),false);
  assert.equal(verifyBootstrapSecret("secret",""),false);
});
