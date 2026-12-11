import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PassThrough } from "node:stream";
import { v2 as cloudinary } from "cloudinary";
import { createApp } from "../src/app.js";
import { User } from "../src/models/User.js";
import { AUTH_COOKIE_NAME, createSessionToken } from "../src/services/auth.js";
import { uploadTaskImage } from "../src/services/cloudinary.js";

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

  test("document routes require authentication", async (t) => {
    const previousOrigins = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = "https://workspace.example";
    const server = createApp().listen(0);
    await once(server, "listening");
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve));
      if (previousOrigins === undefined) delete process.env.CORS_ORIGINS;
      else process.env.CORS_ORIGINS = previousOrigins;
    });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/documents`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, "Authentication is required.");
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const allowedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://workspace.example" },
  });
  assert.equal(allowedResponse.status, 200);
  assert.equal(allowedResponse.headers.get("access-control-allow-origin"), "https://workspace.example");
  assert.equal(allowedResponse.headers.get("access-control-allow-credentials"), "true");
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

test("registration and login issue an HttpOnly session cookie without exposing credentials", async (t) => {
  const previousJwtSecret = process.env.AUTH_JWT_SECRET;
  const previousCreate = User.create;
  const previousFindOne = User.findOne;
  process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
  let account;
  User.create = async (input) => {
    account = { ...input, _id: { toString: () => "member-id" }, active: true };
    return account;
  };
  User.findOne = () => ({
    select: () => ({ exec: async () => account }),
  });

  const server = createApp().listen(0);
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    User.create = previousCreate;
    User.findOne = previousFindOne;
    if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousJwtSecret;
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
  const registration = await fetch(`${baseUrl}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Ada Lovelace", email: "ADA@example.com", password: "a-secure-password" }),
  });
  assert.equal(registration.status, 201);
  assert.equal(account.role, "Member");
  assert.notEqual(account.passwordHash, "a-secure-password");
  const publicAccount = await registration.json();
  assert.equal(publicAccount.email, "ada@example.com");
  assert.equal(publicAccount.role, "Member");
  assert.equal("passwordHash" in publicAccount, false);
  const sessionCookie = registration.headers.get("set-cookie");
  assert.match(sessionCookie, /HttpOnly/i);
  assert.match(sessionCookie, /SameSite=Lax/i);

  const loginResponse = await fetch(`${baseUrl}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "ada@example.com", password: "a-secure-password" }),
  });
  assert.equal(loginResponse.status, 200);
  assert.match(loginResponse.headers.get("set-cookie"), /HttpOnly/i);

  const logoutResponse = await fetch(`${baseUrl}/logout`, { method: "POST" });
  assert.equal(logoutResponse.status, 204);
  assert.match(logoutResponse.headers.get("set-cookie"), /pulseworks_session=;/);
});

test("task image uploads reject non-images and enforce the 5 MB limit", async (t) => {
  const previousCloudinaryUrl = process.env.CLOUDINARY_URL;
  const previousJwtSecret = process.env.AUTH_JWT_SECRET;
  const previousFindById = User.findById;
  process.env.CLOUDINARY_URL = "";
  process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
  User.findById = (id) => ({
    exec: async () => ({ _id: { toString: () => id }, role: "Member", active: true }),
  });
  const server = createApp().listen(0);
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    User.findById = previousFindById;
    if (previousCloudinaryUrl === undefined) delete process.env.CLOUDINARY_URL;
    else process.env.CLOUDINARY_URL = previousCloudinaryUrl;
    if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousJwtSecret;
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/tasks`;
  const cookie = `${AUTH_COOKIE_NAME}=${createSessionToken("member-id")}`;
  const unauthenticatedResponse = await fetch(baseUrl);
  assert.equal(unauthenticatedResponse.status, 401);

  const forbiddenDelete = await fetch(`${baseUrl}/invalid-id`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(forbiddenDelete.status, 403);

  const nonImage = new FormData();
  nonImage.append("attachment", new Blob(["not an image"], { type: "text/plain" }), "notes.txt");
  const invalidResponse = await fetch(baseUrl, { method: "POST", headers: { Cookie: cookie }, body: nonImage });
  assert.equal(invalidResponse.status, 400);
  assert.match((await invalidResponse.json()).error, /raster images/);

  const oversizedImage = new FormData();
  oversizedImage.append("attachment", new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");
  const oversizedResponse = await fetch(baseUrl, { method: "POST", headers: { Cookie: cookie }, body: oversizedImage });
  assert.equal(oversizedResponse.status, 413);
  assert.match((await oversizedResponse.json()).error, /5 MB/);

  const maximumImage = new FormData();
  maximumImage.append("title", "Test attachment");
  maximumImage.append("description", "An image at the size limit.");
  maximumImage.append("assignee", "Olivia Rhye");
  maximumImage.append("priority", "Medium");
  maximumImage.append("dueDate", "2026-11-29");
  maximumImage.append("status", "To do");
  maximumImage.append("attachment", new Blob([new Uint8Array(5 * 1024 * 1024)], { type: "image/png" }), "limit.png");
  const maximumResponse = await fetch(baseUrl, { method: "POST", headers: { Cookie: cookie }, body: maximumImage });
  assert.equal(maximumResponse.status, 503);
  assert.match((await maximumResponse.json()).error, /not configured/);
});

test("Cloudinary task uploads stream image bytes and return secure URLs", async () => {
  const previousCloudinaryUrl = process.env.CLOUDINARY_URL;
  const previousUploadStream = cloudinary.uploader.upload_stream;
  let uploadedBytes = Buffer.alloc(0);
  process.env.CLOUDINARY_URL = "cloudinary://test-key:test-secret@test-cloud";
  cloudinary.uploader.upload_stream = (callback, options) => {
    assert.deepEqual(options, { resource_type: "image", folder: "pulseworks/tasks" });
    const stream = new PassThrough();
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("finish", () => {
      uploadedBytes = Buffer.concat(chunks);
      callback(null, { secure_url: "https://res.cloudinary.com/test-cloud/image/upload/task.png" });
    });
    return stream;
  };

  try {
    const url = await uploadTaskImage(Buffer.from("test image data"));
    assert.equal(url, "https://res.cloudinary.com/test-cloud/image/upload/task.png");
    assert.equal(uploadedBytes.toString(), "test image data");
  } finally {
    cloudinary.uploader.upload_stream = previousUploadStream;
    if (previousCloudinaryUrl === undefined) delete process.env.CLOUDINARY_URL;
    else process.env.CLOUDINARY_URL = previousCloudinaryUrl;
  }
});

test("AI task summary proxy requires auth, validates input, and rate-limits each account", async (t) => {
  const previousJwtSecret = process.env.AUTH_JWT_SECRET;
  const previousOpenAiKey = process.env.OPENAI_API_KEY;
  const previousOpenAiModel = process.env.OPENAI_MODEL;
  const previousFindById = User.findById;
  const previousFetch = globalThis.fetch;
  process.env.AUTH_JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
  process.env.OPENAI_API_KEY = "test-openai-key";
  process.env.OPENAI_MODEL = "test-model";
  User.findById = (id) => ({
    exec: async () => ({ _id: { toString: () => id }, role: "Member", active: true }),
  });
  let upstreamCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (url === "https://api.openai.com/v1/chat/completions") {
      upstreamCalls += 1;
      assert.equal(options.headers.Authorization, "Bearer test-openai-key");
      assert.equal(JSON.parse(options.body).model, "test-model");
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Align the product and engineering roadmap." } }],
      }), { headers: { "Content-Type": "application/json" } });
    }
    return previousFetch(url, options);
  };

  const server = createApp().listen(0);
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    User.findById = previousFindById;
    globalThis.fetch = previousFetch;
    if (previousJwtSecret === undefined) delete process.env.AUTH_JWT_SECRET;
    else process.env.AUTH_JWT_SECRET = previousJwtSecret;
    if (previousOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousOpenAiKey;
    if (previousOpenAiModel === undefined) delete process.env.OPENAI_MODEL;
    else process.env.OPENAI_MODEL = previousOpenAiModel;
  });

  const endpoint = `http://127.0.0.1:${server.address().port}/api/ai/summarize-task`;
  const cookie = `${AUTH_COOKIE_NAME}=${createSessionToken("ai-member-id")}`;
  const unauthenticated = await fetch(endpoint, { method: "POST" });
  assert.equal(unauthenticated.status, 401);

  delete process.env.OPENAI_API_KEY;
  const missingConfiguration = await fetch(endpoint, {
    method: "POST",
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${createSessionToken("missing-key-member")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Finalize product roadmap", description: "" }),
  });
  assert.equal(missingConfiguration.status, 503);
  assert.match((await missingConfiguration.json()).error, /not configured/);
  process.env.OPENAI_API_KEY = "test-openai-key";

  for (let request = 0; request < 10; request += 1) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Finalize product roadmap", description: "Align product and engineering." }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).summary, "Align the product and engineering roadmap.");
    if (request === 0) assert.equal(response.headers.get("ratelimit-remaining"), "9");
  }

  const rateLimited = await fetch(endpoint, {
    method: "POST",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Finalize product roadmap", description: "Align product and engineering." }),
  });
  assert.equal(rateLimited.status, 429);
  assert.ok(Number(rateLimited.headers.get("retry-after")) > 0);
  assert.equal(upstreamCalls, 10);
});
