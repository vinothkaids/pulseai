import { HttpError } from "./errors.js";

export function createUserRateLimiter({ limit, windowMs }) {
  const requests = new Map();
  let requestCount = 0;

  return (req, res, next) => {
    const userId = req.user?._id?.toString();
    if (!userId) return next(new HttpError(401, "Authentication is required."));

    const now = Date.now();
    let bucket = requests.get(userId);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      requests.set(userId, bucket);
    }

    requestCount += 1;
    if (requestCount % 64 === 0) {
      for (const [key, value] of requests) {
        if (value.resetAt <= now) requests.delete(key);
      }
    }

    const remaining = Math.max(0, limit - bucket.count);
    res.set({
      "RateLimit-Limit": String(limit),
      "RateLimit-Remaining": String(remaining),
      "RateLimit-Reset": String(Math.ceil((bucket.resetAt - now) / 1000)),
    });
    if (bucket.count >= limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfter));
      return next(new HttpError(429, "AI summary limit reached. Try again after the rate limit resets."));
    }

    bucket.count += 1;
    res.set("RateLimit-Remaining", String(limit - bucket.count));
    return next();
  };
}
