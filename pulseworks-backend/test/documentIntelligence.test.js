import test from "node:test";
import assert from "node:assert/strict";
import { chunkDocumentText, createEmbeddings } from "../src/services/documentIntelligence.js";

test("document chunking preserves text, overlap, and bounded chunk sizes", () => {
  const text = `${"A".repeat(1_100)}\n${"B".repeat(1_100)}\n${"C".repeat(1_100)}`;
  const chunks = chunkDocumentText(text);

  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 1_200));
  assert.ok(chunks.some((chunk) => chunk.includes("A")));
  assert.ok(chunks.some((chunk) => chunk.includes("B")));
  assert.ok(chunks.some((chunk) => chunk.includes("C")));
});

test("document chunking rejects empty documents and oversized extracted text", () => {
  assert.throws(() => chunkDocumentText(" \n\t "), /does not contain readable text/i);
  assert.throws(() => chunkDocumentText("x".repeat(250_001)), /too large/i);
});

test("embedding requests are batched and preserve provider order", async (t) => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousModel = process.env.OPENAI_EMBEDDING_MODEL;
  const previousFetch = globalThis.fetch;
  process.env.OPENAI_API_KEY = "test-key";
  process.env.OPENAI_EMBEDDING_MODEL = "test-embedding-model";
  let calls = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/embeddings");
    assert.equal(options.headers.Authorization, "Bearer test-key");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "test-embedding-model");
    assert.ok(body.input.length <= 20);
    calls += 1;
    return new Response(JSON.stringify({
      data: body.input.map((_, index) => ({ index, embedding: [calls, index] })),
    }), { headers: { "Content-Type": "application/json" } });
  };
  t.after(() => {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.OPENAI_EMBEDDING_MODEL;
    else process.env.OPENAI_EMBEDDING_MODEL = previousModel;
  });

  const embeddings = await createEmbeddings(Array.from({ length: 21 }, (_, index) => `chunk-${index}`));
  assert.equal(calls, 2);
  assert.deepEqual(embeddings[0], [1, 0]);
  assert.deepEqual(embeddings[20], [2, 0]);
});
