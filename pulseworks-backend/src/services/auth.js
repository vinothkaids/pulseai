import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const sessionDurationSeconds = 60 * 60;

function jwtSecret() {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("AUTH_JWT_SECRET must contain at least 32 characters.");
  }
  return secret;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `${salt.toString("base64url")}.${derivedKey.toString("base64url")}`;
}

export async function verifyPassword(password, storedHash) {
  const [saltValue, keyValue, extra] = storedHash.split(".");
  if (!saltValue || !keyValue || extra !== undefined) return false;

  let salt;
  let expected;
  try {
    salt = Buffer.from(saltValue, "base64url");
    expected = Buffer.from(keyValue, "base64url");
  } catch {
    return false;
  }
  if (salt.length !== 16 || expected.length !== 64) return false;

  const actual = await scrypt(password, salt, expected.length, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(expected, actual);
}

export function createSessionToken(userId, now = Math.floor(Date.now() / 1000)) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: now, exp: now + sessionDurationSeconds })).toString("base64url");
  const content = `${header}.${payload}`;
  const signature = createHmac("sha256", jwtSecret()).update(content).digest("base64url");
  return `${content}.${signature}`;
}

export function verifySessionToken(token, now = Math.floor(Date.now() / 1000)) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, signaturePart] = parts;
  const content = `${headerPart}.${payloadPart}`;
  const expected = createHmac("sha256", jwtSecret()).update(content).digest();
  let actual;
  let header;
  let payload;
  try {
    actual = Buffer.from(signaturePart, "base64url");
    header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  if (header.alg !== "HS256" || header.typ !== "JWT") return null;
  if (typeof payload.sub !== "string" || !payload.sub || !Number.isInteger(payload.exp) || payload.exp <= now) return null;
  return { userId: payload.sub };
}

export const AUTH_COOKIE_NAME = "pulseworks_session";
export const AUTH_COOKIE_MAX_AGE = sessionDurationSeconds * 1000;

export function authCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
    maxAge: AUTH_COOKIE_MAX_AGE,
  };
}
