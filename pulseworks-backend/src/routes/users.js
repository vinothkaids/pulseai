import { Router } from "express";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { userCreateSchema, userUpdateSchema } from "../validation/schemas.js";

const router = Router();

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
  };
}

function parseId(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "User id is invalid.");
}

router.get("/", asyncHandler(async (req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).limit(500).exec();
  res.json(users.map(publicUser));
}));

router.post("/", asyncHandler(async (req, res) => {
  const input = userCreateSchema.parse(req.body);
  const user = await User.create(input);
  res.status(201).json(publicUser(user));
}));

router.get("/:id", asyncHandler(async (req, res) => {
  parseId(req.params.id);
  const user = await User.findById(req.params.id).exec();
  if (!user) throw new HttpError(404, "User not found.");
  res.json(publicUser(user));
}));

async function updateUser(req, res) {
  parseId(req.params.id);
  const schema = req.method === "PUT" ? userCreateSchema : userUpdateSchema;
  const input = schema.parse(req.body);
  const user = await User.findByIdAndUpdate(req.params.id, input, {
    new: true,
    runValidators: true,
    context: "query",
  }).exec();
  if (!user) throw new HttpError(404, "User not found.");
  res.json(publicUser(user));
}

router.put("/:id", asyncHandler(updateUser));
router.patch("/:id", asyncHandler(updateUser));

router.delete("/:id", asyncHandler(async (req, res) => {
  parseId(req.params.id);
  const user = await User.findByIdAndDelete(req.params.id).exec();
  if (!user) throw new HttpError(404, "User not found.");
  res.status(204).end();
}));

export default router;
