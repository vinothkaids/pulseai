import { Router } from "express";
import { asyncHandler } from "../middleware/errors.js";
import { requireAuth } from "../middleware/auth.js";
import { createUserRateLimiter } from "../middleware/rateLimit.js";
import { summarizeTask } from "../services/ai.js";
import { taskSummaryInputSchema } from "../validation/schemas.js";

const router = Router();
router.use(requireAuth);
router.post(
  "/summarize-task",
  createUserRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 }),
  asyncHandler(async (req, res) => {
    const input = taskSummaryInputSchema.parse(req.body);
    const summary = await summarizeTask(input);
    res.set("Cache-Control", "no-store").json({ summary });
  }),
);

export default router;
