import { Router } from "express";
import mongoose from "mongoose";
import { User, publicUserRole } from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { adminUserCreateSchema, userCreateSchema, userUpdateSchema } from "../validation/schemas.js";
import { hashPassword } from "../services/auth.js";

const router = Router();
router.use(requireAuth, requireRole("Admin"));

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: publicUserRole(user.role),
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
  const input = adminUserCreateSchema.parse(req.body);
  const user = await User.create({
    name: input.name,
    email: input.email,
    role: input.role,
    passwordHash: await hashPassword(input.password),
  });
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
  if (req.params.id === req.user._id.toString() && (input.role === "Member" || input.active === false)) {
    throw new HttpError(403, "You cannot remove your own administrator access.");
  }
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
  if (req.params.id === req.user._id.toString()) {
    throw new HttpError(403, "You cannot delete your own account.");
  }
  const user = await User.findByIdAndDelete(req.params.id).exec();
  if (!user) throw new HttpError(404, "User not found.");
  res.status(204).end();
}));

export default router;
