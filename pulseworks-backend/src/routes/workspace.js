import { Router } from "express";
import { WorkspaceActivity } from "../models/WorkspaceActivity.js";
import { WorkspaceMessage } from "../models/WorkspaceMessage.js";
import { asyncHandler } from "../middleware/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { publicActivity } from "../services/workspaceActivity.js";

const router = Router();
router.use(requireAuth);

function publicMessage(message) {
  return {
    id: message._id.toString(),
    authorId: message.authorId.toString(),
    authorName: message.authorName,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

router.get("/activity", asyncHandler(async (req, res) => {
  const activities = await WorkspaceActivity.find().sort({ createdAt: -1 }).limit(100).exec();
  res.set("Cache-Control", "no-store").json(activities.map(publicActivity));
}));

router.get("/messages", asyncHandler(async (req, res) => {
  const messages = await WorkspaceMessage.find().sort({ createdAt: -1 }).limit(50).exec();
  res.set("Cache-Control", "no-store").json(messages.reverse().map(publicMessage));
}));

export default router;
