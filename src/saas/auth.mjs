import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const safeEqual = (left, right) => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a,b);
};

export async function hashPassword(password) {
  const value = String(password ?? "");
  if (value.length < 12 || value.length > 200) throw new Error("Password must contain 12 to 200 characters.");
  const salt = crypto.randomBytes(16).toString("base64url");
  const derived = await scrypt(value,salt,64);
  return "scrypt$" + salt + "$" + Buffer.from(derived).toString("base64url");
}

export async function verifyPassword(password, stored) {
  const [algorithm,salt,hash] = String(stored ?? "").split("$");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  const derived = await scrypt(String(password ?? ""),salt,64);
  return safeEqual(Buffer.from(derived).toString("base64url"),hash);
}

export function issueAccessToken({ userId, tenantId, role }, secret, ttlSeconds = 43200) {
  if (!secret || String(secret).length < 32) throw new Error("SAAS_JWT_SECRET must contain at least 32 characters.");
  if (!userId || !tenantId) throw new Error("userId and tenantId are required to issue an access token.");
  if (!["owner","admin","operator","viewer"].includes(role)) throw new Error("Unsupported tenant role.");
  if (!Number.isInteger(ttlSeconds) || ttlSeconds === 0) throw new Error("ttlSeconds must be a non-zero integer.");
  const now = Math.floor(Date.now()/1000);
  const header = encode({ alg:"HS256", typ:"JWT" });
  const payload = encode({
    sub:userId, tid:tenantId, role, iat:now, exp:now+ttlSeconds,
    iss:"nodaltra-agro-saas", aud:"nodaltra-agro-api"
  });
  const unsigned = header + "." + payload;
  const signature = crypto.createHmac("sha256",secret).update(unsigned).digest("base64url");
  return unsigned + "." + signature;
}

export function verifyAccessToken(token, secret) {
  if (!secret || String(secret).length < 32) return null;
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) return null;
  const unsigned = parts[0] + "." + parts[1];
  const signature = crypto.createHmac("sha256",secret).update(unsigned).digest("base64url");
  if (!safeEqual(signature,parts[2])) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
    const now = Math.floor(Date.now()/1000);
    if (header.alg !== "HS256" || payload.iss !== "nodaltra-agro-saas" ||
        payload.aud !== "nodaltra-agro-api" || !payload.sub || !payload.tid ||
        !["owner","admin","operator","viewer"].includes(payload.role) ||
        !Number.isInteger(payload.exp) || payload.exp <= now) return null;
    return { userId:payload.sub, tenantId:payload.tid, role:payload.role, expiresAt:payload.exp };
  } catch {
    return null;
  }
}

export function requestIdentity(req, secret) {
  const bearer = String(req.headers.authorization ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  const cookieHeader = String(req.headers.cookie ?? "");
  const cookie = cookieHeader.split(";").map(x=>x.trim()).find(x=>x.startsWith("nodaltra_access="));
  const cookieToken = cookie ? cookie.slice("nodaltra_access=".length) : null;
  const token = bearer || cookieToken;
  return token ? verifyAccessToken(token,secret) : null;
}

export function verifyBootstrapSecret(provided, expected) {
  if (!provided || !expected) return false;
  return safeEqual(String(provided),String(expected));
}

export function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("A valid email address is required.");
  return email;
}
