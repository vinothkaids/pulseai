import mongoose from "mongoose";

const workspaceMessageSchema = new mongoose.Schema(
  {
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    authorName: { type: String, required: true, trim: true, maxlength: 80 },
    text: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

workspaceMessageSchema.index({ createdAt: -1 });

export const WorkspaceMessage = mongoose.model("WorkspaceMessage", workspaceMessageSchema);
