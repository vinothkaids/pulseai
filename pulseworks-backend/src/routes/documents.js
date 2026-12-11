import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { Document } from "../models/Document.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { createUserRateLimiter } from "../middleware/rateLimit.js";
import {
  answerDocumentQuestion,
  chunkDocumentText,
  createEmbeddings,
  deleteDocumentVectors,
  extractDocumentText,
  queryDocumentVectors,
  upsertDocumentVectors,
} from "../services/documentIntelligence.js";

const router = Router();
router.use(requireAuth);

const maxDocumentSize = 10 * 1024 * 1024;
const allowedMimeTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);
const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxDocumentSize, files: 1, fields: 1, fieldSize: 1_024 },
  fileFilter(req, file, callback) {
    if (!allowedMimeTypes.has(file.mimetype)) {
      callback(new HttpError(400, "Upload a PDF, DOCX, or TXT document."));
      return;
    }
    callback(null, true);
  },
});

function namespaceFor(ownerId, documentId) {
  return `user-${ownerId.toString()}-document-${documentId.toString()}`;
}

function publicDocument(document) {
  return {
    id: document._id.toString(),
    filename: document.filename,
    mimeType: document.mimeType,
    size: document.size,
    status: document.status,
    chunkCount: document.chunkCount,
    createdAt: document.createdAt.toISOString(),
  };
}

function parseDocumentId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Document id is invalid.");
}

async function findOwnedDocument(id, ownerId) {
  parseDocumentId(id);
  const document = await Document.findOne({ _id: id, ownerId }).exec();
  if (!document) throw new HttpError(404, "Document not found.");
  return document;
}

router.get("/", asyncHandler(async (req, res) => {
  const documents = await Document.find({ ownerId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .exec();
  res.json(documents.map(publicDocument));
}));

router.post("/", createUserRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 }), documentUpload.single("document"), asyncHandler(async (req, res) => {
  if (!req.file) throw new HttpError(400, "Choose a document to upload.");
  const document = await Document.create({
    ownerId: req.user._id,
    filename: req.file.originalname,
    mimeType: req.file.mimetype,
    size: req.file.size,
  });
  let vectorIds = [];
  try {
    const text = await extractDocumentText(req.file);
    const chunks = chunkDocumentText(text);
    const embeddings = await createEmbeddings(chunks);
    const namespace = namespaceFor(req.user._id, document._id);
    const vectors = embeddings.map((values, index) => ({
      id: `${document._id.toString()}-${index}`,
      values,
      metadata: {},
    }));
    vectorIds = vectors.map((vector) => vector.id);
    await upsertDocumentVectors(namespace, vectors);
    document.chunks = chunks.map((chunk, index) => ({
      vectorId: vectors[index].id,
      text: chunk,
      index,
    }));
    document.chunkCount = chunks.length;
    document.status = "ready";
    await document.save();
    res.status(201).json(publicDocument(document));
  } catch (error) {
    if (vectorIds.length) {
      try {
        await deleteDocumentVectors(namespaceFor(req.user._id, document._id), vectorIds);
      } catch (cleanupError) {
        console.error("Failed to clean up document vectors:", cleanupError);
      }
    }
    document.status = "failed";
    document.error = error instanceof Error ? error.message.slice(0, 500) : "Document indexing failed.";
    await document.save();
    throw error;
  }
}));

router.post("/:id/questions", createUserRateLimiter({ limit: 30, windowMs: 15 * 60 * 1000 }), asyncHandler(async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question || question.length > 1_000) {
    throw new HttpError(400, "Question must contain between 1 and 1,000 characters.");
  }
  const document = await findOwnedDocument(req.params.id, req.user._id);
  if (document.status !== "ready") {
    throw new HttpError(409, "This document is not ready for questions.");
  }
  const [embedding] = await createEmbeddings([question]);
  const matches = await queryDocumentVectors(namespaceFor(req.user._id, document._id), embedding, 5);
  const vectorIds = new Set(matches.map((match) => match.id));
  const chunks = document.chunks
    .filter((chunk) => vectorIds.has(chunk.vectorId))
    .sort((left, right) => left.index - right.index);
  if (!chunks.length) {
    throw new HttpError(404, "No relevant passages were found in this document.");
  }
  const answer = await answerDocumentQuestion(question, chunks);
  res.set("Cache-Control", "no-store").json({
    answer,
    sources: chunks.map((chunk) => ({
      chunkIndex: chunk.index,
      excerpt: chunk.text.length > 360 ? `${chunk.text.slice(0, 357)}...` : chunk.text,
    })),
  });
}));

router.delete("/:id", asyncHandler(async (req, res) => {
  const document = await findOwnedDocument(req.params.id, req.user._id);
  await deleteDocumentVectors(
    namespaceFor(req.user._id, document._id),
    document.chunks.map((chunk) => chunk.vectorId),
  );
  await document.deleteOne();
  res.status(204).end();
}));

export default router;
