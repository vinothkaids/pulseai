import mongoose from "mongoose";

const workspaceActivitySchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    actorName: { type: String, required: true, trim: true, maxlength: 80 },
    type: {
      type: String,
      required: true,
      enum: ["task_created", "task_updated", "task_deleted", "message_sent"],
    },
    target: { type: String, required: true, trim: true, maxlength: 100 },
    detail: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

workspaceActivitySchema.index({ createdAt: -1 });

export const WorkspaceActivity = mongoose.model("WorkspaceActivity", workspaceActivitySchema);
