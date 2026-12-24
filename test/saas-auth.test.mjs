import test from "node:test";
import crypto from "node:crypto";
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
  const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const header=encode({alg:"HS256",typ:"JWT"});
  const payload=encode({
    sub:"user-1",tid:"tenant-1",role:"owner",
    iat:Math.floor(Date.now()/1000)-60,exp:Math.floor(Date.now()/1000)-1,
    iss:"nodaltra-agro-saas",aud:"nodaltra-agro-api"
  });
  const unsigned=header+"."+payload;
  const signature=crypto.createHmac("sha256",secret).update(unsigned).digest("base64url");
  assert.equal(verifyAccessToken(unsigned+"."+signature,secret),null);
  assert.throws(()=>issueAccessToken({userId:"user-1",tenantId:"tenant-1",role:"owner"},secret,0));
  assert.throws(()=>issueAccessToken({userId:"user-1",tenantId:"tenant-1",role:"owner"},secret,-1));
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
