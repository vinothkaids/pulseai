import { Router } from "express";
import multer from "multer";
import mongoose from "mongoose";
import { Task } from "../models/Task.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { taskCreateSchema, taskUpdateSchema } from "../validation/schemas.js";
import { uploadTaskImage } from "../services/cloudinary.js";
import { publishActivity } from "../services/workspaceActivity.js";

const router = Router();
router.use(requireAuth);
const maxImageSize = 5 * 1024 * 1024;
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxImageSize, files: 1, fields: 6, fieldSize: 10 * 1024 },
  fileFilter(req, file, callback) {
    if (!file.mimetype.startsWith("image/") || file.mimetype === "image/svg+xml") {
      callback(new HttpError(400, "Task attachments must be raster images."));
      return;
    }
    callback(null, true);
  },
});

function publicTask(task) {
  return {
    id: task._id.toString(),
    title: task.title,
    description: task.description,
    assignee: task.assignee,
    priority: task.priority,
    dueDate: task.dueDate,
    status: task.status,
    ...(task.attachmentUrl ? { attachmentUrl: task.attachmentUrl } : {}),
  };
}

function parseId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Task id is invalid.");
}

router.get("/", asyncHandler(async (req, res) => {
  const tasks = await Task.find().sort({ createdAt: -1 }).limit(500).exec();
  res.json(tasks.map(publicTask));
}));

router.post("/", (req, res, next) => {
  if (req.is("multipart/form-data")) return imageUpload.single("attachment")(req, res, next);
  return next();
}, asyncHandler(async (req, res) => {
  const input = taskCreateSchema.parse(req.body);
  const attachmentUrl = req.file ? await uploadTaskImage(req.file.buffer) : undefined;
  const task = await Task.create({ ...input, ...(attachmentUrl ? { attachmentUrl } : {}) });
  await publishActivity(req.app.get("io"), {
    actorId: req.user._id,
    actorName: req.user.name,
    type: "task_created",
    target: task.title,
    detail: `Created task "${task.title}".`,
  });
  res.status(201).json(publicTask(task));
}));

router.get("/:id", asyncHandler(async (req, res) => {
  parseId(req.params.id);
  const task = await Task.findById(req.params.id).exec();
  if (!task) throw new HttpError(404, "Task not found.");
  res.json(publicTask(task));
}));

async function updateTask(req, res) {
  parseId(req.params.id);
  const schema = req.method === "PUT" ? taskCreateSchema : taskUpdateSchema;
  const input = schema.parse(req.body);
  const task = await Task.findByIdAndUpdate(req.params.id, input, {
    new: true,
    runValidators: true,
    context: "query",
  }).exec();
  if (!task) throw new HttpError(404, "Task not found.");
  await publishActivity(req.app.get("io"), {
    actorId: req.user._id,
    actorName: req.user.name,
    type: "task_updated",
    target: task.title,
    detail: `Updated task "${task.title}".`,
  });
  res.json(publicTask(task));
}

router.put("/:id", asyncHandler(updateTask));
router.patch("/:id", asyncHandler(updateTask));

router.delete("/:id", requireRole("Admin"), asyncHandler(async (req, res) => {
  parseId(req.params.id);
  const task = await Task.findByIdAndDelete(req.params.id).exec();
  if (!task) throw new HttpError(404, "Task not found.");
  await publishActivity(req.app.get("io"), {
    actorId: req.user._id,
    actorName: req.user.name,
    type: "task_deleted",
    target: task.title,
    detail: `Deleted task "${task.title}".`,
  });
  res.status(204).end();
}));

export default router;
