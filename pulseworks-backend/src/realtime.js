import { Server } from "socket.io";
import { z } from "zod";
import { User } from "./models/User.js";
import { WorkspaceMessage } from "./models/WorkspaceMessage.js";
import { allowedOriginsFromEnvironment } from "./app.js";
import { AUTH_COOKIE_NAME, verifySessionToken } from "./services/auth.js";
import { publishActivity } from "./services/workspaceActivity.js";

const messageSchema = z.object({
  text: z.string().trim().min(1).max(1000),
}).strict();

function readCookie(cookieHeader, name) {
  const cookie = (cookieHeader ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie?.slice(name.length + 1);
}

function publicMessage(message) {
  return {
    id: message._id.toString(),
    authorId: message.authorId.toString(),
    authorName: message.authorName,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

export function createWorkspaceSocketServer(httpServer) {
  const allowedOrigins = allowedOriginsFromEnvironment();
  const io = new Server(httpServer, {
    path: "/api/socket.io",
    cors: {
      origin: allowedOrigins,
      methods: ["GET", "POST"],
      credentials: true,
    },
    allowRequest(request, callback) {
      const origin = request.headers.origin;
      callback(null, !origin || allowedOrigins.includes(origin));
    },
  });

  io.use(async (socket, next) => {
    const token = readCookie(socket.handshake.headers.cookie, AUTH_COOKIE_NAME);
    if (!token) {
      next(new Error("Authentication is required."));
      return;
    }

    try {
      const session = verifySessionToken(token);
      if (!session) {
        next(new Error("Your session is invalid or has expired."));
        return;
      }
      const user = await User.findById(session.userId).exec();
      if (!user || !user.active) {
        next(new Error("Your account is unavailable."));
        return;
      }
      socket.data.user = { id: user._id.toString(), name: user.name };
      next();
    } catch (error) {
      console.error("Socket authentication failed:", error);
      next(new Error("Authentication could not be completed."));
    }
  });

  io.on("connection", (socket) => {
    socket.join("workspace");
    let messageWindowStartedAt = Date.now();
    let messageCount = 0;

    socket.on("workspace:message:send", async (input, acknowledge) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      const result = messageSchema.safeParse(input);
      if (!result.success) {
        reply({ ok: false, error: "Messages must contain between 1 and 1000 characters." });
        return;
      }

      const now = Date.now();
      if (now - messageWindowStartedAt >= 10_000) {
        messageWindowStartedAt = now;
        messageCount = 0;
      }
      if (messageCount >= 30) {
        reply({ ok: false, error: "Please wait before sending more messages." });
        return;
      }
      messageCount += 1;

      try {
        const { id: authorId, name: authorName } = socket.data.user;
        const message = publicMessage(await WorkspaceMessage.create({
          authorId,
          authorName,
          text: result.data.text,
        }));
        io.to("workspace").emit("workspace:message", message);
        await publishActivity(io, {
          actorId: authorId,
          actorName: authorName,
          type: "message_sent",
          target: "Workspace chat",
          detail: "Sent a message in workspace chat.",
        });
        reply({ ok: true, message });
      } catch (error) {
        console.error("Workspace message could not be published:", error);
        reply({ ok: false, error: "The message could not be sent. Please try again." });
      }
    });
  });

  return io;
}
