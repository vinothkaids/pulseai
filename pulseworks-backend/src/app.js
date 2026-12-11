import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import aiRouter from "./routes/ai.js";
import authRouter from "./routes/auth.js";
import documentsRouter from "./routes/documents.js";
import tasksRouter from "./routes/tasks.js";
import usersRouter from "./routes/users.js";
import workspaceRouter from "./routes/workspace.js";
import { errorHandler, HttpError } from "./middleware/errors.js";

export function allowedOriginsFromEnvironment() {
  const configured = process.env.CORS_ORIGINS || "http://localhost:5173";
  return configured.split(",").map((value) => {
    const origin = value.trim();
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid CORS origin: ${origin}`);
    }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error(`CORS origins must be exact HTTP(S) origins: ${origin}`);
    }
    return origin;
  });
}

export function createApp() {
  const app = express();
  const allowedOrigins = allowedOriginsFromEnvironment();

  mongoose.set("sanitizeFilter", true);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new HttpError(403, "Origin is not allowed by CORS."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Accept", "Content-Type"],
    maxAge: 600,
    credentials: true,
  }));
  app.use(express.json({ limit: "10kb", strict: true }));

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", authRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/tasks", tasksRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/workspace", workspaceRouter);
  app.use((req, res, next) => next(new HttpError(404, "Route not found.")));
  app.use(errorHandler);

  return app;
}
