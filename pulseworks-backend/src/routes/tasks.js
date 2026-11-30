import { Router } from "express";
import mongoose from "mongoose";
import { Task } from "../models/Task.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { taskCreateSchema, taskUpdateSchema } from "../validation/schemas.js";

const router = Router();

function publicTask(task) {
  return {
    id: task._id.toString(),
    title: task.title,
    description: task.description,
    assignee: task.assignee,
    priority: task.priority,
    dueDate: task.dueDate,
    status: task.status,
  };
}

function parseId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Task id is invalid.");
}

router.get("/", asyncHandler(async (req, res) => {
  const tasks = await Task.find().sort({ createdAt: -1 }).limit(500).exec();
  res.json(tasks.map(publicTask));
}));

router.post("/", asyncHandler(async (req, res) => {
  const input = taskCreateSchema.parse(req.body);
  const task = await Task.create(input);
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
  res.json(publicTask(task));
}

router.put("/:id", asyncHandler(updateTask));
router.patch("/:id", asyncHandler(updateTask));

router.delete("/:id", asyncHandler(async (req, res) => {
  parseId(req.params.id);
  const task = await Task.findByIdAndDelete(req.params.id).exec();
  if (!task) throw new HttpError(404, "Task not found.");
  res.status(204).end();
}));

export default router;
