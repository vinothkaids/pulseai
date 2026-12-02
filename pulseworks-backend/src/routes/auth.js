import { Router } from "express";
import { User, publicUserRole } from "../models/User.js";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import { requireAuth } from "../middleware/auth.js";
import {
  AUTH_COOKIE_NAME,
  authCookieOptions,
  createSessionToken,
  hashPassword,
  verifyPassword,
} from "../services/auth.js";
import { userRegistrationSchema } from "../validation/schemas.js";

const router = Router();

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: publicUserRole(user.role),
  };
}

function startSession(user, res) {
  res.cookie(AUTH_COOKIE_NAME, createSessionToken(user._id.toString()), authCookieOptions());
  res.set("Cache-Control", "no-store");
  return publicUser(user);
}

router.post("/register", asyncHandler(async (req, res) => {
  const input = userRegistrationSchema.parse(req.body);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: "Member",
  });
  res.status(201).json(startSession(user, res));
}));

router.post("/login", asyncHandler(async (req, res) => {
  const input = userRegistrationSchema.pick({ email: true, password: true }).parse(req.body);
  const user = await User.findOne({ email: input.email }).select("+passwordHash").exec();
  const validPassword = user ? await verifyPassword(input.password, user.passwordHash) : false;
  if (!validPassword || !user.active) throw new HttpError(401, "Email or password is incorrect.");
  res.json(startSession(user, res));
}));

router.post("/logout", (req, res) => {
  const cookieOptions = authCookieOptions();
  delete cookieOptions.maxAge;
  res.clearCookie(AUTH_COOKIE_NAME, cookieOptions);
  res.status(204).end();
});

router.get("/me", requireAuth, (req, res) => {
  res.set("Cache-Control", "no-store").json(publicUser(req.user));
});

export default router;
