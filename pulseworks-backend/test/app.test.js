import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../src/app.js";

test("API applies Helmet, enforces CORS, and handles malformed JSON", async (t) => {
  const previousOrigins = process.env.CORS_ORIGINS;
  process.env.CORS_ORIGINS = "https://workspace.example";

  const server = createApp().listen(0);
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (previousOrigins === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = previousOrigins;
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const allowedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://workspace.example" },
  });
  assert.equal(allowedResponse.status, 200);
  assert.equal(allowedResponse.headers.get("access-control-allow-origin"), "https://workspace.example");
  assert.ok(allowedResponse.headers.has("content-security-policy"));
  assert.equal(allowedResponse.headers.has("x-powered-by"), false);

  const blockedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://untrusted.example" },
  });
  assert.equal(blockedResponse.status, 403);

  const invalidJsonResponse = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  assert.equal(invalidJsonResponse.status, 400);
});
