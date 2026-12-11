export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }

  if (error?.name === "ZodError") {
    return res.status(400).json({
      error: "Request validation failed.",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ error: "The supplied data is invalid." });
  }

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }

  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body exceeds the 10 KB limit." });
  }

  if (error?.name === "MulterError") {
    if (error.code === "LIMIT_FILE_SIZE") {
      if (req.originalUrl.includes("/documents")) {
        return res.status(413).json({ error: "Documents must be 10 MB or smaller." });
      }
      return res.status(413).json({ error: "Task attachments must be 5 MB or smaller." });
    }
    return res.status(400).json({ error: "The attachment upload request is invalid." });
  }

  if (error?.code === 11000) {
    return res.status(409).json({ error: "A user with that email already exists." });
  }

  console.error("Unhandled API error:", error);
  return res.status(500).json({
    error: process.env.NODE_ENV === "production" ? "Internal server error." : error.message,
  });
}
