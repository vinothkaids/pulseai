import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { PassThrough } from "node:stream";
import { v2 as cloudinary } from "cloudinary";
import { createApp } from "../src/app.js";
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

test("task image uploads reject non-images and enforce the 5 MB limit", async (t) => {
  const previousCloudinaryUrl = process.env.CLOUDINARY_URL;
  process.env.CLOUDINARY_URL = "";
  const server = createApp().listen(0);
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    if (previousCloudinaryUrl === undefined) delete process.env.CLOUDINARY_URL;
    else process.env.CLOUDINARY_URL = previousCloudinaryUrl;
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/tasks`;
  const nonImage = new FormData();
  nonImage.append("attachment", new Blob(["not an image"], { type: "text/plain" }), "notes.txt");
  const invalidResponse = await fetch(baseUrl, { method: "POST", body: nonImage });
  assert.equal(invalidResponse.status, 400);
  assert.match((await invalidResponse.json()).error, /raster images/);

  const oversizedImage = new FormData();
  oversizedImage.append("attachment", new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");
  const oversizedResponse = await fetch(baseUrl, { method: "POST", body: oversizedImage });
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
  const maximumResponse = await fetch(baseUrl, { method: "POST", body: maximumImage });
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
