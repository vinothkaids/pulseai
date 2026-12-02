import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken } from "../src/services/auth.js";
import { requireRole } from "../src/middleware/auth.js";

test("passwords are salted and verified without storing the original", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.notEqual(hash, "correct horse battery staple");
  assert.notEqual(await hashPassword("correct horse battery staple"), hash);
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("wrong password", hash), false);
});

test("session tokens are signed and expire", () => {
  const previousSecret = process.env.AUTH_JWT_SECRET;
  process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
  try {
    const now = 1_800_000_000;
    const token = createSessionToken("user-id", now);
    assert.deepEqual(verifySessionToken(token, now), { userId: "user-id" });
    assert.equal(verifySessionToken(token, now + 3600), null);
    const [header, payload] = token.split(".");
    assert.equal(verifySessionToken(`${header}.${payload}.${"A".repeat(43)}`, now), null);
  } finally {
    if (previousSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousSecret;
  }
});

test("role middleware allows admins and rejects members", () => {
  const requireAdmin = requireRole("Admin");
  let nextError;
  requireAdmin({ user: { role: "Admin" } }, {}, (error) => { nextError = error; });
  assert.equal(nextError, undefined);

  requireAdmin({ user: { role: "Member" } }, {}, (error) => { nextError = error; });
  assert.equal(nextError.status, 403);
});
