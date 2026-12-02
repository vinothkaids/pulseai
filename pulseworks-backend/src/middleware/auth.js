import { User } from "../models/User.js";
import { asyncHandler, HttpError } from "./errors.js";
import { AUTH_COOKIE_NAME, verifySessionToken } from "../services/auth.js";

function readCookie(request, name) {
  const cookies = request.headers.cookie?.split(";") ?? [];
  const cookie = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? cookie.slice(name.length + 1) : undefined;
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  const token = readCookie(req, AUTH_COOKIE_NAME);
  if (!token) throw new HttpError(401, "Authentication is required.");

  const session = verifySessionToken(token);
  if (!session) throw new HttpError(401, "Your session is invalid or has expired.");

  const user = await User.findById(session.userId).exec();
  if (!user || !user.active) throw new HttpError(401, "Your account is unavailable.");
  req.user = user;
  next();
});

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, "Authentication is required."));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, "You do not have permission to perform this action."));
    return next();
  };
}
