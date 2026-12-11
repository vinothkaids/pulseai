import mongoose from "mongoose";

const documentChunkSchema = new mongoose.Schema(
  {
    vectorId: { type: String, required: true },
    text: { type: String, required: true, maxlength: 2_000 },
    index: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const documentSchema = new mongoose.Schema(
  {
    ownerId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true, ref: "User" },
    filename: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, enum: ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"] },
    size: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
    status: { type: String, required: true, enum: ["processing", "ready", "failed"], default: "processing" },
    chunkCount: { type: Number, required: true, min: 0, default: 0 },
    chunks: { type: [documentChunkSchema], default: [] },
    error: { type: String, maxlength: 500 },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

documentSchema.index({ ownerId: 1, createdAt: -1 });

export const Document = mongoose.model("Document", documentSchema);
